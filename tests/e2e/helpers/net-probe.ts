// Sonda de portas da Parte B do mobile-viewer (RF-B04/RF-B05).
//
// PRIMARIA: conta os sockets que o SISTEMA OPERACIONAL atribui a arvore de
// processos de UMA instancia (main, renderer, GPU, Network Service, utility),
// lendo `Get-NetUDPEndpoint`/`Get-NetTCPConnection` filtrados pelos PIDs dela.
// Sockets de outra instancia ou de outro programa nunca entram: o filtro e o PID.
//
// COMPLEMENTAR: um censo JS dos `RTCPeerConnection` e `WebSocket` vivos no
// renderer, instalado antes do app carregar (`installNetCensus`).
import { execFile } from 'node:child_process'
import type { ElectronApplication } from '@playwright/test'
import type { ZoiInstance } from './zoi-app'
import { splitUdp } from './udp-rule'

/** Acomodacao: no maximo isto esperando a contagem parar de mexer. */
export const NET_PROBE_SETTLE_MAX_MS = 10_000
/** Intervalo entre leituras durante a acomodacao. */
const NET_PROBE_SETTLE_INTERVAL_MS = 500
/** Leituras iguais em sequencia para considerar a contagem acomodada. */
const NET_PROBE_SETTLE_STABLE_READS = 3
/** Teto por chamada ao PowerShell (as consultas de rede podem demorar). */
const POWERSHELL_TIMEOUT_MS = 15_000
/** Porta do responder mDNS (contada a parte, ver M4 no SPIKE-RESULTS). */
const MDNS_PORT = 5353
/** Porta remota da sinalizacao HTTPS/WSS do PeerJS. */
const SIGNALING_REMOTE_PORT = 443

/**
 * Estados TCP de socket que o app ainda SEGURA. Os de transicao de fechamento
 * (TimeWait, FinWait1/2, Closing, LastAck, Closed) sao do kernel e ficam fora.
 */
const COUNTED_TCP_STATES = new Set(['Listen', 'SynSent', 'SynReceived', 'Established', 'CloseWait'])

export interface NetSnapshot {
  /** Endpoints UDP da arvore, exceto os da porta mDNS (ver `udpMdns`). */
  udp: number
  /** Endpoints UDP na porta 5353 (responder mDNS do Chromium). */
  udpMdns: number
  /**
   * Endpoints UDP curinga (`0.0.0.0`/`::`) fora do mDNS: bucket com teto, nao
   * igualdade (regra M6, `udp-rule.ts`). Ja contados em `udp`.
   */
  udpWildcard: number
  /** Chaves `pid|endereco|porta` dos UDP ligados a endereco (conjunto estrito, M6). */
  udpBound: string[]
  /** TCP vivo que nao e sinalizacao nem escuta em loopback. */
  tcpOther: number
  /** TCP vivo com porta remota 443 (WebSocket da sinalizacao + fetch de id). */
  tcpSignaling: number
  /**
   * TCP `Listen` em loopback (porta de depuracao aberta pelo Playwright) e as
   * conexoes aceitas nessa mesma porta (o canal de depuracao em si).
   */
  tcpLocal: number
  /** `RTCPeerConnection` com `signalingState !== 'closed'`; -1 sem censo. */
  rtcAlive: number
  /** `WebSocket` CONNECTING ou OPEN; -1 sem censo. */
  wsAlive: number
  pids: number[]
  at: number
}

export interface SettledSnapshot extends NetSnapshot {
  /** Quanto a acomodacao levou (ate `NET_PROBE_SETTLE_MAX_MS`). */
  settledInMs: number
  /** `false` quando bateu o teto sem 3 leituras iguais. */
  settled: boolean
}

interface OsUdpEndpoint {
  LocalAddress: string
  LocalPort: number
  OwningProcess: number
}

interface OsTcpConnection extends OsUdpEndpoint {
  RemoteAddress: string
  RemotePort: number
  State: string
}

export interface OsSockets {
  udp: OsUdpEndpoint[]
  tcp: OsTcpConnection[]
}

/** Roda um script no Windows PowerShell e devolve o stdout. */
function runPowerShell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: POWERSHELL_TIMEOUT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              `sonda de portas: PowerShell falhou ou passou de ${POWERSHELL_TIMEOUT_MS}ms (${error.message}) ${stderr}`
            )
          )
          return
        }
        resolve(stdout)
      }
    )
  })
}

/** Lista PowerShell segura a partir de PIDs (so inteiros positivos). */
function pidList(pids: readonly number[]): string {
  const clean = pids.filter((pid) => Number.isInteger(pid) && pid > 0)
  return clean.length > 0 ? clean.join(',') : '-1'
}

