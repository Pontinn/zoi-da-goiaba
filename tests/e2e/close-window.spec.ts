// Saida limpa ao fechar a janela do PC (Sprint 4, AC-B11, AC-B12, RNF-04).
//
// Fechar a janela tem de seguir o MESMO caminho da saida voluntaria: os outros
// veem a saida na hora (e nao so depois do heartbeat de 6 s + 15 s de
// reconexao), a transmissao de quem fechou termina e, se era o dono, a coroa
// migra. A guarda de 1,5 s do main garante que um renderer travado nunca
// prenda o app aberto.
import { expect, test } from '@playwright/test'
import {
  closeInstance,
  createRoom,
  expectRoster,
  joinRoom,
  launchInstance,
  participantCard,
  signalingIsReachable,
  startTransmission,
  TIMEOUTS,
  uniqueRoomCode,
  type ZoiInstance
} from './helpers/zoi-app'
import { appProcessesAlive, osSockets, snapshot } from './helpers/net-probe'

const OWNER = 'Pontin'
const MEMBER = 'Bruna'
const WITNESS = 'Caio'

/** RNF-04: os outros membros veem a saida em menos de 2 s. */
const LEAVE_SEEN_WITHIN_MS = 2_000

/** Fecha a janela PRINCIPAL pelo `BrowserWindow.close()`, como o X da barra. */
async function closeMainWindow(instance: ZoiInstance): Promise<void> {
  await instance.app
    .evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((candidate) => !candidate.webContents.getURL().includes('overlay.html'))
        ?.close()
    })
    .catch(() => undefined)
}

async function waitProcessesGone(pids: number[], timeoutMs: number): Promise<number[]> {
  const deadline = Date.now() + timeoutMs
  let alive = await appProcessesAlive(pids)
  while (alive.length > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    alive = await appProcessesAlive(pids)
  }
  return alive
}

function streamThumb(instance: ZoiInstance, nickname: string) {
  return instance.page.getByTestId('stream-thumb').filter({ hasText: nickname })
}

test.describe('fechar a janela sai da sala de forma limpa', () => {
  const opened: ZoiInstance[] = []

  async function open(label: string, nickname: string): Promise<ZoiInstance> {
    const instance = await launchInstance(label, nickname, { netCensus: true })
    opened.push(instance)
    return instance
  }

  test.beforeAll(async () => {
    test.skip(
      !(await signalingIsReachable()),
      'servidor publico do PeerJS (0.peerjs.com) inacessivel: sem sinalizacao nao ha sala para testar'
    )
  })

  test.afterEach(async () => {
    for (const instance of opened.splice(0).reverse()) await closeInstance(instance)
  })

  test('AC-B11: membro transmitindo fecha a janela; o dono ve a saida em menos de 2 s', async () => {
    const code = uniqueRoomCode('close-member')
    const owner = await open('A', OWNER)
    const member = await open('B', MEMBER)
    await createRoom(owner, code)
    await joinRoom(member, code)
    await expectRoster(owner, [OWNER, MEMBER])
    await startTransmission(member)
    await expect(streamThumb(owner, MEMBER)).toHaveCount(1, { timeout: TIMEOUTS.media })

    const pids = (await snapshot(member)).pids
    const closedAt = Date.now()
    await closeMainWindow(member)
    await expect(participantCard(owner, MEMBER)).toHaveCount(0, { timeout: 30_000 })
    const seenAfterMs = Date.now() - closedAt
    console.log(`[close-window] saida do membro vista pelo dono em ${seenAfterMs} ms`)

    // A transmissao de quem fechou termina para os outros (RF-B17).
    await expect(streamThumb(owner, MEMBER)).toHaveCount(0)
    await expectRoster(owner, [OWNER])

    const alive = await waitProcessesGone(pids, 10_000)
    const sockets = await osSockets(pids)
    console.log(
      `[close-window] pids=${pids.join(',')} vivos=${alive.join(',')} udp=${sockets.udp.length} tcp=${sockets.tcp.length}`
    )
    expect(seenAfterMs, 'RNF-04: saida vista em menos de 2 s').toBeLessThan(LEAVE_SEEN_WITHIN_MS)
    expect(alive, 'processos de quem fechou ainda vivos').toEqual([])
    expect(sockets.udp.length + sockets.tcp.length, 'sockets de quem fechou').toBe(0)
  })

  test('AC-B12: o dono transmitindo fecha a janela; a transmissao termina e a coroa migra', async () => {
    const code = uniqueRoomCode('close-owner')
    const owner = await open('A', OWNER)
    const successor = await open('B', MEMBER)
    const witness = await open('C', WITNESS)
    await createRoom(owner, code)
    await joinRoom(successor, code)
    await joinRoom(witness, code)
    const everyone = [OWNER, MEMBER, WITNESS]
    await expectRoster(successor, everyone)
    await expectRoster(witness, everyone)
    await startTransmission(owner)
    await expect(streamThumb(witness, OWNER)).toHaveCount(1, { timeout: TIMEOUTS.media })

    const closedAt = Date.now()
    await closeMainWindow(owner)
    await expect(participantCard(witness, OWNER)).toHaveCount(0, { timeout: 30_000 })
    const seenAfterMs = Date.now() - closedAt
    console.log(`[close-window] saida do dono vista em ${seenAfterMs} ms`)

    await expectRoster(successor, [MEMBER, WITNESS])
    await expectRoster(witness, [MEMBER, WITNESS])
    await expect(participantCard(successor, MEMBER).getByTitle('dono da sala')).toHaveCount(1)
    await expect(participantCard(witness, MEMBER).getByTitle('dono da sala')).toHaveCount(1)
    await expect(streamThumb(successor, OWNER)).toHaveCount(0)
    await expect(streamThumb(witness, OWNER)).toHaveCount(0)
    expect(seenAfterMs, 'RNF-04: saida vista em menos de 2 s').toBeLessThan(LEAVE_SEEN_WITHIN_MS)
  })

  test('renderer travado: a guarda de 1,5 s fecha a janela mesmo assim', async () => {
    const code = uniqueRoomCode('close-hung')
    const owner = await open('A', OWNER)
    const member = await open('B', MEMBER)
    await createRoom(owner, code)
    await joinRoom(member, code)
    await expectRoster(owner, [OWNER, MEMBER])

    const pids = (await snapshot(member)).pids
    // Trava a thread do renderer (laco ocupado) sem esperar: ele nunca vai
    // responder ao pedido de fechamento.
    await member.page.evaluate(
      'setTimeout(() => { const end = Date.now() + 120000; while (Date.now() < end) {} }, 0)'
    )
    await new Promise((resolve) => setTimeout(resolve, 300))
    const closedAt = Date.now()
    await closeMainWindow(member)
    const alive = await waitProcessesGone(pids, 15_000)
    const goneAfterMs = Date.now() - closedAt
    console.log(`[close-window] renderer travado: processos encerrados em ${goneAfterMs} ms`)
    expect(alive, 'processos da instancia travada ainda vivos').toEqual([])
  })
})
