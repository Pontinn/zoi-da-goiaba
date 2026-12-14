// Corrida de dial simultaneo no mesh. Sem TURN (RF-42) uma das duas direcoes
// pode nunca fechar o ICE, entao a regra deixou de ser "vence a direcao do id
// lexicograficamente menor" e passou a ser "vence a primeira que ABRIR". O
// desempate lexicografico so entra quando as DUAS abrem dentro da janela de
// corrida, para que os dois lados escolham a mesma conexao.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MESH_CLOSE_FLUSH_GRACE_MS,
  MESH_RACE_GRACE_MS,
  MESH_RACE_RESEND_MAX
} from '@shared/config'
import { createEnvelope } from '@shared/protocol'
import type { DataConnection } from 'peerjs'
import { Mesh, type MeshDirection } from '@renderer/services/mesh'

type Handler = (arg: never) => void

/** DataConnection falsa: guarda handlers, envios e fechamentos. */
class FakeConnection {
  open = false
  closed = false
  flushed = false
  readonly sent: unknown[] = []
  private readonly handlers = new Map<string, Handler[]>()

  constructor(
    readonly peer: string,
    readonly label: string
  ) {}

  on(event: string, handler: Handler): this {
    const list = this.handlers.get(event) ?? []
    list.push(handler)
    this.handlers.set(event, list)
    return this
  }

  emit(event: string, arg?: unknown): void {
    for (const handler of [...(this.handlers.get(event) ?? [])]) handler(arg as never)
  }

  /** Abertura do DataChannel, como o peerjs faz: flag primeiro, evento depois. */
  fire(): void {
    this.open = true
    this.emit('open')
  }

  send(payload: unknown): void {
    this.sent.push(payload)
  }

  close(options?: { flush?: boolean }): void {
    if (options?.flush === true) this.flushed = true
    if (this.closed) return
    this.closed = true
    this.open = false
    this.emit('close')
  }
}

interface Harness {
  mesh: Mesh
  opens: string[]
  closes: string[]
  messages: { from: string; type: string }[]
  attach(connection: FakeConnection, direction: MeshDirection): void
}

function makeMesh(selfPeerId: string): Harness {
  const opens: string[] = []
  const closes: string[] = []
  const messages: { from: string; type: string }[] = []
  const mesh = new Mesh({
    onMessage: (from, message) => messages.push({ from, type: message.type }),
    onOpen: (peerId) => opens.push(peerId),
    onClose: (peerId) => closes.push(peerId),
    onInvalid: () => {}
  })
  mesh.setSelfPeerId(selfPeerId)
  return {
    mesh,
    opens,
    closes,
    messages,
    attach: (connection, direction) =>
      mesh.attach(connection as unknown as DataConnection, direction)
  }
}