/** PowerShell serializa array de 1 item como objeto: normaliza para array. */
function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

/** PIDs da arvore da instancia, como o proprio Electron os enxerga. */
export async function processTreePids(instance: ZoiInstance): Promise<number[]> {
  return instance.app.evaluate(({ app }) => app.getAppMetrics().map((metric) => metric.pid))
}

/**
 * Sockets do SO pertencentes aos PIDs dados. PID que morreu entre listar e
 * consultar simplesmente nao aparece (o filtro e por dono, nao por PID vivo).
 */
export async function osSockets(pids: readonly number[]): Promise<OsSockets> {
  const script = [
    `$ids = @(${pidList(pids)})`,
    '$u = @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -in $ids } | Select-Object LocalAddress,LocalPort,OwningProcess)',
    "$t = @(Get-NetTCPConnection -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -in $ids } | Select-Object LocalAddress,LocalPort,RemoteAddress,RemotePort,@{n='State';e={[string]$_.State}},OwningProcess)",
    'ConvertTo-Json -Compress -Depth 3 @{ udp = $u; tcp = $t }'
  ].join('; ')
  const stdout = (await runPowerShell(script)).trim()
  const parsed = JSON.parse(stdout === '' ? '{}' : stdout) as {
    udp?: OsUdpEndpoint | OsUdpEndpoint[] | null
    tcp?: OsTcpConnection | OsTcpConnection[] | null
  }
  return { udp: asArray(parsed.udp), tcp: asArray(parsed.tcp) }
}

function isLoopback(address: string): boolean {
  return address === '127.0.0.1' || address === '::1' || address.startsWith('127.')
}

/** Classifica os sockets do SO nos buckets da sonda. */
export function classifySockets(
  sockets: OsSockets
): Pick<NetSnapshot, 'udp' | 'udpMdns' | 'tcpOther' | 'tcpSignaling' | 'tcpLocal'> {
  let udp = 0
  let udpMdns = 0
  for (const endpoint of sockets.udp) {
    if (endpoint.LocalPort === MDNS_PORT) udpMdns += 1
    else udp += 1
  }
  let tcpOther = 0
  let tcpSignaling = 0
  let tcpLocal = 0
  // Portas de escuta em loopback da arvore (a de depuracao do Playwright). A
  // conexao ACEITA nessa porta (lado do app do canal de depuracao, medido na
  // Home: Established 127.0.0.1:<escuta> <-> 127.0.0.1:<efemera>) tambem e do
  // Playwright e entra no mesmo bucket; qualquer outro loopback segue contando.
  const loopbackListenPorts = new Set(
    sockets.tcp
      .filter((connection) => connection.State === 'Listen' && isLoopback(connection.LocalAddress))
      .map((connection) => connection.LocalPort)
  )
  for (const connection of sockets.tcp) {
    if (!COUNTED_TCP_STATES.has(connection.State)) continue
    const debugChannel =
      connection.State === 'Established' &&
      isLoopback(connection.LocalAddress) &&
      isLoopback(connection.RemoteAddress) &&
      loopbackListenPorts.has(connection.LocalPort)
    if (connection.State === 'Listen' && isLoopback(connection.LocalAddress)) tcpLocal += 1
    else if (debugChannel) tcpLocal += 1
    else if (connection.RemotePort === SIGNALING_REMOTE_PORT) tcpSignaling += 1
    else tcpOther += 1
  }
  return { udp, udpMdns, tcpOther, tcpSignaling, tcpLocal }
}

/**
 * Instala o censo JS no contexto do app ANTES das paginas carregarem. Cada
 * `RTCPeerConnection`/`WebSocket` criado entra num Set de `WeakRef`, entao o
 * censo nunca segura um objeto vivo por conta propria.
 */
export async function installNetCensus(app: ElectronApplication): Promise<void> {
  // Texto de proposito: o tsconfig do e2e nao tem os tipos de DOM, e assim o
  // script vai para a pagina exatamente como escrito.
  await app.context().addInitScript(NET_CENSUS_SCRIPT)
}

