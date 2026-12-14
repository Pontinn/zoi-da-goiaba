// Protocolo P2P sobre DataChannel confiavel (SPEC secao 5.A), com type guards
// estruturais. Modulo puro: nada de PeerJS, DOM ou Electron.

export const PROTOCOL_VERSION = 1 as const

export type MessageType =
  | 'JOIN_REQUEST'
  | 'JOIN_ACCEPT'
  | 'JOIN_REJECT'
  | 'HELLO'
  | 'ROSTER_UPDATE'
  | 'NICKNAME_UPDATE'
  | 'TX_START'
  | 'TX_STOP'
  | 'WATCHING_UPDATE'
  | 'QUALITY_UPDATE'
  | 'MOD_REMOVE'
  | 'OWNER_TRANSFER'
  | 'LEAVE'
  | 'PING'
  | 'PONG'
  | 'CURSOR_MOVE'
  | 'CURSOR_END'
  | 'MEDIA_CUT'

export interface Envelope<T = unknown> {
  v: typeof PROTOCOL_VERSION
  type: MessageType
  /** peerId do remetente; sempre cruzado com o peerId real da conexao. */
  from: string
  /** epoch ms do remetente, informativo. */
  ts: number
  payload: T
  /**
   * D20: sequencia do remetente no mesh (inteiro > 0, crescente, contador da
   * instancia). Opcional: cliente antigo nao manda e ignora. O receptor descarta
   * `seq` menor ou igual ao ultimo aceito daquele par (copia do reenvio).
   */
  seq?: number
}

// ---------------------------------------------------------------------------
// Entidades do roster
// ---------------------------------------------------------------------------

export interface RosterMember {
  peerId: string
  installId: string
  nickname: string
  joinedAt: number
  isOwner: boolean
  /**
   * 'desktop' | 'mobile' (`CLIENT_KIND_*` em config.ts). Tipo ABERTO e opcional:
   * ausente = admitido por um dono antigo (ou cliente antigo). Valor
   * desconhecido vale como desktop para as regras de midia.
   */
  clientKind?: string
  /** sha256 base64url da chave de reentrada desta sessao (so celular). */
  rejoinKeyHash?: string
}

/** O nickname e apenas rotulo de UI; a chave do banimento e o installId. */
export interface BanEntry {
  installId: string
  nickname: string
}

export interface RoomMeta {
  code: string
  limit: number
  createdAt: number
}

/**
 * Os ids sao parte do PROTOCOLO: `isTxStartPayload` so aceita os desta lista.
 * Adicionar um preset novo e uma mudanca so-pra-frente: cliente antigo descarta
 * o TX_START com id que ele nao conhece (ver notas da release).
 */
export type PresetId = 'p720_30' | 'p1080_30' | 'p1080_30_hq' | 'p1080_60' | 'p1080_60_hq'
export type SourceKind = 'screen' | 'window'
export type QualityLevel = 'good' | 'medium' | 'bad'
export type RosterChangeKind =
  | 'join'
  | 'leave'
  | 'kick'
  | 'ban'
  | 'timeout'
  | 'nickname'
  | 'transfer'
/**
 * `outdated_member` (mobile-viewer) so e enviado a candidato `clientKind ===
 * 'mobile'` (sempre versao nova). Enum FECHADO: PC antigo nunca recebe.
 */
export type JoinRejectReason =
  | 'room_full'
  | 'banned'
  | 'version_mismatch'
  | 'invalid_payload'
  | 'outdated_member'
export type ModRemoveMode = 'kick' | 'ban'
export type TxStopReason = 'manual' | 'source_switch' | 'leaving'

// ---------------------------------------------------------------------------
// Payloads
// ---------------------------------------------------------------------------

