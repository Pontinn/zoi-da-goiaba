// Orientacao em tempo de execucao do celular (Feature 9.3, D21): retrato fora
// do player, paisagem pelo sensor no player. Nenhuma tela chama o plugin
// direto: a casca (10.1) chama `apply(desiredOrientation(...))` e o ciclo de
// vida (9.1) chama `reapply()` no `resume`.
import { registerPlugin } from '@capacitor/core'

export type OrientationMode = 'portrait' | 'landscape'

/** Plugin nativo local `ZoiOrientationPlugin.java`. */
export interface ZoiOrientationPlugin {
  lock(options: { mode: OrientationMode }): Promise<void>
}

/**
 * Navegador e harness Chromium: so grava o pedido e resolve. NAO chama
 * `screen.orientation.lock` (exige tela cheia e nao existe no desktop).
 */
let webRequested: OrientationMode | null = null
const webOrientation: ZoiOrientationPlugin = {
  lock: async ({ mode }) => {
    webRequested = mode
  }
}

/** Ultimo modo pedido ao fallback web (so diagnostico). */
export function webRequestedOrientation(): OrientationMode | null {
  return webRequested
}

export interface OrientationInput {
  route: string
  watchingTxId: string | null
  /** Aviso de falha de midia, de corte ou `rejoinFailed` visivel (telas em retrato). */
  noticeShown: boolean
  rejoining: boolean
  previous: OrientationMode
}

/** Regra PURA: paisagem so na sala, assistindo e sem aviso; reentrada segura o anterior. */
export function desiredOrientation(input: OrientationInput): OrientationMode {
  if (input.rejoining) return input.previous
  return input.route === 'room' && input.watchingTxId !== null && !input.noticeShown
    ? 'landscape'
    : 'portrait'
}

export interface OrientationController {
  apply(mode: OrientationMode): Promise<void>
  reapply(): Promise<void>
  requested(): OrientationMode | null
}

export function createOrientationController(deps: {
  plugin: ZoiOrientationPlugin
  log: (text: string) => void
}): OrientationController {
  let lastApplied: OrientationMode | null = null
  let lastRequested: OrientationMode | null = null
  /** Modos cuja falha ja foi logada (1 linha por modo, sem laco de retry). */
  const failedLogged = new Set<OrientationMode>()

  const lock = async (mode: OrientationMode): Promise<void> => {
    try {
      await deps.plugin.lock({ mode })
      lastApplied = mode
      failedLogged.delete(mode)
    } catch (error) {
      if (!failedLogged.has(mode)) {
        failedLogged.add(mode)
        deps.log(`[mobile] orientacao nao aplicada: ${String(error)}`)
      }
    }
  }

  return {
    apply: async (mode) => {
      lastRequested = mode
      if (mode === lastApplied) return
      await lock(mode)
    },
    reapply: async () => {
      if (lastRequested === null) return
      await lock(lastRequested)
    },
    requested: () => lastRequested
  }
}

const ZoiOrientation = registerPlugin<ZoiOrientationPlugin>('ZoiOrientation', {
  web: () => webOrientation
})

/** Controlador unico do app do celular. */
export const orientation = createOrientationController({
  plugin: ZoiOrientation,
  log: (text) => console.warn(text)
})

// Gancho de teste (Sprints 10/11 e 13.4): a 13.4 acrescenta outros ganchos ao
// MESMO objeto sem apagar este. Este modulo so entra no bundle do celular.
if (typeof window !== 'undefined') {
  const holder = window as unknown as { __zoiMobileDebug?: Record<string, unknown> }
  holder.__zoiMobileDebug = holder.__zoiMobileDebug ?? {}
  holder.__zoiMobileDebug['requestedOrientation'] = () => orientation.requested()
}
