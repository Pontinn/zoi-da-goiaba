// Portao do WebView minimo do viewer movel. Script CLASSICO em ES5 (sem
// let/const/arrow/modulo) para rodar ate em motor antigo, carregado antes do
// bundle. Abaixo do piso escreve a tela de aviso e marca
// `window.__zoiGateBlocked`; o `mobile/main.tsx` nao monta nada com a marca.
// O 120 espelha `MIN_WEBVIEW_MAJOR` (src/shared/config.ts); um teste unitario
// compara os dois.
;(function () {
  var MIN_WEBVIEW_MAJOR = 120
  var m = /Chrome\/(\d+)/.exec(navigator.userAgent)
  var major = m ? parseInt(m[1], 10) : 0
  if (major >= MIN_WEBVIEW_MAJOR) return
  window.__zoiGateBlocked = true
  document.addEventListener('DOMContentLoaded', function () {
    var root = document.getElementById('root')
    if (!root) return
    // Cores copiadas dos tokens do theme.css (o motor antigo nao carrega o
    // bundle); fonte de sistema. Area segura nos 4 lados, sem rolagem lateral.
    root.innerHTML =
      '<div data-testid="webview-gate" style="box-sizing:border-box;min-height:100%;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'padding:24px;padding:max(24px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) ' +
      'max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));' +
      'text-align:center;background:#0e0b12;color:#f2eef7;font-family:system-ui,sans-serif;' +
      'overflow-wrap:break-word;word-wrap:break-word">' +
      '<div style="font-size:20px;font-weight:600;margin-bottom:12px;max-width:100%">' +
      'Atualize o Android System WebView</div>' +
      '<div style="font-size:14px;color:#a99bc0;max-width:420px;line-height:1.5">' +
      'Seu celular esta com uma versao antiga do componente que mostra o app. ' +
      'Abra a Play Store, procure por Android System WebView e toque em Atualizar. ' +
      'Depois abra o Zoi de novo.</div>' +
      '<div style="font-size:12px;color:#6e6285;margin-top:16px">Versao encontrada: ' +
      (major > 0 ? major : 'desconhecida') +
      ' (minimo ' +
      MIN_WEBVIEW_MAJOR +
      ')</div></div>'
  })
})()