describe('mesh / corrida de dial simultaneo', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('(a) a conexao PREFERIDA abrindo primeiro vira o link do par', () => {
    // self "aaa" < peer "zzz": a preferida e a de SAIDA.
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    outgoing.fire()
    expect(harness.opens).toEqual(['zzz'])
    expect(harness.mesh.isOpen('zzz')).toBe(true)
    // A perdedora so cai depois da janela de corrida.
    expect(incoming.closed).toBe(false)

    vi.advanceTimersByTime(MESH_RACE_GRACE_MS + 10)
    expect(incoming.closed).toBe(true)
    expect(outgoing.closed).toBe(false)
    expect(harness.closes).toEqual([])
  })

  it('(b) a conexao NAO preferida abrindo primeiro vence (bug do campo)', () => {
    // Regra antiga: a de saida (preferida) ficava e a de entrada era descartada
    // no attach, mesmo quando a de saida nunca fechava o ICE.
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    // A preferida nunca abre; a outra abre.
    incoming.fire()
    expect(harness.opens).toEqual(['zzz'])

    vi.advanceTimersByTime(MESH_RACE_GRACE_MS + 10)
    expect(outgoing.closed).toBe(true)
    expect(incoming.closed).toBe(false)
    expect(harness.mesh.isOpen('zzz')).toBe(true)
    expect(harness.closes).toEqual([])
  })

  it('(c) as duas abrindo na janela levam os DOIS lados a mesma conexao', () => {
    // Lado "aaa": a conexao iniciada por ele e a de saida.
    const local = makeMesh('aaa')
    const localOut = new FakeConnection('zzz', 'out')
    const localIn = new FakeConnection('zzz', 'in')
    local.attach(localOut, 'outgoing')
    local.attach(localIn, 'incoming')
    localIn.fire()
    localOut.fire()

    // Lado "zzz": a MESMA conexao chega para ele como de entrada.
    const remote = makeMesh('zzz')
    const remoteOut = new FakeConnection('aaa', 'out')
    const remoteIn = new FakeConnection('aaa', 'in')
    remote.attach(remoteOut, 'outgoing')
    remote.attach(remoteIn, 'incoming')
    remoteOut.fire()
    remoteIn.fire()

    // Os dois ficaram com a conexao iniciada por "aaa".
    expect(localOut.closed).toBe(false)
    expect(localIn.closed).toBe(true)
    expect(remoteIn.closed).toBe(false)
    expect(remoteOut.closed).toBe(true)

    // E o par abriu uma unica vez de cada lado, sem nenhuma queda.
    expect(local.opens).toEqual(['zzz'])
    expect(local.closes).toEqual([])
    expect(remote.opens).toEqual(['aaa'])
    expect(remote.closes).toEqual([])
  })

  it('(d) a perdedora fechando nao derruba o par vencedor', () => {
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    incoming.fire()
    // A perdedora morre sozinha (ICE que nunca fechou) antes do fim da janela.
    outgoing.close()

    expect(harness.closes).toEqual([])
    expect(harness.mesh.isOpen('zzz')).toBe(true)

    // O canal vencedor continua entregando mensagens do par.
    incoming.emit('data', createEnvelope('LEAVE', {}, 'zzz', 0))
    expect(harness.messages).toEqual([{ from: 'zzz', type: 'LEAVE' }])

    // E a queda dele, sim, derruba o par (uma unica vez).
    incoming.close()
    expect(harness.closes).toEqual(['zzz'])
    expect(harness.mesh.has('zzz')).toBe(false)
  })

  it('(e) a fila acumulada sai pela conexao vencedora, sem perder mensagem', () => {
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    harness.mesh.send('zzz', { type: 'HELLO', payload: { nickname: 'Eu', joinedAt: 1 } })
    expect(outgoing.sent).toEqual([])
    expect(incoming.sent).toEqual([])

    // Quem abre e a NAO preferida: a fila tem que sair por ela.
    incoming.fire()
    expect(incoming.sent).toEqual([
      expect.objectContaining({ type: 'HELLO', from: 'aaa' })
    ])
    expect(outgoing.sent).toEqual([])

    // Depois de aberta, o envio e direto.
    harness.mesh.send('zzz', { type: 'PING', payload: { seq: 1 } })
    expect(incoming.sent).toHaveLength(2)
    expect(outgoing.sent).toEqual([])
  })

  it('conexao que chega com o par JA aberto e descartada na hora', () => {
    const harness = makeMesh('aaa')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(incoming, 'incoming')
    incoming.fire()

    const late = new FakeConnection('zzz', 'out')
    harness.attach(late, 'outgoing')

    expect(late.closed).toBe(true)
    expect(harness.opens).toEqual(['zzz'])
    expect(harness.closes).toEqual([])
    expect(harness.mesh.isOpen('zzz')).toBe(true)
  })

  it('a vencedora caindo derruba o par mesmo com candidata ainda negociando', () => {
    const harness = makeMesh('aaa')
    const first = new FakeConnection('zzz', 'in')
    harness.attach(first, 'incoming')
    first.fire()
    expect(harness.opens).toEqual(['zzz'])

    // Segunda oferta chega DEPOIS: com o par aberto ela e descartada na hora.
    // Aqui a candidata nasce antes de a vencedora cair (re-dial em curso).
    harness.mesh.close('zzz')
    const retry = new FakeConnection('zzz', 'out')
    harness.attach(retry, 'outgoing')
    const second = new FakeConnection('zzz', 'in')
    harness.attach(second, 'incoming')

    second.fire()
    // Par aberto de novo, agora pela segunda conexao.
    expect(harness.opens).toEqual(['zzz', 'zzz'])

    second.close()
    // Mesmo com `retry` ainda viva, a queda do canal em uso e anunciada.
    expect(harness.closes).toEqual(['zzz'])
    expect(harness.mesh.isOpen('zzz')).toBe(false)
    expect(harness.mesh.has('zzz')).toBe(true)

    // E quando ela finalmente abre, o par sobe de novo (evento novo).
    retry.fire()
    expect(harness.opens).toEqual(['zzz', 'zzz', 'zzz'])
  })

  it('as duas candidatas caindo sem abrir derrubam o par uma unica vez', () => {
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    outgoing.close()
    expect(harness.closes).toEqual([])

    incoming.close()
    expect(harness.closes).toEqual(['zzz'])
    expect(harness.mesh.has('zzz')).toBe(false)
  })

  it('close(peerId) derruba TODAS as candidatas do par', () => {
    const harness = makeMesh('aaa')
    const outgoing = new FakeConnection('zzz', 'out')
    const incoming = new FakeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')
    incoming.fire()

    harness.mesh.close('zzz')
    expect(incoming.closed).toBe(true)
    expect(incoming.flushed).toBe(true)
    expect(outgoing.closed).toBe(true)
    // Fechamento deliberado nao vira evento de queda para o resto do app.
    expect(harness.closes).toEqual([])
    expect(harness.mesh.has('zzz')).toBe(false)
  })
})

