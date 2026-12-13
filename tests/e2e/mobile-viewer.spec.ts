// Harness MINIMO do celular (Sprints 10-11; a Feature 13.4 amplia): o bundle
// do celular (`out/mobile`, gerado por `npm run build:mobile`) roda num
// Chromium headless com viewport de celular em retrato (384x856), toque e
// area de transferencia mockada, e entra numa sala criada por uma instancia
// REAL e muda do Electron, contra o servidor publico do PeerJS.
//
// Sem `out/mobile` o arquivo e pulado (o `test:e2e` so builda o Electron).
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { chromium, expect, test, type Browser, type Page } from '@playwright/test'
import {
  closeInstance,
  createRoom,
  expectRoster,
  launchInstance,
  joinRoom,
  moderate,
  participantCard,
  pointerOverlayPage,
  signalingIsReachable,
  startTransmission,
  stopTransmission,
  TIMEOUTS,
  uniqueRoomCode,
  type ZoiInstance
} from './helpers/zoi-app'

const MOBILE_OUT = resolve(__dirname, '../../out/mobile')
const SHOTS = resolve(__dirname, '../../.forge/in-progress/mobile-viewer/ui-refs/impl')
const OWNER = 'Pontin'
const PHONE = 'Celular'
const PORTRAIT = { width: 384, height: 856 }
const LANDSCAPE = { width: 856, height: 384 }
const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4'
}

interface PhoneClient {
  browser: Browser
  page: Page
  errors: string[]
}

async function launchPhone(nickname: string): Promise<PhoneClient> {
  const browser = await chromium.launch({ args: ['--mute-audio'] })
  const context = await browser.newContext({
    viewport: PORTRAIT,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SM-A235M; wv) AppleWebKit/537.36 (KHTML, like Gecko) ' +
      'Version/4.0 Chrome/158.0.0.0 Mobile Safari/537.36'
  })
  await context.route('https://localhost/**', async (route) => {
    let path = decodeURIComponent(new URL(route.request().url()).pathname)
    if (path === '/') path = '/index.html'
    const file = join(MOBILE_OUT, path)
    if (!existsSync(file)) return route.fulfill({ status: 404, body: '' })
    return route.fulfill({
      status: 200,
      body: readFileSync(file),
      contentType: MIME[extname(file)] ?? 'application/octet-stream'
    })
  })
  await context.addInitScript((nick) => {
    // Identidade ja gravada (a primeira abertura e coberta em outro roteiro).
    if (!localStorage.getItem('CapacitorStorage.zoi:settings')) {
      localStorage.setItem(
        'CapacitorStorage.zoi:settings',
        JSON.stringify({ nickname: nick, installId: crypto.randomUUID() })
      )
    }
    // Area de transferencia MOCKADA: nunca a real do usuario.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        read: async () => {
          throw new Error('mock')
        },
        readText: async () => '',
        writeText: async () => undefined
      }
    })
  }, nickname)
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  await page.goto('https://localhost/')
  return { browser, page, errors }
}

// Expressoes em texto: o tsconfig dos testes nao tem a lib DOM.
function orientationOf(page: Page): Promise<string | null> {
  return page.evaluate('window.__zoiMobileDebug?.requestedOrientation?.() ?? null')
}

function videoProp(page: Page, prop: 'videoWidth' | 'muted' | 'paused'): Promise<unknown> {
  return page.evaluate(`document.querySelector('.z-mplayer__video')?.${prop}`)
}

function setVisibility(page: Page, state: 'hidden' | 'visible'): Promise<unknown> {
  return page.evaluate(
    `Object.defineProperty(document, 'visibilityState', { configurable: true, value: '${state}' });` +
      `document.dispatchEvent(new Event('visibilitychange'))`
  )
}

interface RoomSummary {
  selfPeerId: string
  members: { peerId: string; nickname: string }[]
  transmissions: { txId: string; peerId: string }[]
}

