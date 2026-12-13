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
  moderate,
  participantCard,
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

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test.describe('celular assiste uma sala de PC', () => {
  let owner: ZoiInstance | null = null
  let phone: PhoneClient | null = null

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
})
