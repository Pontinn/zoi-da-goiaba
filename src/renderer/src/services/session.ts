// Orquestrador da sessao: unico ponto que liga o reducer puro (core) as camadas
// de transporte (peer-manager, mesh, reconnection, stats) e executa os EFEITOS
// declarativos que o reducer emite.
import type { DataConnection, MediaConnection } from 'peerjs'
import type { VideoCodecId } from '@shared/codecs'
import {
  ADMISSION_IDLE_TIMEOUT_MS,
  CLIENT_KIND_DESKTOP,
  LEAVE_DRAIN_SLACK_MS,
  MESH_DRAIN_POLL_MS,
  OUTDATED_LEAVE_DRAIN_MAX_MS,
  OUTDATED_LEAVE_LINK_DEADLINE_MS,
  CLIENT_KIND_MOBILE,
  CODEC_LOG_EVERY_N_SAMPLES,
  DOOR_DIALBACK_AFTER_MS,
  JOIN_PEER_UNAVAILABLE_RETRY_INTERVAL_MS,
  JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS,
  JOIN_RESPONSE_TIMEOUT_MS,
  JOIN_TIMEOUT_RETRIES,
  OWNER_REBROADCAST_COUNT,
  OWNER_REBROADCAST_INTERVAL_MS,
  ROOM_DEFAULT_LIMIT,
  ROOM_MAX_LIMIT,
  ROOM_MIN_LIMIT
} from '@shared/config'
import {
  createEnvelope,
  isJoinRequestPayload,
  validateEnvelope,
  type JoinAcceptPayload,
  type JoinRejectReason,
  type JoinRequestPayload,
  type PresetId,
  type RejoinProof,
  type ProtocolMessage,
  type RoomMeta,
  type SourceKind,
  type TxStopReason
} from '@shared/protocol'
import { admit } from '../core/admission'
import { toPeerId, validateRoomCode } from '../core/room-code'
import {
  buildRosterUpdate,
  createInitialState,
  isOwner,
  nicknameOf,
  reduce,
  type Effect,
  type RoomEvent,
  type RoomState,
  type ToastTone
} from '../core/room-state'
import { describeCodecProbe, getLocalDecodeCodecs } from './codec-capabilities'
import { describeConnectionState, observePeerJsIce, shortPeerId } from './ice-diagnostics'
import { Mesh, type MeshRaceEvent, type MeshStats } from './mesh'
import {
  PeerManager,
  DoorRegistrationCancelledError,
  RoomCodeUnavailableError,
  SignalingError,
  type CallMetadata,
  type DoorHealth
} from './peer-manager'
import { IS_MOBILE } from '../platform'
import { ReconnectionManager } from './reconnection'
import { createRejoinKey, hashRejoinKey } from './rejoin-key'
import {
  StatsMonitor,
  type InboundEntry,
  type InboundVideoStats,
  type OutboundEntry,
  type OutboundVideoStats
} from './stats-monitor'
import { playSound } from './sound-player'

export class JoinRejectedError extends Error {
  readonly reason: JoinRejectReason
  /** So com `outdated_member`: apelidos dos PCs desatualizados. */
  readonly nicknames: readonly string[]

  constructor(reason: JoinRejectReason, nicknames: readonly string[] = []) {
    super(joinRejectMessage(reason, nicknames))
    this.name = 'JoinRejectedError'
    this.reason = reason
    this.nicknames = nicknames
  }
}

/**
 * Feature 7.4 caso 2: o celular foi admitido por um DONO de versao antiga e ja
 * saiu da sala (LEAVE entregue). Nao derruba a sessao no catch do `joinRoom`:
 * a saida ja passou pelo caminho voluntario com espera.
 */
export class OutdatedRoomError extends Error {
  constructor() {
    super('O dono da sala esta com o Zoi antigo no PC. Peca para atualizar o app do PC.')
    this.name = 'OutdatedRoomError'
  }
}

function joinRejectMessage(reason: JoinRejectReason, nicknames: readonly string[]): string {
  if (reason === 'outdated_member' && nicknames.length > 0) {
    return `Alguem nesta sala esta com o Zoi antigo no PC (${nicknames.join(', ')}). Peca para atualizar o app do PC.`
  }
  return JOIN_REJECT_MESSAGES[reason]
}

export class RoomNotFoundError extends Error {
  constructor(message = 'Sala nao encontrada.') {
    super(message)
    this.name = 'RoomNotFoundError'
  }
}

/**
 * O id da sala EXISTE na sinalizacao (o servidor nao respondeu `peer-unavailable`),
 * mas o canal de ingresso nunca abriu: fica entre as duas maquinas (NAT/firewall,
 * sem TURN por decisao do RF-42) ou o dono nao respondeu a tempo. Herda de
 * `RoomNotFoundError` para nao mudar o tratamento de quem so quer saber que a
 * entrada falhou; o que muda e a MENSAGEM, que antes acusava a sala de nao
 * existir e mandava o usuario para o caminho errado de diagnostico.
 */
export class RoomUnreachableError extends RoomNotFoundError {
  constructor() {
    super('Achei a sala, mas a conexao nao completou. Pode ser a rede de um dos dois.')
    this.name = 'RoomUnreachableError'
  }
}

export class JoinTimeoutError extends Error {
  constructor() {
    super('Sem resposta da sala.')
    this.name = 'JoinTimeoutError'
  }
}

export const JOIN_REJECT_MESSAGES: Record<JoinRejectReason, string> = {
  room_full: 'Sala cheia.',
  banned: 'Voce esta banido desta sala.',
  version_mismatch: 'Atualize o app para entrar nesta sala.',
  invalid_payload: 'Nao foi possivel entrar na sala.',
  outdated_member: 'Alguem nesta sala esta com o Zoi antigo no PC. Peca para atualizar o app do PC.'
}

/**
 * Feature 9.1: contexto da ultima entrada ACEITA do celular. O controlador de
 * ciclo de vida so escuta e grava em `zoi:rejoin`; quem gera e a `Session`.
 */
export interface JoinContext {
  code: string
  previousPeerId: string
  key: string
}

/** Feature 9.1: estado de reentrada POR SALA (sobrevive ao `teardown`). */
interface RejoinState {
  /** Provas a mandar no proximo JOIN_REQUEST (mais recente primeiro, ate 2). */
  candidates: RejoinProof[]
  /** Ultimo par (memberPeerId, chave) ENVIADO num JOIN_REQUEST desta sala. */
  pendingSentKey: RejoinProof | null
}

/** Feature 9.1: retrato do celular no `pause`, para julgar a saude no `resume`. */
export interface PauseSnapshot {
  selfIsOwner: boolean
  /** Outros membros do roster no `pause`. */
  roster: string[]
}

export interface Toast {
  id: number
  tone: ToastTone
  text: string
}

/**
 * Saude do TRANSPORTE, fora do RoomState de proposito: o reducer e puro e nao
 * conhece websocket. A UI usa isto para nao mostrar uma sala "saudavel" enquanto
 * a porta esta fechada (ninguem consegue entrar).
 */
export interface SessionHealth {
  /** Sinalizacao do member peer (mesh e novos dials). */
  signaling: 'up' | 'reconnecting'
  /** Registro do door peer; so o dono tem porta. */
  door: DoorHealth
}

type HealthListener = (health: SessionHealth) => void

/** Ganchos que o pipeline de midia (Sprint 5) registra na sessao. */
export interface MediaHooks {
  /** Um membro novo entrou: re-`call` se houver transmissao local ativa. */
  onMemberJoined(peerId: string): void
  /** Um membro saiu do roster: soltar chamadas e estado por par (C1). */
  onMemberLeft(peerId: string): void
  /** Um par voltou de reconexao: re-`call` se houver transmissao local ativa. */
  onPeerRecovered(peerId: string): void
  /**
   * D8: o `watching` de um OUTRO membro mudou de valor (WATCHING_UPDATE). So
   * dispara quando o valor MUDA; reenvio com o mesmo valor nao rechama nada.
   */
  onWatchingChanged(peerId: string, txId: string | null): void
  /** D8: o PROPRIO `selfWatchingTxId` mudou por um commit de `watch`. */
  onSelfWatchCommitted(previous: string | null, next: string | null): void
  /** Chamada de midia recebida no member peer. */
  onIncomingCall(call: MediaConnection): void
  /** A transmissao saiu do estado (TX_STOP ou remocao do transmissor). */
  dropRemote(txId: string): void
  /** Encerra a transmissao local (saida da sala, troca de fonte). */
  stopLocal(reason: TxStopReason): void
  /** Conexoes de ENTRADA, etiquetadas por txId, para o monitor de qualidade. */
  inboundEntries(): InboundEntry[]
  /** Conexoes de SAIDA da transmissao local, etiquetadas por par (RF-11/RF-21). */
  outboundEntries(): OutboundEntry[]
  /** Amostra de saida do MESMO tick de 3s do monitor de qualidade. */
  onOutboundVideoStats(stats: ReadonlyMap<string, OutboundVideoStats>): void
  /** Libera tudo ao destruir a sessao. */
  teardown(): void
}

