// Sonda de portas da Parte B do mobile-viewer (criterio D19, RF-B01..RF-B05).
//
// Mede, pelo SISTEMA OPERACIONAL, quantos sockets a arvore de processos de uma
// instancia segura, e complementa com o censo JS de RTCPeerConnection/WebSocket.
// Os cenarios sao longos (dezenas de minutos) e por isso so rodam pelo script
// dedicado `npm run test:e2e:leak` (que liga `ZOI_E2E_LEAK=1`): o `test:e2e`
// de sempre continua com a mesma duracao.
//
// As assercoes de igualdade sao `expect.soft` de proposito: a serie inteira
// precisa ser medida e gravada mesmo quando um ponto vaza (na Sprint 1 o
// vermelho e o RESULTADO, registrado no SPIKE-RESULTS).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  backToHome,
  closeInstance,
  createRoom,
  expectRoster,
  joinRoom,
  launchInstance,
  leaveRoom,
  moderate,
  pace,
  participantCard,
  signalingIsReachable,
  startTransmission,
  stopTransmission,
  TIMEOUTS,
  uniqueRoomCode,
  type ZoiInstance
} from './helpers/zoi-app'
import {
  appProcessesAlive,
  osSockets,
  readNetCensus,
  settledSnapshot,
  snapshot,
  waitGhostFreeRoster,
  type NetSnapshot,
  type OsSockets,
  type SettledSnapshot
} from './helpers/net-probe'

const LEAK_ENABLED = process.env['ZOI_E2E_LEAK'] === '1'
const SERIES_DIR = join(__dirname, '..', '..', 'test-results', 'net-probe')
/** Repeticoes por cenario (10 no criterio; menor so para depurar a spec). */
const CYCLES = Number(process.env['ZOI_E2E_LEAK_CYCLES'] ?? '10') || 10
/** Tentativas por serie no cenario de entrada que falha. */
const FAILED_JOIN_ATTEMPTS = 5

/** Buckets que o criterio D19 compara (tcpSignaling depende da M1). */
const CRITERION_KEYS = ['udp', 'tcpOther', 'rtcAlive', 'wsAlive'] as const

const OWNER = 'Pontin'
const PROBED = 'Bruna'
const SECOND_TX = 'Caio'
const VISITOR = 'Duda'

/** Grava uma serie em `test-results/net-probe/<cenario>.json`. */
function writeSeries(scenario: string, data: unknown): void {
  mkdirSync(SERIES_DIR, { recursive: true })
  writeFileSync(join(SERIES_DIR, `${scenario}.json`), JSON.stringify(data, null, 2), 'utf8')
}

function pick(value: NetSnapshot): Record<string, number> {
  return {
    udp: value.udp,
    udpMdns: value.udpMdns,
    tcpOther: value.tcpOther,
    tcpSignaling: value.tcpSignaling,
    tcpLocal: value.tcpLocal,
    rtcAlive: value.rtcAlive,
    wsAlive: value.wsAlive
  }
}

/** Asserta (soft) que os buckets do criterio voltaram ao valor de referencia. */
function expectSameAs(label: string, actual: NetSnapshot, reference: NetSnapshot): void {
  for (const key of CRITERION_KEYS) {
    expect.soft(actual[key], `${label}: ${key}`).toBe(reference[key])
  }
}

type UdpEndpoint = OsSockets['udp'][number]

/** Porta do responder mDNS do Chromium, fora do criterio (como em `udp`). */
const MDNS_PORT = 5353

function udpKey(endpoint: UdpEndpoint): string {
  return `${endpoint.OwningProcess}|${endpoint.LocalAddress}|${endpoint.LocalPort}`
}

/** Chaves pid|endereco|porta dos endpoints UDP do criterio (sem mDNS). */
function udpKeys(endpoints: readonly UdpEndpoint[]): string[] {
  return endpoints
    .filter((endpoint) => endpoint.LocalPort !== MDNS_PORT)
    .map(udpKey)
    .sort()
}

function isWildcard(address: string): boolean {
  return address === '0.0.0.0' || address === '::'
}

/**
 * Endpoint UDP persistente da M4 (primeiro uso de WebRTC): o UNICO endpoint
 * curinga (`0.0.0.0`/`::`, fora do mDNS) da base, identificado por pid + porta.
 * Com zero ou mais de um curinga na base nao ha excecao (devolve null).
 */
function persistentWildcardKey(base: readonly UdpEndpoint[]): string | null {
  const wildcards = base.filter(
    (endpoint) => endpoint.LocalPort !== MDNS_PORT && isWildcard(endpoint.LocalAddress)
  )
  const only = wildcards.length === 1 ? wildcards[0] : undefined
  return only ? udpKey(only) : null
}

/**
 * Comparacao por CONJUNTO dos endpoints UDP (decisao do orquestrador, regra
 * da M5 no SPIKE-RESULTS): (1) nenhum endpoint no fim que nao existia na base;
 * (2) o unico que pode faltar no fim e o curinga persistente da base, porque o
 * controle M5 mostrou que ele some sozinho sem churn. Qualquer outra
 * diferenca falha.
 */
