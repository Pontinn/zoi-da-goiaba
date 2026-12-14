import { beforeAll, describe, expect, it } from 'vitest'
import {
  createEnvelope,
  isJoinRejectPayload,
  PROTOCOL_VERSION,
  type RosterMember
} from '@shared/protocol'
import { admit, type AdmissionContext } from '@renderer/core/admission'
import { createRejoinKey, hashRejoinKey } from '@renderer/services/rejoin-key'

function member(peerId: string, joinedAt: number, isOwner = false): RosterMember {
  return {
    peerId,
    installId: `install-${peerId}`,
    nickname: peerId,
    joinedAt,
    isOwner
  }
}

function context(overrides: Partial<AdmissionContext> = {}): AdmissionContext {
  return {
    roomMeta: { code: 'sala-teste', limit: 3, createdAt: 1_000 },
    rosterVersion: 4,
    ownerPeerId: 'owner',
    members: [member('owner', 1_000, true)],
    banList: [],
    now: 5_000,
    ...overrides
  }
}

function joinRequest(overrides: Partial<{ nickname: string; memberPeerId: string; installId: string }> = {}) {
  return createEnvelope(
    'JOIN_REQUEST',
    {
      nickname: 'Pontin',
      memberPeerId: 'peer-new',
      installId: 'install-new',
      ...overrides
    },
    'peer-new',
    4_000
  )
}

describe('admission / caminho feliz (RF-06)', () => {
  it('aceita e devolve o snapshot do roster ja com o novo membro', () => {
    const decision = admit(joinRequest(), context())
    expect('accept' in decision).toBe(true)
    if (!('accept' in decision)) return
    expect(decision.accept.rosterVersion).toBe(5)
    expect(decision.accept.ownerPeerId).toBe('owner')
    expect(decision.accept.members.map((entry) => entry.peerId)).toEqual(['owner', 'peer-new'])
    expect(decision.member).toMatchObject({
      peerId: 'peer-new',
      installId: 'install-new',
      nickname: 'Pontin',
      joinedAt: 5_000,
      isOwner: false
    })
    expect(decision.accept.roomMeta.code).toBe('sala-teste')
  })

  it('aplica trim no nickname recebido', () => {
    const decision = admit(joinRequest({ nickname: '   Leo   ' }), context())
    expect('accept' in decision && decision.member.nickname).toBe('Leo')
  })
})

describe('admission / capacidade (RF-07)', () => {
  it('aceita enquanto ha vaga (o dono conta na capacidade)', () => {
    const ctx = context({ members: [member('owner', 1, true), member('b', 2)] })
    expect('accept' in admit(joinRequest(), ctx)).toBe(true)
  })

  it('rejeita room_full no limite exato', () => {
    const ctx = context({
      members: [member('owner', 1, true), member('b', 2), member('c', 3)]
    })
    expect(admit(joinRequest(), ctx)).toEqual({ reject: { reason: 'room_full' } })
  })

  it('reingresso do MESMO peerId nao consome vaga nova', () => {
    const ctx = context({
      members: [member('owner', 1, true), member('b', 2), member('peer-new', 3)]
    })
    const decision = admit(joinRequest(), ctx)
    expect('accept' in decision).toBe(true)
    if (!('accept' in decision)) return
    expect(decision.accept.members).toHaveLength(3)
    // joinedAt original preservado: a antiguidade na eleicao nao e resetada.
    expect(decision.member.joinedAt).toBe(3)
  })
})

describe('admission / ban list por installId (RF-08)', () => {
  it('rejeita banned mesmo com peerId novo', () => {
    const ctx = context({ banList: [{ installId: 'install-new', nickname: 'Pontin' }] })
    expect(admit(joinRequest({ memberPeerId: 'outro-peer' }), ctx)).toEqual({
      reject: { reason: 'banned' }
    })
  })

  it('comparacao de installId e exata (case-sensitive)', () => {
    const ctx = context({ banList: [{ installId: 'INSTALL-NEW', nickname: 'Pontin' }] })
    expect('accept' in admit(joinRequest(), ctx)).toBe(true)
  })

  it('quem so levou kick (nao esta na ban list) entra de volta (RF-32)', () => {
    const ctx = context({ banList: [{ installId: 'install-outro', nickname: 'Outro' }] })
    expect('accept' in admit(joinRequest(), ctx)).toBe(true)
  })
})