/**
 * Ganchos de CURSOR. Mesmo molde de `MediaHooks`: a sessao nao conhece o
 * hub de posicoes; quem se registra e ele (a dependencia e sempre ao contrario).
 */
export interface CursorHooks {
  /** CURSOR_MOVE ou CURSOR_END recebido pelo mesh. Nunca passa pelo reducer. */
  onCursorMessage(from: string, message: ProtocolMessage): void
  /** Chamado no `teardown`. Preserva a porta do hub. */
  reset(): void
}

export interface CreateRoomOptions {
  code: string
  limit: number
}

type StateListener = (state: RoomState) => void
type ToastListener = (toast: Toast) => void

/** Um canal de admissao em disputa do lado de quem ENTRA. */
interface JoinChannel {
  connection: DataConnection
  disposeIce: () => void
  dead: boolean
}

/**
 * Ingresso em andamento. Serve para reconhecer o dial-back: uma DataConnection
 * que chega do doorId desta tentativa e canal de admissao, nao de mesh.
 */
interface PendingJoin {
  doorId: string
  adopt(connection: DataConnection): void
}

/**
 * Retomada do sistema depois de suspensao (powerMonitor no main). Ao dormir, o
 * websocket morre sem que o evento chegue ao renderer: acordar precisa disparar
 * uma verificacao imediata. Fora do Electron (testes) vira no-op, e a verificacao
 * periodica continua cobrindo o caso.
 */
function onSystemResume(listener: () => void): (() => void) | null {
  if (typeof window === 'undefined') return null
  const api = (window as { zoi?: { system?: { onResume?(cb: () => void): () => void } } }).zoi
  return api?.system?.onResume?.(listener) ?? null
}

/** Teto de chaves do contador de efeitos de diagnostico (D20). */
const EFFECT_COUNT_KEYS_MAX = 200

const noopCursorHooks: CursorHooks = {
  onCursorMessage: () => {},
  reset: () => {}
}

const noopMediaHooks: MediaHooks = {
  onMemberJoined: () => {},
  onMemberLeft: () => {},
  onPeerRecovered: () => {},
  onWatchingChanged: () => {},
  onSelfWatchCommitted: () => {},
  onIncomingCall: (call) => call.close(),
  dropRemote: () => {},
  stopLocal: () => {},
  inboundEntries: () => [],
  outboundEntries: () => [],
  onOutboundVideoStats: () => {},
  teardown: () => {}
}

/** Provas de reentrada de um JOIN_REQUEST bruto (ate 2); invalido -> []. */
function rejoinProofsOf(raw: unknown): RejoinProof[] {
  if (typeof raw !== 'object' || raw === null) return []
  const payload = (raw as { payload?: unknown }).payload
  if (!isJoinRequestPayload(payload) || !payload.rejoin) return []
  return payload.rejoin.slice(0, 2)
}

/** sha256 de cada prova, na ordem; falha no hash -> `hash: null`. */
async function hashRejoinProofs(
  proofs: readonly RejoinProof[]
): Promise<Array<{ previousPeerId: string; hash: string | null }>> {
  return Promise.all(
    proofs.map(async ({ previousPeerId, key }) => {
      try {
        return { previousPeerId, hash: await hashRejoinKey(key) }
      } catch {
        return { previousPeerId, hash: null }
      }
    })
  )
}

/**
 * Feature 7.4 caso 1: membros que o DONO sabe, por evidencia POSITIVA, estarem
 * com versao antiga: nao e o proprio dono, sem `clientKind` no roster E com
 * QUALITY_UPDATE recebido sem o campo. Sem QUALITY_UPDATE = desconhecido.
 */
export function outdatedMemberNicknames(state: RoomState): string[] {
  return state.members
    .filter(
      (member) =>
        member.peerId !== state.selfPeerId &&
        member.clientKind === undefined &&
        state.clientKinds[member.peerId] === null
    )
    .map((member) => member.nickname)
}

export class Session {
  private state: RoomState = createInitialState()
  private nickname = ''
  private installId = ''
  /** 'desktop' | 'mobile' anunciado no JOIN_REQUEST e no proprio roster. */
  private clientKind: string = CLIENT_KIND_DESKTOP
  /**
   * Celular: hash da chave de reentrada DESTA sessao e provas das sessoes
   * anteriores (mais recente primeiro). Preenchidos pela reentrada (Feature
   * 9.1); vazios no PC.
   */
  private rejoinKeyHash: string | null = null
  private rejoinCandidates: RejoinProof[] = []
  /** Feature 9.1: chave da tentativa de entrada em curso (so celular). */
  private attemptKey: { code: string; key: string } | null = null
  private readonly rejoinStates = new Map<string, RejoinState>()
  private lastJoinContext: JoinContext | null = null
  private readonly joinContextListeners = new Set<(context: JoinContext) => void>()
  private mediaHooks: MediaHooks = noopMediaHooks
  private cursorHooks: CursorHooks = noopCursorHooks

  private readonly stateListeners = new Set<StateListener>()
  private readonly toastListeners = new Set<ToastListener>()
  private readonly healthListeners = new Set<HealthListener>()
  private readonly memberErrorListeners = new Set<(type: string, message: string) => void>()
  private readonly inboundVideoStatsListeners = new Set<
    (stats: ReadonlyMap<string, InboundVideoStats>) => void
  >()
  private readonly rttByPeer = new Map<string, number>()
  /** Diagnostico (`__zoiDebug.messageCount`): mensagens recebidas por tipo. */
  private readonly receivedByType = new Map<string, number>()
  /** Diagnostico: mensagens recebidas por `tipo|remetente`. */
  private readonly receivedByTypeAndPeer = new Map<string, number>()
  /** txId -> cadencia do log de codec RECEBIDO (RF-11/RF-21). */
  private readonly inboundCodecLog = new Map<string, { samples: number; signature: string }>()

  private health: SessionHealth = { signaling: 'up', door: 'closed' }
  /** Ja avisamos que a porta esta fechada? Evita repetir o toast a cada ciclo. */
  private doorWarned = false
  /** Descarte do listener de retomada de suspensao (powerMonitor). */
  private offResume: (() => void) | null = null

  private toastSeq = 0
  /** Ingresso em andamento (rota o dial-back do dono para a admissao). */
  private pendingJoin: PendingJoin | null = null
  /**
   * Feature 7.4 caso 2: saida da sala de dono antigo em curso. Suprime sons e
   * toasts do proprio celular ate o teardown.
   */
  private outdatedExit = false
  /** Espera do LEAVE sair pelo link aberto antes do teardown (7.4 caso 2). */
  private leaveDrain: Promise<void> | null = null
  /** Prazos de dial-back armados, um por canal de admissao recebido. */
  private readonly doorDialbackTimers = new Set<ReturnType<typeof setTimeout>>()
  /** Candidatos com dial-back em curso: no maximo um por vez para cada um. */
  private readonly doorDialbacks = new Set<string>()
  /** Registro do door em andamento (evita dois takeovers concorrentes). */
  private doorRegistration: Promise<void> | null = null
  private rebroadcastTimer: ReturnType<typeof setInterval> | null = null
  private quarantineTimer: ReturnType<typeof setInterval> | null = null

  private readonly peerManager: PeerManager
  private readonly mesh: Mesh
  /** Diagnostico (D20): contagem de efeitos de som/toast por chave. */
  private readonly effectCounts = new Map<string, number>()
  private readonly reconnection: ReconnectionManager
  private readonly statsMonitor: StatsMonitor