function expectSameUdpSet(
  label: string,
  base: readonly UdpEndpoint[],
  end: readonly UdpEndpoint[]
): void {
  const baseKeys = new Set(udpKeys(base))
  const endKeys = new Set(udpKeys(end))
  const allowedMissing = persistentWildcardKey(base)
  const added = [...endKeys].filter((key) => !baseKeys.has(key))
  const missing = [...baseKeys].filter((key) => !endKeys.has(key) && key !== allowedMissing)
  expect.soft(added, `${label}: udp novo no fim`).toEqual([])
  expect.soft(missing, `${label}: udp sumido no fim`).toEqual([])
}

/** Igualdade estrita dos buckets do criterio, exceto `udp` (comparado por conjunto). */
function expectSameExceptUdp(label: string, actual: NetSnapshot, reference: NetSnapshot): void {
  for (const key of CRITERION_KEYS) {
    if (key === 'udp') continue
    expect.soft(actual[key], `${label}: ${key}`).toBe(reference[key])
  }
}

function logPoint(scenario: string, label: string, value: SettledSnapshot): void {
  console.log(
    `[net-probe] ${scenario} ${label}: ${JSON.stringify(pick(value))} acomodou=${value.settled} em ${value.settledInMs}ms`
  )
}

/** Abre o player da transmissao de `nickname` e espera o video aparecer. */
async function watchTransmissionOf(viewer: ZoiInstance, nickname: string): Promise<void> {
  const thumb = viewer.page.getByTestId('stream-thumb').filter({ hasText: nickname })
  await expect(thumb).toHaveCount(1, { timeout: TIMEOUTS.media })
  await thumb.first().click()
  await expect(viewer.page.getByTestId('player')).toBeVisible({ timeout: TIMEOUTS.media })
  await expect(viewer.page.getByTestId('waiting-overlay')).toHaveCount(0, {
    timeout: TIMEOUTS.media
  })
  await pace()
}

/** Volta do player para a grade da sala. */
async function backToGrid(viewer: ZoiInstance): Promise<void> {
  await viewer.page.getByTestId('player-back').click()
  await expect(viewer.page.getByTestId('player')).toHaveCount(0)
}

/**
 * Um ciclo do medido: entra, assiste a transmissao de A, troca para a de C e
 * sai. E tambem o `warmUp` (passo 5c): o primeiro ciclo e descartado para que
 * recursos criados no primeiro uso de WebRTC ja existam na base (ver M4).
 */
async function probedCycle(
  probed: ZoiInstance,
  code: string,
  members: string[],
  whileWatching?: () => Promise<void>
): Promise<void> {
  await joinRoom(probed, code)
  await expectRoster(probed, members)
  await watchTransmissionOf(probed, OWNER)
  if (whileWatching) await whileWatching()
  await backToGrid(probed)
  await watchTransmissionOf(probed, SECOND_TX)
  await backToGrid(probed)
  await leaveRoom(probed)
}

/**
 * Evidencia de uma parada no meio de um cenario: todas as linhas de console de
 * cada instancia, o resumo da sala de cada uma (`__zoiDebug.roomSummary`) e o
 * censo, gravados em `test-results/net-probe/<nome>.json`.
 */
async function dumpStall(name: string, instances: ZoiInstance[]): Promise<void> {
  const dump: Record<string, unknown> = {}
  for (const instance of instances) {
    const summary = await instance.page
      .evaluate('window.__zoiDebug?.roomSummary?.() ?? null')
      .catch((error: unknown) => `falha: ${String(error)}`)
    const census = await readNetCensus(instance).catch(() => null)
    // D20: contadores e trilha da corrida de direcao do mesh.
    const meshStats = await instance.page
      .evaluate('window.__zoiDebug?.meshStats?.() ?? null')
      .catch(() => null)
    const meshTrace = await instance.page
      .evaluate('window.__zoiDebug?.meshTrace?.() ?? null')
      .catch(() => null)
    dump[instance.label] = {
      summary,
      census,
      meshStats,
      meshTrace,
      consoleLines: instance.consoleLines
    }
  }
  writeSeries(name, dump)
}

/** Entradas do cenario D20 (AC-B14). */
const D20_JOINS = Number(process.env['ZOI_E2E_D20_JOINS'] ?? '40') || 40
/** Modo medicao da prova 5.1b: parada e registrada e a serie continua. */
const D20_MEASURE = process.env['ZOI_E2E_D20_MEASURE'] === '1'
/** Prazo para quem entra ver uma transmissao que ja estava no ar. */
const TX_VISIBLE_AFTER_JOIN_MS = 15_000

type MeshStatsRead = Record<string, number> | null

async function readMeshStats(instance: ZoiInstance): Promise<MeshStatsRead> {
  return (await instance.page
    .evaluate('window.__zoiDebug?.meshStats?.() ?? null')
    .catch(() => null)) as MeshStatsRead
}

async function readEffectCounts(instance: ZoiInstance): Promise<Record<string, number>> {
  return ((await instance.page
    .evaluate('window.__zoiDebug?.effectCounts?.() ?? null')
    .catch(() => null)) ?? {}) as Record<string, number>
}

function effectDelta(
  before: Record<string, number>,
  after: Record<string, number>,
  key: string
): number {
  return (after[key] ?? 0) - (before[key] ?? 0)
}

