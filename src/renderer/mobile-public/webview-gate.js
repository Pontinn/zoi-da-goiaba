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
    root.innerHTML =
      '<div style="box-sizing:border-box;height:100%;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;padding:24px;text-align:center;' +
      'background:#0e0b12;color:#f2eef7;font-family:system-ui,sans-serif">' +
      '<div style="font-size:20px;font-weight:600;margin-bottom:12px">' +
      'Atualize o Android System WebView</div>' +
      '<div style="font-size:14px;color:#a99bc0;max-width:420px;line-height:1.5">' +
      'Este celular usa uma versao antiga do componente que mostra o app. ' +
      'Abra a Play Store, procure por "Android System WebView", toque em Atualizar ' +
      'e abra o Zoi da Goiaba de novo.</div>' +
      '<div style="font-size:12px;color:#6e6285;margin-top:16px">Versao encontrada: ' +
      (major > 0 ? major : 'desconhecida') +
      ' (minimo ' +
      MIN_WEBVIEW_MAJOR +
      ')</div></div>'
  })
})()
