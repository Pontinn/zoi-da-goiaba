// Ganchos de DIAGNOSTICO do app do celular (Feature 13.4), no mesmo espirito do
// `__zoiDebug` do PC: objeto na `window`, sem nenhuma tela ou botao que leve a
// eles. Existem para o E2E forcar os estados que a rede local nao produz (falha
// de midia, corte por CPU, reentrada esgotada) e contar as chamadas de midia de
// entrada. Este modulo so entra no bundle do celular.
import { mediaManager } from '../services/media-manager'
import { session } from '../services/session'
import type { MobileLifecycle } from './mobile-lifecycle'

export function installMobileDebug(lifecycle: MobileLifecycle): void {
  if (typeof window === 'undefined') return
  const holder = window as unknown as { __zoiMobileDebug?: Record<string, unknown> }
  const hooks = holder.__zoiMobileDebug ?? {}
  holder.__zoiMobileDebug = hooks
  hooks['incomingMedia'] = () => mediaManager.debugIncomingMedia()
  hooks['forceMediaFailure'] = (txId: string) => mediaManager.debugForceMediaFailure(txId)
  hooks['forceMediaCut'] = (txId: string): boolean => session.debugMediaCut(txId)
  hooks['forceRejoinFailed'] = (): boolean => lifecycle.debugFailRejoin()
}
