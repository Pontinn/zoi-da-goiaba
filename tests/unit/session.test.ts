// Ingresso pelo canal efemero do door (SPEC secao 2.5 e matriz 5c), exercitado
// na classe real da sessao com um PeerManager falso: o que se testa aqui e a
// LEITURA das respostas do door (origem, tipo, ausencia de resposta), nao o
// PeerJS.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DOOR_DIALBACK_AFTER_MS,
  JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS,
  JOIN_RESPONSE_TIMEOUT_MS
} from '@shared/config'
import { createEnvelope, type JoinAcceptPayload } from '@shared/protocol'
import { toPeerId } from '@renderer/core/room-code'
import { createInitialState } from '@renderer/core/room-state'
import { outdatedMemberNicknames, Session } from '@renderer/services/session'
import { createRejoinKey, hashRejoinKey } from '@renderer/services/rejoin-key'

const CODE = 'sala-teste'
const DOOR_ID = toPeerId(CODE)
const SELF = 'me'

type Handler = (arg: never) => void

/** DataConnection falsa: guarda handlers e o que foi enviado. */
class FakeConnection {
  open = false
  closed = false
  readonly sent: unknown[] = []
  private readonly handlers = new Map<string, Handler[]>()

  constructor(
    readonly peer: string,
    readonly metadata: unknown = null
  ) {}

  on(event: string, handler: Handler): this {
    const list = this.handlers.get(event) ?? []
    list.push(handler)
    this.handlers.set(event, list)
    return this
  }

  emit(event: string, arg?: unknown): void {
    for (const handler of this.handlers.get(event) ?? []) handler(arg as never)
  }

  send(payload: unknown): void {
    this.sent.push(payload)
  }

  close(): void {
    this.closed = true
  }
}

function acceptPayload(): JoinAcceptPayload {
  return {
    roomMeta: { code: CODE, limit: 6, createdAt: 0 },
    rosterVersion: 4,
    ownerPeerId: 'dono',
    members: [
      { peerId: 'dono', installId: 'i-dono', nickname: 'Dono', joinedAt: 1, isOwner: true },
      { peerId: SELF, installId: 'i-me', nickname: 'Eu', joinedAt: 2, isOwner: false }
    ],
    banList: []
  }
}

interface SessionOptions {
  /**
   * Simula o `peer-unavailable` que a sinalizacao emite quando o id procurado
   * nao existe. E emitido a cada tentativa de ingresso, como faz o servidor.
   */
  unavailablePeerId?: string
}

function makeSession(options: SessionOptions = {}): {
  session: Session
  doors: FakeConnection[]
  members: Map<string, FakeConnection>
  /** Conexoes abertas PELO door peer do dono (dial-back da admissao). */
  dialbacks: FakeConnection[]
} {
  const session = new Session()
  const doors: FakeConnection[] = []
  const members = new Map<string, FakeConnection>()
  const dialbacks: FakeConnection[] = []

  const emitMemberError = (type: string, message: string): void => {
    const listeners = (
      session as unknown as { memberErrorListeners: Set<(t: string, m: string) => void> }
    ).memberErrorListeners
    for (const listener of [...listeners]) listener(type, message)
  }

  const peerManager = {
    memberPeerId: SELF,
    hasDoor: false,
    startMemberPeer: () => Promise.resolve(SELF),
    connectFromDoor: (peerId: string) => {
      const connection = new FakeConnection(peerId)
      dialbacks.push(connection)
      return connection
    },
    connectToDoor: () => {
      const connection = new FakeConnection(DOOR_ID, { memberPeerId: SELF })
      doors.push(connection)
      if (options.unavailablePeerId !== undefined) {
        setTimeout(
          () =>
            emitMemberError(
              'peer-unavailable',
              `Could not connect to peer ${options.unavailablePeerId}`
            ),
          1
        )
      }
      return connection
    },
    connectToMember: (peerId: string) => {
      const connection = new FakeConnection(peerId)
      members.set(peerId, connection)
      return connection
    },
    openDoor: () => Promise.resolve(),
    closeDoor: () => {},
    doorStatus: 'closed' as const,
    startHealthChecks: () => {},
    checkSignalingHealth: () => {},
    debugDropSignaling: () => {},
    call: () => {
      throw new Error('nao usado')
    },
    destroy: () => {}
  }
  ;(session as unknown as { peerManager: unknown }).peerManager = peerManager
  session.setIdentity('Eu', 'i-me')
  return { session, doors, members, dialbacks }
}

/** Atalhos para os metodos privados que os testes precisam acionar. */
function internals(session: Session): {
  handleDoorConnection(connection: unknown): void
  handleIncomingMeshConnection(connection: unknown): void
} {
  return session as unknown as {
    handleDoorConnection(connection: unknown): void
    handleIncomingMeshConnection(connection: unknown): void
  }
}

describe('session / respostas do door no ingresso', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('silencio da porta NAO e acusado como sala inexistente', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    // Sem `peer-unavailable`, o id da sala EXISTE na sinalizacao: quem falhou
    // foi a conexao entre as duas maquinas, e a mensagem precisa dizer isso.
    const assertion = expect(promise).rejects.toThrowError('Achei a sala, mas a conexao')

    await vi.advanceTimersByTimeAsync(JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS + 100)
    await assertion
    expect(doors[0]?.closed).toBe(true)
    session.teardown()
  })

  it('`peer-unavailable` da porta vira "Sala nao encontrada."', async () => {
    // O servidor responde, a cada tentativa, que o id da sala nao existe.
    const { session } = makeSession({ unavailablePeerId: DOOR_ID })
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError('Sala nao encontrada.')

    await vi.advanceTimersByTimeAsync(JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS + 2_000)
    await assertion
    session.teardown()
  })

  it('`peer-unavailable` de OUTRO peer nao e confundido com a porta', async () => {
    const { session } = makeSession({ unavailablePeerId: 'outro-par-qualquer' })
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError('Achei a sala, mas a conexao')

    await vi.advanceTimersByTimeAsync(JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS + 2_000)
    await assertion
    session.teardown()
  })

  it('door que abre e nao responde ganha uma segunda tentativa antes de desistir', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    expect(doors[0]?.sent).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS + 100)
    expect(doors).toHaveLength(2)

    doors[1]?.emit('open')
    doors[1]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise

    expect(session.getState().phase).toBe('active')
    expect(session.getState().ownerPeerId).toBe('dono')
    session.teardown()
  })

  it('JOIN_ACCEPT assinado por outro peer que nao o door e ignorado (5c)', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    // O canal abriu, entao a desistencia final e a de "door nao respondeu".
    const assertion = expect(promise).rejects.toThrowError('Sem resposta da sala.')
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    // Envelope perfeito, so que assinado pelo member peer do dono: o candidato
    // valida contra o peerId do DOOR ao qual ELE se conectou.
    doors[0]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), 'dono', 0))
    await vi.advanceTimersByTimeAsync(50)
    expect(session.getState().phase).toBe('idle')

    // O canal foi para o timeout como se nada tivesse chegado.
    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS + 100)
    doors[1]?.emit('open')
    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS + 100)
    await assertion
    session.teardown()
  })

  it('JOIN_REJECT do door vira o erro com a mensagem da razao (RF-33)', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError('Voce esta banido desta sala.')
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    doors[0]?.emit('data', createEnvelope('JOIN_REJECT', { reason: 'banned' }, DOOR_ID, 0))
    await assertion
    // Recusa e definitiva: nao existe segunda tentativa.
    expect(doors).toHaveLength(1)
    session.teardown()
  })

  it('JOIN_REJECT forjado por outro peer nao derruba o ingresso (5c)', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    doors[0]?.emit('data', createEnvelope('JOIN_REJECT', { reason: 'banned' }, 'intruso', 0))
    doors[0]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise

    expect(session.getState().phase).toBe('active')
    session.teardown()
  })

  it('sem segunda resposta a mensagem final e "Sem resposta da sala."', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError('Sem resposta da sala.')
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS + 100)
    doors[1]?.emit('open')
    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS + 100)

    await assertion
    expect(doors).toHaveLength(2)
    session.teardown()
  })
})