export interface JoinRequestPayload {
  nickname: string
  memberPeerId: string
  installId: string
  /** 'desktop' | 'mobile'. Ausente = cliente antigo. Tipo aberto. */
  clientKind?: string
  /** sha256 base64url da chave de reentrada desta sessao (so celular). */
  rejoinKeyHash?: string
  /**
   * Reentrada: peerIds anteriores + chaves em claro (so vao ao dono). Ate 2
   * itens, mais recente primeiro: cobre a tentativa admitida cujo JOIN_ACCEPT
   * se perdeu.
   */
  rejoin?: RejoinProof[]
}

export interface RejoinProof {
  previousPeerId: string
  key: string
}

export interface JoinAcceptPayload {
  roomMeta: RoomMeta
  rosterVersion: number
  ownerPeerId: string
  members: RosterMember[]
  banList: BanEntry[]
}

export interface JoinRejectPayload {
  reason: JoinRejectReason
  /** So com `outdated_member`: apelidos dos PCs desatualizados (ate 8). */
  nicknames?: string[]
}

export interface HelloPayload {
  nickname: string
  joinedAt: number
}

export interface RosterChange {
  kind: RosterChangeKind
  targetPeerId: string
}

export interface RosterUpdatePayload {
  rosterVersion: number
  ownerPeerId: string
  members: RosterMember[]
  banList: BanEntry[]
  lastChange: RosterChange
}

export interface NicknameUpdatePayload {
  nickname: string
}

export interface TxStartPayload {
  txId: string
  presetId: PresetId
  hasAudio: boolean
  sourceKind: SourceKind
  sourceLabel: string
  startedAt: number
  /**
   * Codec que o transmissor esta usando nesta transmissao. Tipo ABERTO (string)
   * pelo mesmo motivo de `decodes`. Serve ao espectador que precisa OFERTAR na
   * chamada reversa (pull): sem isso a oferta dele sairia na ordem default do
   * Chromium e o transmissor acabaria enviando VP8.
   */
  videoCodec?: string
  /**
   * Ponteiros dos espectadores LIGADOS nesta transmissao (RF-01/RF-02/RF-27).
   * Campo OPCIONAL: ausente = cliente antigo, ou transmissao com a opcao
   * desligada. O consumidor le a ausencia como `false`. Nunca e `true` quando
   * `sourceKind === 'window'` (RF-04), mas o guard NAO cruza os dois campos: a
   * regra vive em quem produz, e um payload inconsistente e inofensivo (o
   * overlay de janela simplesmente nunca sobe).
   */
  pointers?: boolean
}

export interface TxStopPayload {
  txId: string
  reason: TxStopReason
}

export interface WatchingUpdatePayload {
  watchingTxId: string | null
}

export interface CursorMovePayload {
  /** A transmissao a que esta posicao pertence (RF-16). */
  txId: string
  /** Fracao [0..1] da LARGURA do conteudo real compartilhado (sem letterbox). */
  x: number
  /** Fracao [0..1] da ALTURA do conteudo real compartilhado (sem letterbox). */
  y: number
}

export interface CursorEndPayload {
  txId: string
}

export interface QualityUpdatePayload {
  level: QualityLevel
  rttMs: number
  inboundBitrateKbps: number | null
  /**
   * Codecs de video que ESTA maquina decodifica bem (RF-05/RF-06). Campo
   * OPCIONAL e de tipo aberto (string[]): um cliente futuro pode anunciar um
   * nome que este aqui nao conhece sem que a mensagem inteira seja descartada.
   * Ausente = versao antiga (ou sondagem ainda nao resolvida): o consumidor le
   * como ['VP8'].
   */
  decodes?: string[]
  /**
   * 'desktop' | 'mobile' de quem manda (mobile-viewer). Todo cliente novo manda
   * a cada tick; QUALITY_UPDATE SEM o campo = evidencia positiva de cliente
   * antigo (a v0.5.2 manda este tick sem ele). Tipo aberto.
   */
  clientKind?: string
}

export interface ModRemovePayload {
  mode: ModRemoveMode
}

export interface OwnerTransferPayload {
  newOwnerPeerId: string
  rosterVersion: number
}