describe('admission / rejeicoes de protocolo', () => {
  it('rejeita version_mismatch', () => {
    const raw = { ...joinRequest(), v: PROTOCOL_VERSION + 1 }
    expect(admit(raw, context())).toEqual({ reject: { reason: 'version_mismatch' } })
  })

  it('rejeita payload invalido', () => {
    const raw = { ...joinRequest(), payload: { nickname: 'x' } }
    expect(admit(raw, context())).toEqual({ reject: { reason: 'invalid_payload' } })
  })

  it('rejeita nickname vazio', () => {
    expect(admit(joinRequest({ nickname: '   ' }), context())).toEqual({
      reject: { reason: 'invalid_payload' }
    })
  })

  it('rejeita qualquer outro type no door', () => {
    const raw = createEnvelope('HELLO', { nickname: 'x', joinedAt: 1 }, 'peer-new', 1)
    expect(admit(raw, context())).toEqual({ reject: { reason: 'invalid_payload' } })
  })

  it('rejeita entradas nao-objeto', () => {
    expect(admit(null, context())).toEqual({ reject: { reason: 'invalid_payload' } })
    expect(admit('JOIN_REQUEST', context())).toEqual({ reject: { reason: 'invalid_payload' } })
    expect(admit([], context())).toEqual({ reject: { reason: 'invalid_payload' } })
  })

  it('banimento tem precedencia sobre sala cheia', () => {
    const ctx = context({
      members: [member('owner', 1, true), member('b', 2), member('c', 3)],
      banList: [{ installId: 'install-new', nickname: 'Pontin' }]
    })
    expect(admit(joinRequest(), ctx)).toEqual({ reject: { reason: 'banned' } })
  })
})

// --- mobile-viewer Feature 7.2: reentrada com prova de posse -----------------