describe('session / dial-back da admissao no lado do DONO', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function ownerSession(): Promise<ReturnType<typeof makeSession>> {
    const harness = makeSession()
    await harness.session.createRoom({ code: CODE, limit: 6 })
    return harness
  }

  it('createRoom grava o clientKind do proprio dono no roster (7.1)', async () => {
    const { session } = await ownerSession()
    expect(session.getState().members[0]).toMatchObject({ isOwner: true, clientKind: 'desktop' })
  })

  it('canal de admissao que nao abre em 4s faz o dono discar de volta', async () => {
    const { session, dialbacks } = await ownerSession()
    internals(session).handleDoorConnection(
      new FakeConnection('candidato', { memberPeerId: 'candidato' })
    )

    await vi.advanceTimersByTimeAsync(DOOR_DIALBACK_AFTER_MS - 100)
    expect(dialbacks).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(200)
    expect(dialbacks).toHaveLength(1)
    expect(dialbacks[0]?.peer).toBe('candidato')
    session.teardown()
  })

  it('canal normal que abre a tempo cancela o dial-back', async () => {
    const { session, dialbacks } = await ownerSession()
    const incoming = new FakeConnection('candidato', { memberPeerId: 'candidato' })
    internals(session).handleDoorConnection(incoming)

    incoming.open = true
    incoming.emit('open')

    await vi.advanceTimersByTimeAsync(DOOR_DIALBACK_AFTER_MS * 2)
    expect(dialbacks).toEqual([])
    session.teardown()
  })

  it('candidato sem metadata (cliente antigo) nao gera dial-back', async () => {
    const { session, dialbacks } = await ownerSession()
    internals(session).handleDoorConnection(new FakeConnection('candidato'))
    // Metadata que nao bate com o peer REAL da oferta tambem nao vale.
    internals(session).handleDoorConnection(
      new FakeConnection('candidato2', { memberPeerId: 'outro-qualquer' })
    )

    await vi.advanceTimersByTimeAsync(DOOR_DIALBACK_AFTER_MS * 2)
    expect(dialbacks).toEqual([])
    session.teardown()
  })

  it('o canal reverso completa a admissao com a mesma maquinaria', async () => {
    const { session, dialbacks } = await ownerSession()
    internals(session).handleDoorConnection(
      new FakeConnection('candidato', { memberPeerId: 'candidato' })
    )
    await vi.advanceTimersByTimeAsync(DOOR_DIALBACK_AFTER_MS + 100)

    const reverse = dialbacks[0]
    if (!reverse) throw new Error('o dial-back deveria ter acontecido')
    reverse.open = true
    reverse.emit('open')
    reverse.emit(
      'data',
      createEnvelope(
        'JOIN_REQUEST',
        { nickname: 'Amigo', memberPeerId: 'candidato', installId: 'i-amigo' },
        'candidato',
        0
      )
    )

    expect(reverse.sent).toEqual([
      expect.objectContaining({ type: 'JOIN_ACCEPT', from: DOOR_ID })
    ])
    expect(session.getState().members.map((member) => member.peerId)).toContain('candidato')
    session.teardown()
  })

  it('reentrada pela porta: chave certa troca o fantasma, chave errada nao (7.2)', async () => {
    const { session } = await ownerSession()
    const key = createRejoinKey()
    const hash = await hashRejoinKey(key)
    const admitOver = async (peer: string, payload: Record<string, unknown>) => {
      const connection = new FakeConnection(peer, { memberPeerId: peer })
      internals(session).handleDoorConnection(connection)
      connection.open = true
      connection.emit('open')
      connection.emit('data', createEnvelope('JOIN_REQUEST', payload as never, peer, 0))
      // O sha256 roda fora dos timers falsos: espera a resposta de verdade.
      await vi.waitFor(() => expect(connection.sent.length).toBeGreaterThan(0))
      return connection
    }
    const base = { nickname: 'Cel', installId: 'i-cel', clientKind: 'mobile' }
    await admitOver('cel-1', { ...base, memberPeerId: 'cel-1', rejoinKeyHash: hash })
    expect(session.getState().members.map((member) => member.peerId)).toContain('cel-1')

    // Chave errada: entrada comum, o fantasma fica.
    await admitOver('cel-2', {
      ...base,
      memberPeerId: 'cel-2',
      rejoin: [{ previousPeerId: 'cel-1', key: createRejoinKey() }]
    })
    expect(session.getState().members.map((member) => member.peerId)).toEqual(
      expect.arrayContaining(['cel-1', 'cel-2'])
    )

    // Chave certa: cel-1 sai, cel-3 entra.
    const ok = await admitOver('cel-3', {
      ...base,
      memberPeerId: 'cel-3',
      rejoin: [{ previousPeerId: 'cel-1', key }]
    })
    expect(ok.sent).toEqual([expect.objectContaining({ type: 'JOIN_ACCEPT' })])
    const peers = session.getState().members.map((member) => member.peerId)
    expect(peers).toContain('cel-3')
    expect(peers).not.toContain('cel-1')
    // A troca e silenciosa no dono: nenhum "saiu" e so dois "entrou" (cel-1, cel-2).
    const counts = session.debugEffectCounts()
    expect(counts['sound:left']).toBeUndefined()
    expect(counts['sound:entered']).toBe(2)
    session.teardown()
  })

  it('dono novo recusa celular depois do QUALITY_UPDATE sem campo de um PC antigo (7.4)', async () => {
    const { session } = await ownerSession()
    const admitOver = (peer: string, payload: Record<string, unknown>): FakeConnection => {
      const connection = new FakeConnection(peer, { memberPeerId: peer })
      internals(session).handleDoorConnection(connection)
      connection.open = true
      connection.emit('open')
      connection.emit('data', createEnvelope('JOIN_REQUEST', payload as never, peer, 0))
      return connection
    }
    // PC v0.5.2: JOIN_REQUEST so com os 3 campos.
    admitOver('velho', { nickname: 'Velho', memberPeerId: 'velho', installId: 'i-velho' })
    // Antes do primeiro QUALITY_UPDATE dele: desconhecido, o celular entra.
    const early = admitOver('cel-1', {
      nickname: 'Cel',
      memberPeerId: 'cel-1',
      installId: 'i-cel-1',
      clientKind: 'mobile'
    })
    expect(early.sent).toEqual([expect.objectContaining({ type: 'JOIN_ACCEPT' })])

    session.dispatch({
      kind: 'MESSAGE',
      from: 'velho',
      message: { type: 'QUALITY_UPDATE', payload: { level: 'good', rttMs: 5, inboundBitrateKbps: null } },
      now: Date.now()
    } as never)
    const late = admitOver('cel-2', {
      nickname: 'Cel 2',
      memberPeerId: 'cel-2',
      installId: 'i-cel-2',
      clientKind: 'mobile'
    })
    expect(late.sent).toEqual([
      expect.objectContaining({
        type: 'JOIN_REJECT',
        payload: { reason: 'outdated_member', nicknames: ['Velho'] }
      })
    ])
    expect(session.getState().members.map((member) => member.peerId)).not.toContain('cel-2')
    session.teardown()
  })

  it('no canal reverso a identidade tambem e cruzada com o peer real', async () => {
    const { session, dialbacks } = await ownerSession()
    internals(session).handleDoorConnection(
      new FakeConnection('candidato', { memberPeerId: 'candidato' })
    )
    await vi.advanceTimersByTimeAsync(DOOR_DIALBACK_AFTER_MS + 100)

    const reverse = dialbacks[0]
    if (!reverse) throw new Error('o dial-back deveria ter acontecido')
    reverse.open = true
    reverse.emit('open')
    // Diz ser outro peer que nao o dono REAL da conexao.
    reverse.emit(
      'data',
      createEnvelope(
        'JOIN_REQUEST',
        { nickname: 'Amigo', memberPeerId: 'vitima', installId: 'i-amigo' },
        'candidato',
        0
      )
    )

    expect(reverse.sent).toEqual([
      expect.objectContaining({ type: 'JOIN_REJECT', payload: { reason: 'invalid_payload' } })
    ])
    expect(session.getState().members.map((member) => member.peerId)).not.toContain('vitima')
    session.teardown()
  })
})