/**
 * DataConnection com a semantica REAL do `close({ flush: true })` do PeerJS
 * 1.5.5: so envia o aviso de fechamento e retorna, sem fechar localmente
 * (bundler.mjs:1186-1192). Conta cada `close()` local.
 */
class PeerJsLikeConnection extends FakeConnection {
  localCloses = 0

  override close(options?: { flush?: boolean }): void {
    if (options?.flush === true) {
      this.flushed = true
      return
    }
    this.localCloses += 1
    super.close()
  }
}

describe('mesh / fechamento local mesmo sem resposta do outro lado (C2)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('link aberto sem resposta ao flush e fechado localmente na folga', () => {
    const harness = makeMesh('aaa')
    const link = new PeerJsLikeConnection('zzz', 'out')
    harness.attach(link, 'outgoing')
    link.fire()

    harness.mesh.close('zzz')
    expect(link.flushed).toBe(true)
    expect(link.closed).toBe(false)

    vi.advanceTimersByTime(MESH_CLOSE_FLUSH_GRACE_MS - 10)
    expect(link.closed).toBe(false)
    vi.advanceTimersByTime(20)
    expect(link.closed).toBe(true)
    expect(link.localCloses).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('closeAll deixa 0 conexoes sem close() local, inclusive com folga pendente', () => {
    const harness = makeMesh('aaa')
    const open = new PeerJsLikeConnection('zzz', 'out')
    const opening = new PeerJsLikeConnection('yyy', 'out')
    const leaving = new PeerJsLikeConnection('xxx', 'out')
    harness.attach(open, 'outgoing')
    harness.attach(opening, 'outgoing')
    harness.attach(leaving, 'outgoing')
    open.fire()
    leaving.fire()
    // Um par ja removido com a folga do flush ainda correndo.
    harness.mesh.close('xxx')
    expect(leaving.closed).toBe(false)

    harness.mesh.closeAll()
    for (const connection of [open, opening, leaving]) {
      expect(connection.closed).toBe(true)
      expect(connection.localCloses).toBe(1)
    }
    expect(open.flushed).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('corrida primeiro-que-abrir segue com a vencedora aberta (RF-B14)', () => {
    const harness = makeMesh('aaa')
    const outgoing = new PeerJsLikeConnection('zzz', 'out')
    const incoming = new PeerJsLikeConnection('zzz', 'in')
    harness.attach(outgoing, 'outgoing')
    harness.attach(incoming, 'incoming')

    // A NAO preferida abre primeiro e vence; a preferida nunca abre.
    incoming.fire()
    vi.advanceTimersByTime(MESH_RACE_GRACE_MS + MESH_CLOSE_FLUSH_GRACE_MS + 10)
    expect(outgoing.closed).toBe(true)
    expect(incoming.closed).toBe(false)
    expect(incoming.localCloses).toBe(0)
    expect(harness.mesh.isOpen('zzz')).toBe(true)
  })
})

// --- fan-out seletivo da viewer-cursors (RNF-01) ----------------------------
//
// `sendMany` existe para uma posicao de cursor alcancar SO quem participa
// daquela transmissao. Numa sala cheia, um broadcast a 25 por segundo por
// espectador empurraria 175 envios por segundo pelo canal confiavel que tambem
// carrega roster, TX_START e heartbeat, e a maioria seria descartada na chegada.

describe('mesh / fan-out seletivo por destinatario', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function openMesh(
    selfPeerId: string,
    peerIds: readonly string[]
  ): { harness: Harness; links: Map<string, FakeConnection> } {
    const harness = makeMesh(selfPeerId)
    const links = new Map<string, FakeConnection>()
    for (const peerId of peerIds) {
      const connection = new FakeConnection(peerId, 'out')
      links.set(peerId, connection)
      harness.attach(connection, 'outgoing')
      connection.fire()
    }
    return { harness, links }
  }

  const move = { type: 'CURSOR_MOVE', payload: { txId: 'A', x: 0.1, y: 0.2 } } as const

  it('entrega SO para os destinatarios pedidos', () => {
    // Falha na hora se alguem transformar sendMany num broadcast disfarcado.
    const { harness, links } = openMesh('self', ['a', 'b', 'c'])
    harness.mesh.sendMany(['a', 'c'], move)
    expect(links.get('a')?.sent).toHaveLength(1)
    expect(links.get('c')?.sent).toHaveLength(1)
    expect(links.get('b')?.sent).toHaveLength(0)
  })

  it('serializa o envelope UMA vez: o objeto entregue e o MESMO', () => {
    const { harness, links } = openMesh('self', ['a', 'b', 'c'])
    harness.mesh.sendMany(['a', 'c'], move)
    expect(links.get('a')?.sent[0]).toBe(links.get('c')?.sent[0])
  })

  it('lista vazia nao entrega nada e nao lanca', () => {
    const { harness, links } = openMesh('self', ['a'])
    expect(() => harness.mesh.sendMany([], move)).not.toThrow()
    expect(links.get('a')?.sent).toHaveLength(0)
  })

  it('peer desconhecido e ignorado, e os outros recebem', () => {
    const { harness, links } = openMesh('self', ['a'])
    expect(() => harness.mesh.sendMany(['zzz'], move)).not.toThrow()
    expect(links.get('a')?.sent).toHaveLength(0)
    harness.mesh.sendMany(['zzz', 'a'], move)
    expect(links.get('a')?.sent).toHaveLength(1)
  })

  it('ENFILEIRA para um par cujo canal ainda nao abriu', () => {
    // Aceito e desejado: a fila e curta e o proximo flush chega em 40 ms.
    const harness = makeMesh('self')
    const late = new FakeConnection('d', 'out')
    harness.attach(late, 'outgoing')
    harness.mesh.sendMany(['d'], move)
    expect(late.sent).toHaveLength(0)
    late.fire()
    expect(late.sent).toHaveLength(1)
  })
})

