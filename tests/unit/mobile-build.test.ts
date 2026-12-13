import { describe, expect, it } from 'vitest'
import { MIN_WEBVIEW_MAJOR } from '@shared/config'
import { APP_VERSION, IS_MOBILE } from '@renderer/platform'
import gate from '../../src/renderer/mobile-public/webview-gate.js?raw'
import pkg from '../../package.json'

describe('mobile build', () => {
  it('webview-gate.js usa o mesmo piso que MIN_WEBVIEW_MAJOR', () => {
    const match = /var MIN_WEBVIEW_MAJOR = (\d+)/.exec(gate)
    expect(match).not.toBeNull()
    expect(Number(match?.[1])).toBe(MIN_WEBVIEW_MAJOR)
  })

  it('flags de build do PC: nao e celular e a versao vem do package.json', () => {
    expect(IS_MOBILE).toBe(false)
    expect(APP_VERSION).toBe(pkg.version)
  })
})
