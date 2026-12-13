import { describe, expect, it } from 'vitest'
import { PRESET_LIST } from '@shared/presets'
import {
  createEnvelope,
  isCursorEndPayload,
  isCursorMovePayload,
  isEnvelope,
  isJoinRejectPayload,
  isJoinRequestPayload,
  isMediaCutPayload,
  isQualityUpdatePayload,
  isRosterMember,
  isRosterUpdatePayload,
  isTxStartPayload,
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  validateEnvelope
} from '@shared/protocol'

const member = {
  peerId: 'p1',
  installId: 'i1',
  nickname: 'Pontin',
  joinedAt: 10,
  isOwner: true
}

describe('protocol / envelope', () => {
  it('createEnvelope produz a casca da secao 5.A', () => {
    const envelope = createEnvelope('PING', { seq: 3 }, 'p1', 1234)
    expect(envelope).toEqual({
      v: PROTOCOL_VERSION,
      type: 'PING',
      from: 'p1',
      ts: 1234,
      payload: { seq: 3 }
    })
    expect(isEnvelope(envelope)).toBe(true)
  })

  it('createEnvelope com seq inclui o campo e sem seq e identico ao de antes (D20)', () => {
    expect(createEnvelope('PING', { seq: 3 }, 'p1', 1234, 7)).toEqual({
      v: PROTOCOL_VERSION,
      type: 'PING',
      from: 'p1',
      ts: 1234,
      payload: { seq: 3 },
      seq: 7
    })
    expect('seq' in createEnvelope('PING', { seq: 3 }, 'p1', 1234)).toBe(false)
  })

  it('validateEnvelope devolve seq valido e trata seq invalido como ausente (D20)', () => {
    const base = createEnvelope('PING', { seq: 3 }, 'p1', 1234)
    const ok = validateEnvelope({ ...base, seq: 42 }, 'p1')
    expect(ok.ok && ok.seq).toBe(42)
    const absent = validateEnvelope(base, 'p1')
    expect(absent.ok && absent.seq).toBe(null)
    for (const seq of ['5', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
      const result = validateEnvelope({ ...base, seq }, 'p1')
      expect(result.ok, `seq ${String(seq)}`).toBe(true)
      expect(result.ok && result.seq, `seq ${String(seq)}`).toBe(null)
    }
    const extra = validateEnvelope({ ...base, seq: 2, futuro: 'x' }, 'p1')
    expect(extra.ok).toBe(true)
  })

  it('isEnvelope rejeita cascas invalidas', () => {
    expect(isEnvelope(null)).toBe(false)
    expect(isEnvelope([])).toBe(false)
    expect(isEnvelope({ v: 2, type: 'PING', from: 'p', ts: 1, payload: {} })).toBe(false)
    expect(isEnvelope({ v: 1, type: 'NOPE', from: 'p', ts: 1, payload: {} })).toBe(false)
    expect(isEnvelope({ v: 1, type: 'PING', from: 1, ts: 1, payload: {} })).toBe(false)
    expect(isEnvelope({ v: 1, type: 'PING', from: 'p', ts: 'agora', payload: {} })).toBe(false)
    expect(isEnvelope({ v: 1, type: 'PING', from: 'p', ts: 1 })).toBe(false)
  })

  it('cobre todos os 18 tipos da secao 5.A (17 + MEDIA_CUT do celular)', () => {
    expect(MESSAGE_TYPES).toHaveLength(18)
    expect(MESSAGE_TYPES).toContain('MEDIA_CUT')
    expect(MESSAGE_TYPES).toContain('JOIN_REQUEST')
    expect(MESSAGE_TYPES).toContain('OWNER_TRANSFER')
    expect(MESSAGE_TYPES).toContain('QUALITY_UPDATE')
    expect(MESSAGE_TYPES).toContain('CURSOR_MOVE')
    expect(MESSAGE_TYPES).toContain('CURSOR_END')
  })
})

describe('protocol / validateEnvelope (base da matriz 5c)', () => {
  it('aceita mensagem valida com from batendo com a conexao real', () => {
    const raw = createEnvelope('HELLO', { nickname: 'Leo', joinedAt: 5 }, 'p2', 99)
    const result = validateEnvelope(raw, 'p2')
    expect(result).toEqual({
      ok: true,
      message: { type: 'HELLO', payload: { nickname: 'Leo', joinedAt: 5 } },
      from: 'p2',
      ts: 99,
      seq: null
    })
  })

  it('rejeita from divergente do peerId real da conexao', () => {
    const forged = createEnvelope('MOD_REMOVE', { mode: 'ban' }, 'dono-falsificado', 1)
    expect(validateEnvelope(forged, 'p9')).toEqual({ ok: false, reason: 'from_mismatch' })
  })

  it('rejeita versao diferente', () => {
    const raw = { ...createEnvelope('PING', { seq: 1 }, 'p1', 1), v: 2 }
    expect(validateEnvelope(raw, 'p1')).toEqual({ ok: false, reason: 'version_mismatch' })
  })

  it('rejeita type desconhecido', () => {
    const raw = { v: 1, type: 'HACK', from: 'p1', ts: 1, payload: {} }
    expect(validateEnvelope(raw, 'p1')).toEqual({ ok: false, reason: 'unknown_type' })
  })

  it('rejeita nao-objeto', () => {
    expect(validateEnvelope('texto', 'p1')).toEqual({ ok: false, reason: 'not_an_envelope' })
    expect(validateEnvelope(null, 'p1')).toEqual({ ok: false, reason: 'not_an_envelope' })
    expect(validateEnvelope([], 'p1')).toEqual({ ok: false, reason: 'not_an_envelope' })
  })

  it('rejeita payload malformado por tipo', () => {
    const cases: Array<[string, unknown]> = [
      ['TX_START', { txId: 'a', presetId: 'p4k_120', hasAudio: true, sourceKind: 'screen', sourceLabel: 'x', startedAt: 1 }],
      ['TX_STOP', { txId: 'a', reason: 'porque_sim' }],
      ['MOD_REMOVE', { mode: 'exile' }],
      ['QUALITY_UPDATE', { level: 'otimo', rttMs: 1, inboundBitrateKbps: null }],
      ['WATCHING_UPDATE', { watchingTxId: 42 }],
      ['OWNER_TRANSFER', { newOwnerPeerId: '', rosterVersion: 2 }],
      ['HELLO', { nickname: 'x' }],
      ['PING', { seq: 'um' }],
      ['JOIN_REQUEST', { nickname: 'x', memberPeerId: '', installId: 'i' }]
    ]
    for (const [type, payload] of cases) {
      const raw = { v: 1, type, from: 'p1', ts: 1, payload }
      expect(validateEnvelope(raw, 'p1')).toEqual({ ok: false, reason: 'invalid_payload' })
    }
  })

  /*
   * Documenta a compatibilidade so-pra-frente dos presets: quem nao conhece o id
   * descarta o TX_START inteiro como `invalid_payload`. E o que um cliente antigo
   * faz ao receber `p1080_30_hq` / `p1080_60_hq`.
   */
  it('TX_START com preset desconhecido vira invalid_payload', () => {
    const raw = {
      v: 1,
      type: 'TX_START',
      from: 'p1',
      ts: 1,
      payload: {
        txId: 't1',
        presetId: 'p1080_30_hq_do_futuro',
        hasAudio: true,
        sourceKind: 'screen',
        sourceLabel: 'Tela 1',
        startedAt: 1
      }
    }
    expect(validateEnvelope(raw, 'p1')).toEqual({ ok: false, reason: 'invalid_payload' })
  })

  it('aceita payloads validos de todos os tipos do mesh', () => {
    const valid: Array<[string, unknown]> = [
      ['HELLO', { nickname: 'a', joinedAt: 1 }],
      [
        'ROSTER_UPDATE',
        {
          rosterVersion: 2,
          ownerPeerId: 'p1',
          members: [member],
          banList: [{ installId: 'i9', nickname: 'x' }],
          lastChange: { kind: 'join', targetPeerId: 'p2' }
        }
      ],
      ['NICKNAME_UPDATE', { nickname: 'novo' }],
      [
        'TX_START',
        {
          txId: 't1',
          presetId: 'p1080_60',
          hasAudio: false,
          sourceKind: 'window',
          sourceLabel: 'VLC',
          startedAt: 7
        }
      ],
      ['TX_STOP', { txId: 't1', reason: 'source_switch' }],
      ['WATCHING_UPDATE', { watchingTxId: null }],
      ['QUALITY_UPDATE', { level: 'medium', rttMs: 120, inboundBitrateKbps: 900 }],
      ['MOD_REMOVE', { mode: 'kick' }],
      ['OWNER_TRANSFER', { newOwnerPeerId: 'p2', rosterVersion: 9 }],
      ['LEAVE', {}],
      ['PONG', { seq: 4 }]
    ]
    for (const [type, payload] of valid) {
      const raw = { v: 1, type, from: 'p1', ts: 1, payload }
      const result = validateEnvelope(raw, 'p1')
      expect(result.ok, `esperava aceitar ${type}`).toBe(true)
    }
  })
})

describe('protocol / type guards de entidades', () => {
  it('isRosterMember exige todos os campos', () => {
    expect(isRosterMember(member)).toBe(true)
    expect(isRosterMember({ ...member, peerId: '' })).toBe(false)
    expect(isRosterMember({ ...member, joinedAt: 'ontem' })).toBe(false)
    expect(isRosterMember({ ...member, isOwner: 'sim' })).toBe(false)
    expect(isRosterMember(undefined)).toBe(false)
  })

  it('isRosterUpdatePayload valida a lista inteira de membros', () => {
    const good = {
      rosterVersion: 1,
      ownerPeerId: 'p1',
      members: [member],
      banList: [],
      lastChange: { kind: 'timeout', targetPeerId: 'p2' }
    }
    expect(isRosterUpdatePayload(good)).toBe(true)
    expect(isRosterUpdatePayload({ ...good, members: [member, { peerId: 'x' }] })).toBe(false)
    expect(isRosterUpdatePayload({ ...good, lastChange: { kind: 'explode', targetPeerId: 'p' } })).toBe(
      false
    )
  })

  it('isTxStartPayload aceita exatamente os presets do seletor', () => {
    const base = {
      txId: 't',
      hasAudio: true,
      sourceKind: 'screen',
      sourceLabel: 'Tela 1',
      startedAt: 1
    }
    for (const preset of PRESET_LIST) {
      expect(isTxStartPayload({ ...base, presetId: preset.id }), preset.id).toBe(true)
    }
    expect(isTxStartPayload({ ...base, presetId: 'p1440_144' })).toBe(false)
    // Um id "quase certo" tambem cai: a lista e fechada, nao um prefixo.
    expect(isTxStartPayload({ ...base, presetId: 'p1080_30_ultra' })).toBe(false)
  })

  it('presets de alta qualidade passam pela validacao do TX_START', () => {
    const base = {
      txId: 't',
      hasAudio: true,
      sourceKind: 'screen',
      sourceLabel: 'Tela 1',
      startedAt: 1
    }
    expect(isTxStartPayload({ ...base, presetId: 'p1080_30_hq' })).toBe(true)
    expect(isTxStartPayload({ ...base, presetId: 'p1080_60_hq' })).toBe(true)
  })
})

// --- campos aditivos da video-codec-upgrade (RNF-06/AC-24) ------------------
//
// Os dois campos novos sao OPCIONAIS e de tipo ABERTO. A regra que estes casos
// protegem: um valor DESCONHECIDO nunca pode invalidar a mensagem inteira, senao
// um cliente futuro cegaria este aqui (LESSONS 2026-08-25, preset novo).

describe('protocol / campos opcionais de codec', () => {
  const txStart = {
    txId: 't',
    presetId: 'p720_30',
    hasAudio: false,
    sourceKind: 'screen',
    sourceLabel: 'Tela 1',
    startedAt: 1
  }
  const quality = { level: 'good', rttMs: 30, inboundBitrateKbps: 1_000 }

  it('isTxStartPayload aceita SEM videoCodec (cliente antigo)', () => {
    expect(isTxStartPayload(txStart)).toBe(true)
  })

  it('isTxStartPayload aceita videoCodec conhecido E desconhecido', () => {
    expect(isTxStartPayload({ ...txStart, videoCodec: 'AV1' })).toBe(true)
    // Um cliente futuro pode anunciar um nome que este aqui nao conhece.
    expect(isTxStartPayload({ ...txStart, videoCodec: 'H265' })).toBe(true)
  })

  it('isTxStartPayload rejeita videoCodec que nao e string', () => {
    expect(isTxStartPayload({ ...txStart, videoCodec: 42 })).toBe(false)
    expect(isTxStartPayload({ ...txStart, videoCodec: ['AV1'] })).toBe(false)
  })

  it('isQualityUpdatePayload aceita SEM decodes (cliente antigo)', () => {
    expect(isQualityUpdatePayload(quality)).toBe(true)
    expect(isQualityUpdatePayload({ ...quality, inboundBitrateKbps: null })).toBe(true)
  })

  it('isQualityUpdatePayload aceita decodes com nomes desconhecidos', () => {
    expect(isQualityUpdatePayload({ ...quality, decodes: ['AV1', 'VP8'] })).toBe(true)
    expect(isQualityUpdatePayload({ ...quality, decodes: ['H265', 'AV2'] })).toBe(true)
    expect(isQualityUpdatePayload({ ...quality, decodes: [] })).toBe(true)
  })

  it('isQualityUpdatePayload rejeita decodes que nao e array de string', () => {
    expect(isQualityUpdatePayload({ ...quality, decodes: 'VP9' })).toBe(false)
    expect(isQualityUpdatePayload({ ...quality, decodes: ['VP9', 3] })).toBe(false)
    expect(isQualityUpdatePayload({ ...quality, decodes: { a: 1 } })).toBe(false)
  })

  it('nenhum enum fechado do protocolo mudou', () => {
    // 18 = os 17 de antes + MEDIA_CUT (mobile-viewer, so enviado a celular).
    expect(MESSAGE_TYPES).toHaveLength(18)
    expect(MESSAGE_TYPES).not.toContain('CODEC_HELLO')
    expect(PROTOCOL_VERSION).toBe(1)
  })
})

// --- mensagens de cursor da viewer-cursors (RF-16/RNF-03/AC-33) -------------
//
// Fronteira deliberada: os guards deste arquivo sao ESTRUTURAIS e nao semanticos.
// `isCursorMovePayload` aceita `x: 5` de proposito; quem descarta valor fora da
// faixa e o CursorHub, em silencio e sem derrubar a conexao. Se o guard
// rejeitasse, uma posicao absurda viraria `invalid_payload` e o Mesh logaria uma
// linha por mensagem, a 25 por segundo.

describe('protocol / mensagens de cursor', () => {
  const move = { txId: 'a', x: 0.3, y: 0.6 }

  it('isCursorMovePayload aceita um payload bem formado', () => {
    expect(isCursorMovePayload(move)).toBe(true)
    expect(isCursorMovePayload({ ...move, x: 0, y: 1 })).toBe(true)
  })

  it('isCursorMovePayload ACEITA valor fora da faixa [0..1]', () => {
    // A checagem de faixa e semantica e vive no CursorHub (matriz 5c).
    expect(isCursorMovePayload({ ...move, x: 5 })).toBe(true)
    expect(isCursorMovePayload({ ...move, y: -1 })).toBe(true)
  })

  it('isCursorMovePayload rejeita tipo errado, txId vazio e campo ausente', () => {
    expect(isCursorMovePayload({ ...move, x: '0.3' })).toBe(false)
    expect(isCursorMovePayload({ ...move, txId: '' })).toBe(false)
    expect(isCursorMovePayload({ txId: 'a', x: 0.3 })).toBe(false)
    expect(isCursorMovePayload({ ...move, x: NaN })).toBe(false)
    expect(isCursorMovePayload({ ...move, y: Infinity })).toBe(false)
    expect(isCursorMovePayload(null)).toBe(false)
    expect(isCursorMovePayload([])).toBe(false)
  })

  it('isCursorEndPayload exige apenas um txId nao vazio', () => {
    expect(isCursorEndPayload({ txId: 'a' })).toBe(true)
    expect(isCursorEndPayload({ txId: '' })).toBe(false)
    expect(isCursorEndPayload({})).toBe(false)
    expect(isCursorEndPayload(null)).toBe(false)
  })

  it('isTxStartPayload trata pointers como aditivo BOOLEANO', () => {
    const txStart = {
      txId: 't',
      presetId: 'p720_30',
      hasAudio: false,
      sourceKind: 'screen',
      sourceLabel: 'Tela 1',
      startedAt: 1
    }
    // Sem o campo = cliente antigo, e continua valido.
    expect(isTxStartPayload(txStart)).toBe(true)
    expect(isTxStartPayload({ ...txStart, pointers: true })).toBe(true)
    expect(isTxStartPayload({ ...txStart, pointers: false })).toBe(true)
    // Nada de enum aqui: so booleano passa.
    expect(isTxStartPayload({ ...txStart, pointers: 'sim' })).toBe(false)
    expect(isTxStartPayload({ ...txStart, pointers: 1 })).toBe(false)
    expect(isTxStartPayload({ ...txStart, pointers: null })).toBe(false)
  })

  it('validateEnvelope aceita CURSOR_MOVE valido e recusa payload malformado', () => {
    const good = createEnvelope('CURSOR_MOVE', move, 'p2', 7)
    expect(validateEnvelope(good, 'p2')).toEqual({
      ok: true,
      message: { type: 'CURSOR_MOVE', payload: move },
      from: 'p2',
      ts: 7,
      seq: null
    })
    const bad = createEnvelope('CURSOR_MOVE', { ...move, x: '0.3' } as never, 'p2', 7)
    expect(validateEnvelope(bad, 'p2')).toEqual({ ok: false, reason: 'invalid_payload' })
  })

  it('validateEnvelope aceita CURSOR_END valido', () => {
    const envelope = createEnvelope('CURSOR_END', { txId: 'a' }, 'p2', 8)
    expect(validateEnvelope(envelope, 'p2')).toEqual({
      ok: true,
      message: { type: 'CURSOR_END', payload: { txId: 'a' } },
      from: 'p2',
      ts: 8,
      seq: null
    })
  })

  it('um tipo DESCONHECIDO para na casca, com unknown_type', () => {
    // Prova viva da compat de cliente antigo (RNF-03/AC-33): quem nao conhece
    // CURSOR_MOVE falha em `isOneOf(type, MESSAGE_TYPES)` ANTES de qualquer
    // guard de payload, descarta so aquele envelope e NAO fecha a conexao.
    const envelope = { ...createEnvelope('CURSOR_MOVE', move, 'p2', 9), type: 'CURSOR_SOMETHING' }
    expect(validateEnvelope(envelope, 'p2')).toEqual({ ok: false, reason: 'unknown_type' })
  })
})

// --- mobile-viewer Feature 7.1: campos aditivos (P1, P2, P7) -----------------

describe('protocol / tipo de cliente e reentrada (aditivos)', () => {
  const hash43 = 'A'.repeat(42) + '_'
  const request = { nickname: 'Cel', memberPeerId: 'm-new', installId: 'i-cel' }

  it('JOIN_REQUEST antigo (so os 3 campos) continua valido', () => {
    expect(isJoinRequestPayload(request)).toBe(true)
  })

  it('JOIN_REQUEST aceita clientKind conhecido, desconhecido e ate 16 chars', () => {
    expect(isJoinRequestPayload({ ...request, clientKind: 'mobile' })).toBe(true)
    expect(isJoinRequestPayload({ ...request, clientKind: 'tablet' })).toBe(true)
    expect(isJoinRequestPayload({ ...request, clientKind: 'x'.repeat(16) })).toBe(true)
    expect(isJoinRequestPayload({ ...request, clientKind: 'x'.repeat(17) })).toBe(false)
    expect(isJoinRequestPayload({ ...request, clientKind: 1 })).toBe(false)
  })

  it('JOIN_REQUEST: rejoinKeyHash so base64url de 43 chars', () => {
    expect(isJoinRequestPayload({ ...request, rejoinKeyHash: hash43 })).toBe(true)
    expect(isJoinRequestPayload({ ...request, rejoinKeyHash: hash43 + 'A' })).toBe(false)
    expect(isJoinRequestPayload({ ...request, rejoinKeyHash: 'A'.repeat(42) + '=' })).toBe(false)
    expect(isJoinRequestPayload({ ...request, rejoinKeyHash: 'A'.repeat(42) + '+' })).toBe(false)
  })

  it('JOIN_REQUEST: rejoin com 1 a 2 provas bem formadas', () => {
    const proof = { previousPeerId: 'm-old', key: hash43 }
    expect(isJoinRequestPayload({ ...request, rejoin: [proof] })).toBe(true)
    expect(isJoinRequestPayload({ ...request, rejoin: [proof, proof] })).toBe(true)
    expect(isJoinRequestPayload({ ...request, rejoin: [] })).toBe(false)
    expect(isJoinRequestPayload({ ...request, rejoin: [proof, proof, proof] })).toBe(false)
    expect(isJoinRequestPayload({ ...request, rejoin: [{ ...proof, previousPeerId: '' }] })).toBe(
      false
    )
    expect(isJoinRequestPayload({ ...request, rejoin: [{ ...proof, key: 'curta' }] })).toBe(false)
    expect(isJoinRequestPayload({ ...request, rejoin: proof })).toBe(false)
  })

  it('JOIN_REQUEST malformado nos campos novos vira invalid_payload no envelope', () => {
    const envelope = createEnvelope('JOIN_REQUEST', { ...request, clientKind: 7 } as never, 'm-new', 1)
    expect(validateEnvelope(envelope, 'm-new')).toEqual({ ok: false, reason: 'invalid_payload' })
  })

  it('RosterMember aceita os opcionais ausentes ou string e recusa outro tipo', () => {
    expect(isRosterMember(member)).toBe(true)
    expect(isRosterMember({ ...member, clientKind: 'mobile', rejoinKeyHash: hash43 })).toBe(true)
    expect(isRosterMember({ ...member, clientKind: 'tablet' })).toBe(true)
    expect(isRosterMember({ ...member, clientKind: 3 })).toBe(false)
    expect(isRosterMember({ ...member, rejoinKeyHash: null })).toBe(false)
  })

  it('ROSTER_UPDATE de dono novo valida no guard ANTIGO (campos extras ignorados)', () => {
    // Guard antigo = so os 5 campos obrigatorios; replicado aqui para provar a
    // compat de cliente v0.5.2 com o roster novo.
    const oldIsRosterMember = (value: Record<string, unknown>): boolean =>
      typeof value['peerId'] === 'string' &&
      typeof value['installId'] === 'string' &&
      typeof value['nickname'] === 'string' &&
      typeof value['joinedAt'] === 'number' &&
      typeof value['isOwner'] === 'boolean'
    expect(oldIsRosterMember({ ...member, clientKind: 'mobile', rejoinKeyHash: hash43 })).toBe(true)
  })

  it('MEDIA_CUT: txId nao vazio e reason string ate 32', () => {
    expect(isMediaCutPayload({ txId: 't1', reason: 'sender_cpu' })).toBe(true)
    expect(isMediaCutPayload({ txId: 't1', reason: 'r'.repeat(32) })).toBe(true)
    expect(isMediaCutPayload({ txId: 't1', reason: 'r'.repeat(33) })).toBe(false)
    expect(isMediaCutPayload({ txId: '', reason: 'sender_cpu' })).toBe(false)
    expect(isMediaCutPayload({ txId: 't1' })).toBe(false)
    const envelope = createEnvelope('MEDIA_CUT', { txId: 't1', reason: 'sender_cpu' }, 'tx', 3)
    expect(validateEnvelope(envelope, 'tx')).toMatchObject({ ok: true })
  })

  it('envelope antigo (sem seq, sem campos novos) continua valido', () => {
    const envelope = createEnvelope('JOIN_REQUEST', request, 'm-new', 1)
    expect(envelope).toEqual({ v: 1, type: 'JOIN_REQUEST', from: 'm-new', ts: 1, payload: request })
    expect(validateEnvelope(envelope, 'm-new')).toMatchObject({ ok: true, seq: null })
  })
})

// --- mobile-viewer Feature 7.4: outdated_member e QUALITY_UPDATE.clientKind ---

describe('protocol / regra de versao (7.4)', () => {
  it('JOIN_REJECT outdated_member com e sem nicknames; limites de tamanho', () => {
    expect(isJoinRejectPayload({ reason: 'outdated_member' })).toBe(true)
    expect(isJoinRejectPayload({ reason: 'outdated_member', nicknames: ['Leo'] })).toBe(true)
    expect(isJoinRejectPayload({ reason: 'outdated_member', nicknames: ['x'.repeat(25)] })).toBe(
      false
    )
    expect(
      isJoinRejectPayload({ reason: 'outdated_member', nicknames: Array(9).fill('a') })
    ).toBe(false)
    expect(isJoinRejectPayload({ reason: 'outdated_member', nicknames: [1] })).toBe(false)
    expect(isJoinRejectPayload({ reason: 'room_full' })).toBe(true)
  })

  it('QUALITY_UPDATE aceita clientKind opcional ate 16 chars', () => {
    const quality = { level: 'good', rttMs: 10, inboundBitrateKbps: null }
    expect(isQualityUpdatePayload(quality)).toBe(true)
    expect(isQualityUpdatePayload({ ...quality, clientKind: 'mobile' })).toBe(true)
    expect(isQualityUpdatePayload({ ...quality, clientKind: 'x'.repeat(17) })).toBe(false)
    expect(isQualityUpdatePayload({ ...quality, clientKind: 2 })).toBe(false)
  })
})