describe('session / dial-back da admissao no lado de QUEM ENTRA', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('JOIN_REQUEST do PC leva clientKind desktop e nenhum campo de reentrada (7.1)', async () => {
    const { session } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    const reverse = new FakeConnection(DOOR_ID)
    internals(session).handleIncomingMeshConnection(reverse)
    reverse.open = true
    reverse.emit('open')
    const [request] = reverse.sent as Array<{ payload: Record<string, unknown> }>
    expect(request?.payload).toEqual({
      nickname: 'Eu',
      memberPeerId: SELF,
      installId: 'i-me',
      clientKind: 'desktop'
    })
    reverse.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise
  })

  it('o canal reverso do door completa o ingresso', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)

    // O dono discou de volta: a conexao chega no member peer vinda do DOOR.
    const reverse = new FakeConnection(DOOR_ID)
    internals(session).handleIncomingMeshConnection(reverse)
    reverse.open = true
    reverse.emit('open')

    expect(reverse.sent).toEqual([expect.objectContaining({ type: 'JOIN_REQUEST', from: SELF })])
    // O canal normal, que nunca abriu, perde a corrida e cai.
    expect(doors[0]?.closed).toBe(true)

    reverse.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise

    expect(session.getState().phase).toBe('active')
    session.teardown()
  })

  it('JOIN_ACCEPT assinado por outro peer no canal reverso e ignorado (5c)', async () => {
    const { session } = makeSession()
    const promise = session.joinRoom(CODE)
    // O canal reverso ABRIU, entao a primeira tentativa vira "sem resposta" e
    // ganha a segunda chance; nela nenhum canal abre e a desistencia final e a
    // de conexao que nao completou.
    const assertion = expect(promise).rejects.toThrowError('Achei a sala, mas a conexao')
    await vi.advanceTimersByTimeAsync(1)

    const reverse = new FakeConnection(DOOR_ID)
    internals(session).handleIncomingMeshConnection(reverse)
    reverse.open = true
    reverse.emit('open')
    reverse.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), 'dono', 0))

    await vi.advanceTimersByTimeAsync(50)
    expect(session.getState().phase).toBe('idle')

    await vi.advanceTimersByTimeAsync(JOIN_RESPONSE_TIMEOUT_MS * 3)
    await assertion
    session.teardown()
  })

  it('canal normal que abre primeiro descarta o reverso', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)

    doors[0]?.emit('open')
    const reverse = new FakeConnection(DOOR_ID)
    internals(session).handleIncomingMeshConnection(reverse)
    reverse.emit('open')

    // O reverso chegou tarde: nao manda JOIN_REQUEST nenhum e sai de cena.
    expect(reverse.sent).toEqual([])
    expect(reverse.closed).toBe(true)

    doors[0]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise
    expect(session.getState().phase).toBe('active')
    session.teardown()
  })

  it('conexao de mesh comum durante o ingresso continua indo para o mesh', async () => {
    const { session } = makeSession()
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError('Achei a sala, mas a conexao')
    await vi.advanceTimersByTimeAsync(1)

    const stranger = new FakeConnection('outro-par')
    internals(session).handleIncomingMeshConnection(stranger)
    stranger.open = true
    stranger.emit('open')
    // Nao foi confundida com admissao: nenhum JOIN_REQUEST saiu por ela.
    expect(stranger.sent).toEqual([])

    await vi.advanceTimersByTimeAsync(JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS + 2_000)
    await assertion
    session.teardown()
  })
})

