// Portao do WebView (Feature 10.4): o script classico roda num `vm` com um
// navegador minimo, do mesmo jeito que o WebView o executa antes do bundle.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { MIN_WEBVIEW_MAJOR } from '@shared/config'

const GATE = readFileSync(
  resolve(__dirname, '../../src/renderer/mobile-public/webview-gate.js'),
  'utf8'
)

function runGate(userAgent: string): { blocked: boolean; html: string } {
  const listeners: (() => void)[] = []
  const root = { innerHTML: '' }
  const window: { __zoiGateBlocked?: boolean } = {}
  runInNewContext(GATE, {
    navigator: { userAgent },
    window,
    document: {
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      getElementById: (id: string) => (id === 'root' ? root : null)
    }
  })
  for (const listener of listeners) listener()
  return { blocked: window.__zoiGateBlocked === true, html: root.innerHTML }
}

const ua = (chrome: string): string =>
  `Mozilla/5.0 (Linux; Android 14; SM-A235M; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 ${chrome} Mobile Safari/537.36`

describe('webview-gate.js', () => {
  it('piso do script igual a MIN_WEBVIEW_MAJOR', () => {
    expect(GATE).toContain(`var MIN_WEBVIEW_MAJOR = ${MIN_WEBVIEW_MAJOR}`)
  })

  it('Chrome/119 bloqueia e escreve a tela de aviso com a versao', () => {
    const result = runGate(ua('Chrome/119.0.6045.163'))
    expect(result.blocked).toBe(true)
    expect(result.html).toContain('data-testid="webview-gate"')
    expect(result.html).toContain('Versao encontrada: 119')
  })

  it('Chrome/120 passa sem tocar na pagina', () => {
    const result = runGate(ua('Chrome/120.0.6099.43'))
    expect(result.blocked).toBe(false)
    expect(result.html).toBe('')
  })

  it('sem Chrome no user agent bloqueia (versao desconhecida)', () => {
    const result = runGate('Mozilla/5.0 (Linux; Android 9) AppleWebKit/537.36')
    expect(result.blocked).toBe(true)
    expect(result.html).toContain('Versao encontrada: desconhecida')
  })
})