/** Transmissor -> UM celular: a copia daquele celular foi cortada. */
export interface MediaCutPayload {
  txId: string
  /** Tipo aberto. Conhecido: 'sender_cpu'. */
  reason: string
}

export type LeavePayload = Record<string, never>

export interface PingPayload {
  seq: number
}

export type PongPayload = PingPayload

export interface PayloadByType {
  JOIN_REQUEST: JoinRequestPayload
  JOIN_ACCEPT: JoinAcceptPayload
  JOIN_REJECT: JoinRejectPayload
  HELLO: HelloPayload
  ROSTER_UPDATE: RosterUpdatePayload
  NICKNAME_UPDATE: NicknameUpdatePayload
  TX_START: TxStartPayload
  TX_STOP: TxStopPayload
  WATCHING_UPDATE: WatchingUpdatePayload
  QUALITY_UPDATE: QualityUpdatePayload
  MOD_REMOVE: ModRemovePayload
  OWNER_TRANSFER: OwnerTransferPayload
  LEAVE: LeavePayload
  PING: PingPayload
  PONG: PongPayload
  CURSOR_MOVE: CursorMovePayload
  CURSOR_END: CursorEndPayload
  MEDIA_CUT: MediaCutPayload
}

/** Mensagem ja validada, sem o envelope de transporte. */
export type ProtocolMessage = {
  [K in MessageType]: { type: K; payload: PayloadByType[K] }
}[MessageType]

// ---------------------------------------------------------------------------
// Type guards estruturais
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean'
}