describe('session / heartbeat PING-PONG (matriz 5c)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** Sala ativa com o dono no mesh e o canal com ele aberto. */
  async function activeSession(): Promise<{
    session: Session
    owner: FakeConnection
  }> {
    const { session, doors, members } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    doors[0]?.emit('open')
    doors[0]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise

    const owner = members.get('dono')
    if (!owner) throw new Error('a sessao deveria ter discado para o dono')
    owner.open = true
    owner.emit('open')
    owner.sent.length = 0
    return { session, owner }
  }

  it('PING de membro do roster e respondido com PONG ecoando o mesmo seq', async () => {
    const { session, owner } = await activeSession()

    owner.emit('data', createEnvelope('PING', { seq: 77 }, 'dono', 0))

    expect(owner.sent).toEqual([
      expect.objectContaining({ type: 'PONG', from: SELF, payload: { seq: 77 } })
    ])
    session.teardown()
  })

  it('PING de quem nao esta no roster nao e respondido', async () => {
    const { session, owner } = await activeSession()

    // 1. Conexao de fora da sala, com envelope internamente coerente.
    const stranger = new FakeConnection('intruso')
    ;(
      session as unknown as { handleIncomingMeshConnection(connection: unknown): void }
    ).handleIncomingMeshConnection(stranger)
    stranger.open = true
    stranger.emit('open')
    stranger.sent.length = 0
    stranger.emit('data', createEnvelope('PING', { seq: 1 }, 'intruso', 0))
    expect(stranger.sent).toEqual([])

    // 2. PING assinado por outro peer no canal do dono: o `from` tem que bater
    // com o peerId REAL da conexao.
    owner.emit('data', createEnvelope('PING', { seq: 2 }, 'intruso', 0))
    expect(owner.sent).toEqual([])
    session.teardown()
  })

  it('PONG com seq diferente do enviado nao vira amostra de RTT', async () => {
    const { session, owner } = await activeSession()

    // Heartbeat do proprio app: primeiro PING sai sozinho depois de 2s.
    await vi.advanceTimersByTimeAsync(2_500)
    const ping = owner.sent.find(
      (payload): payload is { type: string; payload: { seq: number } } =>
        typeof payload === 'object' && payload !== null && 'type' in payload
    )
    expect(ping).toMatchObject({ type: 'PING' })

    owner.emit('data', createEnvelope('PONG', { seq: 999 }, 'dono', 0))
    expect(session.getState().quality['dono']).toBeUndefined()
    session.teardown()
  })
})

describe('session / gancho de membro que saiu (C1)', () => {
  it('avisa a midia de cada membro que saiu do roster, antes de notificar', () => {
    const { session } = makeSession()
    const base = (session as unknown as { state: Record<string, unknown> }).state
    ;(session as unknown as { state: unknown }).state = {
      ...base,
      phase: 'active',
      ownerPeerId: SELF,
      selfPeerId: SELF,
      rosterVersion: 3,
      members: [
        { peerId: SELF, installId: 'i-me', nickname: 'Eu', joinedAt: 1, isOwner: true },
        { peerId: 'outro', installId: 'i-outro', nickname: 'Outro', joinedAt: 2, isOwner: false }
      ]
    }
    const left: string[] = []
    const membersAtLeft: number[] = []
    session.setMediaHooks({
      onMemberJoined: () => {},
      onMemberLeft: (peerId: string) => {
        left.push(peerId)
        membersAtLeft.push(session.getState().members.length)
      },
      onPeerRecovered: () => {},
      onWatchingChanged: () => {},
      onSelfWatchCommitted: () => {},
      onIncomingCall: () => {},
      dropRemote: () => {},
      stopLocal: () => {},
      inboundEntries: () => [],
      outboundEntries: () => [],
      onOutboundVideoStats: () => {},
      teardown: () => {}
    })
    const notifiedWithLeft: number[] = []
    session.subscribe(() => notifiedWithLeft.push(left.length))
    const before = notifiedWithLeft.length

    session.dispatch({
      kind: 'MESSAGE',
      from: 'outro',
      message: { type: 'LEAVE', payload: {} },
      now: Date.now()
    } as never)

    expect(left).toEqual(['outro'])
    expect(membersAtLeft).toEqual([1])
    // Toda notificacao causada pelo dispatch ja ve o gancho executado.
    expect(notifiedWithLeft.slice(before).length).toBeGreaterThan(0)
    expect(notifiedWithLeft.slice(before).every((count) => count === 1)).toBe(true)
  })
})

describe('session / gancho de watching (D8, Feature 8.1)', () => {
  it('onWatchingChanged so quando o valor MUDA; onSelfWatchCommitted so no commit que muda', () => {
    const { session } = makeSession()
    const base = (session as unknown as { state: Record<string, unknown> }).state
    ;(session as unknown as { state: unknown }).state = {
      ...base,
      phase: 'active',
      ownerPeerId: SELF,
      selfPeerId: SELF,
      rosterVersion: 3,
      members: [
        { peerId: SELF, installId: 'i-me', nickname: 'Eu', joinedAt: 1, isOwner: true },
        { peerId: 'cel', installId: 'i-cel', nickname: 'Cel', joinedAt: 2, isOwner: false }
      ]
    }
    const changed: [string, string | null][] = []
    const committed: [string | null, string | null][] = []
    session.setMediaHooks({
      onMemberJoined: () => {},
      onMemberLeft: () => {},
      onPeerRecovered: () => {},
      onWatchingChanged: (peerId, txId) => changed.push([peerId, txId]),
      onSelfWatchCommitted: (previous, next) => committed.push([previous, next]),
      onIncomingCall: () => {},
      dropRemote: () => {},
      stopLocal: () => {},
      inboundEntries: () => [],
      outboundEntries: () => [],
      onOutboundVideoStats: () => {},
      teardown: () => {}
    })
    const watching = (txId: string | null): void =>
      session.dispatch({
        kind: 'MESSAGE',
        from: 'cel',
        message: { type: 'WATCHING_UPDATE', payload: { watchingTxId: txId } },
        now: Date.now()
      } as never)

    watching('tx1')
    watching('tx1')
    watching(null)
    expect(changed).toEqual([
      ['cel', 'tx1'],
      ['cel', null]
    ])

    session.watch('tx9')
    session.watch('tx9')
    session.watch(null)
    expect(committed).toEqual([
      [null, 'tx9'],
      ['tx9', null]
    ])
    // O proprio WATCHING (LOCAL_WATCHING grava watching[self]) nao vira gancho de membro.
    expect(changed).toHaveLength(2)
    session.teardown()
  })
})

