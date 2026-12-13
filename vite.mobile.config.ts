import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Segundo alvo Vite: o viewer movel (Android via Capacitor). Mesmo codigo do
// renderer, entrada propria (`mobile.html`) e `__ZOI_MOBILE__` verdadeiro.
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string
}

// O Capacitor carrega `index.html` do `webDir`; a entrada se chama `mobile.html`
// para nao colidir com a do PC na mesma raiz.
function renameMobileHtml(): Plugin {
  return {
    name: 'zoi-rename-mobile-html',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = bundle['mobile.html']
      if (!html) return
      delete bundle['mobile.html']
      html.fileName = 'index.html'
      bundle['index.html'] = html
    }
  }
}

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  // Caminhos relativos: o WebView serve de `https://localhost/`.
  base: './',
  publicDir: resolve(__dirname, 'src/renderer/mobile-public'),
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@renderer': resolve(__dirname, 'src/renderer/src')
    }
  },
  plugins: [react(), renameMobileHtml()],
  define: { __ZOI_MOBILE__: 'true', __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    // Piso do WebView (MIN_WEBVIEW_MAJOR); abaixo disso o webview-gate.js avisa.
    target: 'chrome120',
    outDir: resolve(__dirname, 'out/mobile'),
    emptyOutDir: true,
    rollupOptions: {
      input: { index: resolve(__dirname, 'src/renderer/mobile.html') }
    }
  }
})
