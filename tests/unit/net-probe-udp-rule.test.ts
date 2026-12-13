// Regra UDP do criterio D19 (M6, `tests/e2e/helpers/udp-rule.ts`). O que este
// arquivo protege de verdade:
//   1. DENTES: um vazamento real gravado (S1 sem o conserto 51f5a61, 10
//      discagens deixando 10 RTCPeerConnection vivos) continua FALHANDO, e os
//      40 endpoints vazados sao todos ligados a endereco, nao curinga;
//   2. o endpoint curinga do Chromium que aparece depois da base (serie 3 de B
//      na sessao 5) ou some depois dela (controle M5) nao falha sozinho;
//   3. acumular curinga falha pelo teto.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  compareUdp,
  splitUdp,
  UDP_WILDCARD_CAP,
  udpRulePasses,
  type UdpBuckets
} from '../e2e/helpers/udp-rule'

interface RecordedPoint {
  udpWildcard: number
  udpBound: string[]
  rtcAlive: number
}

const recorded = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'net-probe-s1-prefix-leak.json'), 'utf8')
) as { base: RecordedPoint; after: RecordedPoint }

function buckets(point: RecordedPoint): UdpBuckets {
  return { wildcard: point.udpWildcard, bound: point.udpBound }
}

const PC_SOCKETS = ['7|192.168.1.2|50001', '7|26.38.59.243|50002', '7|172.27.0.1|50003']

describe('regra UDP M6 do criterio D19', () => {
  it('vazamento gravado (S1 sem conserto) falha por endpoints ligados a endereco novos', () => {
    const result = compareUdp(buckets(recorded.base), buckets(recorded.after))
    expect(recorded.after.rtcAlive - recorded.base.rtcAlive).toBe(10)
    expect(result.added).toHaveLength(40)
    expect(result.added.every((key) => !key.includes('|0.0.0.0|') && !key.includes('|::|'))).toBe(
      true
    )
    expect(result.wildcardOverCap).toEqual([])
    expect(udpRulePasses(result)).toBe(false)
  })

  it('curinga que aparece depois da base nao falha sozinho', () => {
    const result = compareUdp({ wildcard: 0, bound: [] }, { wildcard: 1, bound: [] })
    expect(udpRulePasses(result)).toBe(true)
  })

  it('curinga da base que some sozinho nao falha', () => {
    const result = compareUdp(
      { wildcard: 1, bound: PC_SOCKETS },
      { wildcard: 0, bound: PC_SOCKETS }
    )
    expect(udpRulePasses(result)).toBe(true)
  })

  it('mais de um curinga falha pelo teto, na base ou na checagem', () => {
    const over = UDP_WILDCARD_CAP + 1
    expect(
      compareUdp({ wildcard: 1, bound: [] }, { wildcard: over, bound: [] }).wildcardOverCap
    ).toEqual([`agora ${over}`])
    expect(
      compareUdp({ wildcard: over, bound: [] }, { wildcard: 1, bound: [] }).wildcardOverCap
    ).toEqual([`base ${over}`])
  })

  it('ligado a endereco faltando no fim falha no criterio de igualdade', () => {
    const result = compareUdp({ wildcard: 1, bound: PC_SOCKETS }, { wildcard: 1, bound: [] })
    expect(result.missing).toEqual(PC_SOCKETS)
    expect(udpRulePasses(result)).toBe(false)
  })

  it('troca de porta com a mesma contagem falha (conjunto, nao numero)', () => {
    const moved = ['7|192.168.1.2|50001', '7|26.38.59.243|50002', '7|172.27.0.1|59999']
    const result = compareUdp({ wildcard: 1, bound: PC_SOCKETS }, { wildcard: 1, bound: moved })
    expect(result.added).toEqual(['7|172.27.0.1|59999'])
    expect(result.missing).toEqual(['7|172.27.0.1|50003'])
  })

  it('criterio zero: qualquer ligado a endereco falha, um curinga passa', () => {
    expect(
      udpRulePasses(compareUdp({ wildcard: 1, bound: [] }, { wildcard: 1, bound: [] }, 'zero'))
    ).toBe(true)
    const result = compareUdp(
      { wildcard: 0, bound: [] },
      { wildcard: 0, bound: PC_SOCKETS },
      'zero'
    )
    expect(result.added).toEqual(PC_SOCKETS)
  })

  it('splitUdp separa curinga, ligados a endereco e ignora o mDNS', () => {
    const split = splitUdp([
      { LocalAddress: '0.0.0.0', LocalPort: 5353, OwningProcess: 7 },
      { LocalAddress: '::', LocalPort: 5353, OwningProcess: 7 },
      { LocalAddress: '0.0.0.0', LocalPort: 61376, OwningProcess: 7 },
      { LocalAddress: '192.168.1.2', LocalPort: 50001, OwningProcess: 7 },
      { LocalAddress: 'fdfd::1a26:3bf3', LocalPort: 50004, OwningProcess: 7 }
    ])
    expect(split).toEqual({
      wildcard: 1,
      bound: ['7|192.168.1.2|50001', '7|fdfd::1a26:3bf3|50004']
    })
  })
})