  constructor() {
    this.peerManager = new PeerManager({
      onMeshConnection: (connection) => this.handleIncomingMeshConnection(connection),
      onDoorConnection: (connection) => this.handleDoorConnection(connection),
      onCall: (call) => this.mediaHooks.onIncomingCall(call),
      onSignalingChange: (connected) => this.handleSignalingChange(connected),
      onDoorHealth: (health) => this.handleDoorHealth(health),
      onMemberError: (type, message) => {
        for (const listener of this.memberErrorListeners) listener(type, message)
        if (type === 'peer-unavailable') {
          this.handlePeerUnavailable(message)
          return
        }
        console.warn('[session] erro do member peer:', type, message)
      }
    })

    this.mesh = new Mesh({
      onMessage: (from, message) => this.handleMeshMessage(from, message),
      onOpen: (peerId) => {
        this.reconnection.markOpen(peerId)
        this.dispatch({ kind: 'PEER_LINK_UP', peerId, now: Date.now() })
        this.resendOwnWatching(peerId)
        this.mediaHooks.onPeerRecovered(peerId)
      },
      onClose: (peerId) => this.reconnection.markClosed(peerId),
      onInvalid: (from, reason) => {
        console.warn(`[mesh] envelope descartado de ${from}: ${reason}`)
      }
    })

    this.reconnection = new ReconnectionManager({
      sendPing: (peerId, seq) => this.mesh.send(peerId, { type: 'PING', payload: { seq } }),
      redial: (peerId) => this.redial(peerId),
      onReconnecting: (peerId) =>
        this.dispatch({ kind: 'PEER_LINK_RECONNECTING', peerId, now: Date.now() }),
      onReconnectTimeout: (peerId) =>
        this.dispatch({ kind: 'PEER_LINK_RECONNECT_TIMEOUT', peerId, now: Date.now() }),
      onConnectFailed: (peerId) =>
        this.dispatch({ kind: 'PEER_LINK_FAILED', peerId, now: Date.now() }),
      onRtt: (peerId, rttMs) => this.rttByPeer.set(peerId, rttMs)
    })

    this.statsMonitor = new StatsMonitor({
      inboundEntries: () => this.mediaHooks.inboundEntries(),
      outboundEntries: () => this.mediaHooks.outboundEntries(),
      averageRttMs: () => this.averageRtt(),
      onInboundVideoStats: (stats) => this.notifyInboundVideoStats(stats),
      onOutboundVideoStats: (stats) => this.mediaHooks.onOutboundVideoStats(stats),
      onReport: (report) => {
        if (this.state.phase !== 'active') return
        this.dispatch({
          kind: 'LOCAL_QUALITY',
          level: report.level,
          rttMs: report.rttMs,
          inboundBitrateKbps: report.inboundBitrateKbps,
          // Carona do anuncio de codec (RF-05): TODO membro ja manda este
          // broadcast a cada 3s, inclusive quem nunca transmite.
          decodes: getLocalDecodeCodecs(),
          // Feature 7.4: sinal de versao por membro, no mesmo tick.
          clientKind: this.clientKind,
          now: Date.now()
        })
      }
    })
  }

  // --- API publica ---------------------------------------------------------

  getState(): RoomState {
    return this.state
  }

