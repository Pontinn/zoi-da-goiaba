// Mesh de DataConnections confiaveis (um LINK LOGICO por par). Responsavel por:
// fila de envio ate `open`, corrida de dial simultaneo, validacao de envelope
// contra o peerId REAL da conexao (matriz 5c) e fechamento limpo quando o roster
// remove alguem.
//
// Corrida de dial: quando os dois lados discam ao mesmo tempo nascem DUAS
// conexoes fisicas para o mesmo par. Sem TURN (RF-42) uma das duas direcoes pode
// simplesmente nunca fechar o ICE, entao descartar a "perdedora" na hora do
// attach (regra antiga) fazia o app insistir justamente na direcao quebrada. A
// regra agora e "primeira que ABRIR vence": as duas ficam vivas ate uma abrir.
import type { DataConnection } from 'peerjs'
import {
  MESH_CLOSE_FLUSH_GRACE_MS,
  MESH_DRAIN_POLL_MS,
  MESH_RACE_GRACE_MS,
  MESH_RACE_RESEND_MAX,
  MESH_RACE_TRACE_MAX
} from '@shared/config'
import {
  createEnvelope,
  validateEnvelope,
  type EnvelopeRejectReason,
  type ProtocolMessage
} from '@shared/protocol'
import { observePeerJsIce, shortPeerId } from './ice-diagnostics'

export interface MeshCallbacks {
  /** Mensagem valida recebida de um par (autorizacao fica com o reducer). */
  onMessage(from: string, message: ProtocolMessage): void
  /** O link logico do par abriu (uma vez por par, nao por conexao fisica). */
  onOpen(peerId: string): void
  /** O link logico do par caiu (queda ou fechamento explicito). */
  onClose(peerId: string): void
  /** Envelope descartado pela regra geral da secao 5.A. */
  onInvalid(from: string, reason: EnvelopeRejectReason): void
}

export type MeshDirection = 'outgoing' | 'incoming'

/** Tipos de transporte/efemeros: nunca guardados para reenvio na corrida (D20). */
const EPHEMERAL_TYPES: ReadonlySet<string> = new Set(['PING', 'PONG', 'CURSOR_MOVE', 'CURSOR_END'])

/** Contadores da corrida de direcao (D20), expostos em `__zoiDebug.meshStats`. */
export interface MeshStats {
  raceSwitches: number
  resentOnSwitch: number
  duplicatesDropped: number
  raceLogOverflow: number
  pendingRaceLog: number
}

/** Um evento da trilha curta da corrida (D20), so para diagnostico. */
export interface MeshRaceEvent {
  at: number
  peer: string
  kind: 'attach' | 'open' | 'promote' | 'discard' | 'down' | 'write' | 'recv'
  direction: MeshDirection
  detail: string
}

/** Uma conexao fisica candidata a virar o link do par. */
interface MeshLink {
  connection: DataConnection
  direction: MeshDirection
  open: boolean
  /** Descarte do diagnostico de ICE desta conexao. */
  disposeIce: () => void
}

/** O link LOGICO do par: uma ou duas conexoes fisicas disputando. */
interface MeshEntry {
  links: MeshLink[]
  /** Conexao em uso; null enquanto nenhuma abriu. */
  active: MeshLink | null
  queue: unknown[]
  /** Ja avisamos o resto do app que este par abriu? */
  announced: boolean
  /** Fim da janela de corrida (fecha as perdedoras). */
  raceTimer: ReturnType<typeof setTimeout> | null
  /**
   * D20: mensagens de estado escritas enquanto o par tinha 2+ links. Se o link
   * ativo trocar, sao reenviadas no novo (o perdedor fecha sem flush).
   */
  raceLog: unknown[]
  raceLogOverflowed: boolean
  /** D20: ultimo `seq` aceito deste par (dedup do reenvio); null = nenhum. */
  lastSeqIn: number | null
}