function statsDelta(before: MeshStatsRead, after: MeshStatsRead): MeshStatsRead {
  if (before === null || after === null) return null
  const delta: Record<string, number> = {}
  for (const key of Object.keys(after)) delta[key] = (after[key] ?? 0) - (before[key] ?? 0)
  return delta
}

/** Transmissoes remotas no estado de `instance`, por peerId do transmissor. */
async function remoteTransmissionsByPeer(instance: ZoiInstance): Promise<Record<string, number>> {
  const summary = (await instance.page.evaluate('window.__zoiDebug?.roomSummary?.() ?? null')) as {
    selfPeerId: string
    transmissions: { peerId: string }[]
  } | null
  const counts: Record<string, number> = {}
  if (!summary) return counts
  for (const transmission of summary.transmissions) {
    if (transmission.peerId === summary.selfPeerId) continue
    counts[transmission.peerId] = (counts[transmission.peerId] ?? 0) + 1
  }
  return counts
}

/** Tenta entrar `attempts` vezes num codigo que deve FALHAR, pela UI real. */
async function failJoins(probed: ZoiInstance, code: string, attempts: number): Promise<void> {
  const { page } = probed
  await page.getByTestId('home-join').click()
  for (let attempt = 0; attempt < attempts; attempt++) {
    const input = page.getByTestId('join-code-input')
    await input.fill('')
    await input.fill(code)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.getByTestId('join-room-submit').click()
    await expect(page.getByRole('alert')).toBeVisible({ timeout: TIMEOUTS.room })
  }
  await page.getByRole('button', { name: 'Voltar' }).click()
  await expect(page.getByTestId('greeting')).toBeVisible()
}

