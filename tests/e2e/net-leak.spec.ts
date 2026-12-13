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
    dump[instance.label] = { summary, census, consoleLines: instance.consoleLines }
  }
  writeSeries(name, dump)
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
