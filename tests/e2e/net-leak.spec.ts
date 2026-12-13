// Sonda de portas da Parte B do mobile-viewer (criterio D19, RF-B01..RF-B05).
//
// Mede, pelo SISTEMA OPERACIONAL, quantos sockets a arvore de processos de uma
// instancia segura, e complementa com o censo JS de RTCPeerConnection/WebSocket.
// Os cenarios sao longos (dezenas de minutos) e por isso so rodam pelo script
// dedicado `npm run test:e2e:leak` (que liga `ZOI_E2E_LEAK=1`): o `test:e2e`
// de sempre continua com a mesma duracao.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeInstance, launchInstance, type ZoiInstance } from './helpers/zoi-app'
import { osSockets, readNetCensus, settledSnapshot, snapshot } from './helpers/net-probe'

const LEAK_ENABLED = process.env['ZOI_E2E_LEAK'] === '1'
const SERIES_DIR = join(__dirname, '..', '..', 'test-results', 'net-probe')

/** Grava uma serie em `test-results/net-probe/<cenario>.json`. */
function writeSeries(scenario: string, data: unknown): void {
  mkdirSync(SERIES_DIR, { recursive: true })
  writeFileSync(join(SERIES_DIR, `${scenario}.json`), JSON.stringify(data, null, 2), 'utf8')
}

test.describe('sonda de portas (D19)', () => {
  test.skip(!LEAK_ENABLED, 'so roda por `npm run test:e2e:leak` (ZOI_E2E_LEAK=1)')

  let probed: ZoiInstance | null = null

  test.afterEach(async () => {
    await closeInstance(probed)
    probed = null
  })

  test('sonda: leitura na Home devolve numeros coerentes', async () => {
    probed = await launchInstance('P', 'Sonda', { netCensus: true })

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
})