test.describe('sonda de portas (D19)', () => {
  test.skip(!LEAK_ENABLED, 'so roda por `npm run test:e2e:leak` (ZOI_E2E_LEAK=1)')

  const opened: ZoiInstance[] = []

  async function open(label: string, nickname: string): Promise<ZoiInstance> {
    const instance = await launchInstance(label, nickname, { netCensus: true })
    opened.push(instance)
    return instance
  }

  async function kill(instance: ZoiInstance): Promise<void> {
    const index = opened.indexOf(instance)
    if (index >= 0) opened.splice(index, 1)
    await closeInstance(instance, { kill: true })
  }

  test.beforeAll(async () => {
    test.skip(
      !(await signalingIsReachable()),
      'servidor publico do PeerJS (0.peerjs.com) inacessivel: sem sinalizacao nao ha sala para medir'
    )
  })

  test.afterEach(async () => {
    for (const instance of opened.splice(0).reverse()) await closeInstance(instance)
  })

  test('sonda: leitura na Home devolve numeros coerentes', async () => {
    const probed = await open('P', 'Sonda')

    const census = await readNetCensus(probed)
    const first = await snapshot(probed)
    const settled = await settledSnapshot(probed)
    const raw = await osSockets(settled.pids)
    writeSeries('home-probe', {
      censusType: census === null ? 'ausente' : 'function',
      first,
      settled,
      raw
    })
    console.log(`[net-probe] home raw: ${JSON.stringify(raw)}`)
    console.log(`[net-probe] home: ${JSON.stringify({ census, first, settled })}`)

    expect(first.pids.length).toBeGreaterThan(0)
    // O Playwright abre a porta de depuracao em loopback: a arvore SEMPRE tem
    // pelo menos esse socket, entao zero aqui e sonda quebrada, nao app limpo.
    expect(first.tcpLocal + first.tcpOther + first.tcpSignaling + first.udp).toBeGreaterThan(0)
  })

  test('ciclo: entrar, assistir duas transmissoes e sair volta ao base', async () => {
    test.setTimeout(25 * 60_000)
    const code = uniqueRoomCode('leak-cycle')
    const owner = await open('A', OWNER)
    const second = await open('C', SECOND_TX)
    const probed = await open('B', PROBED)

    await createRoom(owner, code)
    await joinRoom(second, code)
    await expectRoster(owner, [OWNER, SECOND_TX])
    await startTransmission(owner)
    await startTransmission(second)

    const home = await settledSnapshot(probed)
    logPoint('ciclo', 'home-antes-do-warmup', home)
    const homeUdp = (await osSockets(home.pids)).udp
    // M0: o censo so prova que envolve os objetos do app se contar algo em sala.
    let inRoom: NetSnapshot | null = null
    await probedCycle(probed, code, [OWNER, SECOND_TX, PROBED], async () => {
      inRoom = await snapshot(probed)
      console.log(`[net-probe] ciclo em-sala-assistindo: ${JSON.stringify(pick(inRoom))}`)
    })
    const afterWarmUp = await settledSnapshot(probed)
    logPoint('ciclo', 'apos-warmup', afterWarmUp)
    const afterWarmUpUdp = (await osSockets(afterWarmUp.pids)).udp
    console.log(
      `[net-probe] ciclo udp home=${JSON.stringify(homeUdp)} apos-warmup=${JSON.stringify(afterWarmUpUdp)}`
    )

    const base = await settledSnapshot(probed)
    logPoint('ciclo', 'base', base)
    const series: SettledSnapshot[] = []
    const record = (): void =>
      writeSeries('cycle', { home, homeUdp, inRoom, afterWarmUp, afterWarmUpUdp, base, series })
    for (let cycle = 1; cycle <= CYCLES; cycle++) {
      try {
        await probedCycle(probed, code, [OWNER, SECOND_TX, PROBED])
      } catch (error) {
        await dumpStall(`cycle-stall-${cycle}`, [owner, second, probed])
        throw error
      }
      const after = await settledSnapshot(probed)
      logPoint('ciclo', `apos-${cycle}`, after)
      series.push(after)
      record()
    }

    for (const [index, after] of series.entries()) expectSameAs(`ciclo ${index + 1}`, after, base)
    const firstAfter = series[0]
    const lastAfter = series[series.length - 1]
    if (firstAfter && lastAfter) expectSameAs('ciclo final x ciclo 1', lastAfter, firstAfter)
  })

  test('D20: quem entra sempre ve a transmissao ja no ar (40 entradas)', async () => {
    test.setTimeout(40 * 60_000)
    const code = uniqueRoomCode('leak-d20')
    const owner = await open('C', OWNER)
    const member = await open('A', SECOND_TX)
    const probed = await open('B', PROBED)
    const transmitters: Array<{ instance: ZoiInstance; nick: string }> = [
      { instance: member, nick: SECOND_TX },
      { instance: owner, nick: OWNER }
    ]

    await createRoom(owner, code)
    await joinRoom(member, code)
    await expectRoster(owner, [OWNER, SECOND_TX])
    await startTransmission(owner)
    await startTransmission(member)

    // warmUp: uma volta de B descartada (recursos do primeiro uso de WebRTC).
    await joinRoom(probed, code)
    await expectRoster(probed, [OWNER, SECOND_TX, PROBED])
    for (const { nick } of transmitters) {
      await expect(probed.page.getByTestId('stream-thumb').filter({ hasText: nick })).toHaveCount(
        1,
        { timeout: TIMEOUTS.media }
      )
    }
    await leaveRoom(probed)
    await waitGhostFreeRoster([owner, member], 2)

    const probedBase = await settledSnapshot(probed)
    const ownerBase = await settledSnapshot(owner)
    const memberBase = await settledSnapshot(member)
    logPoint('d20', 'B-base', probedBase)
    logPoint('d20', 'C-base', ownerBase)
    logPoint('d20', 'A-base', memberBase)
    const baseUdp = {
      C: (await osSockets(ownerBase.pids)).udp,
      A: (await osSockets(memberBase.pids)).udp
    }

    const joins: unknown[] = []
    const d19: Array<{ join: number; probed: SettledSnapshot }> = []
    let stalls = 0
    const record = (): void =>
      writeSeries('d20-joins', {
        measure: D20_MEASURE,
        joinsPlanned: D20_JOINS,
        stalls,
        probedBase,
        ownerBase,
        memberBase,
        d19,
        joins
      })

    for (let join = 1; join <= D20_JOINS; join++) {
      const effectsBefore = {
        A: await readEffectCounts(member),
        B: await readEffectCounts(probed),
        C: await readEffectCounts(owner)
      }
      const statsBefore = {
        A: await readMeshStats(member),
        B: await readMeshStats(probed),
        C: await readMeshStats(owner)
      }

      await joinRoom(probed, code)
      await expectRoster(probed, [OWNER, SECOND_TX, PROBED])
      const joinedAt = Date.now()

      const latencyMs: Record<string, number | null> = {}
      let stalled = false
      for (const { nick } of transmitters) {
        const thumb = probed.page.getByTestId('stream-thumb').filter({ hasText: nick })
        try {
          await expect(thumb).toHaveCount(1, { timeout: TX_VISIBLE_AFTER_JOIN_MS })
          latencyMs[nick] = Date.now() - joinedAt
        } catch (error) {
          stalled = true
          stalls += 1
          await dumpStall(`d20-stall-${join}`, [member, probed, owner])
          if (!D20_MEASURE) {
            record()
            throw error
          }
          // Modo medicao: apareceu tarde ou nunca?
          const late = await expect(thumb)
            .toHaveCount(1, { timeout: TIMEOUTS.media })
            .then(() => true)
            .catch(() => false)
          latencyMs[nick] = late ? Date.now() - joinedAt : null
          console.log(`[net-probe] d20 parada na volta ${join}: ${nick} tarde=${late}`)
        }
      }

      const effectsInRoom = await readEffectCounts(probed)
      const probedSounds = effectDelta(effectsBefore.B, effectsInRoom, 'sound:transmitting')
      const transmissionsSeen = {
        A: await remoteTransmissionsByPeer(member),
        C: await remoteTransmissionsByPeer(owner)
      }

      await leaveRoom(probed)

      const effectsAfter = { A: await readEffectCounts(member), C: await readEffectCounts(owner) }
      const statsAfter = {
        A: await readMeshStats(member),
        B: await readMeshStats(probed),
        C: await readMeshStats(owner)
      }
      const repeated = {
        A: {
          sound: effectDelta(effectsBefore.A, effectsAfter.A, 'sound:transmitting'),
          toast: effectDelta(
            effectsBefore.A,
            effectsAfter.A,
            `toast:${OWNER} comecou a transmitir.`
          )
        },
        C: {
          sound: effectDelta(effectsBefore.C, effectsAfter.C, 'sound:transmitting'),
          toast: effectDelta(
            effectsBefore.C,
            effectsAfter.C,
            `toast:${SECOND_TX} comecou a transmitir.`
          )
        }
      }
      joins.push({
        join,
        stalled,
        latencyMs,
        probedSounds,
        transmissionsSeen,
        repeated,
        meshStatsDelta: {
          A: statsDelta(statsBefore.A, statsAfter.A),
          B: statsDelta(statsBefore.B, statsAfter.B),
          C: statsDelta(statsBefore.C, statsAfter.C)
        }
      })
      record()

      if (!D20_MEASURE) {
        expect(probedSounds, `volta ${join}: sound:transmitting em B`).toBe(2)
        for (const [label, counts] of Object.entries(transmissionsSeen)) {
          const values = Object.values(counts)
          expect(values, `volta ${join}: transmissoes remotas em ${label}`).toEqual([1])
        }
        for (const [label, deltas] of Object.entries(repeated)) {
          expect(deltas, `volta ${join}: som/toast repetido em ${label}`).toEqual({
            sound: 0,
            toast: 0
          })
        }
      }

      if (join % 10 === 0) {
        const after = await settledSnapshot(probed)
        logPoint('d20', `B-apos-${join}`, after)
        d19.push({ join, probed: after })
        record()
        if (!D20_MEASURE) expectSameAs(`d20 B apos ${join}`, after, probedBase)
      }
    }

    await waitGhostFreeRoster([owner, member], 2)
    const ownerEnd = await settledSnapshot(owner)
    const memberEnd = await settledSnapshot(member)
    logPoint('d20', 'C-fim', ownerEnd)
    logPoint('d20', 'A-fim', memberEnd)
    const endUdp = {
      C: (await osSockets(ownerEnd.pids)).udp,
      A: (await osSockets(memberEnd.pids)).udp
    }
    writeSeries('d20-joins-end', { ownerEnd, memberEnd, baseUdp, endUdp })
    console.log(`[net-probe] d20 paradas=${stalls} em ${D20_JOINS} entradas`)
    if (!D20_MEASURE) {
      // A e C ficam na sala: udp por conjunto de endpoints (regra da M5),
      // os demais buckets com igualdade estrita.
      expectSameExceptUdp('d20 C no fim', ownerEnd, ownerBase)
      expectSameExceptUdp('d20 A no fim', memberEnd, memberBase)
      expectSameUdpSet('d20 C no fim', baseUdp.C, endUdp.C)
      expectSameUdpSet('d20 A no fim', baseUdp.A, endUdp.A)
    }
  })

  // M5 (controle da regra do fim de A/C no D20): mesma sala de 3 instancias e
  // mesmo preparo do D20 ate a base, depois NENHUMA entrada/saida. Observa se o
  // endpoint curinga persistente de A e de C some sozinho. Medicao; so roda com
  // `ZOI_E2E_M5=1`.
  test('M5 controle: sala parada, o curinga persistente de A/C some sozinho?', async () => {
    test.skip(process.env['ZOI_E2E_M5'] !== '1', 'controle M5: so com ZOI_E2E_M5=1')
    const capMs = Number(process.env['ZOI_E2E_M5_CAP_MS'] ?? '420000') || 420_000
    test.setTimeout(capMs + 5 * 60_000)
    const code = uniqueRoomCode('leak-m5')
    const owner = await open('C', OWNER)
    const member = await open('A', SECOND_TX)
    const probed = await open('B', PROBED)

    await createRoom(owner, code)
    await joinRoom(member, code)
    await expectRoster(owner, [OWNER, SECOND_TX])
    await startTransmission(owner)
    await startTransmission(member)
    // Mesmo warmUp do D20 (antes da base).
    await joinRoom(probed, code)
    await expectRoster(probed, [OWNER, SECOND_TX, PROBED])
    for (const nick of [SECOND_TX, OWNER]) {
      await expect(probed.page.getByTestId('stream-thumb').filter({ hasText: nick })).toHaveCount(
        1,
        { timeout: TIMEOUTS.media }
      )
    }
    await leaveRoom(probed)
    await waitGhostFreeRoster([owner, member], 2)

    const ownerBase = await settledSnapshot(owner)
    const memberBase = await settledSnapshot(member)
    const base = {
      C: (await osSockets(ownerBase.pids)).udp,
      A: (await osSockets(memberBase.pids)).udp
    }
    const wildcard = { C: persistentWildcardKey(base.C), A: persistentWildcardKey(base.A) }
    const startedAt = Date.now()
    const timeline: Array<Record<string, unknown>> = []
    const goneAt: Record<'A' | 'C', number | null> = { A: null, C: null }
    const record = (): void =>
      writeSeries('m5-control', { capMs, ownerBase, memberBase, base, wildcard, goneAt, timeline })
    record()

    while (Date.now() - startedAt < capMs) {
      await new Promise((resolve) => setTimeout(resolve, 15_000))
      const now = {
        C: (await osSockets(ownerBase.pids)).udp,
        A: (await osSockets(memberBase.pids)).udp
      }
      const point: Record<string, unknown> = { atMs: Date.now() - startedAt }
      for (const label of ['A', 'C'] as const) {
        const baseKeys = new Set(udpKeys(base[label]))
        const keys = new Set(udpKeys(now[label]))
        point[label] = {
          udp: keys.size,
          added: [...keys].filter((key) => !baseKeys.has(key)),
          missing: [...baseKeys].filter((key) => !keys.has(key))
        }
        const key = wildcard[label]
        if (key !== null && goneAt[label] === null && !keys.has(key)) {
          goneAt[label] = Date.now() - startedAt
        }
      }
      timeline.push(point)
      record()
      console.log(`[net-probe] m5 ${JSON.stringify(point)}`)
      if (goneAt.A !== null && goneAt.C !== null) break
    }
    const ownerEnd = await snapshot(owner)
    const memberEnd = await snapshot(member)
    writeSeries('m5-control', {
      capMs,
      ownerBase,
      memberBase,
      base,
      wildcard,
      goneAt,
      timeline,
      ownerEnd,
      memberEnd
    })
    console.log(
      `[net-probe] m5 curinga=${JSON.stringify(wildcard)} sumiu=${JSON.stringify(goneAt)}`
    )
  })

  test('churn: membros entram, saem e caem na mesma sala sem acumular', async () => {
    test.setTimeout(40 * 60_000)
    const code = uniqueRoomCode('leak-churn')
    const owner = await open('A', OWNER)
    const probed = await open('B', PROBED)
    let second: ZoiInstance | null = await open('C', SECOND_TX)

    const probedHome = await settledSnapshot(probed)
    logPoint('churn', 'B-home', probedHome)

    await createRoom(owner, code)
    await startTransmission(owner)
    await joinRoom(probed, code)
    await joinRoom(second, code)
    await waitGhostFreeRoster([owner, probed, second], 3)

    const rounds: Array<{ round: number; probed: SettledSnapshot; owner: SettledSnapshot }> = []
    // Rodada em que B tambem transmite (2+ conexoes de B para o mesmo par: mesh
    // + chamada de saida) e C cai sem responder (AC-B07).
    const probedTransmitsRound = Math.min(3, CYCLES)

    for (let round = 1; round <= CYCLES; round++) {
      if (round === probedTransmitsRound) await startTransmission(probed)

      // D entra e sai de proposito.
      const visitor = await open('D', VISITOR)
      await joinRoom(visitor, code)
      await waitGhostFreeRoster([owner, probed, second!, visitor], 4, TIMEOUTS.room)
      await leaveRoom(visitor)
      await closeInstance(visitor)
      opened.splice(opened.indexOf(visitor), 1)

      // C cai sem sair e volta com outra instalacao.
      await kill(second!)
      second = null
      await waitGhostFreeRoster([owner, probed], 2)
      second = await open('C', SECOND_TX)
      await joinRoom(second, code)

      // A para e reinicia a transmissao.
      await stopTransmission(owner)
      await startTransmission(owner)

      // B perde o websocket da sinalizacao como o servidor faria.
      await probed.page.evaluate("window.__zoiDebug.dropSignaling('member')")

      if (round === probedTransmitsRound) await stopTransmission(probed)

      await waitGhostFreeRoster([owner, probed, second], 3)
      const probedPoint = await settledSnapshot(probed)
      const ownerPoint = await settledSnapshot(owner)
      logPoint('churn', `B-rodada-${round}`, probedPoint)
      logPoint('churn', `A-rodada-${round}`, ownerPoint)
      rounds.push({ round, probed: probedPoint, owner: ownerPoint })
      writeSeries('churn', { probedHome, rounds })
    }

    await leaveRoom(probed)
    const probedBack = await settledSnapshot(probed)
    logPoint('churn', 'B-home-depois', probedBack)
    writeSeries('churn', { probedHome, rounds, probedBack })

    const firstRound = rounds[0]
    if (firstRound) {
      for (const point of rounds.slice(1)) {
        expectSameAs(`churn B rodada ${point.round}`, point.probed, firstRound.probed)
        expectSameAs(`churn A rodada ${point.round}`, point.owner, firstRound.owner)
      }
    }
    expectSameAs('churn B de volta a Home', probedBack, probedHome)
  })

  test('entrada que falha (codigo inexistente e sala inalcancavel) volta ao base', async () => {
    test.setTimeout(25 * 60_000)
    const probed = await open('B', PROBED)
    const home = await settledSnapshot(probed)
    logPoint('entrada-falha', 'home-antes-do-warmup', home)
    // warmUp (regra da M4): uma entrada falha descartada antes da base, para que
    // o socket UDP persistente do primeiro uso ja exista na base.
    await failJoins(probed, uniqueRoomCode('leak-warm'), 1)
    const base = await settledSnapshot(probed)
    logPoint('entrada-falha', 'base', base)

    // (a) codigo que nunca existiu.
    await failJoins(probed, uniqueRoomCode('leak-none'), FAILED_JOIN_ATTEMPTS)
    const afterMissing = await settledSnapshot(probed)
    logPoint('entrada-falha', 'apos-inexistente', afterMissing)

    // (b) sala cujo dono caiu sem sair.
    const code = uniqueRoomCode('leak-dead')
    const deadOwner = await open('D', VISITOR)
    await createRoom(deadOwner, code)
    await kill(deadOwner)
    await failJoins(probed, code, FAILED_JOIN_ATTEMPTS)
    const afterUnreachable = await settledSnapshot(probed)
    logPoint('entrada-falha', 'apos-inalcancavel', afterUnreachable)

    writeSeries('failed-join', { home, base, afterMissing, afterUnreachable })
    expectSameAs('apos codigo inexistente', afterMissing, base)
    expectSameAs('apos sala inalcancavel', afterUnreachable, base)
  })

  test('fechar a janela nao deixa processo nem socket', async () => {
    test.setTimeout(10 * 60_000)
    const code = uniqueRoomCode('leak-close')
    const owner = await open('A', OWNER)
    const probed = await open('B', PROBED)
    await createRoom(owner, code)
    await joinRoom(probed, code)
    await expectRoster(owner, [OWNER, PROBED])

    const pids = (await snapshot(probed)).pids
    await probed.app
      .evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.close()
      })
      .catch(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, 10_000))

    const alive = await appProcessesAlive(pids)
    const sockets = await osSockets(pids)
    writeSeries('window-close', { pids, alive, sockets })
    console.log(
      `[net-probe] fechar-janela: pids=${pids.join(',')} vivos=${alive.join(',')} udp=${sockets.udp.length} tcp=${sockets.tcp.length}`
    )
    opened.splice(opened.indexOf(probed), 1)
    await closeInstance(probed)

    expect.soft(alive, 'processos da instancia ainda vivos').toEqual([])
    expect.soft(sockets.udp.length + sockets.tcp.length, 'sockets da instancia').toBe(0)
  })

  test('M1: abrir e destruir um member peer sem sala (pool HTTPS)', async () => {
    test.setTimeout(10 * 60_000)
    const probed = await open('B', PROBED)
    const base = await settledSnapshot(probed)
    logPoint('m1', 'base', base)
    const series: SettledSnapshot[] = []
    for (let round = 1; round <= 10; round++) {
      const ran = await probed.page.evaluate('window.__zoiDebug.memberPeerCycle()')
      expect(ran, 'memberPeerCycle so roda fora de sala').toBe(true)
      const after = await settledSnapshot(probed)
      logPoint('m1', `apos-${round}`, after)
      series.push(after)
      writeSeries('m1', { base, series })
    }
    const back = series.filter((point) => point.tcpSignaling === base.tcpSignaling).length
    console.log(`[net-probe] m1: tcpSignaling voltou ao base em ${back}/10`)
  })

  test('M2: RTCPeerConnection com oferta local sem resposta por 60 s', async () => {
    test.setTimeout(5 * 60_000)
    const probed = await open('B', PROBED)
    const base = await settledSnapshot(probed)
    logPoint('m2', 'base', base)
    await probed.page.evaluate(`(async () => {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      pc.createDataChannel('m2')
      await pc.setLocalDescription(await pc.createOffer())
      window.__m2pc = pc
    })()`)
    const readState = async (): Promise<unknown> =>
      probed.page.evaluate(
        '({ ice: window.__m2pc.iceConnectionState, gathering: window.__m2pc.iceGatheringState, signaling: window.__m2pc.signalingState })'
      )
    await new Promise((resolve) => setTimeout(resolve, 5_000))
    const at5 = { state: await readState(), net: await snapshot(probed) }
    await new Promise((resolve) => setTimeout(resolve, 55_000))
    const at60 = { state: await readState(), net: await snapshot(probed) }
    await probed.page.evaluate('window.__m2pc.close()')
    const afterClose = await settledSnapshot(probed)
    console.log(
      `[net-probe] m2: t5=${JSON.stringify({ state: at5.state, net: pick(at5.net) })} t60=${JSON.stringify({ state: at60.state, net: pick(at60.net) })} fechado=${JSON.stringify(pick(afterClose))}`
    )
    writeSeries('m2', { base, at5, at60, afterClose })
  })

  // --- M3: cenarios dirigidos dos suspeitos S1-S4 ----------------------------
  // Regra de decisao (SPEC Feature 5.1): acumula = valor acomodado ao fim do
  // cenario > base em 2 de 3 repeticoes, em qualquer bucket do criterio.

  test('S1: discar para peerId inexistente repetidas vezes', async () => {
    test.setTimeout(20 * 60_000)
    const code = uniqueRoomCode('leak-s1')
    const owner = await open('A', OWNER)
    const probed = await open('B', PROBED)
    await createRoom(owner, code)
    await joinRoom(probed, code)
    await waitGhostFreeRoster([owner, probed], 2)

    const repeats: DirectedPoint[] = []
    for (let repeat = 1; repeat <= DIRECTED_REPEATS; repeat++) {
      const base = await settledSnapshot(probed)
      for (let dial = 0; dial < S1_DIALS; dial++) {
        const target = `zoi-missing-${Date.now().toString(36)}-${repeat}-${dial}`
        const ran = await probed.page.evaluate(`window.__zoiDebug.dial(${JSON.stringify(target)})`)
        expect(ran, 'dial so roda dentro de sala').toBe(true)
      }
      // `peer-unavailable` chega pela sinalizacao em poucos segundos.
      await new Promise((resolve) => setTimeout(resolve, 10_000))
      const after = await settledSnapshot(probed)
      logPoint('s1', `base-${repeat}`, base)
      logPoint('s1', `apos-${repeat}`, after)
      repeats.push({ repeat, base, after })
      writeSeries('s1', { repeats })
    }
    recordVerdict('s1', repeats)
  })

  test('S2: kick de membro com o link do mesh ainda em corrida', async () => {
    test.setTimeout(20 * 60_000)
    const code = uniqueRoomCode('leak-s2')
    const owner = await open('A', OWNER)
    const visitor = await open('D', VISITOR)
    await createRoom(owner, code)

    const repeats: DirectedPoint[] = []
    for (let repeat = 1; repeat <= DIRECTED_REPEATS; repeat++) {
      const base = await settledSnapshot(owner)
      await joinRoom(visitor, code)
      // Expulsa assim que o card aparece: os links do mesh ainda estao na
      // janela de corrida (MESH_RACE_GRACE_MS).
      await expect(participantCard(owner, VISITOR)).toHaveCount(1, { timeout: TIMEOUTS.room })
      await moderate(owner, VISITOR, 'kick')
      await backToHome(visitor)
      await waitGhostFreeRoster([owner], 1)
      const after = await settledSnapshot(owner)
      logPoint('s2', `A-base-${repeat}`, base)
      logPoint('s2', `A-apos-${repeat}`, after)
      repeats.push({ repeat, base, after })
      writeSeries('s2', { repeats })
    }
    recordVerdict('s2', repeats)
  })

  test('S3: 10 entradas seguidas do mesmo candidato', async () => {
    test.setTimeout(30 * 60_000)
    const code = uniqueRoomCode('leak-s3')
    const owner = await open('A', OWNER)
    const visitor = await open('D', VISITOR)
    await createRoom(owner, code)

    const repeats: DirectedPoint[] = []
    for (let repeat = 1; repeat <= DIRECTED_REPEATS; repeat++) {
      const base = await settledSnapshot(owner)
      for (let entry = 0; entry < S3_ENTRIES; entry++) {
        await joinRoom(visitor, code)
        await leaveRoom(visitor)
      }
      await waitGhostFreeRoster([owner], 1)
      const after = await settledSnapshot(owner)
      logPoint('s3', `A-base-${repeat}`, base)
      logPoint('s3', `A-apos-${repeat}`, after)
      repeats.push({ repeat, base, after })
      writeSeries('s3', { repeats })
    }
    recordVerdict('s3', repeats)
  })

  test('S4: sair com 2 conexoes ativas para o mesmo par', async () => {
    test.setTimeout(20 * 60_000)
    const code = uniqueRoomCode('leak-s4')
    const owner = await open('A', OWNER)
    const probed = await open('B', PROBED)
    await createRoom(owner, code)
    await startTransmission(owner)

    const repeats: DirectedPoint[] = []
    for (let repeat = 1; repeat <= DIRECTED_REPEATS; repeat++) {
      const base = await settledSnapshot(probed)
      await joinRoom(probed, code)
      await waitGhostFreeRoster([owner, probed], 2)
      // B transmite: com A, B tem o link do mesh + a chamada de saida + a de
      // entrada da transmissao de A (2+ conexoes por peerId).
      await startTransmission(probed)
      await watchTransmissionOf(probed, OWNER)
      await backToGrid(probed)
      await leaveRoom(probed)
      const after = await settledSnapshot(probed)
      logPoint('s4', `B-base-${repeat}`, base)
      logPoint('s4', `B-apos-${repeat}`, after)
      repeats.push({ repeat, base, after })
      writeSeries('s4', { repeats })
    }
    recordVerdict('s4', repeats)
  })
})