  get selfPeerId(): string {
    return this.peerManager.memberPeerId
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener)
    listener(this.state)
    return () => this.stateListeners.delete(listener)
  }

  onToast(listener: ToastListener): () => void {
    this.toastListeners.add(listener)
    return () => this.toastListeners.delete(listener)
  }

  getHealth(): SessionHealth {
    return this.health
  }

  /** Assina a saude do transporte; chama o listener na hora com o valor atual. */
  onHealth(listener: HealthListener): () => void {
    this.healthListeners.add(listener)
    listener(this.health)
    return () => this.healthListeners.delete(listener)
  }

  /**
   * Assina os contadores de quadro por transmissao, publicados pelo mesmo tick de
   * 3s do monitor de qualidade. Leitura passiva: nada aqui muda comportamento de
   * conexao.
   */
  onInboundVideoStats(
    listener: (stats: ReadonlyMap<string, InboundVideoStats>) => void
  ): () => void {
    this.inboundVideoStatsListeners.add(listener)
    return () => this.inboundVideoStatsListeners.delete(listener)
  }

  /**
   * Verifica AGORA se a sinalizacao (member peer e porta) continua registrada.
   * Chamada ao voltar de suspensao e pelo gancho de diagnostico.
   */
  checkSignalingHealth(): void {
    this.peerManager.checkSignalingHealth()
  }

  /** Diagnostico: derruba o websocket como o servidor faria (ver `__zoiDebug`). */
  debugDropSignaling(target: 'door' | 'member' | 'both' = 'both'): void {
    this.peerManager.debugDropSignaling(target)
  }

  /**
   * Diagnostico (E2E 13.4, AC-A07): mensagens do mesh recebidas por tipo,
   * opcionalmente so as de `from`. Leitura pura.
   */
  debugMessageCount(type: string, from?: string): number {
    if (from !== undefined) return this.receivedByTypeAndPeer.get(`${type}|${from}`) ?? 0
    return this.receivedByType.get(type) ?? 0
  }

  /** Diagnostico: disca pelo caminho do mesh para `peerId` (ver `__zoiDebug`). */
  debugDial(peerId: string): boolean {
    if (this.state.phase !== 'active') return false
    this.dial(peerId)
    return true
  }

  /** Diagnostico: roster, transmissoes e links do mesh (ver `__zoiDebug`). */
  debugRoomSummary(): {
    phase: string
    selfPeerId: string
    members: { peerId: string; nickname: string; meshOpen: boolean }[]
    transmissions: { txId: string; peerId: string; status: string }[]
  } {
    return {
      phase: this.state.phase,
      selfPeerId: this.state.selfPeerId,
      members: this.state.members.map((member) => ({
        peerId: member.peerId,
        nickname: member.nickname,
        meshOpen: this.mesh.isOpen(member.peerId)
      })),
      transmissions: Object.values(this.state.transmissions).map((transmission) => ({
        txId: transmission.txId,
        peerId: transmission.peerId,
        status: transmission.status
      }))
    }
  }

  /** Diagnostico: contadores da corrida de direcao do mesh (D20). */
  debugMeshStats(): MeshStats {
    return this.mesh.stats()
  }

  /** Diagnostico: trilha curta da corrida de direcao do mesh (D20). */
  debugMeshTrace(): MeshRaceEvent[] {
    return this.mesh.raceTrace()
  }

  /** Diagnostico: quantas vezes cada som/toast foi disparado (D20, RF-B22). */
  debugEffectCounts(): Record<string, number> {
    return Object.fromEntries(this.effectCounts)
  }

  private countEffect(key: string): void {
    const current = this.effectCounts.get(key)
    if (current !== undefined) this.effectCounts.set(key, current + 1)
    else if (this.effectCounts.size < EFFECT_COUNT_KEYS_MAX) this.effectCounts.set(key, 1)
  }

  setMediaHooks(hooks: MediaHooks): void {
    this.mediaHooks = hooks
  }

  setCursorHooks(hooks: CursorHooks): void {
    this.cursorHooks = hooks
  }

  setIdentity(
    nickname: string,
    installId: string,
    clientKind: string = IS_MOBILE ? CLIENT_KIND_MOBILE : CLIENT_KIND_DESKTOP
  ): void {
    this.nickname = nickname
    this.installId = installId
    this.clientKind = clientKind
  }

  /** Sobe o member peer (id aleatorio) e devolve o peerId aberto. */
  async start(): Promise<string> {
    const peerId = await this.peerManager.startMemberPeer()
    this.mesh.setSelfPeerId(peerId)
    return peerId
  }

  /** RF-01/RF-02/RF-04: cria a sala registrando o door peer com o codigo. */
  async createRoom(options: CreateRoomOptions): Promise<void> {
    const validation = validateRoomCode(options.code)
    if (!validation.ok) throw new Error(`Codigo invalido: ${validation.error}`)
    const limit = Math.min(ROOM_MAX_LIMIT, Math.max(ROOM_MIN_LIMIT, Math.round(options.limit)))

    // C4: entrar/criar que falha nao deixa member peer (WebSocket) nem porta
    // ociosos na Home; cada nova tentativa sobe um peer novo.
    try {
      const selfPeerId = await this.start()
      // Falha aqui com unavailable-id significa "codigo ja em uso" (RF-04).
      await this.peerManager.openDoor(validation.code, 'create')

      const roomMeta: RoomMeta = {
        code: validation.code,
        limit: Number.isFinite(limit) ? limit : ROOM_DEFAULT_LIMIT,
        createdAt: Date.now()
      }
      this.dispatch({
        kind: 'ROOM_CREATED',
        roomMeta,
        selfPeerId,
        selfInstallId: this.installId,
        nickname: this.nickname,
        clientKind: this.clientKind,
        now: Date.now()
      })
      this.startBackgroundTimers()
    } catch (error) {
      this.teardown()
      throw error
    }
  }

  /** RF-06: entra pelo codigo via canal efemero com o door peer do dono. */
  async joinRoom(rawCode: string): Promise<void> {
    const validation = validateRoomCode(rawCode)
    if (!validation.ok) throw new Error(`Codigo invalido: ${validation.error}`)
    const code = validation.code

    // C4: entrar/criar que falha nao deixa member peer (WebSocket) nem porta
    // ociosos na Home; cada nova tentativa sobe um peer novo.
    try {
      const selfPeerId = await this.start()
      if (this.clientKind === CLIENT_KIND_MOBILE) await this.prepareRejoinAttempt(code)
      const deadline = Date.now() + JOIN_PEER_UNAVAILABLE_RETRY_WINDOW_MS
      let timeoutRetries = JOIN_TIMEOUT_RETRIES

      let accept: JoinAcceptPayload | null = null
      for (;;) {
        try {
          accept = await this.requestJoin(code)
          break
        } catch (error) {
          // Janela de indisponibilidade do id durante transferencia de posse (R5).
          if (error instanceof RoomNotFoundError && Date.now() < deadline) {
            await new Promise((resolve) =>
              setTimeout(resolve, JOIN_PEER_UNAVAILABLE_RETRY_INTERVAL_MS)
            )
            continue
          }
          // O door respondeu mas a admissao nao concluiu (dono ocupado ou canal
          // perdido no meio): uma segunda tentativa antes de desistir.
          if (error instanceof JoinTimeoutError && timeoutRetries > 0) {
            timeoutRetries -= 1
            continue
          }
          throw error
        }
      }

      // Feature 7.4 caso 2: o `admit` novo SEMPRE copia o `clientKind` do
      // candidato; a PROPRIA entrada sem ele prova que quem admitiu e um dono
      // antigo. Ausencia em OUTROS membros nao e sinal (PC novo admitido por
      // dono antigo tambem fica sem o campo).
      const selfEntry = accept.members.find((member) => member.peerId === selfPeerId)
      const ownerIsOutdated =
        this.clientKind === CLIENT_KIND_MOBILE &&
        selfEntry !== undefined &&
        selfEntry.clientKind === undefined
      if (ownerIsOutdated) this.outdatedExit = true

      this.dispatch({
        kind: 'ROOM_JOINED',
        accept,
        selfPeerId,
        selfInstallId: this.installId,
        now: Date.now()
      })

      if (ownerIsOutdated) {
        await this.leaveOutdatedRoom(accept.ownerPeerId)
        throw new OutdatedRoomError()
      }
      this.commitJoinContext(code, selfPeerId)
      this.startBackgroundTimers()

      // O mesh com cada membro ja foi aberto pelo `dispatch` acima (todo mundo do
      // snapshot entra como "novo"). Discar de novo aqui abriria uma SEGUNDA
      // DataConnection por par e derrubaria a primeira no meio da negociacao,
      // atrasando o link em centenas de ms. Aqui so falta se apresentar: o `send`
      // enfileira ate o canal abrir.
      for (const member of accept.members) {
        if (member.peerId === selfPeerId) continue
        this.mesh.send(member.peerId, {
          type: 'HELLO',
          payload: { nickname: this.nickname, joinedAt: Date.now() }
        })
      }
    } catch (error) {
      this.chainFailedAttempt(code)
      // A recusa por versao ja saiu pelo caminho voluntario com espera.
      if (!(error instanceof OutdatedRoomError)) this.teardown()
      throw error
    }
  }

  // --- reentrada do celular (Feature 9.1) ----------------------------------

  /** Chave NOVA por tentativa; candidatos lidos SO da entrada deste codigo. */
  private async prepareRejoinAttempt(code: string): Promise<void> {
    const key = createRejoinKey()
    this.rejoinKeyHash = await hashRejoinKey(key)
    this.rejoinCandidates = [...(this.rejoinStates.get(code)?.candidates ?? [])]
    this.attemptKey = { code, key }
  }

  /** JOIN_ACCEPT: nasce o contexto de reentrada e os candidatos zeram. */
  private commitJoinContext(code: string, selfPeerId: string): void {
    const attempt = this.attemptKey
    this.attemptKey = null
    this.rejoinCandidates = []
    if (!attempt || attempt.code !== code) return
    this.rejoinStates.delete(code)
    const context: JoinContext = { code, previousPeerId: selfPeerId, key: attempt.key }
    this.lastJoinContext = context
    for (const listener of this.joinContextListeners) listener(context)
  }

  /**
   * W3(c): a tentativa pode ter sido ADMITIDA com o JOIN_ACCEPT perdido. O par
   * ENVIADO entra na frente dos candidatos (corte em 2) para a proxima.
   */
  private chainFailedAttempt(code: string): void {
    const attempt = this.attemptKey
    this.attemptKey = null
    this.rejoinCandidates = []
    if (!attempt || attempt.code !== code) return
    const entry = this.rejoinStates.get(code)
    const sent = entry?.pendingSentKey
    if (!entry || !sent) return
    entry.candidates = [
      sent,
      ...entry.candidates.filter((proof) => proof.previousPeerId !== sent.previousPeerId)
    ].slice(0, 2)
    entry.pendingSentKey = null
  }

  /** Entrada automatica do celular: `joinRoom` com o contexto salvo como candidato. */
  async rejoinRoom(context: JoinContext): Promise<void> {
    const validation = validateRoomCode(context.code)
    if (!validation.ok) throw new Error(`Codigo invalido: ${validation.error}`)
    const code = validation.code
    const entry = this.rejoinStates.get(code) ?? { candidates: [], pendingSentKey: null }
    if (!entry.candidates.some((proof) => proof.previousPeerId === context.previousPeerId)) {
      entry.candidates = [
        ...entry.candidates,
        { previousPeerId: context.previousPeerId, key: context.key }
      ].slice(0, 2)
    }
    this.rejoinStates.set(code, entry)
    await this.joinRoom(code)
  }

  /** Saida explicita, kick/ban, sala encerrada ou TTL vencido: esquece a sala. */
  clearRejoinState(rawCode: string): void {
    const validation = validateRoomCode(rawCode)
    const code = validation.ok ? validation.code : rawCode
    this.rejoinStates.delete(code)
    if (this.lastJoinContext?.code === code) this.lastJoinContext = null
  }

  getJoinContext(): JoinContext | null {
    return this.lastJoinContext
  }

  onJoinContext(listener: (context: JoinContext) => void): () => void {
    this.joinContextListeners.add(listener)
    return () => this.joinContextListeners.delete(listener)
  }

  /** Repassa a carencia pos-resume aos links `up` (W2). */
  refreshAfterResume(resumedAt: number): void {
    this.reconnection.refreshAfterResume(resumedAt)
  }

  /**
   * W4 + W-d: o transporte DESTE celular esta saudavel, por evidencia RECENTE
   * (PONG depois de `resumedAt`), nao pelo status bruto `up`. Atalho do dono so
   * se ja era dono no `pause`; posse ganha em segundo plano exige PONG da
   * maioria; roster que encolheu so para o celular durante a pausa nao vale.
   */
  isTransportHealthy(resumedAt: number, pause: PauseSnapshot | null = null): boolean {
    const state = this.state
    if (state.phase !== 'active' || !this.peerManager.isMemberRegistered()) return false
    const others = this.otherMemberPeerIds()
    if (pause !== null && pause.roster.length > 0 && others.length === 0) return false
    const isOwner = state.ownerPeerId === state.selfPeerId
    if (isOwner && (pause === null || pause.selfIsOwner)) return true
    const fresh = (peerId: string): boolean =>
      (this.reconnection.lastPongAt(peerId) ?? 0) > resumedAt
    if (!isOwner && state.ownerPeerId !== null && fresh(state.ownerPeerId)) return true
    return others.filter(fresh).length > others.length / 2
  }

  /**
   * Feature 7.4 caso 2: sai da sala de um dono antigo com o LEAVE ENTREGUE.
   * Espera o link do mesh com o dono abrir (ate 3 s); aberto, o teardown so
   * roda depois do drain + folga. Sem link no prazo, manda o LEAVE mesmo assim
   * e o dono remove o fantasma pelo heartbeat.
   */
  private async leaveOutdatedRoom(ownerPeerId: string): Promise<void> {
    const deadline = Date.now() + OUTDATED_LEAVE_LINK_DEADLINE_MS
    while (!this.mesh.isOpen(ownerPeerId) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, MESH_DRAIN_POLL_MS))
    }
    const linkOpen = this.mesh.isOpen(ownerPeerId)
    console.warn(
      `[room] dono da sala com versao antiga: saindo (link com o dono ${linkOpen ? 'aberto' : 'nao abriu'})`
    )
    // A promessa nasce ANTES do LEAVE, mas o drain so comeca numa microtask
    // depois do `leaveRoom` sincrono, ou seja, com o LEAVE ja escrito no canal.
    this.leaveDrain = linkOpen
      ? Promise.resolve()
          .then(() => this.mesh.drain(ownerPeerId, OUTDATED_LEAVE_DRAIN_MAX_MS))
          .then(() => new Promise<void>((resolve) => setTimeout(resolve, LEAVE_DRAIN_SLACK_MS)))
      : Promise.resolve()
    const drain = this.leaveDrain
    this.leaveRoom()
    await drain
    // O `.then(teardown)` do efeito destroySession foi encadeado antes deste
    // await: a sessao ja esta desmontada aqui. Volta ao estado ocioso.
    this.leaveDrain = null
    this.outdatedExit = false
    this.state = createInitialState()
    this.notify()
  }

  leaveRoom(): void {
    if (this.state.phase !== 'active') {
      this.teardown()
      return
    }
    this.dispatch({ kind: 'SELF_LEAVE', now: Date.now() })
  }

  kick(peerId: string): void {
    this.dispatch({ kind: 'OWNER_REMOVE', peerId, mode: 'kick', now: Date.now() })
  }

  ban(peerId: string): void {
    this.dispatch({ kind: 'OWNER_REMOVE', peerId, mode: 'ban', now: Date.now() })
  }

  updateNickname(nickname: string): void {
    this.nickname = nickname.trim()
    if (this.state.phase !== 'active') return
    this.dispatch({ kind: 'LOCAL_NICKNAME', nickname: this.nickname, now: Date.now() })
  }

  watch(txId: string | null): void {
    const previous = this.state.selfWatchingTxId
    this.dispatch({ kind: 'LOCAL_WATCHING', txId, now: Date.now() })
    const next = this.state.selfWatchingTxId
    if (previous !== next) this.mediaHooks.onSelfWatchCommitted(previous, next)
  }

  /** Liga ou desliga os ponteiros dos espectadores na transmissao local (RF-02). */
  setTransmissionPointers(on: boolean): void {
    this.dispatch({ kind: 'LOCAL_TX_POINTERS', on, now: Date.now() })
  }

  /** Usado pelo media-manager (Sprint 5) para anunciar TX_START/TX_STOP. */
  announceTransmissionStart(payload: {
    txId: string
    presetId: PresetId
    hasAudio: boolean
    sourceKind: SourceKind
    sourceLabel: string
    /** Codec escolhido para esta transmissao; viaja no TX_START (RF-01). */
    videoCodec: VideoCodecId
    /** Ponteiros dos espectadores ligados ja no inicio (RF-01). */
    pointers: boolean
  }): void {
    this.dispatch({ kind: 'LOCAL_TX_START', ...payload, now: Date.now() })
  }

  announceTransmissionStop(reason: TxStopReason): void {
    this.dispatch({ kind: 'LOCAL_TX_STOP', reason, now: Date.now() })
  }

  /** peerIds do roster, exceto o proprio (alvos de `call` e de broadcast). */
  otherMemberPeerIds(): string[] {
    return this.state.members
      .map((member) => member.peerId)
      .filter((peerId) => peerId !== this.state.selfPeerId)
  }

  sendTo(peerId: string, message: ProtocolMessage): void {
    this.mesh.send(peerId, message)
  }

  /**
   * Envia para um SUBCONJUNTO de pares (fan-out por transmissao, RNF-01). E a
   * assinatura que faz `Session` satisfazer `CursorSessionPort` de forma
   * estrutural, sem `implements` e sem import cruzado.
   */
  sendCursor(peerIds: readonly string[], message: ProtocolMessage): void {
    this.mesh.sendMany(peerIds, message)
  }

  /** Chamada de midia para um membro, com o txId no metadata (Sprint 5). */
  callPeer(
    peerId: string,
    stream: MediaStream,
    metadata: CallMetadata,
    sdpTransform?: (sdp: string) => string
  ): MediaConnection {
    return this.peerManager.call(peerId, stream, metadata, sdpTransform)
  }

  /**
   * A midia de um par foi anunciada e atendida, mas nunca chegou: sem TURN
   * (RF-42) a conexao direta entre as duas redes pode simplesmente nao subir.
   * O espectador precisa saber disso, senao so ve um retangulo preto.
   */
  notifyMediaFailure(txId: string, peerId: string): void {
    console.warn(`[media] a transmissao ${txId} de ${peerId} nao chegou ate aqui`)
    this.emitToast(
      'warning',
      `O video de ${nicknameOf(this.state, peerId)} nao chegou ate voce. A conexao direta entre as redes falhou.`
    )
  }

  // --- ingresso ------------------------------------------------------------

  private requestJoin(code: string): Promise<JoinAcceptPayload> {
    return new Promise<JoinAcceptPayload>((resolve, reject) => {
      let settled = false
      let opened = false
      /** O servidor confirmou que o id da sala NAO existe (door desregistrado). */
      let doorMissing = false
      /** Primeiro canal que abriu (normal ou reverso): os outros sao descartados. */
      let winner: DataConnection | null = null
      const doorId = toPeerId(code)
      /** Canais de admissao em disputa: o normal e, se houver, o do dial-back. */
      const channels: JoinChannel[] = []

      // Duas falhas MUITO diferentes que antes viravam a mesma frase: a porta
      // nao existe (codigo errado, dono saiu, registro perdido) ou a porta
      // existe e o canal e que nao fechou (rede das duas pontas).
      const giveUp = (): Error => {
        if (opened) return new JoinTimeoutError()
        if (doorMissing) return new RoomNotFoundError()
        const primary = channels[0]
        const state = primary ? describeConnectionState(primary.connection) : 'sem canal'
        console.warn(
          `[ice join-out:${doorId}] a porta nao respondeu ${JOIN_RESPONSE_TIMEOUT_MS}ms sem 'peer-unavailable': o id existe na sinalizacao e a conexao e que nao completou (${state})`
        )
        return new RoomUnreachableError()
      }

      const finish = (action: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        this.memberErrorListeners.delete(onMemberError)
        if (this.pendingJoin === pending) this.pendingJoin = null
        for (const channel of channels.splice(0)) {
          channel.disposeIce()
          channel.connection.close()
        }
        action()
      }

      /** Liga um canal de admissao (o normal ou o reverso) a esta tentativa. */
      const wire = (connection: DataConnection, tag: string): void => {
        const channel: JoinChannel = {
          connection,
          disposeIce: observePeerJsIce(connection, tag),
          dead: false
        }
        channels.push(channel)

        const die = (): void => {
          if (channel.dead) return
          channel.dead = true
          // Canal perdedor caindo nao pode derrubar o ingresso em curso.
          if (winner !== null && winner !== connection) return
          if (winner === null && channels.some((current) => !current.dead)) return
          // Canal que nunca abriu: `giveUp` decide entre "nao existe" e "existe
          // mas nao conectou". Fechou depois de aberto = o dono nao respondeu.
          finish(() => reject(giveUp()))
        }

        connection.on('open', () => {
          opened = true
          if (winner === null) {
            winner = connection
            // O primeiro que abre vence; o outro nao serve mais para nada.
            for (const current of channels) {
              if (current.connection === connection || current.dead) continue
              current.dead = true
              current.disposeIce()
              current.connection.close()
            }
          } else if (winner !== connection) {
            connection.close()
            return
          }
          connection.send(
            createEnvelope(
              'JOIN_REQUEST',
              this.buildJoinRequest(),
              this.peerManager.memberPeerId,
              Date.now()
            )
          )
        })

        connection.on('data', (raw: unknown) => {
          // O candidato so aceita respostas do door ao qual ELE se conectou (5c).
          // No canal reverso o `peer` da conexao TAMBEM e o door, entao a regra
          // continua exatamente a mesma.
          const result = validateEnvelope(raw, connection.peer)
          if (!result.ok) return
          if (result.message.type === 'JOIN_ACCEPT') {
            const accept = result.message.payload
            finish(() => resolve(accept))
            return
          }
          if (result.message.type === 'JOIN_REJECT') {
            const { reason, nicknames } = result.message.payload
            finish(() => reject(new JoinRejectedError(reason, nicknames ?? [])))
          }
        })

        connection.on('close', die)
        connection.on('error', die)
      }

      /**
       * Canal reverso do dial-back: o dono discou de volta a partir do door peer
       * porque o canal aberto por nos nao subiu.
       */
      const pending: PendingJoin = {
        doorId,
        adopt: (reverse: DataConnection) => {
          if (settled) {
            reverse.close()
            return
          }
          const tag = `join-dialback-in:${shortPeerId(doorId)}`
          console.info(`[ice ${tag}] o dono discou de volta pela porta da sala`)
          wire(reverse, tag)
        }
      }
      this.pendingJoin = pending

      // Mesma leitura do `close`: canal que nunca abriu significa que nao existe
      // door com esse codigo. Sem isso, um `peer-unavailable` que demora mais que
      // a espera interna virava "Sem resposta da sala." no lugar de "Sala nao
      // encontrada." (e ainda saia do retry, que so cobria RoomNotFoundError).
      const timeout = setTimeout(() => {
        finish(() => reject(giveUp()))
      }, JOIN_RESPONSE_TIMEOUT_MS)

      const onMemberError = (type: string, message: string): void => {
        // O erro precisa ser DESTA porta: um `peer-unavailable` de outro par
        // (re-dial de mesh, por exemplo) nao diz nada sobre a sala.
        if (type !== 'peer-unavailable' || !message.includes(doorId)) return
        doorMissing = true
        finish(() => reject(new RoomNotFoundError()))
      }
      this.memberErrorListeners.add(onMemberError)

      wire(this.peerManager.connectToDoor(code), `join-out:${doorId}`)
    })
  }

  /**
   * JOIN_REQUEST com os campos aditivos (P1). Campo vazio nao vai no fio: o
   * PC manda so `clientKind`; reentrada so existe no celular.
   */
  private buildJoinRequest(): JoinRequestPayload {
    const request: JoinRequestPayload = {
      nickname: this.nickname,
      memberPeerId: this.peerManager.memberPeerId,
      installId: this.installId,
      clientKind: this.clientKind
    }
    if (this.rejoinKeyHash !== null) request.rejoinKeyHash = this.rejoinKeyHash
    if (this.rejoinCandidates.length > 0) request.rejoin = this.rejoinCandidates.slice(0, 2)
    // W3(c): grava o par ENVIADO antes de ele sair no fio.
    const attempt = this.attemptKey
    if (attempt) {
      const entry = this.rejoinStates.get(attempt.code) ?? { candidates: [], pendingSentKey: null }
      entry.pendingSentKey = { previousPeerId: request.memberPeerId, key: attempt.key }
      this.rejoinStates.set(attempt.code, entry)
    }
    return request
  }

  /** Lado do DONO: canal efemero de admissao, so aceita JOIN_REQUEST (5c). */
  private handleDoorConnection(connection: DataConnection): void {
    const tag = `door-in:${shortPeerId(connection.peer)}`
    // A oferta de admissao chega pela SINALIZACAO: este log sai mesmo quando o
    // ICE nunca fecha, e e ele que separa "ninguem tentou entrar" de "tentou e
    // a conexao direta nao subiu".
    console.info(`[ice ${tag}] pedido de admissao chegou pela sinalizacao`)
    const cancelDialback = this.scheduleDoorDialback(connection)
    this.serveAdmission(connection, tag, {
      onOpen: cancelDialback,
      onDone: cancelDialback
    })
  }

  /**
   * Fallback de direcao da admissao. O canal e sempre aberto por quem ENTRA, e
   * sem TURN (RF-42) essa direcao pode simplesmente nunca fechar o ICE. Se ela
   * nao abrir em DOOR_DIALBACK_AFTER_MS, o dono disca de volta a partir do door
   * peer: uma unica vez por tentativa, para nao virar tempestade com os retries.
   */
  private scheduleDoorDialback(incoming: DataConnection): () => void {
    const metadata = incoming.metadata as { memberPeerId?: unknown } | null | undefined
    const memberPeerId = typeof metadata?.memberPeerId === 'string' ? metadata.memberPeerId : ''
    // Candidato antigo (sem metadata) ou metadata que nao bate com o peer REAL
    // da oferta: segue so o caminho normal, como antes.
    if (memberPeerId === '' || memberPeerId !== incoming.peer) return () => {}

    const timer = setTimeout(() => {
      this.doorDialbackTimers.delete(timer)
      if (incoming.open) return
      this.startDoorDialback(memberPeerId)
    }, DOOR_DIALBACK_AFTER_MS)
    this.doorDialbackTimers.add(timer)

    return () => {
      if (!this.doorDialbackTimers.delete(timer)) return
      clearTimeout(timer)
    }
  }

  private startDoorDialback(memberPeerId: string): void {
    if (!isOwner(this.state) || this.state.phase !== 'active') return
    if (this.doorDialbacks.has(memberPeerId)) return
    const tag = `door-dialback-out:${shortPeerId(memberPeerId)}`

    let reverse: DataConnection
    try {
      reverse = this.peerManager.connectFromDoor(memberPeerId)
    } catch (error) {
      console.warn(`[ice ${tag}] nao foi possivel discar de volta:`, error)
      return
    }

    this.doorDialbacks.add(memberPeerId)
    console.info(
      `[ice ${tag}] o canal de admissao nao abriu em ${DOOR_DIALBACK_AFTER_MS}ms; discando de volta pela porta`
    )
    this.serveAdmission(reverse, tag, {
      onDone: () => this.doorDialbacks.delete(memberPeerId)
    })
  }

  /** Maquinaria de admissao de UM canal (o normal ou o do dial-back). */
  private serveAdmission(
    connection: DataConnection,
    tag: string,
    hooks: { onOpen?: () => void; onDone?: () => void }
  ): void {
    const disposeIce = observePeerJsIce(connection, tag)
    let done = false
    const markDone = (): void => {
      if (done) return
      done = true
      hooks.onDone?.()
    }

    const idleTimer = setTimeout(() => {
      if (connection.open) {
        console.warn(`[ice ${tag}] candidato nao enviou JOIN_REQUEST; fechando canal`)
      } else {
        console.warn(
          `[ice ${tag}] o canal de admissao nunca abriu em ${ADMISSION_IDLE_TIMEOUT_MS}ms: a oferta chegou pela sinalizacao e o ICE nao fechou (${describeConnectionState(connection)})`
        )
      }
      disposeIce()
      connection.close()
      markDone()
    }, ADMISSION_IDLE_TIMEOUT_MS)

    const closeSoon = (): void => {
      clearTimeout(idleTimer)
      disposeIce()
      setTimeout(() => connection.close(), 250)
    }

    connection.on('open', () => {
      console.info(`[ice ${tag}] canal de admissao aberto`)
      hooks.onOpen?.()
    })

    connection.on('data', (raw: unknown) => {
      clearTimeout(idleTimer)
      // Sem provas de reentrada (todo PC, celular na primeira entrada) a
      // resposta segue SINCRONA como sempre; com provas, espera o sha256.
      const proofs = rejoinProofsOf(raw)
      if (proofs.length === 0) {
        this.answerJoinRequest(connection, raw, closeSoon, [])
        return
      }
      void hashRejoinProofs(proofs).then((hashes) =>
        this.answerJoinRequest(connection, raw, closeSoon, hashes)
      )
    })

    connection.on('close', () => {
      clearTimeout(idleTimer)
      disposeIce()
      markDone()
    })
    connection.on('error', () => {
      clearTimeout(idleTimer)
      disposeIce()
      markDone()
    })
  }

  /**
   * Decide e responde um JOIN_REQUEST no canal de admissao. Com provas de
   * reentrada (Feature 7.2) roda DEPOIS do sha256: o estado e lido aqui, apos a
   * espera, e o `admit` segue sincrono e puro.
   */
  private answerJoinRequest(
    connection: DataConnection,
    raw: unknown,
    closeSoon: () => void,
    rejoinHashesOfRequest: Array<{ previousPeerId: string; hash: string | null }>
  ): void {
    const roomMeta = this.state.roomMeta
    if (!isOwner(this.state) || !roomMeta) {
      connection.close()
      return
    }

    // O candidato valida a resposta contra o peerId do DOOR, que e o peer ao
    // qual ELE se conectou (matriz 5c), nao contra o member peer do dono.
    const doorPeerId = toPeerId(roomMeta.code)

    const decision = admit(raw, {
      roomMeta,
      rosterVersion: this.state.rosterVersion,
      ownerPeerId: this.state.selfPeerId,
      members: this.state.members,
      banList: this.state.banList,
      now: Date.now(),
      rejoinHashesOfRequest,
      outdatedMemberNicknames: outdatedMemberNicknames(this.state)
    })

    if ('reject' in decision) {
      connection.send(createEnvelope('JOIN_REJECT', decision.reject, doorPeerId, Date.now()))
      closeSoon()
      return
    }

    // Identidade cruzada: o memberPeerId declarado tem que ser o peerId REAL
    // da conexao de admissao, senao o candidato poderia se passar por outro.
    if (decision.member.peerId !== connection.peer) {
      connection.send(
        createEnvelope('JOIN_REJECT', { reason: 'invalid_payload' }, doorPeerId, Date.now())
      )
      closeSoon()
      return
    }

    connection.send(createEnvelope('JOIN_ACCEPT', decision.accept, doorPeerId, Date.now()))
    // Com substituicao, o `dispatch` ja solta o fantasma: o diff de membros
    // chama `onMemberLeft` e o efeito `closeConnection` faz o `untrack`.
    this.dispatch({
      kind: 'OWNER_ADMIT',
      member: decision.member,
      members: decision.accept.members,
      rosterVersion: decision.accept.rosterVersion,
      ...(decision.replacedPeerId !== undefined
        ? { replacedPeerId: decision.replacedPeerId }
        : {}),
      now: Date.now()
    })
    this.reconnection.track(decision.member.peerId)
    this.mediaHooks.onMemberJoined(decision.member.peerId)
    closeSoon()
  }

  // --- mesh ----------------------------------------------------------------

  private handleIncomingMeshConnection(connection: DataConnection): void {
    const pending = this.pendingJoin
    // Dial-back da admissao: a conexao vem do DOOR da sala em que estamos
    // tentando entrar, entao e canal de ingresso, nunca mesh.
    if (pending && connection.peer === pending.doorId) {
      pending.adopt(connection)
      return
    }
    this.mesh.attach(connection, 'incoming')
  }

  private dial(peerId: string): void {
    if (this.mesh.isOpen(peerId)) return
    this.reconnection.track(peerId)
    try {
      this.mesh.attach(this.peerManager.connectToMember(peerId), 'outgoing')
    } catch (error) {
      console.warn(`[session] nao foi possivel discar para ${peerId}:`, error)
    }
  }

  private redial(peerId: string): void {
    const stillInRoster = this.state.members.some((member) => member.peerId === peerId)
    if (!stillInRoster || this.state.phase !== 'active') {
      this.reconnection.untrack(peerId)
      return
    }
    this.mesh.close(peerId)
    try {
      this.mesh.attach(this.peerManager.connectToMember(peerId), 'outgoing')
    } catch (error) {
      console.warn(`[session] nao foi possivel rediscar para ${peerId}:`, error)
    }
  }

  /**
   * `peer-unavailable` e a resposta da sinalizacao para "esse peer nao existe".
   * O erro do PeerJS traz o peerId no texto, entao o alvo e identificado por
   * comparacao com o roster (nao dependemos da redacao da mensagem). Se for um
   * membro, o link com ele deixa de ser "nunca conectou" e passa a ser queda.
   */
  private handlePeerUnavailable(message: string): void {
    const target = this.state.members.find(
      (member) => member.peerId !== this.state.selfPeerId && message.includes(member.peerId)
    )
    if (!target) {
      this.closeUnreachableLinks(message)
      return
    }
    this.reconnection.markGone(target.peerId)
  }

  /**
   * S1: discagem do mesh para um peerId que NAO e do roster e que a sinalizacao
   * diz nao existir. O PeerJS nao fecha a DataConnection sozinho, e cada uma
   * segurava 1 RTCPeerConnection e ~4 UDP para sempre (medido na M3). So fecha
   * link que nunca abriu: um canal aberto e prova de par vivo (RF-B14).
   */
  private closeUnreachableLinks(message: string): void {
    for (const peerId of this.mesh.knownPeerIds) {
      if (peerId === this.state.selfPeerId || !message.includes(peerId)) continue
      if (this.mesh.isOpen(peerId)) continue
      if (this.state.members.some((member) => member.peerId === peerId)) continue
      this.reconnection.untrack(peerId)
      this.mesh.close(peerId)
    }
  }

  /**
   * D20 (5.1d): no `onOpen` do mesh, manda ao par o PROPRIO WATCHING_UPDATE
   * atual. Valor lido agora (nunca um valor guardado); idempotente no
   * receptor. Logo apos uma entrada o valor e null e nada sai.
   */
  private resendOwnWatching(peerId: string): void {
    const { phase, selfWatchingTxId, selfPeerId, members } = this.state
    if (phase !== 'active' || selfWatchingTxId === null) return
    if (peerId === selfPeerId || !members.some((member) => member.peerId === peerId)) return
    this.mesh.send(peerId, {
      type: 'WATCHING_UPDATE',
      payload: { watchingTxId: selfWatchingTxId }
    })
  }

  private handleMeshMessage(from: string, message: ProtocolMessage): void {
    this.receivedByType.set(message.type, (this.receivedByType.get(message.type) ?? 0) + 1)
    const byPeerKey = `${message.type}|${from}`
    this.receivedByTypeAndPeer.set(byPeerKey, (this.receivedByTypeAndPeer.get(byPeerKey) ?? 0) + 1)
    // Heartbeat nao passa pelo reducer: e puro transporte.
    if (message.type === 'PING') {
      if (this.state.members.some((member) => member.peerId === from)) {
        this.mesh.send(from, { type: 'PONG', payload: { seq: message.payload.seq } })
      }
      return
    }
    if (message.type === 'PONG') {
      this.reconnection.handlePong(from, message.payload.seq)
      return
    }
    // Posicao de cursor nao passa pelo reducer: e dado efemero de alta
    // frequencia (ate 25 por segundo por espectador). As checagens de confianca
    // vivem no hub, e o descarte la e silencioso e sem efeito colateral: nunca
    // `rejectFrom`, nunca `closeConnection`.
    if (message.type === 'CURSOR_MOVE' || message.type === 'CURSOR_END') {
      this.cursorHooks.onCursorMessage(from, message)
      return
    }
    this.dispatch({ kind: 'MESSAGE', from, message, now: Date.now() })
  }

  // --- reducer e efeitos ---------------------------------------------------

  dispatch(event: RoomEvent): void {
    const previousMembers = this.state.members.map((member) => member.peerId)
    const previousTxIds = Object.keys(this.state.transmissions)
    const previousWatching = this.state.watching
    const result = reduce(this.state, event)
    this.state = result.state
    this.runEffects(result.effects)

    // Transmissoes que sairam do estado liberam a chamada e a stream recebida.
    for (const txId of previousTxIds) {
      if (!this.state.transmissions[txId]) this.mediaHooks.dropRemote(txId)
    }

    // Membros novos no roster: abrir mesh e avisar a midia (re-call, RF-22).
    const joined = this.state.members
      .map((member) => member.peerId)
      .filter(
        (peerId) => peerId !== this.state.selfPeerId && !previousMembers.includes(peerId)
      )
    for (const peerId of joined) {
      this.dial(peerId)
      this.mediaHooks.onMemberJoined(peerId)
    }

    // Membros que sairam do roster: a midia solta a chamada de saida e o que
    // tinha guardado daquele par (C1), antes de qualquer listener ver o estado.
    const current = this.state.members.map((member) => member.peerId)
    for (const peerId of previousMembers) {
      if (peerId === this.state.selfPeerId || current.includes(peerId)) continue
      this.mediaHooks.onMemberLeft(peerId)
    }

    // D8: assinatura por assistir. So quando o valor MUDA (reenvio igual do
    // `resendOwnWatching` nao rechama ninguem).
    if (previousWatching !== this.state.watching) {
      for (const member of this.state.members) {
        const peerId = member.peerId
        if (peerId === this.state.selfPeerId) continue
        const next = this.state.watching[peerId] ?? null
        if ((previousWatching[peerId] ?? null) === next) continue
        this.mediaHooks.onWatchingChanged(peerId, next)
      }
    }

    this.notify()
  }

  private runEffects(effects: readonly Effect[]): void {
    for (const effect of effects) {
      switch (effect.kind) {
        case 'playSound':
          if (this.outdatedExit) break
          this.countEffect(`sound:${effect.sound}`)
          playSound(effect.sound)
          break
        case 'showToast':
          if (this.outdatedExit) break
          this.countEffect(`toast:${effect.text}`)
          this.emitToast(effect.tone, effect.text)
          break
        case 'send':
          this.mesh.send(effect.to, effect.message)
          break
        case 'broadcast':
          this.mesh.broadcast(effect.message)
          break
        case 'closeConnection':
          this.mesh.close(effect.peerId)
          this.reconnection.untrack(effect.peerId)
          this.rttByPeer.delete(effect.peerId)
          break
        case 'log':
          if (effect.counter !== undefined) this.countEffect(effect.counter)
          if (effect.level === 'warn') console.warn('[room]', effect.text)
          else console.info('[room]', effect.text)
          break
        case 'assumeOwnership':
          void this.assumeOwnership(effect.rebroadcast)
          break
        case 'releaseDoor':
          this.peerManager.closeDoor()
          break
        case 'scheduleRedial':
          this.reconnection.enableBackgroundRetry(effect.peerId)
          break
        case 'stopLocalTransmission':
          this.mediaHooks.stopLocal(effect.reason)
          break
        case 'destroySession':
          // Saida com LEAVE que PRECISA chegar (7.4 caso 2): o teardown espera
          // o drain do link em vez do prazo fixo.
          if (this.leaveDrain !== null) void this.leaveDrain.then(() => this.teardown())
          else setTimeout(() => this.teardown(), 300)
          break
      }
    }
  }

  private async assumeOwnership(rebroadcast: boolean): Promise<void> {
    const code = this.state.roomMeta?.code
    if (!code) return
    // A re-emissao nao pode esperar o registro do door: sao coisas independentes
    // e o registro pode levar segundos (retry de id ocupado).
    if (rebroadcast) this.startOwnerRebroadcast()
    // Dois efeitos podem pedir a posse quase juntos (OWNER_TRANSFER + snapshot):
    // sem esta trava o segundo registro destruiria o door que o primeiro abriu.
    if (this.peerManager.hasDoor || this.doorRegistration !== null) return

    const registration = this.peerManager.openDoor(code, 'takeover')
    this.doorRegistration = registration
    try {
      // Sempre "takeover": o id do dono anterior pode levar alguns segundos para
      // ser liberado pelo servidor PeerJS (risco R5). O modo "create" so aparece
      // em `createRoom`, onde `unavailable-id` significa mesmo "codigo em uso".
      await registration
    } catch (error) {
      // Cancelado por saida ou por nova transferencia de posse: silencioso (C3).
      if (error instanceof DoorRegistrationCancelledError) return
      if (error instanceof RoomCodeUnavailableError || error instanceof SignalingError) {
        // O peer-manager continua tentando reabrir a porta em background; este
        // aviso e so para o dono nao achar que ja pode passar o codigo adiante.
        console.warn('[session] nao foi possivel registrar o door peer:', error.message)
        this.emitToast(
          'warning',
          'A sala segue funcionando, mas novas entradas podem falhar por alguns segundos.'
        )
        return
      }
      throw error
    } finally {
      if (this.doorRegistration === registration) this.doorRegistration = null
    }
  }

  /**
   * Re-emite o primeiro ROSTER_UPDATE do dono eleito a cada 5s, ate 3 vezes, para
   * que membros cujos timers de 15s expiram depois convirjam (secao 2.7).
   */
  private startOwnerRebroadcast(): void {
    this.stopOwnerRebroadcast()
    let remaining = OWNER_REBROADCAST_COUNT
    this.rebroadcastTimer = setInterval(() => {
      if (remaining <= 0 || !isOwner(this.state) || this.state.phase !== 'active') {
        this.stopOwnerRebroadcast()
        return
      }
      remaining -= 1
      this.mesh.broadcast({
        type: 'ROSTER_UPDATE',
        payload: buildRosterUpdate(this.state, {
          kind: 'transfer',
          targetPeerId: this.state.selfPeerId
        })
      })
    }, OWNER_REBROADCAST_INTERVAL_MS)
  }

  private stopOwnerRebroadcast(): void {
    if (this.rebroadcastTimer === null) return
    clearInterval(this.rebroadcastTimer)
    this.rebroadcastTimer = null
  }

  // --- infra ---------------------------------------------------------------

  /**
   * Queda/volta da sinalizacao do member peer. O mesh ja estabelecido nao cai
   * junto (ICE e direto), mas sem sinalizacao nao ha novo dial nem ingresso.
   */
  private handleSignalingChange(connected: boolean): void {
    const next: SessionHealth['signaling'] = connected ? 'up' : 'reconnecting'
    if (this.health.signaling === next) return
    const wasDown = this.health.signaling === 'reconnecting'
    this.setHealth({ signaling: next })
    if (!connected) {
      this.emitToast('warning', 'Conexao com o servidor de sinalizacao caiu; reconectando...')
      return
    }
    if (wasDown) this.emitToast('success', 'Conexao com o servidor de sinalizacao restabelecida.')
  }

  /**
   * Registro da porta. Enquanto ela estiver fechada a sala CONTINUA funcionando
   * para quem ja esta dentro, mas ninguem novo consegue entrar: o dono precisa
   * saber disso, senao o convidado ouve "Sala nao encontrada." sem explicacao.
   */
  private handleDoorHealth(health: DoorHealth): void {
    if (this.health.door === health) return
    this.setHealth({ door: health })
    if (health === 'failed' && !this.doorWarned) {
      this.doorWarned = true
      console.warn('[session] a porta da sala segue fechada; novas entradas vao falhar')
      this.emitToast(
        'warning',
        'A porta da sala caiu: quem tentar entrar agora vai ver "sala nao encontrada". Reabrindo...'
      )
      return
    }
    if (health === 'open' && this.doorWarned) {
      this.doorWarned = false
      this.emitToast('success', 'Porta da sala reaberta; ja da para entrar de novo.')
    }
  }

  private setHealth(patch: Partial<SessionHealth>): void {
    this.health = { ...this.health, ...patch }
    for (const listener of this.healthListeners) listener(this.health)
  }

  private notifyInboundVideoStats(stats: ReadonlyMap<string, InboundVideoStats>): void {
    this.logInboundCodecs(stats)
    for (const listener of this.inboundVideoStatsListeners) listener(stats)
  }

  /**
   * Log simetrico do lado de QUEM ASSISTE (RF-11). E o que separa "nao chegou
   * nada" de "chegou lixo" quando o driver do encoder do outro lado tem bug.
   * Mesma cadencia do log de saida: a cada mudanca de assinatura ou a cada
   * CODEC_LOG_EVERY_N_SAMPLES amostras.
   */
  private logInboundCodecs(stats: ReadonlyMap<string, InboundVideoStats>): void {
    for (const [txId, entry] of stats) {
      const signature = `${entry.codec}|${entry.decoderImplementation}`
      const previous = this.inboundCodecLog.get(txId)
      const samples = previous ? previous.samples : 0
      if (
        !previous ||
        previous.signature !== signature ||
        samples % CODEC_LOG_EVERY_N_SAMPLES === 0
      ) {
        console.info(
          `[codec] recepcao ${txId.slice(0, 8)}: ${entry.codec ?? 'desconhecido'} impl=${entry.decoderImplementation ?? 'desconhecida'} quadros=${entry.framesDecoded}`
        )
      }
      this.inboundCodecLog.set(txId, { samples: samples + 1, signature })
    }
  }

  private startBackgroundTimers(): void {
    this.statsMonitor.start()
    // Queda silenciosa do websocket (servidor derruba ocioso, maquina dorme):
    // sem esta verificacao a porta pode ficar fechada para sempre.
    this.peerManager.startHealthChecks()
    if (this.offResume === null) {
      this.offResume = onSystemResume(() => {
        console.info('[session] retomada do sistema; verificando a sinalizacao')
        this.peerManager.checkSignalingHealth()
      })
    }
    if (this.quarantineTimer === null) {
      this.quarantineTimer = setInterval(() => {
        if (this.state.pendingHellos.length === 0) return
        this.dispatch({ kind: 'HELLO_QUARANTINE_TICK', now: Date.now() })
      }, 1_000)
    }
  }

  private averageRtt(): number {
    if (this.rttByPeer.size === 0) return 0
    let total = 0
    for (const rtt of this.rttByPeer.values()) total += rtt
    return total / this.rttByPeer.size
  }

  private emitToast(tone: ToastTone, text: string): void {
    this.toastSeq += 1
    const toast: Toast = { id: this.toastSeq, tone, text }
    for (const listener of this.toastListeners) listener(toast)
  }

  private notify(): void {
    for (const listener of this.stateListeners) listener(this.state)
  }

  teardown(): void {
    this.stopOwnerRebroadcast()
    this.pendingJoin = null
    for (const timer of this.doorDialbackTimers) clearTimeout(timer)
    this.doorDialbackTimers.clear()
    this.doorDialbacks.clear()
    if (this.offResume !== null) {
      this.offResume()
      this.offResume = null
    }
    this.doorWarned = false
    this.setHealth({ signaling: 'up', door: 'closed' })
    if (this.quarantineTimer !== null) {
      clearInterval(this.quarantineTimer)
      this.quarantineTimer = null
    }
    this.statsMonitor.stop()
    // Zera os consumidores por transmissao: sem isso o ultimo mapa ficaria
    // pendurado depois que as conexoes de entrada ja morreram.
    this.notifyInboundVideoStats(new Map())
    this.inboundCodecLog.clear()
    this.reconnection.destroy()
    this.mediaHooks.teardown()
    this.cursorHooks.reset()
    this.mesh.closeAll()
    this.peerManager.destroy()
    this.rttByPeer.clear()
  }

  /** Reinicia o estado para voltar a Home apos sair/ser removido. */
  reset(): void {
    this.teardown()
    this.state = createInitialState()
    this.notify()
  }
}