const NET_CENSUS_SCRIPT = `(() => {
  if (typeof window.__zoiNetCensus === 'function') return
  const peers = new Set()
  const sockets = new Set()
  const NativePeerConnection = window.RTCPeerConnection
  const NativeWebSocket = window.WebSocket
  if (typeof NativePeerConnection === 'function') {
    window.RTCPeerConnection = class extends NativePeerConnection {
      constructor(...args) {
        super(...args)
        peers.add(new WeakRef(this))
      }
    }
  }
  if (typeof NativeWebSocket === 'function') {
    window.WebSocket = class extends NativeWebSocket {
      constructor(...args) {
        super(...args)
        sockets.add(new WeakRef(this))
      }
    }
  }
  window.__zoiNetCensus = () => {
    let rtcAlive = 0
    let wsAlive = 0
    for (const ref of [...peers]) {
      const peer = ref.deref()
      if (!peer) peers.delete(ref)
      else if (peer.signalingState !== 'closed') rtcAlive += 1
    }
    for (const ref of [...sockets]) {
      const socket = ref.deref()
      if (!socket) sockets.delete(ref)
      else if (socket.readyState < 2) wsAlive += 1
    }
    return { rtcAlive, wsAlive }
  }
})()`

/** Le o censo JS; `null` quando ele nao existe na janela (ver M0). */
export async function readNetCensus(
  instance: ZoiInstance
): Promise<{ rtcAlive: number; wsAlive: number } | null> {
  return (await instance.page.evaluate(
    "typeof window.__zoiNetCensus === 'function' ? window.__zoiNetCensus() : null"
  )) as { rtcAlive: number; wsAlive: number } | null
}

/** Leitura unica: SO + censo JS. */
export async function snapshot(instance: ZoiInstance): Promise<NetSnapshot> {
  const pids = await processTreePids(instance)
  const sockets = await osSockets(pids)
  const buckets = classifySockets(sockets)
  const udpSplit = splitUdp(sockets.udp)
  const census = await readNetCensus(instance)
  return {
    ...buckets,
    udpWildcard: udpSplit.wildcard,
    udpBound: udpSplit.bound,
    rtcAlive: census?.rtcAlive ?? -1,
    wsAlive: census?.wsAlive ?? -1,
    pids,
    at: Date.now()
  }
}

function settleKey(value: NetSnapshot): string {
  return [value.udp, value.tcpOther, value.rtcAlive, value.wsAlive].join('/')
}

/**
 * Espera a contagem acomodar: leituras a cada 500 ms ate 3 iguais em sequencia
 * (em `udp + tcpOther + rtcAlive + wsAlive`) ou `NET_PROBE_SETTLE_MAX_MS`.
 */
export async function settledSnapshot(instance: ZoiInstance): Promise<SettledSnapshot> {
  const startedAt = Date.now()
  let last = await snapshot(instance)
  let stable = 1
  while (stable < NET_PROBE_SETTLE_STABLE_READS) {
    if (Date.now() - startedAt >= NET_PROBE_SETTLE_MAX_MS) {
      return { ...last, settledInMs: Date.now() - startedAt, settled: false }
    }
    await new Promise((resolve) => setTimeout(resolve, NET_PROBE_SETTLE_INTERVAL_MS))
    const next = await snapshot(instance)
    stable = settleKey(next) === settleKey(last) ? stable + 1 : 1
    last = next
  }
  return { ...last, settledInMs: Date.now() - startedAt, settled: true }
}

/** PIDs (da lista dada) que ainda existem no SO (AC-B11/RF-B18). */
export async function appProcessesAlive(pids: readonly number[]): Promise<number[]> {
  const stdout = (
    await runPowerShell(
      `@(Get-Process -Id @(${pidList(pids)}) -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ','`
    )
  ).trim()
  return stdout === '' ? [] : stdout.split(',').map(Number)
}

/**
 * Teto para o fantasma de quem caiu sumir do roster: a queda so e PERCEBIDA
 * depois de `HEARTBEAT_TIMEOUT_MS` (6 s) e entao corre `RECONNECT_WINDOW_MS`
 * (15 s), mais 5 s de folga. Medido: 20 s (janela + 5 s, sem o heartbeat) nao
 * bastou na primeira execucao do churn (roster parado em 3 quando o esperado
 * era 2). Valores duplicados de `src/shared/config.ts` porque o e2e nao
 * importa `@shared`.
 */
const GHOST_FREE_ROSTER_TIMEOUT_MS = 6_000 + 15_000 + 5_000

/**
 * Espera o roster de TODAS as instancias vivas ter exatamente `expectedCount`
 * participantes (sem fantasma de quem morreu). So depois disso o relogio de
 * acomodacao de um cenario com queda comeca.
 */
export async function waitGhostFreeRoster(
  instances: readonly ZoiInstance[],
  expectedCount: number,
  timeoutMs = GHOST_FREE_ROSTER_TIMEOUT_MS
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const counts = await Promise.all(
      instances.map((instance) => instance.page.getByTestId('participant').count())
    )
    if (counts.every((count) => count === expectedCount)) return
    if (Date.now() >= deadline) {
      throw new Error(
        `roster nao convergiu para ${expectedCount} em ${timeoutMs}ms: ${counts.join(', ')}`
      )
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}
