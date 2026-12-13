import { describe, expect, it } from 'vitest'
import { createRejoinKey, hashRejoinKey } from '@renderer/services/rejoin-key'

const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/

describe('chave de reentrada (Feature 7.2)', () => {
  it('chave nova tem 43 chars base64url sem padding e nunca se repete', () => {
    const keys = new Set<string>()
    for (let index = 0; index < 50; index++) {
      const key = createRejoinKey()
      expect(key).toMatch(BASE64URL_43)
      keys.add(key)
    }
    expect(keys.size).toBe(50)
  })

  it('hash e o sha256 em base64url, deterministico', async () => {
    // Vetor conhecido: sha256("abc") = ba7816bf...f20015ad.
    expect(await hashRejoinKey('abc')).toBe('ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0')
    const key = createRejoinKey()
    const first = await hashRejoinKey(key)
    expect(first).toMatch(BASE64URL_43)
    expect(await hashRejoinKey(key)).toBe(first)
    expect(await hashRejoinKey(createRejoinKey())).not.toBe(first)
  })
})