describe('admission / reentrada do celular substitui o fantasma (7.2)', () => {
  const KEY = createRejoinKey()
  const OTHER_KEY = createRejoinKey()
  let keyHash = ''

  beforeAll(async () => {
    keyHash = await hashRejoinKey(KEY)
  })

  function fullRoom(): RosterMember[] {
    const members = [member('owner', 1_000, true)]
    for (let index = 1; index <= 6; index += 1) members.push(member(`pc-${index}`, 1_000 + index))
    members.push({
      peerId: 'cel-old',
      installId: 'install-cel',
      nickname: 'Cel',
      joinedAt: 2_000,
      isOwner: false,
      clientKind: 'mobile',
      rejoinKeyHash: keyHash
    })
    return members
  }

  function rejoinRequest(
    proofs: Array<{ previousPeerId: string; key: string }>,
    overrides: Record<string, unknown> = {}
  ) {
    return createEnvelope(
      'JOIN_REQUEST',
      {
        nickname: 'Cel',
        memberPeerId: 'cel-new',
        installId: 'install-cel',
        clientKind: 'mobile',
        rejoinKeyHash: 'N'.repeat(43),
        rejoin: proofs,
        ...overrides
      },
      'cel-new',
      4_000
    )
  }

  async function hashes(proofs: Array<{ previousPeerId: string; key: string }>) {
    return Promise.all(
      proofs.map(async (proof) => ({
        previousPeerId: proof.previousPeerId,
        hash: await hashRejoinKey(proof.key)
      }))
    )
  }

  async function run(
    proofs: Array<{ previousPeerId: string; key: string }>,
    overrides: Partial<AdmissionContext> = {},
    requestOverrides: Record<string, unknown> = {}
  ) {
    return admit(
      rejoinRequest(proofs, requestOverrides),
      context({
        roomMeta: { code: 'sala-teste', limit: 8, createdAt: 1_000 },
        members: fullRoom(),
        rejoinHashesOfRequest: await hashes(proofs),
        ...overrides
      })
    )
  }

  it('sala 8/8 + chave correta: aceita sem room_full, 8 membros, fantasma fora', async () => {
    const decision = await run([{ previousPeerId: 'cel-old', key: KEY }])
    expect('accept' in decision).toBe(true)
    if (!('accept' in decision)) return
    expect(decision.replacedPeerId).toBe('cel-old')
    expect(decision.accept.members).toHaveLength(8)
    expect(decision.accept.members.map((entry) => entry.peerId)).not.toContain('cel-old')
    expect(decision.member).toMatchObject({
      peerId: 'cel-new',
      installId: 'install-cel',
      joinedAt: 2_000,
      isOwner: false,
      clientKind: 'mobile',
      rejoinKeyHash: 'N'.repeat(43)
    })
  })

  it('a segunda prova da lista tambem vale (JOIN_ACCEPT anterior perdido)', async () => {
    const decision = await run([
      { previousPeerId: 'cel-perdido', key: OTHER_KEY },
      { previousPeerId: 'cel-old', key: KEY }
    ])
    expect('accept' in decision && decision.replacedPeerId).toBe('cel-old')
  })

  it('chave errada nunca substitui: entrada comum, room_full na sala cheia', async () => {
    const decision = await run([{ previousPeerId: 'cel-old', key: OTHER_KEY }])
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('peer reivindicando o hash de OUTRO membro (installId diferente) nunca substitui', async () => {
    const decision = await run(
      [{ previousPeerId: 'cel-old', key: KEY }],
      {},
      { installId: 'install-intruso' }
    )
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('hash do contexto que nao bate com o previousPeerId da prova e ignorado', async () => {
    const decision = admit(
      rejoinRequest([{ previousPeerId: 'cel-old', key: OTHER_KEY }]),
      context({
        roomMeta: { code: 'sala-teste', limit: 8, createdAt: 1_000 },
        members: fullRoom(),
        rejoinHashesOfRequest: [{ previousPeerId: 'pc-1', hash: keyHash }]
      })
    )
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('fantasma que e o dono nunca e substituido', async () => {
    const members = fullRoom().map((entry) =>
      entry.peerId === 'owner' ? { ...entry, installId: 'install-cel', rejoinKeyHash: keyHash } : entry
    )
    const decision = await run([{ previousPeerId: 'owner', key: KEY }], { members })
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('previousPeerId igual ao novo peerId segue o fluxo atual de reingresso', async () => {
    const members = fullRoom().map((entry) =>
      entry.peerId === 'cel-old' ? { ...entry, peerId: 'cel-new' } : entry
    )
    const decision = await run([{ previousPeerId: 'cel-new', key: KEY }], { members })
    expect('accept' in decision).toBe(true)
    if (!('accept' in decision)) return
    expect(decision.replacedPeerId).toBeUndefined()
    expect(decision.accept.members).toHaveLength(8)
  })

  it('banido tentando reentrar recebe banned antes de qualquer substituicao', async () => {
    const decision = await run([{ previousPeerId: 'cel-old', key: KEY }], {
      banList: [{ installId: 'install-cel', nickname: 'Cel' }]
    })
    expect(decision).toEqual({ reject: { reason: 'banned' } })
  })

  it('replay da chave antiga apos a substituicao nao bate com o hash novo', async () => {
    const first = await run([{ previousPeerId: 'cel-old', key: KEY }])
    if (!('accept' in first)) throw new Error('esperava aceite')
    // Segunda reentrada concorrente / replay: o roster agora tem o membro novo
    // com o hash da sessao NOVA; a chave velha nao prova nada.
    const replay = admit(
      createEnvelope(
        'JOIN_REQUEST',
        {
          nickname: 'Cel',
          memberPeerId: 'cel-replay',
          installId: 'install-cel',
          clientKind: 'mobile',
          rejoin: [{ previousPeerId: 'cel-new', key: KEY }]
        },
        'cel-replay',
        4_100
      ),
      context({
        roomMeta: { code: 'sala-teste', limit: 8, createdAt: 1_000 },
        members: first.accept.members,
        rejoinHashesOfRequest: [{ previousPeerId: 'cel-new', hash: keyHash }]
      })
    )
    expect(replay).toEqual({ reject: { reason: 'room_full' } })
  })

  it('segunda reentrada concorrente com a mesma prova nao acha mais o fantasma', async () => {
    const first = await run([{ previousPeerId: 'cel-old', key: KEY }])
    if (!('accept' in first)) throw new Error('esperava aceite')
    const second = admit(
      rejoinRequest([{ previousPeerId: 'cel-old', key: KEY }], { memberPeerId: 'cel-other' }),
      context({
        roomMeta: { code: 'sala-teste', limit: 8, createdAt: 1_000 },
        members: first.accept.members,
        rejoinHashesOfRequest: await hashes([{ previousPeerId: 'cel-old', key: KEY }])
      })
    )
    expect(second).toEqual({ reject: { reason: 'room_full' } })
  })

  it('hash nao calculavel (null) vira entrada comum', async () => {
    const decision = await run([{ previousPeerId: 'cel-old', key: KEY }], {
      rejoinHashesOfRequest: [{ previousPeerId: 'cel-old', hash: null }]
    })
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('fantasma sem rejoinKeyHash gravado (PC) nunca e substituido', async () => {
    const members = fullRoom().map((entry) => {
      if (entry.peerId !== 'cel-old') return entry
      const { rejoinKeyHash: _ignored, ...rest } = entry
      return rest
    })
    const decision = await run([{ previousPeerId: 'cel-old', key: KEY }], { members })
    expect(decision).toEqual({ reject: { reason: 'room_full' } })
  })

  it('membro novo comum grava clientKind e rejoinKeyHash; PC antigo sem os campos', () => {
    const fresh = admit(
      createEnvelope(
        'JOIN_REQUEST',
        {
          nickname: 'Cel',
          memberPeerId: 'cel-x',
          installId: 'install-x',
          clientKind: 'mobile',
          rejoinKeyHash: 'H'.repeat(43)
        },
        'cel-x',
        1
      ),
      context()
    )
    expect('accept' in fresh && fresh.member).toMatchObject({
      clientKind: 'mobile',
      rejoinKeyHash: 'H'.repeat(43)
    })
    const old = admit(joinRequest(), context())
    expect('accept' in old && Object.keys(old.member).sort()).toEqual(
      ['installId', 'isOwner', 'joinedAt', 'nickname', 'peerId']
    )
  })

  it('createRejoinKey gera 43 chars base64url distintos e o hash tambem tem 43', async () => {
    expect(KEY).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(KEY).not.toBe(OTHER_KEY)
    expect(keyHash).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(keyHash).not.toBe(KEY)
  })
})

// --- mobile-viewer Feature 7.4 caso 1: dono novo recusa o celular ------------

describe('admission / celular em sala com PC desatualizado (7.4 caso 1)', () => {
  function request(clientKind?: string) {
    return createEnvelope(
      'JOIN_REQUEST',
      {
        nickname: 'Cel',
        memberPeerId: 'cel',
        installId: 'install-cel',
        ...(clientKind !== undefined ? { clientKind } : {})
      },
      'cel',
      1
    )
  }

  it('celular + membro desatualizado conhecido -> outdated_member com apelidos, sem aceite', () => {
    const decision = admit(request('mobile'), context({ outdatedMemberNicknames: ['Leo'] }))
    expect(decision).toEqual({ reject: { reason: 'outdated_member', nicknames: ['Leo'] } })
  })

  it('lista vazia (membro desconhecido ou que anunciou clientKind) -> aceito', () => {
    const decision = admit(request('mobile'), context({ outdatedMemberNicknames: [] }))
    expect('accept' in decision).toBe(true)
    expect('accept' in decision && decision.member.clientKind).toBe('mobile')
  })

  it('PC candidato (novo ou antigo) nunca recebe outdated_member', () => {
    for (const kind of ['desktop', 'tablet', undefined]) {
      const decision = admit(request(kind), context({ outdatedMemberNicknames: ['Leo'] }))
      expect('accept' in decision).toBe(true)
    }
  })

  it('apelidos limitados a 8 de ate 24 chars (cabem no validador do candidato)', () => {
    const many = Array.from({ length: 10 }, (_, index) => `${'x'.repeat(30)}${index}`)
    const decision = admit(request('mobile'), context({ outdatedMemberNicknames: many }))
    if (!('reject' in decision)) throw new Error('esperava recusa')
    expect(decision.reject.nicknames).toHaveLength(8)
    expect(decision.reject.nicknames?.every((nickname) => nickname.length === 24)).toBe(true)
    expect(isJoinRejectPayload(decision.reject)).toBe(true)
  })

  it('banido continua recebendo banned (banimento vem antes)', () => {
    const decision = admit(
      request('mobile'),
      context({
        outdatedMemberNicknames: ['Leo'],
        banList: [{ installId: 'install-cel', nickname: 'Cel' }]
      })
    )
    expect(decision).toEqual({ reject: { reason: 'banned' } })
  })
})