/** Repeticoes por cenario dirigido (regra "2 de 3"). */
const DIRECTED_REPEATS = 3
/** Discagens para peerId inexistente por repeticao (S1). */
const S1_DIALS = 10
/** Entradas seguidas do mesmo candidato por repeticao (S3). */
const S3_ENTRIES = 10

interface DirectedPoint {
  repeat: number
  base: SettledSnapshot
  after: SettledSnapshot
}

/**
 * Veredito pela regra escrita: acumula se, em 2 de 3 repeticoes, algum bucket
 * do criterio ficou acima da base. Registra e loga; NAO falha o teste (o
 * vermelho aqui e o resultado da medicao, decidido na Sprint 5).
 */
function recordVerdict(scenario: string, repeats: DirectedPoint[]): void {
  const above = repeats.filter(({ base, after }) =>
    CRITERION_KEYS.some((key) => after[key] > base[key])
  ).length
  const verdict = above >= 2 ? 'acumula' : 'nao acumula'
  console.log(`[net-probe] ${scenario}: ${verdict} (${above}/${repeats.length} acima da base)`)
  writeSeries(`${scenario}-verdict`, {
    verdict,
    above,
    repeats: repeats.map(({ repeat, base, after }) => ({
      repeat,
      base: pick(base),
      after: pick(after)
    }))
  })
}