/** Resumo da sala pelo `__zoiDebug` (existe no PC e no celular). */
function roomSummaryOf(page: Page): Promise<RoomSummary> {
  return page.evaluate('window.__zoiDebug.roomSummary()') as Promise<RoomSummary>
}

/** txId da transmissao de `nickname`, visto por `page`. */
async function txIdOf(page: Page, nickname: string): Promise<string> {
  const summary = await roomSummaryOf(page)
  const peerId = summary.members.find((member) => member.nickname === nickname)?.peerId
  const txId = summary.transmissions.find((tx) => tx.peerId === peerId)?.txId
  expect(txId, `transmissao de ${nickname} deveria estar no estado`).toBeTruthy()
  return txId!
}

/** Chamadas de midia de ENTRADA abertas no celular (gancho da 13.4). */
function incomingMediaOf(page: Page): Promise<{ calls: string[]; pulls: string[] }> {
  return page.evaluate('window.__zoiMobileDebug.incomingMedia()') as Promise<{
    calls: string[]
    pulls: string[]
  }>
}

function mobileHook(page: Page, expression: string): Promise<unknown> {
  return page.evaluate(`window.__zoiMobileDebug.${expression}`)
}

/** Entra pelo codigo na tela do celular e espera a sala. */
async function phoneJoin(page: Page, code: string): Promise<void> {
  await page.getByTestId('home-join').tap()
  await page.getByTestId('join-code-input').fill(code.toUpperCase())
  await page.getByTestId('join-room-submit').tap()
  await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })
}

/** Abre o player da transmissao de `nickname` e espera quadros, em paisagem. */
async function phoneWatch(page: Page, nickname: string): Promise<void> {
  const item = page.getByTestId('stream-item').filter({ hasText: nickname })
  await expect(item).toHaveCount(1, { timeout: TIMEOUTS.media })
  await item.tap()
  await expect(page.getByTestId('player')).toBeVisible()
  await expect.poll(() => orientationOf(page)).toBe('landscape')
  await page.setViewportSize(LANDSCAPE)
  await expect
    .poll(() => videoProp(page, 'videoWidth'), { timeout: TIMEOUTS.media })
    .toBeGreaterThan(0)
}