export class Mesh {
  private readonly entries = new Map<string, MeshEntry>()
  /** Fechamentos locais agendados depois do `flush` (C2), por conexao. */
  private readonly hardCloseTimers = new Map<DataConnection, ReturnType<typeof setTimeout>>()
  private selfPeerId = ''
  /** D20: sequencia de saida; nunca reinicia (nem no `closeAll`). */
  private nextSeq = 1
  private readonly counters: MeshStats = {
    raceSwitches: 0,
    resentOnSwitch: 0,
    duplicatesDropped: 0,
    raceLogOverflow: 0,
    pendingRaceLog: 0
  }
  /** Anel com os ultimos eventos da corrida (teto `MESH_RACE_TRACE_MAX`). */
  private readonly trace: MeshRaceEvent[] = []

  constructor(private readonly callbacks: MeshCallbacks) {}

  setSelfPeerId(peerId: string): void {
    this.selfPeerId = peerId
  }

  get connectedPeerIds(): string[] {
    return [...this.entries.entries()]
      .filter(([, entry]) => entry.active !== null)
      .map(([peerId]) => peerId)
  }

  /** Todos os pares com entrada no mesh (abertos ou ainda negociando). */
  get knownPeerIds(): string[] {
    return [...this.entries.keys()]
  }

  isOpen(peerId: string): boolean {
    const entry = this.entries.get(peerId)
    return entry !== undefined && entry.active !== null
  }

  has(peerId: string): boolean {
    return this.entries.has(peerId)
  }

  /** Copia dos contadores da corrida de direcao (D20). */
  stats(): MeshStats {
    let pendingRaceLog = 0
    for (const entry of this.entries.values()) pendingRaceLog += entry.raceLog.length
    return { ...this.counters, pendingRaceLog }
  }

  /** Copia da trilha curta da corrida de direcao (D20). */
  raceTrace(): MeshRaceEvent[] {
    return this.trace.map((event) => ({ ...event }))
  }

  private record(
    peerId: string,
    kind: MeshRaceEvent['kind'],
    direction: MeshDirection,
    detail: string
  ): void {
    this.trace.push({ at: Date.now(), peer: shortPeerId(peerId), kind, direction, detail })
    if (this.trace.length > MESH_RACE_TRACE_MAX) this.trace.shift()
  }

  /** So registra escrita/leitura durante a corrida (2+ links) ou fora do ativo. */
  private inRace(entry: MeshEntry, link: MeshLink): boolean {
    return entry.links.length > 1 || link !== entry.active
  }

  private typeOf(envelope: unknown): string {
    if (typeof envelope !== 'object' || envelope === null) return '?'
    const type = (envelope as Record<string, unknown>)['type']
    return typeof type === 'string' ? type : '?'
  }

  /**
   * Desempate quando as DUAS conexoes de um par abrem dentro da janela de
   * corrida: fica a iniciada pelo peer de id lexicograficamente MENOR. Os dois
   * lados calculam o mesmo resultado, entao convergem sem negociar.
   */
  private preferredDirection(peerId: string): MeshDirection {
    return this.selfPeerId < peerId ? 'outgoing' : 'incoming'
  }

  /** Registra uma DataConnection (de entrada ou de saida) como candidata do par. */
  attach(connection: DataConnection, direction: MeshDirection): void {
    const peerId = connection.peer
    let entry = this.entries.get(peerId)

    if (!entry) {
      entry = {
        links: [],
        active: null,
        queue: [],
        announced: false,
        raceTimer: null,
        raceLog: [],
        raceLogOverflowed: false,
        lastSeqIn: null
      }
      this.entries.set(peerId, entry)
    }

    // Re-attach da MESMA conexao (re-dial que devolveu o objeto existente).
    if (entry.links.some((link) => link.connection === connection)) return

    // Ja existe link ABERTO: a corrida acabou e quem chega agora e descartado.
    if (entry.active !== null) {
      connection.close()
      return
    }

    const link: MeshLink = {
      connection,
      direction,
      open: false,
      disposeIce: observePeerJsIce(
        connection,
        `mesh-${direction === 'outgoing' ? 'out' : 'in'}:${shortPeerId(peerId)}`
      )
    }
    entry.links.push(link)
    this.record(peerId, 'attach', direction, `links=${entry.links.length}`)

    connection.on('open', () => this.handleLinkOpen(peerId, link))

    connection.on('data', (raw: unknown) => {
      const result = validateEnvelope(raw, peerId)
      if (!result.ok) {
        this.callbacks.onInvalid(peerId, result.reason)
        return
      }
      const current = this.entries.get(peerId)
      if (current && result.seq !== null) {
        // D20: copia do link perdedor e reenvio no novo podem chegar os dois.
        if (current.lastSeqIn !== null && result.seq <= current.lastSeqIn) {
          this.counters.duplicatesDropped += 1
          this.record(peerId, 'recv', link.direction, `dup ${result.message.type}`)
          return
        }
        current.lastSeqIn = result.seq
      }
      if (current && this.inRace(current, link)) {
        this.record(peerId, 'recv', link.direction, result.message.type)
      }
      this.callbacks.onMessage(result.from, result.message)
    })

    connection.on('close', () => this.handleLinkDown(peerId, link))

    connection.on('error', (error) => {
      console.warn(`[mesh] erro na conexao com ${peerId}:`, error)
    })
  }