describe('session / entrar ou criar que falha desmonta tudo (C4)', () => {
  it('joinRoom rejeitado chama o destroy do peer manager', async () => {
    const { session } = makeSession()
    const peerManager = (
      session as unknown as {
        peerManager: { startMemberPeer: () => Promise<string>; destroy: () => void }
      }
    ).peerManager
    peerManager.startMemberPeer = () => Promise.reject(new Error('sinalizacao fora'))
    const destroy = vi.fn()
    peerManager.destroy = destroy

    await expect(session.joinRoom(CODE)).rejects.toThrow('sinalizacao fora')
    expect(destroy).toHaveBeenCalledTimes(1)
    expect(session.getState().phase).toBe('idle')
  })

  it('createRoom com porta recusada chama o destroy do peer manager', async () => {
    const { session } = makeSession()
    const peerManager = (
      session as unknown as {
        peerManager: { openDoor: () => Promise<void>; destroy: () => void }
      }
    ).peerManager
    peerManager.openDoor = () => Promise.reject(new Error('codigo em uso'))
    const destroy = vi.fn()
    peerManager.destroy = destroy

    await expect(session.createRoom({ code: CODE, limit: 6 })).rejects.toThrow('codigo em uso')
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('codigo invalido falha antes de subir peer e sem desmontar nada', async () => {
    const { session } = makeSession()
    const peerManager = (session as unknown as { peerManager: { destroy: () => void } }).peerManager
    const destroy = vi.fn()
    peerManager.destroy = destroy

    await expect(session.joinRoom('')).rejects.toThrow('Codigo invalido')
    expect(destroy).not.toHaveBeenCalled()
  })
})

describe('session / discagem para peerId inexistente (S1)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function activeSession(): Promise<{
    session: Session
    members: Map<string, FakeConnection>
    owner: FakeConnection
  }> {
    const { session, doors, members } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    doors[0]?.emit('open')
    doors[0]?.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await promise
    const owner = members.get('dono')
    if (!owner) throw new Error('a sessao deveria ter discado para o dono')
    owner.open = true
    owner.emit('open')
    return { session, members, owner }
  }

  function peerUnavailable(session: Session, peerId: string): void {
    ;(session as unknown as { handlePeerUnavailable(message: string): void }).handlePeerUnavailable(
      `Could not connect to peer ${peerId}`
    )
  }

  function meshHas(session: Session, peerId: string): boolean {
    return (session as unknown as { mesh: { has(peerId: string): boolean } }).mesh.has(peerId)
  }

  it('fecha a DataConnection que nunca abriu quando a sinalizacao diz que o par nao existe', async () => {
    const { session, members } = await activeSession()
    expect(session.debugDial('zoi-missing-1')).toBe(true)
    const dialed = members.get('zoi-missing-1')
    expect(dialed?.closed).toBe(false)
    expect(meshHas(session, 'zoi-missing-1')).toBe(true)

    peerUnavailable(session, 'zoi-missing-1')

    expect(dialed?.closed).toBe(true)
    expect(meshHas(session, 'zoi-missing-1')).toBe(false)
    session.teardown()
  })

  it('peer-unavailable de outro peerId nao fecha a discagem em andamento', async () => {
    const { session, members } = await activeSession()
    session.debugDial('zoi-missing-2')

    peerUnavailable(session, 'zoi-missing-outro')

    expect(members.get('zoi-missing-2')?.closed).toBe(false)
    expect(meshHas(session, 'zoi-missing-2')).toBe(true)
    session.teardown()
  })

  it('link ABERTO nunca e fechado por peer-unavailable (RF-B14)', async () => {
    const { session, owner } = await activeSession()
    // Estranho com canal aberto: o canal aberto prova que o par esta vivo.
    const stranger = new FakeConnection('estranho-vivo')
    ;(
      session as unknown as { handleIncomingMeshConnection(connection: unknown): void }
    ).handleIncomingMeshConnection(stranger)
    stranger.open = true
    stranger.emit('open')

    peerUnavailable(session, 'estranho-vivo')
    // Membro do roster segue o caminho de sempre (queda), sem fechar o link aqui.
    peerUnavailable(session, 'dono')

    expect(stranger.closed).toBe(false)
    expect(owner.closed).toBe(false)
    session.teardown()
  })
})

describe('session / WATCHING_UPDATE atual ao par cujo link do mesh abriu (D20, 5.1d)', () => {
  function activeSession(selfWatchingTxId: string | null): {
    session: Session
    sent: { to: string; type: string; payload: unknown }[]
    open: (peerId: string) => void
    setWatching: (txId: string | null) => void
  } {
    const { session } = makeSession()
    const base = (session as unknown as { state: Record<string, unknown> }).state
    const write = (watching: string | null): void => {
      ;(session as unknown as { state: unknown }).state = {
        ...(session as unknown as { state: Record<string, unknown> }).state,
        selfWatchingTxId: watching
      }
    }
    ;(session as unknown as { state: unknown }).state = {
      ...base,
      phase: 'active',
      ownerPeerId: 'dono',
      selfPeerId: SELF,
      rosterVersion: 3,
      members: [
        { peerId: 'dono', installId: 'i-dono', nickname: 'Dono', joinedAt: 1, isOwner: true },
        { peerId: SELF, installId: 'i-me', nickname: 'Eu', joinedAt: 2, isOwner: false },
        { peerId: 'outro', installId: 'i-outro', nickname: 'Outro', joinedAt: 3, isOwner: false }
      ]
    }
    write(selfWatchingTxId)
    const mesh = (session as unknown as {
      mesh: {
        send(to: string, message: { type: string; payload: unknown }): void
        broadcast(message: unknown): void
        callbacks: { onOpen(peerId: string): void }
      }
    }).mesh
    const sent: { to: string; type: string; payload: unknown }[] = []
    vi.spyOn(mesh, 'send').mockImplementation((to, message) => {
      sent.push({ to, type: message.type, payload: message.payload })
    })
    vi.spyOn(mesh, 'broadcast').mockImplementation((message) => {
      sent.push({ to: '*', type: (message as { type: string }).type, payload: null })
    })
    return { session, sent, open: (peerId) => mesh.callbacks.onOpen(peerId), setWatching: write }
  }

  const watchingSent = (sent: { type: string }[]): unknown[] =>
    sent.filter((message) => message.type === 'WATCHING_UPDATE')

  it('com selfWatchingTxId: exatamente 1 WATCHING_UPDATE com o valor ATUAL, so para o par', () => {
    const { sent, open } = activeSession('tx-a')
    open('outro')
    expect(watchingSent(sent)).toEqual([
      { to: 'outro', type: 'WATCHING_UPDATE', payload: { watchingTxId: 'tx-a' } }
    ])
  })

  it('valor mudou enquanto o par estava sem entrada: sai o novo, nunca o velho', () => {
    const { sent, open, setWatching } = activeSession('tx-velho')
    setWatching('tx-novo')
    open('outro')
    expect(watchingSent(sent)).toEqual([
      { to: 'outro', type: 'WATCHING_UPDATE', payload: { watchingTxId: 'tx-novo' } }
    ])
  })

  it('selfWatchingTxId null: 0 WATCHING_UPDATE', () => {
    const { sent, open } = activeSession(null)
    open('outro')
    expect(watchingSent(sent)).toEqual([])
  })

  it('par fora do roster: 0 WATCHING_UPDATE', () => {
    const { sent, open } = activeSession('tx-a')
    open('estranho')
    expect(watchingSent(sent)).toEqual([])
  })
})