export const session = new Session()

/**
 * Gancho de DIAGNOSTICO da sinalizacao. Nao expoe nada que o proprio app ja nao
 * faca (derrubar o proprio websocket e verificar o estado dele) e existe para
 * reproduzir, no app instalado, a queda de conexao que so aparece depois de
 * minutos em sala. Uso: `__zoiDebug.dropSignaling('door')` no DevTools.
 */
if (typeof window !== 'undefined') {
  ;(window as unknown as { __zoiDebug: unknown }).__zoiDebug = {
    dropSignaling: (target?: 'door' | 'member' | 'both') => session.debugDropSignaling(target),
    checkHealth: () => session.checkSignalingHealth(),
    health: () => session.getHealth(),
    codecs: () => describeCodecProbe(),
    codecRoom: () => session.getState().decodeCapabilities,
    // Sonda de portas: resumo da sala para registrar a evidencia de uma parada
    // de cenario (quem esta no roster, quais transmissoes e quais links abertos).
    roomSummary: () => session.debugRoomSummary(),
    // D20: contadores e trilha da corrida de direcao do mesh e contagem de
    // efeitos (som/toast) para provar entrega sem duplicata.
    meshStats: () => session.debugMeshStats(),
    meshTrace: () => session.debugMeshTrace(),
    effectCounts: () => session.debugEffectCounts(),
    // Sonda de portas (M3, S1): disca pelo MESMO caminho do mesh para um peerId
    // qualquer (inexistente no teste). So dentro de sala.
    dial: (peerId: string): boolean => session.debugDial(peerId),
    // E2E 13.4 (AC-A07): contador de mensagens recebidas por tipo e remetente.
    messageCount: (type: string, from?: string): number => session.debugMessageCount(type, from),
    // Sonda de portas (M1): sobe e derruba um member peer sem sala, so fora de
    // sala (dentro dela o `reset` derrubaria a sessao do usuario).
    memberPeerCycle: async (): Promise<boolean> => {
      if (session.getState().phase === 'active') return false
      await session.start()
      session.reset()
      return true
    }
  }
}