// D20 (5.1b): caracterizacao da perda. Modelo do `close()` sem flush do PeerJS
// (`bundler.mjs:1185-1210`, `:818-829`): quem fecha para de ler e o PC fecha,
// entao o que estava em transito no link fechado nao chega.
interface PhysicalLink {
  pump(): void
  lost(): number
}

function pairLink(a: FakeConnection, b: FakeConnection): PhysicalLink {
  const inFlight: { to: FakeConnection; payload: unknown }[] = []
  let lost = 0
  const wire = (from: FakeConnection, to: FakeConnection): void => {
    const send = from.send.bind(from)
    from.send = (payload: unknown): void => {
      send(payload)
      inFlight.push({ to, payload })
    }
    const close = from.close.bind(from)
    from.close = (options?: { flush?: boolean }): void => {
      close(options)
      if (!to.closed) to.close()
    }
  }
  wire(a, b)
  wire(b, a)
  return {
    pump: () => {
      for (const item of inFlight.splice(0)) {
        if (a.closed || b.closed) lost += 1
        else item.to.emit('data', item.payload)
      }
    },
    lost: () => lost
  }
}

describe('mesh / D20 mensagem escrita no link que perde o desempate', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const txStart = {
    type: 'TX_START',
    payload: {
      txId: 'tx-c',
      presetId: 'p720_30',
      hasAudio: false,
      sourceKind: 'screen',
      sourceLabel: 'Tela 1',
      startedAt: 1_000
    }
  } as const

  /** C (preferido incoming) e B (preferido outgoing), L1 = C.out <-> B.in, L2 = B.out <-> C.in. */
  function race() {
    const c = makeMesh('ccc')
    const b = makeMesh('bbb')
    const cOut = new FakeConnection('bbb', 'C.out')
    const cIn = new FakeConnection('bbb', 'C.in')
    const bOut = new FakeConnection('ccc', 'B.out')
    const bIn = new FakeConnection('ccc', 'B.in')
    const l1 = pairLink(cOut, bIn)
    const l2 = pairLink(bOut, cIn)
    c.attach(cOut, 'outgoing')
    c.attach(cIn, 'incoming')
    b.attach(bOut, 'outgoing')
    b.attach(bIn, 'incoming')
    return { c, b, cOut, cIn, bOut, bIn, l1, l2 }
  }

  it('u1: o TX_START escrito no link que perde chega EXATAMENTE uma vez pelo link novo', () => {
    const { c, b, cOut, cIn, bOut, bIn, l1, l2 } = race()
    cOut.fire()
    bIn.fire()
    c.mesh.send('bbb', txStart as never)
    cIn.fire()
    bOut.fire()
    l1.pump()
    l2.pump()

    // Antes da 5.1c (caracterizacao da 5.1b) B recebia 0: a copia em transito
    // no link perdedor se perde (`lost === 1`) e agora o reenvio cobre.
    expect(b.messages.filter((message) => message.type === 'TX_START')).toHaveLength(1)
    expect(l1.lost()).toBe(1)
    expect(c.mesh.stats().resentOnSwitch).toBe(1)
    expect(cOut.closed && bIn.closed).toBe(true)
    expect(cIn.closed || bOut.closed).toBe(false)
    expect(c.mesh.isOpen('bbb') && b.mesh.isOpen('ccc')).toBe(true)
    expect(c.mesh.stats().raceSwitches).toBe(1)

    const trace = c.mesh.raceTrace()
    const written = trace.findIndex(
      (event) =>
        event.kind === 'write' && event.direction === 'outgoing' && event.detail === 'TX_START'
    )
    const discarded = trace.findIndex(
      (event) => event.kind === 'discard' && event.direction === 'outgoing'
    )
    expect(written).toBeGreaterThanOrEqual(0)
    expect(discarded).toBeGreaterThan(written)
  })

  it('variante: entregue antes do fechamento, o TX_START chega (o modelo so perde em transito)', () => {
    const { c, b, cOut, cIn, bOut, bIn, l1, l2 } = race()
    cOut.fire()
    bIn.fire()
    c.mesh.send('bbb', txStart as never)
    l1.pump()
    cIn.fire()
    bOut.fire()
    l1.pump()
    l2.pump()

    expect(b.messages.filter((message) => message.type === 'TX_START')).toHaveLength(1)
    expect(l1.lost()).toBe(0)
  })
})