  /** Uma das conexoes candidatas abriu. */
  private handleLinkOpen(peerId: string, link: MeshLink): void {
    const entry = this.entries.get(peerId)
    // Entrada ja descartada (close/redial): a conexao nao serve mais a ninguem.
    if (!entry || !entry.links.includes(link)) {
      link.disposeIce()
      link.connection.close()
      return
    }
    this.record(
      peerId,
      'open',
      link.direction,
      `active=${entry.active?.direction ?? 'none'} preferred=${this.preferredDirection(peerId)}`
    )
    link.open = true

    if (entry.active === null) {
      this.promote(peerId, entry, link)
      // A perdedora fica viva por mais um instante: se ela tambem abrir, o
      // desempate lexicografico faz os DOIS lados escolherem a mesma conexao.
      this.scheduleRaceEnd(peerId, entry)
      return
    }

    // As duas abriram dentro da janela: decide quem fica, igual nos dois lados.
    const preferred = this.preferredDirection(peerId)
    if (entry.active.direction !== preferred && link.direction === preferred) {
      const loser = entry.active
      this.counters.raceSwitches += 1
      this.promote(peerId, entry, link)
      this.discard(entry, loser)
      return
    }
    this.discard(entry, link)
  }

  /** Torna `link` o canal ativo do par e escoa a fila acumulada. */
  private promote(peerId: string, entry: MeshEntry, link: MeshLink): void {
    // D20: o que foi escrito no link anterior durante a corrida sai de novo,
    // ANTES da fila (ordem de criacao); o receptor deduplica por `seq`.
    const resend = entry.raceLog.splice(0)
    entry.active = link
    const flushed = entry.queue.splice(0)
    this.record(
      peerId,
      'promote',
      link.direction,
      [...resend, ...flushed].map((envelope) => this.typeOf(envelope)).join(',')
    )
    for (const envelope of resend) this.writeActive(entry, link, envelope)
    this.counters.resentOnSwitch += resend.length
    for (const envelope of flushed) this.writeActive(entry, link, envelope)
    if (entry.announced) return
    entry.announced = true
    this.callbacks.onOpen(peerId)
  }

  /**
   * Fim da janela de corrida: a vencedora esta aberta, entao as candidatas que
   * nao abriram podem cair sem risco de derrubar o par dos dois lados.
   */
  private scheduleRaceEnd(peerId: string, entry: MeshEntry): void {
    if (entry.raceTimer !== null || entry.links.length < 2) return
    entry.raceTimer = setTimeout(() => {
      entry.raceTimer = null
      if (this.entries.get(peerId) !== entry || entry.active === null) return
      for (const link of [...entry.links]) {
        if (link !== entry.active) this.discard(entry, link)
      }
      this.settle(entry)
    }, MESH_RACE_GRACE_MS)
  }

  /** Fecha uma conexao PERDEDORA sem mexer no estado do par. */
  private discard(entry: MeshEntry, link: MeshLink): void {
    if (link === entry.active) return
    this.record(link.connection.peer, 'discard', link.direction, `open=${link.open}`)
    entry.links = entry.links.filter((current) => current !== link)
    link.disposeIce()
    link.connection.close()
    this.settle(entry)
  }

