// Admissao no door peer (SPEC 5.A + 5c): decide JOIN_ACCEPT ou JOIN_REJECT.
// Modulo puro; a autoridade e SEMPRE o cliente do dono.
import { CLIENT_KIND_MOBILE } from '@shared/config'
import {
  isJoinRequestPayload,
  OUTDATED_NICKNAME_MAX_LENGTH,
  OUTDATED_NICKNAMES_MAX,
  PROTOCOL_VERSION,
  type BanEntry,
  type JoinAcceptPayload,
  type JoinRejectPayload,
  type JoinRequestPayload,
  type RoomMeta,
  type RosterMember
} from '@shared/protocol'

export interface AdmissionContext {
  roomMeta: RoomMeta
  rosterVersion: number
  ownerPeerId: string
  members: readonly RosterMember[]
  banList: readonly BanEntry[]
  /** epoch ms injetado (mantem a funcao pura e testavel). */
  now: number
  /**
   * Reentrada (Feature 7.2): sha256 de cada `rejoin[i].key` do pedido, na mesma
   * ordem, calculado pela Session ANTES do `admit` (que segue sincrono e puro).
   * `hash: null` = nao calculavel (vale como chave errada).
   */
  rejoinHashesOfRequest?: ReadonlyArray<{ previousPeerId: string; hash: string | null }>
  /**
   * Feature 7.4 caso 1: apelidos dos membros que o DONO sabe, por evidencia
   * positiva, estarem com versao antiga (calculado pela Session). Celular
   * candidato com lista nao vazia e recusado com `outdated_member`.
   */
  outdatedMemberNicknames?: readonly string[]
}

export type AdmissionDecision =
  | { accept: JoinAcceptPayload; member: RosterMember; replacedPeerId?: string }
  | { reject: JoinRejectPayload }

/**
 * Avalia o envelope BRUTO recebido no door peer. Recebe o raw (nao a mensagem ja
 * validada) porque so aqui a diferenca entre `version_mismatch` e
 * `invalid_payload` importa para a resposta ao candidato.
 */
export function admit(raw: unknown, context: AdmissionContext): AdmissionDecision {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { reject: { reason: 'invalid_payload' } }
  }
  const envelope = raw as Record<string, unknown>

  if (envelope['v'] !== PROTOCOL_VERSION) {
    return { reject: { reason: 'version_mismatch' } }
  }
  if (envelope['type'] !== 'JOIN_REQUEST') {
    return { reject: { reason: 'invalid_payload' } }
  }

  const payload: unknown = envelope['payload']
  if (!isJoinRequestPayload(payload)) {
    return { reject: { reason: 'invalid_payload' } }
  }
  const nickname = payload.nickname.trim()
  if (nickname.length === 0) {
    return { reject: { reason: 'invalid_payload' } }
  }

  // Banimento e chaveado pelo installId, comparacao exata (RF-08/RF-33).
  if (context.banList.some((entry) => entry.installId === payload.installId)) {
    return { reject: { reason: 'banned' } }
  }

  // Feature 7.4 caso 1: celular nao entra em sala com PC desatualizado
  // conhecido. Decidido ANTES de qualquer OWNER_ADMIT: nada entra no roster.
  // PC candidato nunca recebe este motivo (enum fechado no cliente antigo).
  const outdated = context.outdatedMemberNicknames ?? []
  if (payload.clientKind === CLIENT_KIND_MOBILE && outdated.length > 0) {
    return {
      reject: {
        reason: 'outdated_member',
        nicknames: outdated
          .slice(0, OUTDATED_NICKNAMES_MAX)
          .map((nickname) => nickname.slice(0, OUTDATED_NICKNAME_MAX_LENGTH))
      }
    }
  }

  const existing = context.members.find((member) => member.peerId === payload.memberPeerId)

  // Reentrada com prova de posse (5c regra 2): substitui o fantasma SO se a
  // chave confere com o hash gravado na admissao dele, mesmo installId, e o
  // fantasma nao e o dono nem o proprio peer. No maximo UM por admissao.
  const ghost = existing ? undefined : findRejoinGhost(payload, context)
  if (ghost) {
    const replacement: RosterMember = {
      peerId: payload.memberPeerId,
      installId: payload.installId,
      nickname,
      joinedAt: ghost.joinedAt,
      isOwner: false,
      ...optionalFields(payload)
    }
    // A vaga do fantasma e reaproveitada: a checagem de capacidade usa a lista
    // JA sem ele.
    const remaining = context.members.filter((member) => member.peerId !== ghost.peerId)
    if (remaining.length >= context.roomMeta.limit) {
      return { reject: { reason: 'room_full' } }
    }
    return {
      accept: {
        roomMeta: context.roomMeta,
        rosterVersion: context.rosterVersion + 1,
        ownerPeerId: context.ownerPeerId,
        members: [...remaining, replacement],
        banList: [...context.banList]
      },
      member: replacement,
      replacedPeerId: ghost.peerId
    }
  }

  // Capacidade conta o proprio dono (RF-07). Um reingresso do MESMO peerId nao
  // consome vaga nova.
  if (!existing && context.members.length >= context.roomMeta.limit) {
    return { reject: { reason: 'room_full' } }
  }

  const member: RosterMember = existing
    ? { ...existing, nickname, installId: payload.installId }
    : {
        peerId: payload.memberPeerId,
        installId: payload.installId,
        nickname,
        joinedAt: context.now,
        isOwner: false,
        ...optionalFields(payload)
      }

  const members = existing
    ? context.members.map((current) => (current.peerId === member.peerId ? member : current))
    : [...context.members, member]

  return {
    accept: {
      roomMeta: context.roomMeta,
      rosterVersion: context.rosterVersion + 1,
      ownerPeerId: context.ownerPeerId,
      members,
      banList: [...context.banList]
    },
    member
  }
}

/** Campos aditivos do candidato copiados para o roster (so quando vieram). */
function optionalFields(
  payload: JoinRequestPayload
): Pick<RosterMember, 'clientKind' | 'rejoinKeyHash'> {
  const fields: Pick<RosterMember, 'clientKind' | 'rejoinKeyHash'> = {}
  if (payload.clientKind !== undefined) fields.clientKind = payload.clientKind
  if (payload.rejoinKeyHash !== undefined) fields.rejoinKeyHash = payload.rejoinKeyHash
  return fields
}

/**
 * Primeiro item de `rejoin` (na ordem do pedido) cujo fantasma prova a posse.
 * O hash comparado e o do ROSTER (gravado pelo dono na admissao do fantasma),
 * nunca um valor que o candidato escolhe agora.
 */
function findRejoinGhost(
  payload: JoinRequestPayload,
  context: AdmissionContext
): RosterMember | undefined {
  const proofs = payload.rejoin ?? []
  const hashes = context.rejoinHashesOfRequest ?? []
  for (const [index, proof] of proofs.entries()) {
    const computed = hashes[index]
    if (!computed || computed.previousPeerId !== proof.previousPeerId) continue
    if (computed.hash === null) continue
    const ghost = context.members.find((member) => member.peerId === proof.previousPeerId)
    if (
      ghost &&
      ghost.installId === payload.installId &&
      typeof ghost.rejoinKeyHash === 'string' &&
      ghost.rejoinKeyHash.length > 0 &&
      ghost.rejoinKeyHash === computed.hash &&
      ghost.peerId !== context.ownerPeerId &&
      ghost.peerId !== payload.memberPeerId
    ) {
      return ghost
    }
  }
  return undefined
}