describe('mesh / D20 reenvio da corrida e dedup por seq (5.1c)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const txStart = {
    type: 'TX_START',
    payload: {
      txId: 'tx-c',
      presetId: 'p720_30',
      hasAudio: false,
      sourceKind: 'screen',
      sourceLabel: 'Tela 1',
      startedAt: 1_000
    }
  } as const
  const txStop = { type: 'TX_STOP', payload: { txId: 'tx-c', reason: 'manual' } } as const
  const ping = { type: 'PING', payload: { seq: 1 } } as const

  function race() {
    const c = makeMesh('ccc')
    const b = makeMesh('bbb')
    const cOut = new FakeConnection('bbb', 'C.out')
    const cIn = new FakeConnection('bbb', 'C.in')
    const bOut = new FakeConnection('ccc', 'B.out')
    const bIn = new FakeConnection('ccc', 'B.in')
    const l1 = pairLink(cOut, bIn)
    const l2 = pairLink(bOut, cIn)
    c.attach(cOut, 'outgoing')
    c.attach(cIn, 'incoming')
    b.attach(bOut, 'outgoing')
    b.attach(bIn, 'incoming')
    return { c, b, cOut, cIn, bOut, bIn, l1, l2 }
  }

  const types = (harness: Harness): string[] => harness.messages.map((message) => message.type)

  it('u2: copia do link antigo entregue E reenvio no novo -> B ve 1, duplicatesDropped 1', () => {
    const { c, b, cOut, cIn, bOut, bIn, l1, l2 } = race()
    cOut.fire()
    bIn.fire()
    c.mesh.send('bbb', txStart as never)
    l1.pump()
    cIn.fire()
    bOut.fire()
    l2.pump()

    expect(types(b).filter((type) => type === 'TX_START')).toHaveLength(1)
    expect(b.mesh.stats().duplicatesDropped).toBe(1)
  })

  it('u3: reenvio chega antes e a copia velha depois -> sem fantasma', () => {
    const { c, b, cOut, cIn, bIn, bOut } = race()
    // B ainda nao fechou L1: a copia velha fica em transito ate o fim.
    const delayed: unknown[] = []
    cOut.send = (payload: unknown): void => {
      cOut.sent.push(payload)
      delayed.push(payload)
    }
    cIn.send = (payload: unknown): void => {
      cIn.sent.push(payload)
      bOut.emit('data', payload)
    }
    cOut.fire()
    bIn.fire()
    c.mesh.send('bbb', txStart as never)
    c.mesh.send('bbb', txStop as never)
    cIn.fire()
    for (const payload of delayed) bIn.emit('data', payload)

    expect(types(b)).toEqual(['TX_START', 'TX_STOP'])
    expect(b.mesh.stats().duplicatesDropped).toBe(2)
  })

  it('u4: sobrevivente: ativo fechado pelo outro lado com a candidata aberta -> reenvio nela', () => {
    const harness = makeMesh('ccc')
    const out = new FakeConnection('bbb', 'out')
    const inc = new FakeConnection('bbb', 'in')
    harness.attach(out, 'outgoing')
    harness.attach(inc, 'incoming')
    out.fire()
    harness.mesh.send('bbb', txStart as never)
    // O desempate sempre descarta uma das duas quando ambas abrem; o ramo do
    // sobrevivente (`handleLinkDown`) e defensivo, entao a candidata e marcada
    // aberta por dentro, sem passar pelo desempate.
    const entries = (harness.mesh as unknown as { entries: Map<string, { links: { open: boolean }[] }> })
      .entries
    const candidate = entries.get('bbb')?.links[1]
    if (candidate) candidate.open = true
    inc.open = true
    out.close()
    expect(inc.sent.map((envelope) => (envelope as { type: string }).type)).toEqual(['TX_START'])
    expect(harness.mesh.stats().resentOnSwitch).toBe(1)
    expect(harness.mesh.stats().pendingRaceLog).toBe(0)
    expect(harness.closes).toEqual([])
  })

  it('u5: queda logica: quando a candidata abre, reenvio do raceLog e depois a fila, na ordem', () => {
    const harness = makeMesh('ccc')
    const out = new FakeConnection('bbb', 'out')
    const inc = new FakeConnection('bbb', 'in')
    harness.attach(out, 'outgoing')
    harness.attach(inc, 'incoming')
    out.fire()
    harness.mesh.send('bbb', txStart as never)
    out.close()
    expect(harness.closes).toEqual(['bbb'])
    harness.mesh.send('bbb', txStop as never)
    inc.fire()
    expect(inc.sent.map((envelope) => (envelope as { type: string }).type)).toEqual([
      'TX_START',
      'TX_STOP'
    ])
    const seqs = inc.sent.map((envelope) => (envelope as { seq: number }).seq)
    expect(seqs[0]).toBeLessThan(seqs[1] ?? 0)
  })

  it('u6: resolvido (fim da janela ou perdedor caiu) -> pendingRaceLog 0', () => {
    const harness = makeMesh('ccc')
    const out = new FakeConnection('bbb', 'out')
    const inc = new FakeConnection('bbb', 'in')
    harness.attach(out, 'outgoing')
    harness.attach(inc, 'incoming')
    out.fire()
    harness.mesh.send('bbb', txStart as never)
    expect(harness.mesh.stats().pendingRaceLog).toBe(1)
    vi.advanceTimersByTime(MESH_RACE_GRACE_MS + 10)
    expect(harness.mesh.stats().pendingRaceLog).toBe(0)

    const other = makeMesh('ccc')
    const out2 = new FakeConnection('ddd', 'out')
    const inc2 = new FakeConnection('ddd', 'in')
    other.attach(out2, 'outgoing')
    other.attach(inc2, 'incoming')
    out2.fire()
    other.mesh.send('ddd', txStart as never)
    inc2.close()
    expect(other.mesh.stats().pendingRaceLog).toBe(0)
  })

  it('u7: tipos efemeros nunca sao reenviados', () => {
    const { c, cOut, cIn } = race()
    cOut.fire()
    c.mesh.send('bbb', ping as never)
    c.mesh.send('bbb', { type: 'CURSOR_END', payload: { txId: 'tx-c' } } as never)
    expect(c.mesh.stats().pendingRaceLog).toBe(0)
    cIn.fire()
    expect(cIn.sent).toEqual([])
    expect(c.mesh.stats().resentOnSwitch).toBe(0)
  })

  it('u8: envelope sem seq (cliente antigo) e entregue sempre, inclusive repetido', () => {
    const harness = makeMesh('bbb')
    const conn = new FakeConnection('ccc', 'in')
    harness.attach(conn, 'incoming')
    conn.fire()
    const old = createEnvelope('TX_STOP', { txId: 'x', reason: 'manual' }, 'ccc', 1)
    conn.emit('data', old)
    conn.emit('data', old)
    expect(types(harness)).toEqual(['TX_STOP', 'TX_STOP'])
    expect(harness.mesh.stats().duplicatesDropped).toBe(0)
  })

  it('u9: seq invalido e tratado como ausente', () => {
    const harness = makeMesh('bbb')
    const conn = new FakeConnection('ccc', 'in')
    harness.attach(conn, 'incoming')
    conn.fire()
    conn.emit('data', createEnvelope('TX_STOP', { txId: 'x', reason: 'manual' }, 'ccc', 1, 5))
    for (const seq of ['1', 0, -3, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
      conn.emit('data', { ...createEnvelope('TX_STOP', { txId: 'x', reason: 'manual' }, 'ccc', 1), seq })
    }
    expect(types(harness)).toHaveLength(6)
    expect(harness.mesh.stats().duplicatesDropped).toBe(0)
  })

  it('u10: estouro do MESH_RACE_RESEND_MAX guarda os primeiros, conta e avisa uma vez', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { c, cOut, cIn } = race()
    cOut.fire()
    c.mesh.send('bbb', { type: 'HELLO', payload: { nickname: 'C' } } as never)
    for (let i = 0; i < MESH_RACE_RESEND_MAX + 4; i++) c.mesh.send('bbb', txStop as never)
    expect(c.mesh.stats().pendingRaceLog).toBe(MESH_RACE_RESEND_MAX)
    expect(c.mesh.stats().raceLogOverflow).toBe(5)
    expect(warn).toHaveBeenCalledTimes(1)
    cIn.fire()
    expect(cIn.sent).toHaveLength(MESH_RACE_RESEND_MAX)
    expect((cIn.sent[0] as { type: string }).type).toBe('HELLO')
    warn.mockRestore()
  })

  it('u11: D19: na troca o perdedor fecha na hora, sem conexao nova, entrada com 1 link', () => {
    const { c, cOut, cIn, bIn } = race()
    cOut.fire()
    bIn.fire()
    c.mesh.send('bbb', txStart as never)
    cIn.fire()
    expect(cOut.closed).toBe(true)
    expect(cIn.closed).toBe(false)
    expect(c.mesh.isOpen('bbb')).toBe(true)
    expect(c.mesh.stats().pendingRaceLog).toBe(0)
    // So as 4 pontas do roteiro existem: o mesh nunca cria conexao.
    expect(c.mesh.knownPeerIds).toEqual(['bbb'])
  })

  it('u12: seq crescente entre send, broadcast e sendMany; compartilhado no broadcast', () => {
    const harness = makeMesh('self')
    const a = new FakeConnection('a', 'out')
    const b = new FakeConnection('b', 'out')
    harness.attach(a, 'outgoing')
    harness.attach(b, 'outgoing')
    a.fire()
    b.fire()
    harness.mesh.send('a', txStop as never)
    harness.mesh.broadcast(txStop as never)
    harness.mesh.sendMany(['a', 'b'], txStop as never)
    const seqA = a.sent.map((envelope) => (envelope as { seq: number }).seq)
    expect(seqA).toEqual([1, 2, 3])
    expect(a.sent[1]).toBe(b.sent[0])
    expect(a.sent[2]).toBe(b.sent[1])
  })
})