function isArrayOf<T>(value: unknown, guard: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(guard)
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

const PRESET_IDS: readonly PresetId[] = [
  'p720_30',
  'p1080_30',
  'p1080_30_hq',
  'p1080_60',
  'p1080_60_hq'
]
const SOURCE_KINDS: readonly SourceKind[] = ['screen', 'window']
const QUALITY_LEVELS: readonly QualityLevel[] = ['good', 'medium', 'bad']
const ROSTER_CHANGE_KINDS: readonly RosterChangeKind[] = [
  'join',
  'leave',
  'kick',
  'ban',
  'timeout',
  'nickname',
  'transfer'
]
const JOIN_REJECT_REASONS: readonly JoinRejectReason[] = [
  'room_full',
  'banned',
  'version_mismatch',
  'invalid_payload',
  'outdated_member'
]
const MOD_REMOVE_MODES: readonly ModRemoveMode[] = ['kick', 'ban']
const TX_STOP_REASONS: readonly TxStopReason[] = ['manual', 'source_switch', 'leaving']

export const MESSAGE_TYPES: readonly MessageType[] = [
  'JOIN_REQUEST',
  'JOIN_ACCEPT',
  'JOIN_REJECT',
  'HELLO',
  'ROSTER_UPDATE',
  'NICKNAME_UPDATE',
  'TX_START',
  'TX_STOP',
  'WATCHING_UPDATE',
  'QUALITY_UPDATE',
  'MOD_REMOVE',
  'OWNER_TRANSFER',
  'LEAVE',
  'PING',
  'PONG',
  'CURSOR_MOVE',
  'CURSOR_END',
  'MEDIA_CUT'
]

/** Tamanho maximo de `clientKind` (tipo aberto, mas limitado). */
export const CLIENT_KIND_MAX_LENGTH = 16
/** Tamanho maximo de `MEDIA_CUT.reason`. */
export const MEDIA_CUT_REASON_MAX_LENGTH = 32
/** Itens de `JOIN_REQUEST.rejoin` (mais recente primeiro). */
export const REJOIN_PROOFS_MAX = 2
/** `JOIN_REJECT.nicknames`: ate 8 apelidos de ate 24 chars. */
export const OUTDATED_NICKNAMES_MAX = 8
export const OUTDATED_NICKNAME_MAX_LENGTH = 24

/** 32 bytes (chave) ou sha256 (hash) em base64url sem padding = 43 chars. */
const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/

function isBase64Url43(value: unknown): value is string {
  return isString(value) && BASE64URL_43.test(value)
}

function isOptionalClientKind(value: unknown): boolean {
  return value === undefined || (isString(value) && value.length <= CLIENT_KIND_MAX_LENGTH)
}

function isRejoinProof(value: unknown): value is RejoinProof {
  return (
    isRecord(value) &&
    isString(value['previousPeerId']) &&
    value['previousPeerId'].length > 0 &&
    isBase64Url43(value['key'])
  )
}

export function isRosterMember(value: unknown): value is RosterMember {
  return (
    isRecord(value) &&
    isString(value['peerId']) &&
    value['peerId'].length > 0 &&
    isString(value['installId']) &&
    isString(value['nickname']) &&
    isFiniteNumber(value['joinedAt']) &&
    isBoolean(value['isOwner']) &&
    // Aditivos e ABERTOS: ausente ou string. Cliente antigo nao olha os campos.
    (value['clientKind'] === undefined || isString(value['clientKind'])) &&
    (value['rejoinKeyHash'] === undefined || isString(value['rejoinKeyHash']))
  )
}

export function isBanEntry(value: unknown): value is BanEntry {
  return isRecord(value) && isString(value['installId']) && isString(value['nickname'])
}

export function isRoomMeta(value: unknown): value is RoomMeta {
  return (
    isRecord(value) &&
    isString(value['code']) &&
    isFiniteNumber(value['limit']) &&
    isFiniteNumber(value['createdAt'])
  )
}

export function isJoinRequestPayload(value: unknown): value is JoinRequestPayload {
  return (
    isRecord(value) &&
    isString(value['nickname']) &&
    isString(value['memberPeerId']) &&
    value['memberPeerId'].length > 0 &&
    isString(value['installId']) &&
    value['installId'].length > 0 &&
    isOptionalClientKind(value['clientKind']) &&
    (value['rejoinKeyHash'] === undefined || isBase64Url43(value['rejoinKeyHash'])) &&
    (value['rejoin'] === undefined ||
      (isArrayOf(value['rejoin'], isRejoinProof) &&
        value['rejoin'].length >= 1 &&
        value['rejoin'].length <= REJOIN_PROOFS_MAX))
  )
}

export function isJoinAcceptPayload(value: unknown): value is JoinAcceptPayload {
  return (
    isRecord(value) &&
    isRoomMeta(value['roomMeta']) &&
    isFiniteNumber(value['rosterVersion']) &&
    isString(value['ownerPeerId']) &&
    isArrayOf(value['members'], isRosterMember) &&
    isArrayOf(value['banList'], isBanEntry)
  )
}

export function isJoinRejectPayload(value: unknown): value is JoinRejectPayload {
  return (
    isRecord(value) &&
    isOneOf(value['reason'], JOIN_REJECT_REASONS) &&
    (value['nicknames'] === undefined ||
      (isArrayOf(value['nicknames'], isString) &&
        value['nicknames'].length <= OUTDATED_NICKNAMES_MAX &&
        value['nicknames'].every((nickname) => nickname.length <= OUTDATED_NICKNAME_MAX_LENGTH)))
  )
}

export function isHelloPayload(value: unknown): value is HelloPayload {
  return isRecord(value) && isString(value['nickname']) && isFiniteNumber(value['joinedAt'])
}

export function isRosterChange(value: unknown): value is RosterChange {
  return isRecord(value) && isOneOf(value['kind'], ROSTER_CHANGE_KINDS) && isString(value['targetPeerId'])
}

export function isRosterUpdatePayload(value: unknown): value is RosterUpdatePayload {
  return (
    isRecord(value) &&
    isFiniteNumber(value['rosterVersion']) &&
    isString(value['ownerPeerId']) &&
    isArrayOf(value['members'], isRosterMember) &&
    isArrayOf(value['banList'], isBanEntry) &&
    isRosterChange(value['lastChange'])
  )
}

export function isNicknameUpdatePayload(value: unknown): value is NicknameUpdatePayload {
  return isRecord(value) && isString(value['nickname'])
}

export function isTxStartPayload(value: unknown): value is TxStartPayload {
  return (
    isRecord(value) &&
    isString(value['txId']) &&
    value['txId'].length > 0 &&
    isOneOf(value['presetId'], PRESET_IDS) &&
    isBoolean(value['hasAudio']) &&
    isOneOf(value['sourceKind'], SOURCE_KINDS) &&
    isString(value['sourceLabel']) &&
    isFiniteNumber(value['startedAt']) &&
    // Campo aditivo e ABERTO: um codec desconhecido nunca invalida a mensagem
    // inteira (cliente antigo nao manda nada, cliente futuro pode mandar outro
    // nome). Quem consome normaliza.
    (value['videoCodec'] === undefined || isString(value['videoCodec'])) &&
    // Aditivo e BOOLEANO simples: nada de enum aqui. Ausente vale `false` para
    // quem consome, e um cliente antigo nunca manda o campo.
    (value['pointers'] === undefined || isBoolean(value['pointers']))
  )
}

export function isTxStopPayload(value: unknown): value is TxStopPayload {
  return (
    isRecord(value) &&
    isString(value['txId']) &&
    value['txId'].length > 0 &&
    isOneOf(value['reason'], TX_STOP_REASONS)
  )
}

export function isWatchingUpdatePayload(value: unknown): value is WatchingUpdatePayload {
  return isRecord(value) && (value['watchingTxId'] === null || isString(value['watchingTxId']))
}

/**
 * Guard ESTRUTURAL, como todos os deste arquivo: ele NAO checa a faixa [0..1].
 * A checagem de faixa e semantica e vive no CursorHub, porque um valor fora da
 * faixa deve ser descartado em silencio, sem invalidar a conexao nem gerar log.
 */
export function isCursorMovePayload(value: unknown): value is CursorMovePayload {
  return (
    isRecord(value) &&
    isString(value['txId']) &&
    value['txId'].length > 0 &&
    isFiniteNumber(value['x']) &&
    isFiniteNumber(value['y'])
  )
}

export function isCursorEndPayload(value: unknown): value is CursorEndPayload {
  return isRecord(value) && isString(value['txId']) && value['txId'].length > 0
}

export function isQualityUpdatePayload(value: unknown): value is QualityUpdatePayload {
  return (
    isRecord(value) &&
    isOneOf(value['level'], QUALITY_LEVELS) &&
    isFiniteNumber(value['rttMs']) &&
    (value['inboundBitrateKbps'] === null || isFiniteNumber(value['inboundBitrateKbps'])) &&
    // Aditivo e ABERTO pelo mesmo motivo do `videoCodec`: array de string basta,
    // nada de enum fechado aqui.
    (value['decodes'] === undefined || isArrayOf(value['decodes'], isString)) &&
    isOptionalClientKind(value['clientKind'])
  )
}

export function isModRemovePayload(value: unknown): value is ModRemovePayload {
  return isRecord(value) && isOneOf(value['mode'], MOD_REMOVE_MODES)
}

export function isOwnerTransferPayload(value: unknown): value is OwnerTransferPayload {
  return (
    isRecord(value) &&
    isString(value['newOwnerPeerId']) &&
    value['newOwnerPeerId'].length > 0 &&
    isFiniteNumber(value['rosterVersion'])
  )
}

export function isLeavePayload(value: unknown): value is LeavePayload {
  return isRecord(value)
}

export function isPingPayload(value: unknown): value is PingPayload {
  return isRecord(value) && isFiniteNumber(value['seq'])
}

export function isMediaCutPayload(value: unknown): value is MediaCutPayload {
  return (
    isRecord(value) &&
    isString(value['txId']) &&
    value['txId'].length > 0 &&
    isString(value['reason']) &&
    value['reason'].length <= MEDIA_CUT_REASON_MAX_LENGTH
  )
}

const PAYLOAD_GUARDS: { [K in MessageType]: (value: unknown) => value is PayloadByType[K] } = {
  JOIN_REQUEST: isJoinRequestPayload,
  JOIN_ACCEPT: isJoinAcceptPayload,
  JOIN_REJECT: isJoinRejectPayload,
  HELLO: isHelloPayload,
  ROSTER_UPDATE: isRosterUpdatePayload,
  NICKNAME_UPDATE: isNicknameUpdatePayload,
  TX_START: isTxStartPayload,
  TX_STOP: isTxStopPayload,
  WATCHING_UPDATE: isWatchingUpdatePayload,
  QUALITY_UPDATE: isQualityUpdatePayload,
  MOD_REMOVE: isModRemovePayload,
  OWNER_TRANSFER: isOwnerTransferPayload,
  LEAVE: isLeavePayload,
  PING: isPingPayload,
  PONG: isPingPayload,
  CURSOR_MOVE: isCursorMovePayload,
  CURSOR_END: isCursorEndPayload,
  MEDIA_CUT: isMediaCutPayload
}

/** Verifica apenas a casca do envelope, sem olhar o payload. */
export function isEnvelope(value: unknown): value is Envelope {
  return (
    isRecord(value) &&
    value['v'] === PROTOCOL_VERSION &&
    isOneOf(value['type'], MESSAGE_TYPES) &&
    isString(value['from']) &&
    isFiniteNumber(value['ts']) &&
    'payload' in value
  )
}

// ---------------------------------------------------------------------------
// Validacao de entrada (regra geral de rejeicao da secao 5.A)
// ---------------------------------------------------------------------------

export type EnvelopeRejectReason =
  | 'not_an_envelope'
  | 'version_mismatch'
  | 'unknown_type'
  | 'invalid_payload'
  | 'from_mismatch'

export type EnvelopeValidation =
  | { ok: true; message: ProtocolMessage; from: string; ts: number; seq: number | null }
  | { ok: false; reason: EnvelopeRejectReason }

/**
 * Aplica a regra geral de rejeicao: envelope malformado, versao diferente, type
 * desconhecido, payload invalido ou `from` divergente do peerId REAL da conexao
 * (`expectedFrom`) devolvem motivo de descarte em vez de mensagem.
 */
export function validateEnvelope(raw: unknown, expectedFrom: string): EnvelopeValidation {
  if (!isRecord(raw)) return { ok: false, reason: 'not_an_envelope' }
  if (raw['v'] !== PROTOCOL_VERSION) return { ok: false, reason: 'version_mismatch' }
  if (!isOneOf(raw['type'], MESSAGE_TYPES)) return { ok: false, reason: 'unknown_type' }
  if (!isString(raw['from']) || !isFiniteNumber(raw['ts']) || !('payload' in raw)) {
    return { ok: false, reason: 'not_an_envelope' }
  }
  if (raw['from'] !== expectedFrom) return { ok: false, reason: 'from_mismatch' }

  const type = raw['type']
  const guard = PAYLOAD_GUARDS[type]
  const payload: unknown = raw['payload']
  if (!guard(payload)) return { ok: false, reason: 'invalid_payload' }

  // D20: `seq` invalido vale como ausente; nunca rejeita o envelope.
  const rawSeq = raw['seq']
  const seq =
    typeof rawSeq === 'number' && Number.isSafeInteger(rawSeq) && rawSeq > 0 ? rawSeq : null

  return {
    ok: true,
    message: { type, payload } as ProtocolMessage,
    from: raw['from'],
    ts: raw['ts'],
    seq
  }
}

/** Monta o envelope de saida de uma mensagem. */
export function createEnvelope<K extends MessageType>(
  type: K,
  payload: PayloadByType[K],
  from: string,
  now: number,
  seq?: number
): Envelope<PayloadByType[K]> {
  return seq === undefined
    ? { v: PROTOCOL_VERSION, type, from, ts: now, payload }
    : { v: PROTOCOL_VERSION, type, from, ts: now, payload, seq }
}