// --- mobile-viewer Feature 7.4: regra de versao no celular -------------------

describe('session / celular admitido por dono antigo sai com LEAVE entregue (7.4 caso 2)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function leaves(connection: FakeConnection | undefined): number {
    return (connection?.sent ?? []).filter(
      (envelope) => (envelope as { type?: string }).type === 'LEAVE'
    ).length
  }

  async function admittedByOldOwner() {
    const harness = makeSession()
    harness.session.setIdentity('Eu', 'i-me', 'mobile')
    const teardown = vi.spyOn(harness.session, 'teardown')
    const toasts: string[] = []
    harness.session.onToast((toast) => toasts.push(toast.text))
    const promise = harness.session.joinRoom(CODE)
    const outcome = promise.then(
      () => 'resolved',
      (error: Error) => error.name
    )
    await vi.advanceTimersByTimeAsync(1)
    // Feature 9.1: o celular calcula o sha256 da chave nova antes do JOIN_REQUEST.
    await vi.waitFor(() => expect(harness.doors.length).toBeGreaterThan(0))
    const door = harness.doors[0]
    if (!door) throw new Error('o door deveria ter sido discado')
    door.open = true
    door.emit('open')
    // Dono v0.5.2: o `admit` antigo copia so os 5 campos; sem clientKind no proprio.
    door.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await vi.advanceTimersByTimeAsync(1)
    return { ...harness, teardown, outcome, toasts }
  }

  it('ROOM_JOINED sem rota room; LEAVE so apos o link abrir; teardown so apos o drain', async () => {
    const { session, members, teardown, outcome, toasts } = await admittedByOldOwner()
    const owner = members.get('dono')
    if (!owner) throw new Error('o mesh deveria discar o dono')
    expect(session.getState().phase).toBe('active')

    // Link com o dono ainda fechado: nada de LEAVE.
    await vi.advanceTimersByTimeAsync(500)
    expect(leaves(owner)).toBe(0)

    // Link abre com o canal ainda ocupado: LEAVE escrito, teardown espera.
    ;(owner as unknown as { bufferSize: number }).bufferSize = 3
    owner.open = true
    owner.emit('open')
    // O dono antigo ainda fala com o celular: som/toast disso fica suprimido.
    owner.emit(
      'data',
      createEnvelope(
        'TX_START',
        {
          txId: 'tx-dono',
          presetId: 'p1080_30',
          hasAudio: false,
          sourceKind: 'screen',
          sourceLabel: 'Tela',
          startedAt: 1
        },
        'dono',
        0
      )
    )
    await vi.advanceTimersByTimeAsync(100)
    expect(leaves(owner)).toBe(1)
    expect(teardown).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(400)
    expect(teardown).not.toHaveBeenCalled()

    // Canal esvaziou: drain resolve, folga, teardown e erro proprio.
    ;(owner as unknown as { bufferSize: number }).bufferSize = 0
    await vi.advanceTimersByTimeAsync(300)
    expect(teardown).toHaveBeenCalledTimes(1)
    expect(await outcome).toBe('OutdatedRoomError')
    expect(session.getState().phase).toBe('idle')
    // Nenhum som/toast da sala no celular durante a aparicao breve.
    expect(toasts).toEqual([])
    expect(
      Object.keys(session.debugEffectCounts()).filter(
        (key) => key.startsWith('sound:') || key.startsWith('toast:')
      )
    ).toEqual([])
  })

  it('link que nunca abre: LEAVE mesmo assim no prazo de 3 s e saida com o erro', async () => {
    const { members, teardown, outcome } = await admittedByOldOwner()
    await vi.advanceTimersByTimeAsync(2_900)
    expect(teardown).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(await outcome).toBe('OutdatedRoomError')
    expect(teardown).toHaveBeenCalledTimes(1)
    // O LEAVE foi enfileirado no par (sem canal aberto nao sai no fio).
    expect(leaves(members.get('dono'))).toBe(0)
  })

  it('PC admitido sem clientKind (dono antigo) segue entrando como hoje', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    // Feature 9.1: o celular calcula o sha256 da chave nova antes do JOIN_REQUEST.
    await vi.waitFor(() => expect(doors.length).toBeGreaterThan(0))
    const door = doors[0]
    if (!door) throw new Error('o door deveria ter sido discado')
    door.open = true
    door.emit('open')
    door.emit('data', createEnvelope('JOIN_ACCEPT', acceptPayload(), DOOR_ID, 0))
    await expect(promise).resolves.toBeUndefined()
    expect(session.getState().phase).toBe('active')
    session.teardown()
  })

  it('celular admitido por dono NOVO (proprio clientKind no roster) entra normalmente', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    // Feature 9.1: o celular calcula o sha256 da chave nova antes do JOIN_REQUEST.
    await vi.waitFor(() => expect(doors.length).toBeGreaterThan(0))
    const door = doors[0]
    if (!door) throw new Error('o door deveria ter sido discado')
    door.open = true
    door.emit('open')
    const accept = acceptPayload()
    accept.members = accept.members.map((member) =>
      member.peerId === SELF ? { ...member, clientKind: 'mobile' } : member
    )
    door.emit('data', createEnvelope('JOIN_ACCEPT', accept, DOOR_ID, 0))
    await expect(promise).resolves.toBeUndefined()
    session.teardown()
  })

  it('JOIN_REJECT outdated_member vira a mensagem com os apelidos (7.4 caso 1)', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    const promise = session.joinRoom(CODE)
    const assertion = expect(promise).rejects.toThrowError(
      'Alguem nesta sala esta com o Zoi antigo no PC (Leo, Bia). Peca para atualizar o app do PC.'
    )
    await vi.advanceTimersByTimeAsync(1)
    // Feature 9.1: o celular calcula o sha256 da chave nova antes do JOIN_REQUEST.
    await vi.waitFor(() => expect(doors.length).toBeGreaterThan(0))
    const door = doors[0]
    if (!door) throw new Error('o door deveria ter sido discado')
    door.open = true
    door.emit('open')
    door.emit(
      'data',
      createEnvelope('JOIN_REJECT', { reason: 'outdated_member', nicknames: ['Leo', 'Bia'] }, DOOR_ID, 0)
    )
    await assertion
  })
})

