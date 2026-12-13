import React from 'react'
import { createRoot } from 'react-dom/client'
import '../ui/theme.css'
import { APP_VERSION } from '../platform'
import { installMobileBridge } from './mobile-bridge'
import { MobileShell } from './MobileShell'

// Erro no boot vira mensagem na tela, nunca tela branca.
function showBootError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error)
  console.error('[mobile] falha no boot:', error)
  const root = document.getElementById('root')
  if (!root) return
  const box = document.createElement('div')
  box.style.cssText =
    'box-sizing:border-box;height:100%;display:flex;flex-direction:column;align-items:center;' +
    'justify-content:center;padding:24px;text-align:center;background:#0e0b12;color:#f2eef7;' +
    'font-family:system-ui,sans-serif'
  const title = document.createElement('div')
  title.style.cssText = 'font-size:20px;font-weight:600;margin-bottom:12px'
  title.textContent = 'O app nao conseguiu iniciar'
  const detail = document.createElement('div')
  detail.style.cssText = 'font-size:13px;color:#a99bc0;max-width:480px'
  detail.textContent = message
  box.append(title, detail)
  root.replaceChildren(box)
}

// Diagnostico das capacidades que o pull e o player usam (SPEC P-S3).
function logProbe(): void {
  let audioState = 'indisponivel'
  try {
    const context = new AudioContext()
    audioState = context.state
    void context.close()
  } catch (error) {
    audioState = `erro: ${error instanceof Error ? error.message : String(error)}`
  }
  const captureStream = typeof HTMLCanvasElement.prototype.captureStream === 'function'
  const wakeLock = 'wakeLock' in navigator
  console.log(
    `[mobile-probe] versao=${APP_VERSION} audioContext=${audioState} ` +
      `captureStream=${captureStream} wakeLock=${wakeLock}`
  )
}

// Entrada do bundle movel. Tudo dentro de `boot()`: um `return` no topo de um
// modulo ES e invalido.
function boot(): void {
  // WebView abaixo do piso: o webview-gate.js ja escreveu o aviso.
  if ((window as { __zoiGateBlocked?: boolean }).__zoiGateBlocked) return
  try {
    installMobileBridge()
  } catch (error) {
    showBootError(error)
    return
  }
  logProbe()
  const container = document.getElementById('root')
  if (!container) {
    showBootError(new Error('Elemento #root nao encontrado no mobile.html'))
    return
  }
  createRoot(container).render(
    <React.StrictMode>
      <MobileShell />
    </React.StrictMode>
  )
}

boot()
