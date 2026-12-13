import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Alias unico de codigo compartilhado entre main, preload e renderer.
const sharedAlias = { '@shared': resolve(__dirname, 'src/shared') }

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          // Entry propria: e o arquivo que o utilityProcess.fork carrega.
          'audio-capture-worker': resolve(__dirname, 'src/main/audio-capture-worker.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') },
        // sandbox: true exige preload em CommonJS (sem ESM no contexto isolado).
        output: { format: 'cjs' }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        ...sharedAlias,
        '@renderer': resolve(__dirname, 'src/renderer/src')
      }
    },
    plugins: [react()],
    // Bundle do PC: o codigo so do celular cai fora por constante.
    define: { __ZOI_MOBILE__: 'false', __APP_VERSION__: JSON.stringify(pkg.version) },
    build: {
      // Pilar de performance: alvo moderno, o Chromium do Electron 43 suporta tudo.
      target: 'chrome140',
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          // Segunda janela de renderer: o overlay de ponteiros do transmissor.
          overlay: resolve(__dirname, 'src/renderer/overlay.html')
        }
      }
    }
  }
})