  /** D20: sobrou so o link ativo, a corrida acabou e nada mais precisa de reenvio. */
  private settle(entry: MeshEntry): void {
    if (entry.links.length === 1 && entry.active === entry.links[0]) {
      entry.raceLog = []
      entry.raceLogOverflowed = false
    }
  }

  /** Uma das conexoes candidatas caiu. */
  private handleLinkDown(peerId: string, link: MeshLink): void {
    const entry = this.entries.get(peerId)
    if (!entry || !entry.links.includes(link)) return
    this.record(peerId, 'down', link.direction, `active=${entry.active === link}`)
    link.open = false
    link.disposeIce()
    entry.links = entry.links.filter((current) => current !== link)

    let logicalDown = false
    if (entry.active === link) {
      entry.active = null
      // Se a outra candidata ja estava aberta, ela assume sem avisar ninguem: o
      // link LOGICO do par nunca chegou a cair.
      const survivor = entry.links.find((current) => current.open)
      if (survivor) {
        this.promote(peerId, entry, survivor)
        this.settle(entry)
        return
      }
      // Caiu o canal em uso e nao ha substituto pronto: o par CAIU, mesmo que
      // ainda exista candidata negociando.
      entry.announced = false
      logicalDown = true
    } else if (entry.active !== null) {
      // Perdedora caindo nao derruba o par (semantica do guard antigo).
      this.settle(entry)
      return
    }

    if (entry.links.length === 0) {
      this.dropEntry(peerId, entry)
      this.callbacks.onClose(peerId)
      return
    }
    // Sobrou candidata tentando abrir: a entrada (e a fila) continua de pe.
    if (logicalDown) this.callbacks.onClose(peerId)
  }

  /** Remove a entrada e solta timers e diagnosticos dela. */
  private dropEntry(peerId: string, entry: MeshEntry): void {
    if (this.entries.get(peerId) === entry) this.entries.delete(peerId)
    if (entry.raceTimer !== null) {
      clearTimeout(entry.raceTimer)
      entry.raceTimer = null
    }
    entry.active = null
    entry.raceLog = []
    entry.queue = []
    for (const link of entry.links.splice(0)) link.disposeIce()
  }

  private write(link: MeshLink, envelope: unknown): void {
    try {
      link.connection.send(envelope)
    } catch (error) {
      // Canal caiu entre o check e o envio: a janela de reconexao cuida do resto.
      console.warn(`[mesh] envio falhou para ${link.connection.peer}:`, error)
    }
  }

  /**
   * Escreve no link ativo; durante a corrida (2+ links) guarda as mensagens de
   * estado no `raceLog` para reenvio se o ativo trocar (D20).
   */
  private writeActive(entry: MeshEntry, link: MeshLink, envelope: unknown): void {
    const type = this.typeOf(envelope)
    if (this.inRace(entry, link)) this.record(link.connection.peer, 'write', link.direction, type)
    this.write(link, envelope)
    if (entry.links.length < 2 || EPHEMERAL_TYPES.has(type)) return
    if (entry.raceLog.length < MESH_RACE_RESEND_MAX) {
      entry.raceLog.push(envelope)
      return
    }
    this.counters.raceLogOverflow += 1
    if (!entry.raceLogOverflowed) {
      console.warn('[mesh] corrida com mensagens demais; excedente nao sera reenviado')
      entry.raceLogOverflowed = true
    }
  }

  private deliver(entry: MeshEntry, envelope: unknown): void {
    const active = entry.active
    if (!active || !active.connection.open) {
      entry.queue.push(envelope)
      return
    }
    this.writeActive(entry, active, envelope)
  }

  /** Envelope de saida com a proxima sequencia do mesh (D20). */
  private envelopeOf(message: ProtocolMessage): unknown {
    return createEnvelope(
      message.type,
      message.payload as never,
      this.selfPeerId,
      Date.now(),
      this.nextSeq++
    )
  }