describe('session / regra positiva de membro desatualizado no dono (7.4 caso 1)', () => {
  const base = {
    ...createInitialState('dono', 'i-dono'),
    phase: 'active' as const,
    ownerPeerId: 'dono',
    members: [
      { peerId: 'dono', installId: 'i-dono', nickname: 'Dono', joinedAt: 1, isOwner: true },
      { peerId: 'velho', installId: 'i-v', nickname: 'Velho', joinedAt: 2, isOwner: false },
      { peerId: 'novo', installId: 'i-n', nickname: 'Novo', joinedAt: 3, isOwner: false },
      { peerId: 'mudo', installId: 'i-m', nickname: 'Mudo', joinedAt: 4, isOwner: false },
      {
        peerId: 'campo',
        installId: 'i-c',
        nickname: 'Campo',
        joinedAt: 5,
        isOwner: false,
        clientKind: 'desktop'
      }
    ]
  }

  it('so conta QUALITY_UPDATE recebido SEM o campo; desconhecido nunca recusa', () => {
    expect(
      outdatedMemberNicknames({
        ...base,
        // velho: QUALITY_UPDATE sem campo; novo: com 'desktop' (roster sem
        // campo, admitido por dono antigo); mudo: nunca mandou; campo: roster.
        clientKinds: { velho: null, novo: 'desktop', campo: null, dono: null }
      })
    ).toEqual(['Velho'])
    expect(outdatedMemberNicknames({ ...base, clientKinds: {} })).toEqual([])
  })
})

// --- mobile-viewer Feature 9.1: contexto de reentrada nasce na Session -------

describe('session / contexto de reentrada do celular (9.1)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  type JoinRequestSeen = {
    memberPeerId: string
    rejoinKeyHash?: string
    rejoin?: { previousPeerId: string; key: string }[]
  }

  function requestsOf(doors: FakeConnection[]): JoinRequestSeen[] {
    return doors.flatMap((door) =>
      door.sent
        .filter((envelope) => (envelope as { type?: string }).type === 'JOIN_REQUEST')
        .map((envelope) => (envelope as { payload: JoinRequestSeen }).payload)
    )
  }

  /** Abre a proxima porta discada e devolve a conexao (ja com o JOIN_REQUEST enviado). */
  async function openNextDoor(doors: FakeConnection[], index: number): Promise<FakeConnection> {
    await vi.waitFor(() => expect(doors.length).toBeGreaterThan(index))
    const door = doors[index] as FakeConnection
    door.open = true
    door.emit('open')
    return door
  }

  /** Dono NOVO: a propria entrada volta com `clientKind` (senao e a saida da 7.4). */
  function mobileAccept(): JoinAcceptPayload {
    const accept = acceptPayload()
    accept.members = accept.members.map((member) =>
      member.peerId === SELF ? { ...member, clientKind: 'mobile' } : member
    )
    return accept
  }

  function setMemberPeerId(session: Session, peerId: string): void {
    ;(session as unknown as { peerManager: { memberPeerId: string } }).peerManager.memberPeerId =
      peerId
  }

  it('entrada MANUAL do celular: hash no pedido e contexto com a chave que bate', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    const contexts: unknown[] = []
    session.onJoinContext((context) => contexts.push(context))
    const promise = session.joinRoom(CODE)
    const door = await openNextDoor(doors, 0)
    door.emit('data', createEnvelope('JOIN_ACCEPT', mobileAccept(), DOOR_ID, 0))
    await promise

    const [request] = requestsOf(doors)
    const context = session.getJoinContext()
    expect(context).toMatchObject({ code: CODE, previousPeerId: SELF })
    expect(contexts).toEqual([context])
    expect(request?.rejoinKeyHash).toBe(await hashRejoinKey(context?.key ?? ''))
    expect(request?.rejoin).toBeUndefined()
    session.teardown()
  })

  it('PC: sem chave, sem contexto (fluxo de hoje)', async () => {
    const { session, doors } = makeSession()
    const promise = session.joinRoom(CODE)
    await vi.advanceTimersByTimeAsync(1)
    const door = doors[0] as FakeConnection
    door.open = true
    door.emit('open')
    door.emit('data', createEnvelope('JOIN_ACCEPT', mobileAccept(), DOOR_ID, 0))
    await promise
    expect(requestsOf(doors)[0]).not.toHaveProperty('rejoinKeyHash')
    expect(session.getJoinContext()).toBeNull()
    session.teardown()
  })

  it('JOIN_ACCEPT perdido + nova tentativa em sala cheia: candidato encadeado substitui', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    setMemberPeerId(session, 'cel-1')
    const first = session.joinRoom(CODE).catch((error: Error) => error.name)
    // O dono admitiu, mas a resposta nunca chega: o canal cai depois de aberto.
    ;(await openNextDoor(doors, 0)).emit('close')
    ;(await openNextDoor(doors, 1)).emit('close')
    expect(await first).toBe('JoinTimeoutError')
    const firstRequest = requestsOf(doors)[0] as JoinRequestSeen

    setMemberPeerId(session, 'cel-2')
    const second = session.joinRoom(CODE)
    const door = await openNextDoor(doors, 2)
    const secondRequest = requestsOf(doors)[2] as JoinRequestSeen
    expect(secondRequest.rejoin?.[0]?.previousPeerId).toBe('cel-1')
    expect(await hashRejoinKey(secondRequest.rejoin?.[0]?.key ?? '')).toBe(
      firstRequest.rejoinKeyHash
    )

    // Dono 8/8 com o fantasma `cel-1` admitido na tentativa perdida.
    const { admit } = await import('@renderer/core/admission')
    const members = [
      { peerId: 'dono', installId: 'i-dono', nickname: 'Dono', joinedAt: 1, isOwner: true },
      ...Array.from({ length: 6 }, (_, index) => ({
        peerId: `pc${index}`,
        installId: `i-pc${index}`,
        nickname: `Pc${index}`,
        joinedAt: 2 + index,
        isOwner: false
      })),
      {
        peerId: 'cel-1',
        installId: 'i-me',
        nickname: 'Eu',
        joinedAt: 9,
        isOwner: false,
        clientKind: 'mobile',
        rejoinKeyHash: firstRequest.rejoinKeyHash
      }
    ]
    const decision = admit(createEnvelope('JOIN_REQUEST', secondRequest as never, 'cel-2', 0), {
      roomMeta: { code: CODE, limit: 8, createdAt: 0 },
      rosterVersion: 9,
      ownerPeerId: 'dono',
      members,
      banList: [],
      now: 10,
      rejoinHashesOfRequest: await Promise.all(
        (secondRequest.rejoin ?? []).map(async (proof) => ({
          previousPeerId: proof.previousPeerId,
          hash: await hashRejoinKey(proof.key)
        }))
      )
    })
    expect('accept' in decision && decision.replacedPeerId).toBe('cel-1')
    door.emit('data', createEnvelope('JOIN_ACCEPT', mobileAccept(), DOOR_ID, 0))
    await second
    session.teardown()
  })

  it('chave de OUTRA sala nunca e enviada', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    // Tentativa na outra sala que falha DEPOIS de enviar: candidatos ficam la.
    const other = session
      .rejoinRoom({ code: 'outra-sala', previousPeerId: 'x', key: 'k'.repeat(43) })
      .catch((error: Error) => error.name)
    expect(requestsOf(doors).length).toBe(0)
    ;(await openNextDoor(doors, 0)).emit('close')
    ;(await openNextDoor(doors, 1)).emit('close')
    expect(await other).toBe('JoinTimeoutError')
    expect(requestsOf(doors)[0]?.rejoin?.[0]?.previousPeerId).toBe('x')

    const promise = session.joinRoom(CODE)
    const door = await openNextDoor(doors, 2)
    expect(requestsOf([door])[0]?.rejoin).toBeUndefined()
    door.emit('data', createEnvelope('JOIN_ACCEPT', mobileAccept(), DOOR_ID, 0))
    await promise
    session.teardown()
  })

  it('rejoinRoom manda o contexto salvo como candidato; clearRejoinState esquece', async () => {
    const { session, doors } = makeSession()
    session.setIdentity('Eu', 'i-me', 'mobile')
    const saved = { code: CODE, previousPeerId: 'cel-old', key: createRejoinKey() }
    const promise = session.rejoinRoom(saved)
    const door = await openNextDoor(doors, 0)
    expect(requestsOf(doors)[0]?.rejoin).toEqual([{ previousPeerId: 'cel-old', key: saved.key }])
    door.emit('data', createEnvelope('JOIN_ACCEPT', mobileAccept(), DOOR_ID, 0))
    await promise
    expect(session.getJoinContext()?.previousPeerId).toBe(SELF)
    session.clearRejoinState(CODE)
    expect(session.getJoinContext()).toBeNull()
    session.teardown()
  })
})

