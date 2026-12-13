import { APP_VERSION } from '../platform'

// Entrada do bundle movel. Tudo dentro de `boot()`: um `return` no topo de um
// modulo ES e invalido.
function boot(): void {
  // WebView abaixo do piso: o webview-gate.js ja escreveu o aviso.
  if ((window as { __zoiGateBlocked?: boolean }).__zoiGateBlocked) return
  console.log(`[mobile] boot versao ${APP_VERSION}`)
}

boot()