  /**
   * Feature 7.4 caso 2: resolve quando o link ATIVO com o par nao tem mais nada
   * pendente (fila interna do PeerJS `bufferSize` E `dataChannel.bufferedAmount`
   * zerados) ou no prazo `maxMs`. Sem link ativo resolve na hora. Nunca rejeita.
   * `bufferedAmount` 0 = entregue ao SCTP, nao recebido: quem chama soma folga.
   */
  drain(peerId: string, maxMs: number): Promise<void> {
    const deadline = Date.now() + maxMs
    return new Promise((resolve) => {
      const check = (): void => {
        // `bufferSize` existe nas conexoes serializadas do PeerJS (o getter
        // fica na subclasse BufferedConnection, fora do tipo base).
        const connection = this.entries.get(peerId)?.active?.connection as
          | (DataConnection & { bufferSize?: number })
          | undefined
        const pending =
          connection !== undefined &&
          ((connection.bufferSize ?? 0) > 0 ||
            (connection.dataChannel?.bufferedAmount ?? 0) > 0)
        if (!pending || Date.now() >= deadline) {
          resolve()
          return
        }
        setTimeout(check, MESH_DRAIN_POLL_MS)
      }
      check()
    })
  }

  /** Envia para um par especifico; enfileira se o canal ainda nao abriu. */
  send(peerId: string, message: ProtocolMessage): void {
    const entry = this.entries.get(peerId)
    if (!entry) return
    this.deliver(entry, this.envelopeOf(message))
  }

  /** Serializa o envelope UMA vez e envia para todos os pares conhecidos. */
  broadcast(message: ProtocolMessage, exceptPeerId?: string): void {
    const envelope = this.envelopeOf(message)
    for (const [peerId, entry] of this.entries) {
      if (peerId === exceptPeerId) continue
      this.deliver(entry, envelope)
    }
  }

  /**
   * Envia para um SUBCONJUNTO de pares, serializando o envelope UMA vez. Espelho
   * de `broadcast`, so que a lista de destinatarios e explicita: e o que permite
   * um fan-out por transmissao sem pagar o custo da sala inteira (RNF-01).
   * peerId desconhecido na lista e simplesmente ignorado.
   */
  sendMany(peerIds: readonly string[], message: ProtocolMessage): void {
    if (peerIds.length === 0) return
    const envelope = this.envelopeOf(message)
    for (const peerId of peerIds) {
      const entry = this.entries.get(peerId)
      if (!entry) continue
      this.deliver(entry, envelope)
    }
  }

  /**
   * Fecha o link com um par. `flush: true` garante que a ultima mensagem
   * enfileirada (tipicamente o MOD_REMOVE que precede o fechamento) chegue ao
   * outro lado antes do canal cair.
   */
  close(peerId: string): void {
    const entry = this.entries.get(peerId)
    if (!entry) return
    const links = [...entry.links]
    this.dropEntry(peerId, entry)
    for (const link of links) {
      // `flush` so faz sentido em canal ABERTO: num canal que nunca abriu (re-dial
      // de par caido) o peerjs tenta enviar assim mesmo e loga erro.
      if (link.connection.open) {
        link.connection.close({ flush: true })
        // C2: o `flush` do PeerJS so AVISA o outro lado e nao fecha aqui; se ele
        // caiu sem responder, o link ficaria vivo. Fecha localmente na folga.
        this.scheduleHardClose(link.connection)
      } else link.connection.close()
    }
  }

  /**
   * Saida da sala: TODO link fecha localmente na hora (C2). O aviso com `flush`
   * vai antes so nos abertos, como cortesia; o LEAVE ja saiu antes do teardown.
   */
  closeAll(): void {
    for (const [peerId, entry] of [...this.entries]) {
      const links = [...entry.links]
      this.dropEntry(peerId, entry)
      for (const link of links) {
        if (link.connection.open) link.connection.close({ flush: true })
        link.connection.close()
      }
    }
    this.entries.clear()
    for (const [connection, timer] of [...this.hardCloseTimers]) {
      clearTimeout(timer)
      this.hardCloseTimers.delete(connection)
      connection.close()
    }
  }

  private scheduleHardClose(connection: DataConnection): void {
    if (this.hardCloseTimers.has(connection)) return
    const timer = setTimeout(() => {
      this.hardCloseTimers.delete(connection)
      connection.close()
    }, MESH_CLOSE_FLUSH_GRACE_MS)
    this.hardCloseTimers.set(connection, timer)
  }
}
