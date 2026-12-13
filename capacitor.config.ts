import type { CapacitorConfig } from '@capacitor/cli'

// Viewer movel (Android). O `appId` e o mesmo do `setAppUserModelId` do PC.
const config: CapacitorConfig = {
  appId: 'com.pontin.zoidagoiaba',
  appName: 'Zoi da Goiaba',
  // Saida do `npm run build:mobile` (vite.mobile.config.ts).
  webDir: 'out/mobile',
  android: {
    // Cinto extra: o mecanismo garantido e a tela de aviso do webview-gate.js.
    minWebViewVersion: 120
  }
}

export default config