describe('session / isTransportHealthy (9.1, W4 + W-d + rev 6)', () => {
  const RESUMED_AT = 50_000

  function healthSession(options: {
    owner: string
    others: string[]
    pongs: Record<string, number>
    registered?: boolean
  }): Session {
    const { session } = makeSession()
    const base = (session as unknown as { state: Record<string, unknown> }).state
    ;(session as unknown as { state: unknown }).state = {
      ...base,
      phase: 'active',
      selfPeerId: SELF,
      ownerPeerId: options.owner,
      members: [SELF, ...options.others].map((peerId, index) => ({
        peerId,
        installId: `i-${peerId}`,
        nickname: peerId,
        joinedAt: index + 1,
        isOwner: peerId === options.owner
      }))
    }
    const internals = session as unknown as {
      peerManager: Record<string, unknown>
      reconnection: { lastPongAt: (peerId: string) => number | null }
    }
    internals.peerManager['isMemberRegistered'] = () => options.registered ?? true
    internals.reconnection.lastPongAt = (peerId) => options.pongs[peerId] ?? null
    return session
  }

  it('PC caido com o dono respondendo: saudavel (nao reentra)', () => {
    const session = healthSession({
      owner: 'dono',
      others: ['dono', 'pc1', 'pc2'],
      pongs: { dono: RESUMED_AT + 500, pc1: RESUMED_AT - 4_000 }
    })
    expect(
      session.isTransportHealthy(RESUMED_AT, { selfIsOwner: false, roster: ['dono', 'pc1', 'pc2'] })
    ).toBe(true)
  })

  it('link morto ainda `up` sem PONG apos o resume: nao saudavel (reentra)', () => {
    const session = healthSession({
      owner: 'dono',
      others: ['dono', 'pc1'],
      // Carencia do refresh: lastPongAt = resumedAt, nunca maior.
      pongs: { dono: RESUMED_AT, pc1: RESUMED_AT }
    })
    expect(session.isTransportHealthy(RESUMED_AT, null)).toBe(false)
  })

  it('dono em eleicao com a maioria respondendo: saudavel', () => {
    const session = healthSession({
      owner: 'dono',
      others: ['dono', 'pc1', 'pc2'],
      pongs: { pc1: RESUMED_AT + 10, pc2: RESUMED_AT + 20 }
    })
    expect(session.isTransportHealthy(RESUMED_AT, null)).toBe(true)
  })

  it('member peer desregistrado: nao saudavel', () => {
    const session = healthSession({
      owner: SELF,
      others: ['pc1'],
      pongs: { pc1: RESUMED_AT + 10 },
      registered: false
    })
    expect(session.isTransportHealthy(RESUMED_AT, null)).toBe(false)
  })

  it('[rodando] rede cortada na pausa e celular eleito dono de roster so dele: nao saudavel', () => {
    const session = healthSession({ owner: SELF, others: [], pongs: {} })
    // Mesmo quem ja era dono: roster que encolheu so para ele na pausa nao vale.
    expect(session.isTransportHealthy(RESUMED_AT, { selfIsOwner: true, roster: ['pc1'] })).toBe(
      false
    )
    expect(
      session.isTransportHealthy(RESUMED_AT, { selfIsOwner: false, roster: ['dono', 'pc1'] })
    ).toBe(false)
  })

  it('posse recebida em segundo plano com os outros respondendo: saudavel', () => {
    const session = healthSession({
      owner: SELF,
      others: ['pc1', 'pc2'],
      pongs: { pc1: RESUMED_AT + 100, pc2: RESUMED_AT + 300 }
    })
    expect(
      session.isTransportHealthy(RESUMED_AT, { selfIsOwner: false, roster: ['dono', 'pc1', 'pc2'] })
    ).toBe(true)
  })

  it('posse recebida em segundo plano SEM PONG novo: nao saudavel; dono desde antes: atalho', () => {
    const session = healthSession({ owner: SELF, others: ['pc1', 'pc2'], pongs: {} })
    expect(
      session.isTransportHealthy(RESUMED_AT, { selfIsOwner: false, roster: ['pc1', 'pc2'] })
    ).toBe(false)
    expect(
      session.isTransportHealthy(RESUMED_AT, { selfIsOwner: true, roster: ['pc1', 'pc2'] })
    ).toBe(true)
  })
})
