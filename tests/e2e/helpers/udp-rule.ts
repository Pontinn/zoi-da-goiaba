// Regra UDP do criterio D19 (M6 no SPIKE-RESULTS do mobile-viewer).
//
// Os endpoints UDP da arvore (fora do mDNS 5353) se dividem em dois grupos:
// - CURINGA (`0.0.0.0`/`::`): o Chromium abre UM por app no primeiro uso de
//   WebRTC, sem ligacao com nenhum RTCPeerConnection, e ele aparece e some
//   sozinho (M4, M5). Vai para o bucket `udpWildcard`, com TETO de 1 em toda
//   leitura (base e checagens); mais de 1 falha.
// - LIGADO A ENDERECO: os sockets ICE de um RTCPeerConnection vivo (4 por PC
//   nesta maquina, um por interface). Comparados como CONJUNTO estrito
//   (pid + endereco + porta): nada novo e nada faltando em relacao a base; nos
//   cenarios "volta a zero", conjunto vazio.
//
// Modulo puro (sem Playwright nem SO) para o unit `net-probe-udp-rule.test.ts`
// provar que a regra ainda falha num vazamento real gravado.

export interface UdpEndpointRecord {
  LocalAddress: string
  LocalPort: number
  OwningProcess: number
}

/** Porta do responder mDNS do Chromium (bucket `udpMdns`, fora do criterio). */
export const MDNS_PORT = 5353
/** Teto de endpoints curinga por arvore de processos em qualquer leitura. */
export const UDP_WILDCARD_CAP = 1

export interface UdpBuckets {
  /** Quantos endpoints curinga (`0.0.0.0`/`::`) fora do mDNS. */
  wildcard: number
  /** Chaves `pid|endereco|porta` dos endpoints ligados a endereco, ordenadas. */
  bound: string[]
}

export function isWildcardAddress(address: string): boolean {
  return address === '0.0.0.0' || address === '::'
}

export function udpEndpointKey(endpoint: UdpEndpointRecord): string {
  return `${endpoint.OwningProcess}|${endpoint.LocalAddress}|${endpoint.LocalPort}`
}

/** Separa os endpoints do criterio (sem mDNS) em curinga e ligados a endereco. */
export function splitUdp(endpoints: readonly UdpEndpointRecord[]): UdpBuckets {
  let wildcard = 0
  const bound: string[] = []
  for (const endpoint of endpoints) {
    if (endpoint.LocalPort === MDNS_PORT) continue
    if (isWildcardAddress(endpoint.LocalAddress)) wildcard += 1
    else bound.push(udpEndpointKey(endpoint))
  }
  return { wildcard, bound: bound.sort() }
}

/** `equal`: igual a base; `zero`: o conjunto ligado a endereco volta a vazio. */
export type UdpCriterion = 'equal' | 'zero'

export interface UdpRuleResult {
  /** Leituras (base/agora) acima do teto de curinga. */
  wildcardOverCap: string[]
  /** Endpoints ligados a endereco presentes agora e ausentes na base. */
  added: string[]
  /** Endpoints ligados a endereco da base ausentes agora (so em `equal`). */
  missing: string[]
}

export function compareUdp(
  base: UdpBuckets,
  now: UdpBuckets,
  criterion: UdpCriterion = 'equal'
): UdpRuleResult {
  const wildcardOverCap: string[] = []
  if (base.wildcard > UDP_WILDCARD_CAP) wildcardOverCap.push(`base ${base.wildcard}`)
  if (now.wildcard > UDP_WILDCARD_CAP) wildcardOverCap.push(`agora ${now.wildcard}`)
  if (criterion === 'zero') return { wildcardOverCap, added: [...now.bound], missing: [] }
  const baseKeys = new Set(base.bound)
  const nowKeys = new Set(now.bound)
  return {
    wildcardOverCap,
    added: now.bound.filter((key) => !baseKeys.has(key)),
    missing: base.bound.filter((key) => !nowKeys.has(key))
  }
}

export function udpRulePasses(result: UdpRuleResult): boolean {
  return (
    result.wildcardOverCap.length === 0 && result.added.length === 0 && result.missing.length === 0
  )
}