describe('mesh / D20 desempate divergente: o raceLog morre com a entrada (5.1d)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('WATCHING_UPDATE na corrida, link promovido fechado pelo outro lado, redial abre de novo', () => {
    // Espectador "bbb" (preferido outgoing) promove a de entrada, que abriu primeiro.
    const viewer = makeMesh('bbb')
    const out = new FakeConnection('ccc', 'out')
    const inc = new FakeConnection('ccc', 'in')
    viewer.attach(out, 'outgoing')
    viewer.attach(inc, 'incoming')
    inc.fire()
    viewer.mesh.send('ccc', {
      type: 'WATCHING_UPDATE',
      payload: { watchingTxId: 'tx-c' }
    } as never)
    expect(viewer.mesh.stats().pendingRaceLog).toBe(1)

    // O outro lado escolheu a OUTRA direcao e fecha o link que o espectador promoveu.
    inc.close()
    expect(viewer.closes).toEqual(['ccc'])
    // A candidata que sobrou tambem nao abre: a entrada morre com o raceLog.
    out.close()
    expect(viewer.mesh.has('ccc')).toBe(false)
    expect(viewer.mesh.stats().pendingRaceLog).toBe(0)

    // Redial: entrada nova e `onOpen` de novo para o mesmo par (a 5.1d reenvia ai).
    const redial = new FakeConnection('ccc', 'redial')
    viewer.attach(redial, 'outgoing')
    redial.fire()
    expect(viewer.opens).toEqual(['ccc', 'ccc'])
    // Nada do raceLog antigo foi reenviado no link novo.
    expect(redial.sent).toEqual([])
  })
})