/** Aviso na tela: retrato pedido e player DESMONTADO (sem <video>). */
async function expectNoticeInPortrait(page: Page, testId: string): Promise<void> {
  await expect(page.getByTestId(testId)).toBeVisible({ timeout: TIMEOUTS.room })
  await expect.poll(() => orientationOf(page)).toBe('portrait')
  await page.setViewportSize(PORTRAIT)
  await expect(page.getByTestId('player')).toHaveCount(0)
  await expect(page.locator('video')).toHaveCount(0)
}

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test.describe('celular assiste uma sala de PC', () => {
  let owner: ZoiInstance | null = null
  let phone: PhoneClient | null = null
  const others: ZoiInstance[] = []

  test.beforeAll(async () => {
    test.skip(!existsSync(join(MOBILE_OUT, 'index.html')), 'out/mobile ausente: rode npm run build:mobile')
    test.skip(
      !(await signalingIsReachable()),
      'servidor publico do PeerJS (0.peerjs.com) inacessivel: sem sinalizacao nao ha sala para testar'
    )
  })

  test.afterEach(async () => {
    if (phone) await phone.browser.close()
    phone = null
    for (const instance of others.splice(0).reverse()) await closeInstance(instance)
    await closeInstance(owner)
    owner = null
  })

  test('entra, lista por nome, assiste em paisagem, volta a retrato e e desconectado', async () => {
    const code = uniqueRoomCode('mob')
    owner = await launchInstance('A', OWNER)
    await createRoom(owner, code)

    phone = await launchPhone(PHONE)
    const { page } = phone
    await page.getByTestId('home-join').click()
    await page.getByTestId('join-code-input').fill(code.toUpperCase())
    await page.getByTestId('join-room-submit').click()
    await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })

    // AC-A02: o PC lista o celular com o indicador; o proprio dono nao tem.
    await expectRoster(owner, [OWNER, PHONE])
    await expect(participantCard(owner, PHONE).getByTestId('participant-mobile')).toBeVisible()
    await expect(participantCard(owner, OWNER).getByTestId('participant-mobile')).toHaveCount(0)
    await shot(owner.page, 's11-01-pc-indicador-celular')

    // Sala em retrato, sem transmissao, sem botao de transmitir (RF-A13).
    expect(await orientationOf(page)).toBe('portrait')
    await expect(page.getByText('Ninguem esta transmitindo ainda')).toBeVisible()
    await expect(page.getByTestId('transmit-button')).toHaveCount(0)
    await page.getByTestId('participants-toggle').click()
    await expect(page.getByTestId('participant')).toHaveCount(2)
    await shot(page, 's11-02-sala-vazia')

    // AC-A05 (parte de UI): lista por NOME, nenhum <video> fora do player.
    await startTransmission(owner, { presetId: 'p720_30', withAudio: false })
    const items = page.getByTestId('stream-item')
    await expect(items).toHaveCount(1, { timeout: TIMEOUTS.media })
    await expect(items.first()).toContainText(OWNER)
    await expect(page.locator('video')).toHaveCount(0)
    const itemBox = await items.first().boundingBox()
    expect(itemBox?.height ?? 0).toBeGreaterThanOrEqual(56)
    await shot(page, 's11-03-sala-lista')

    // Player: paisagem pedida, video com quadros e com som por padrao.
    await items.first().tap()
    await expect(page.getByTestId('player')).toBeVisible()
    await expect.poll(() => orientationOf(page)).toBe('landscape')
    await page.setViewportSize(LANDSCAPE)
    await expect
      .poll(() => videoProp(page, 'videoWidth'), { timeout: TIMEOUTS.media })
      .toBeGreaterThan(0)
    expect(await videoProp(page, 'muted')).toBe(false)
    await shot(page, 's11-04-player-controles')

    // Mudo: liga e desliga (RF-A48), estado local.
    await page.getByTestId('player-mute').tap()
    expect(await videoProp(page, 'muted')).toBe(true)
    await page.getByTestId('player-mute').tap()
    expect(await videoProp(page, 'muted')).toBe(false)

    // Controles somem sozinhos e voltam com um toque no video.
    const controls = page.getByTestId('player-controls')
    await expect(controls).toHaveAttribute('data-visible', 'false', { timeout: 8_000 })
    await shot(page, 's11-05-player-sem-controles')
    await page.touchscreen.tap(LANDSCAPE.width / 2, LANDSCAPE.height / 2)
    await expect(controls).toHaveAttribute('data-visible', 'true')

    // RF-A53 (parte AUTO): pause simulado pausa o video.
    await setVisibility(page, 'hidden')
    await expect.poll(() => videoProp(page, 'paused')).toBe(true)
    await setVisibility(page, 'visible')

    // Voltar: lista em retrato, sem <video> residual.
    await page.getByTestId('player-back').tap()
    await expect(page.getByTestId('player')).toHaveCount(0)
    await expect.poll(() => orientationOf(page)).toBe('portrait')
    await page.setViewportSize(PORTRAIT)
    await expect(page.locator('video')).toHaveCount(0)

    // AC-A18: assistindo, a transmissao termina -> lista sem travar, retrato.
    await items.first().tap()
    await expect(page.getByTestId('player')).toBeVisible()
    await expect.poll(() => orientationOf(page)).toBe('landscape')
    await stopTransmission(owner)
    await expect(page.getByTestId('player')).toHaveCount(0, { timeout: TIMEOUTS.media })
    await expect(page.getByText('Ninguem esta transmitindo ainda')).toBeVisible()
    await expect.poll(() => orientationOf(page)).toBe('portrait')
    await expect(page.locator('video')).toHaveCount(0)

    // AC-A13 (parte AUTO): saiu pelo Sair -> reabrir o app NAO reentra.
    await page.getByTestId('leave-room').tap()
    await expect(page.getByTestId('home-join')).toBeVisible()
    await expectRoster(owner, [OWNER])
    await page.reload()
    await expect(page.getByTestId('home-join')).toBeVisible()
    await page.waitForTimeout(4_000)
    await expect(page.getByTestId('room-code')).toHaveCount(0)
    expect(await orientationOf(page)).toBe('portrait')

    // AC-A06 (parte AUTO): entrar de novo e assistir volta COM som.
    await page.getByTestId('home-join').tap()
    await page.getByTestId('join-code-input').fill(code)
    await page.getByTestId('join-room-submit').tap()
    await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })
    await startTransmission(owner, { presetId: 'p720_30', withAudio: false })
    await expect(items).toHaveCount(1, { timeout: TIMEOUTS.media })
    await items.first().tap()
    await expect.poll(() => videoProp(page, 'videoWidth'), { timeout: TIMEOUTS.media }).toBeGreaterThan(0)
    expect(await videoProp(page, 'muted')).toBe(false)
    await page.getByTestId('player-back').tap()
    await stopTransmission(owner)

    // Kick: tela terminal em retrato.
    await moderate(owner, PHONE, 'kick')
    await expect(page.getByText('Voce foi desconectado')).toBeVisible({ timeout: TIMEOUTS.room })
    expect(await orientationOf(page)).toBe('portrait')
    await shot(page, 's11-06-desconectado')
    await expectRoster(owner, [OWNER])

    // O celular nunca transmitiu ponteiro nem quebrou o console.
    expect(phone.errors).toEqual([])
  })

  test('duas transmissoes, so a assistida chega; ponteiro de PC visto; avisos em retrato', async () => {
    const VIEWER = 'Bruna'
    const code = uniqueRoomCode('mob2')
    owner = await launchInstance('A', OWNER)
    await createRoom(owner, code)
    const viewer = await launchInstance('B', VIEWER)
    others.push(viewer)
    await joinRoom(viewer, code)
    phone = await launchPhone(PHONE)
    const { page } = phone
    await phoneJoin(page, code)
    await expectRoster(owner, [OWNER, VIEWER, PHONE])

    // AC-A05: duas transmissoes ao vivo; o celular lista as duas por nome.
    await startTransmission(owner, { presetId: 'p720_30', withAudio: false, pointers: true })
    await pointerOverlayPage(owner)
    await startTransmission(viewer, { presetId: 'p720_30', withAudio: false })
    await expect(page.getByTestId('stream-item')).toHaveCount(2, { timeout: TIMEOUTS.media })
    await expect(page.locator('video')).toHaveCount(0)
    // Fora do player, nenhuma midia chega (RF-A09/RF-A10).
    expect(await incomingMediaOf(page)).toEqual({ calls: [], pulls: [] })

    const txOwner = await txIdOf(page, OWNER)
    await phoneWatch(page, OWNER)
    // So a assistida chega: 1 chamada de entrada, a do dono, e continua assim.
    await expect.poll(() => incomingMediaOf(page)).toEqual({ calls: [txOwner], pulls: [] })
    await page.waitForTimeout(4_000)
    expect(await incomingMediaOf(page)).toEqual({ calls: [txOwner], pulls: [] })

    // AC-A07: a Bruna (PC) assiste o dono e aponta; o celular ve o marcador dela.
    const ownerThumb = viewer.page.getByTestId('stream-thumb').filter({ hasText: OWNER })
    await expect(ownerThumb).toBeVisible({ timeout: TIMEOUTS.media })
    await ownerThumb.click()
    await expect(viewer.page.getByTestId('player-controls')).toBeVisible({ timeout: TIMEOUTS.media })
    await expect(participantCard(owner, VIEWER)).toContainText(OWNER, { timeout: TIMEOUTS.room })
    const viewerPeerId = (await roomSummaryOf(viewer.page)).selfPeerId
    const phonePeerId = (await roomSummaryOf(page)).selfPeerId
    const box = await viewer.page.locator('.z-player__video').boundingBox()
    expect(box, 'a caixa do video da Bruna deveria existir').not.toBeNull()
    const x = Math.round(box!.x + box!.width / 2)
    const y = Math.round(box!.y + box!.height / 2)
    const viewerMarkerOnPhone = page.locator(
      `[data-testid="cursor-marker"][data-peer-id="${viewerPeerId}"]`
    )
    await expect(async () => {
      await viewer.page.mouse.move(x - 20, y - 20)
      await viewer.page.mouse.move(x, y)
      await expect(viewerMarkerOnPhone).toHaveCount(1, { timeout: 2_000 })
    }).toPass({ timeout: TIMEOUTS.media })
    await expect(viewerMarkerOnPhone).toContainText(VIEWER)
    await shot(page, 's13-01-ponteiro-no-celular')

    // O celular NAO envia ponteiro: toques e arrastos no video nao viram
    // marcador nem na Bruna nem no overlay do dono.
    for (let round = 0; round < 6; round++) {
      await page.touchscreen.tap(LANDSCAPE.width / 2 + round * 10, LANDSCAPE.height / 2)
      await page.waitForTimeout(300)
    }
    await page.waitForTimeout(2_000)
    await expect(
      viewer.page.locator(`[data-testid="cursor-marker"][data-peer-id="${phonePeerId}"]`)
    ).toHaveCount(0)
    const overlay = await pointerOverlayPage(owner)
    await expect(
      overlay.locator(`[data-testid="cursor-marker"][data-peer-id="${phonePeerId}"]`)
    ).toHaveCount(0)
    // Contador de mensagens recebidas (`__zoiDebug.messageCount`): o dono
    // recebeu CURSOR_MOVE da Bruna (controle positivo) e ZERO do celular.
    const cursorMovesFrom = (target: ZoiInstance, peerId: string): Promise<number> =>
      target.page.evaluate(
        `window.__zoiDebug.messageCount('CURSOR_MOVE', '${peerId}')`
      ) as Promise<number>
    expect(await cursorMovesFrom(owner, viewerPeerId)).toBeGreaterThan(0)
    expect(await cursorMovesFrom(owner, phonePeerId)).toBe(0)
    expect(await cursorMovesFrom(viewer, phonePeerId)).toBe(0)

    // AC-A10 (parte AUTO) e AC-A16: falha de midia -> aviso em retrato, sem player.
    await mobileHook(page, `forceMediaFailure('${txOwner}')`)
    await expectNoticeInPortrait(page, 'notice-media-failure')
    await expect(page.getByText('A conexao direta falhou.', { exact: false })).toBeVisible()
    await shot(page, 's13-02-aviso-falha')
    await page.getByRole('button', { name: 'Voltar' }).tap()
    await expect(page.getByTestId('notice-media-failure')).toHaveCount(0)
    await expect(page.getByTestId('stream-item')).toHaveCount(2)
    expect(await orientationOf(page)).toBe('portrait')

    // AC-A19 (aviso) e AC-A16: o PC do dono fica com a CPU "apertada"
    // (`simulateCpuLimited`: so o motivo das amostras e forcado; ticks de 3 s,
    // aquecimento e escada sao os reais: nivel 1, nivel 2, corte, ~63 s). O
    // celular recebe o MEDIA_CUT de verdade e mostra o aviso em retrato.
    await phoneWatch(page, OWNER)
    await owner.page.evaluate('window.__zoiDebugMedia.simulateCpuLimited(true)')
    await expect(page.getByTestId('notice-sender-cpu')).toBeVisible({ timeout: 150_000 })
    await owner.page.evaluate('window.__zoiDebugMedia.simulateCpuLimited(false)')
    await expectNoticeInPortrait(page, 'notice-sender-cpu')
    await expect(page.getByTestId('notice-sender-cpu')).toContainText(OWNER)
    await shot(page, 's13-03-aviso-corte')
    // A volta exige MOBILE_RECALL_CLEAR_SAMPLES (3) amostras sem cpu: ~9 s.
    await page.waitForTimeout(12_000)
    await page.getByRole('button', { name: 'Tentar de novo' }).tap()
    await expect(page.getByTestId('notice-sender-cpu')).toHaveCount(0)
    await expect(page.getByTestId('player')).toBeVisible()
    await expect.poll(() => orientationOf(page)).toBe('landscape')
    await page.setViewportSize(LANDSCAPE)
    await expect
      .poll(() => videoProp(page, 'videoWidth'), { timeout: TIMEOUTS.media })
      .toBeGreaterThan(0)

    // `rejoinFailed` -> aviso em retrato; "Tentar de novo" reentra na sala.
    expect(await mobileHook(page, 'forceRejoinFailed()')).toBe(true)
    await expectNoticeInPortrait(page, 'notice-rejoin-failed')
    await shot(page, 's13-04-aviso-reentrada')
    await page.getByRole('button', { name: 'Tentar de novo' }).tap()
    await expect(page.getByTestId('notice-rejoin-failed')).toHaveCount(0, { timeout: TIMEOUTS.room })
    await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })
    // Roster sem duplicata do celular (o `expectRoster` filtra por texto, e os
    // cards de quem assiste tambem mostram o nome do dono).
    const ownerCards = owner.page.getByTestId('participant')
    await expect(ownerCards).toHaveCount(3, { timeout: TIMEOUTS.room })
    await page.waitForTimeout(3_000)
    await expect(ownerCards).toHaveCount(3)

    await stopTransmission(viewer)
    await stopTransmission(owner)
    expect(phone.errors).toEqual([])
  })

  test('celular vira dono por eleicao e modera', async () => {
    const VIEWER = 'Bruna'
    const LATE = 'Joao'
    const code = uniqueRoomCode('mob3')
    owner = await launchInstance('A', OWNER)
    await createRoom(owner, code)
    phone = await launchPhone(PHONE)
    const { page } = phone
    await phoneJoin(page, code)
    await expectRoster(owner, [OWNER, PHONE])
    const viewer = await launchInstance('B', VIEWER)
    others.push(viewer)
    await joinRoom(viewer, code)
    await expectRoster(viewer, [OWNER, PHONE, VIEWER])

    // AC-A14: o dono sai; o celular (mais antigo) herda a coroa.
    await owner.page.getByTestId('leave-room').click()
    await expect(owner.page.getByTestId('greeting')).toBeVisible()
    await expectRoster(viewer, [PHONE, VIEWER])
    await expect(participantCard(viewer, PHONE).getByTitle('dono da sala')).toHaveCount(1)
    await page.getByTestId('participants-toggle').tap()
    const phoneCards = page.getByTestId('participant')
    await expect(phoneCards).toHaveCount(2, { timeout: TIMEOUTS.room })
    await expect(phoneCards.filter({ hasText: PHONE }).getByTitle('dono da sala')).toHaveCount(1)
    expect(await orientationOf(page)).toBe('portrait')

    // O celular dono desconecta a Bruna pelo menu de moderacao.
    const target = phoneCards.filter({ hasText: VIEWER })
    await target.getByRole('button', { name: `Acoes para ${VIEWER}` }).tap()
    await target.getByRole('menuitem', { name: 'Desconectar da sala' }).tap()
    await expect(viewer.page.getByText('Voce foi desconectado')).toBeVisible({
      timeout: TIMEOUTS.room
    })
    await expect(phoneCards).toHaveCount(1, { timeout: TIMEOUTS.room })
    await shot(page, 's13-05-celular-dono')

    // A porta e do celular: alguem novo entra pelo MESMO codigo.
    const late = await launchInstance('C', LATE)
    others.push(late)
    await joinRoom(late, code)
    await expectRoster(late, [PHONE, LATE])
    await expect(phoneCards).toHaveCount(2, { timeout: TIMEOUTS.room })

    // A Bruna (so kickada, nao banida) volta; o celular dono bane o Joao.
    await viewer.page.getByRole('button', { name: 'Voltar para o inicio' }).click()
    await joinRoom(viewer, code)
    await expect(phoneCards).toHaveCount(3, { timeout: TIMEOUTS.room })
    const banned = phoneCards.filter({ hasText: LATE })
    await banned.getByRole('button', { name: `Acoes para ${LATE}` }).tap()
    await banned.getByRole('menuitem', { name: 'Banir desta sala' }).tap()
    await page.getByTestId('confirm-ban').tap()
    await expect(late.page.getByText('Voce foi banido desta sala')).toBeVisible({
      timeout: TIMEOUTS.room
    })
    await expect(phoneCards).toHaveCount(2, { timeout: TIMEOUTS.room })

    // Transferencia da posse pela saida (como no PC): o celular sai e a coroa
    // vai para a Bruna, que continua na sala.
    await page.getByTestId('leave-room').tap()
    await expect(page.getByTestId('home-join')).toBeVisible()
    await expectRoster(viewer, [VIEWER])
    await expect(participantCard(viewer, VIEWER).getByTitle('dono da sala')).toHaveCount(1)
    expect(phone.errors).toEqual([])
  })

  test('sala cheia e banido no celular', async () => {
    const VIEWER = 'Bruna'
    const code = uniqueRoomCode('mob4')
    owner = await launchInstance('A', OWNER)
    // Sala com limite 2 (o minimo), criada pela UI.
    await owner.page.getByTestId('home-create').click()
    await owner.page.getByRole('tab', { name: 'Personalizado' }).click()
    await owner.page.getByTestId('room-code-input').fill(code)
    const decrease = owner.page.getByRole('button', { name: 'Diminuir limite' })
    while (await decrease.isEnabled()) await decrease.click()
    await owner.page.getByTestId('create-room-submit').click()
    await expect(owner.page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })
    const viewer = await launchInstance('B', VIEWER)
    others.push(viewer)
    await joinRoom(viewer, code)
    await expectRoster(owner, [OWNER, VIEWER])

    // AC-A03: sala cheia -> mensagem tipada, fica na tela de entrar, retrato.
    phone = await launchPhone(PHONE)
    const { page } = phone
    await page.getByTestId('home-join').tap()
    await page.getByTestId('join-code-input').fill(code)
    await page.getByTestId('join-room-submit').tap()
    await expect(page.getByText('Sala cheia.')).toBeVisible({ timeout: TIMEOUTS.room })
    await expect(page.getByTestId('room-code')).toHaveCount(0)
    expect(await orientationOf(page)).toBe('portrait')
    await shot(page, 's13-06-sala-cheia')

    // Abre vaga; o celular entra e o dono o bane (AC-A14, celular banido).
    await closeInstance(others.pop() ?? null)
    await expectRoster(owner, [OWNER])
    await page.getByTestId('join-room-submit').tap()
    await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: TIMEOUTS.room })
    await expectRoster(owner, [OWNER, PHONE])
    await moderate(owner, PHONE, 'ban')
    await expect(page.getByText('Voce foi banido desta sala')).toBeVisible({
      timeout: TIMEOUTS.room
    })
    expect(await orientationOf(page)).toBe('portrait')
    await shot(page, 's13-07-banido')
    await expectRoster(owner, [OWNER])

    // AC-A03: banido tentando de novo pelo codigo -> mensagem de banido.
    await page.getByRole('button', { name: 'Voltar para o inicio' }).tap()
    await page.getByTestId('home-join').tap()
    await page.getByTestId('join-code-input').fill(code)
    await page.getByTestId('join-room-submit').tap()
    await expect(page.getByText('Voce esta banido desta sala.')).toBeVisible({
      timeout: TIMEOUTS.room
    })
    await expect(page.getByTestId('room-code')).toHaveCount(0)
    expect(await orientationOf(page)).toBe('portrait')
  })
})
