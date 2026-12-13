// Casca do app do celular (Feature 10.1): so espectador. Mesmo bootstrap do
// `App.tsx` do PC sem atualizador, sem picker e sem transmitir (RF-A13); liga o
// ciclo de vida (9.1) e e o UNICO chamador da orientacao (9.3, D21).
import { App as CapacitorApp } from '@capacitor/app'
import { Preferences } from '@capacitor/preferences'
import { useEffect, useState } from 'react'
import '../ui/theme.css'
import '../ui/components/components.css'
import '../ui/screens/screens.css'
import '../ui/screens/room.css'
import '../ui/screens/player.css'
import './mobile.css'
import { ensureDecodeProbe } from '../services/codec-capabilities'
import { getSoundVolume, preloadSounds, setSoundVolume } from '../services/sound-player'
import { session } from '../services/session'
import { useAppStore, type Route } from '../store/app-store'
import { attachRoomStore, selectTransmission, useRoomStore } from '../store/room-store'
import { DoorsTransition } from '../ui/components/DoorsTransition'
import { ToastContainer } from '../ui/components/Toast'
import { EndedScreen } from '../ui/screens/EndedScreen'
import { FirstRunScreen } from '../ui/screens/FirstRunScreen'
import { JoinRoomScreen } from '../ui/screens/JoinRoomScreen'
import { DeviceProbeScreen } from './DeviceProbeScreen'
import {
  createMobileLifecycle,
  type LifecycleStatus,
  type MobileLifecycle,
  type MobileRoute
} from './mobile-lifecycle'
import { installMobileDebug } from './mobile-debug'
import { desiredOrientation, orientation } from './orientation'
import { pausePlayerVideo, playerHandle, playPlayerVideo } from './player-handle'
import { MobileHomeScreen } from './screens/MobileHomeScreen'
import { MobileRoomScreen } from './screens/MobileRoomScreen'

/** Volume fixo dos sons do app no celular (RF-A38: nao configuravel). */
const MOBILE_SOUND_VOLUME = 0.6

function toMobileRoute(route: Route): MobileRoute {
  if (route === 'boot' || route === 'create') return 'home'
  return route
}

/** Ciclo de vida unico do app (criado uma vez, fora do React). */
export const mobileLifecycle: MobileLifecycle = createMobileLifecycle({
  session,
  appPlugin: CapacitorApp,
  preferences: Preferences,
  now: () => Date.now(),
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  document,
  route: () => toMobileRoute(useAppStore.getState().route),
  navigate: (route) => useAppStore.getState().setRoute(route),
  selectTransmission,
  pauseVideo: pausePlayerVideo,
  playVideo: playPlayerVideo,
  sounds: { getVolume: getSoundVolume, setVolume: setSoundVolume },
  orientation,
  get wakeLock() {
    return playerHandle.wakeLock ?? undefined
  },
  showToast: (text) => useAppStore.getState().pushToast('warning', text)
})
installMobileDebug(mobileLifecycle)

function BootScreen({ error }: { error: string | null }): JSX.Element {
  return (
    <div className="z-shell">
      <div className="z-boot">
        {error ? (
          <>
            <strong style={{ color: 'var(--danger)' }}>Nao foi possivel iniciar o app</strong>
            <span>{error}</span>
          </>
        ) : (
          <span className="z-spinner z-spinner--lg" aria-label="Carregando" />
        )}
      </div>
    </div>
  )
}

/** Status do ciclo de vida como estado do React. */
function useLifecycleStatus(): LifecycleStatus {
  const [status, setStatus] = useState<LifecycleStatus>(() => mobileLifecycle.status())
  useEffect(() => mobileLifecycle.subscribe(setStatus), [])
  return status
}

export function AppMobile(): JSX.Element {
  const route = useAppStore((state) => state.route)
  const bootError = useAppStore((state) => state.bootError)
  const phase = useRoomStore((state) => state.room.phase)
  const endReason = useRoomStore((state) => state.room.endReason)
  const selectedTxId = useRoomStore((state) => state.selectedTxId)
  const failed = useRoomStore((state) =>
    state.selectedTxId === null ? false : state.mediaFailures.has(state.selectedTxId)
  )
  const cut = useRoomStore((state) =>
    state.selectedTxId === null ? false : state.room.mediaCuts[state.selectedTxId] !== undefined
  )
  const lifecycleStatus = useLifecycleStatus()
  const [probeOpen, setProbeOpen] = useState(false)

  // Bootstrap: sons, sessao, ciclo de vida e identidade persistida.
  useEffect(() => {
    const store = useAppStore.getState()
    preloadSounds()
    const detachRoom = attachRoomStore()
    // Toasts mudos em segundo plano e durante a reentrada (9.1).
    const offToast = session.onToast((toast) => {
      if (mobileLifecycle.toastsSuppressed()) return
      store.pushToast(toast.tone, toast.text)
    })
    const stopLifecycle = mobileLifecycle.start()

    const bootstrap = async (): Promise<void> => {
      try {
        const [settings, version] = await Promise.all([
          window.zoi.settings.get(),
          window.zoi.app.getVersion()
        ])
        store.setVersion(version)
        setSoundVolume(MOBILE_SOUND_VOLUME)
        // Sem a sondagem o celular anunciaria so VP8 (contrato da Sessao 11).
        void ensureDecodeProbe()
        store.setIdentity({ nickname: settings.nickname ?? '', installId: settings.installId })
        if (!settings.nickname) {
          store.setRoute('first-run')
          return
        }
        session.setIdentity(settings.nickname, settings.installId)
        store.setRoute('home')
        // RF-A51: reentra sozinho se o app morreu em sala ha pouco tempo.
        void mobileLifecycle.boot()
      } catch (error) {
        store.setBootError(
          error instanceof Error && error.message
            ? error.message
            : 'Falha ao ler as configuracoes locais.'
        )
      }
    }
    void bootstrap()

    return () => {
      detachRoom()
      offToast()
      stopLifecycle()
    }
  }, [])

  // Fim de sala involuntario (kick/ban/queda) leva para a tela terminal.
  useEffect(() => {
    if (phase !== 'ended' || endReason === 'left') return
    if (endReason === 'kicked' || endReason === 'banned') void mobileLifecycle.forget()
    if (useAppStore.getState().route === 'room') useAppStore.getState().setRoute('ended')
  }, [phase, endReason])

  // Orientacao (D21): retrato em tudo, paisagem so no player sem aviso.
  const noticeShown = failed || cut || lifecycleStatus === 'rejoinFailed'
  const rejoining = lifecycleStatus === 'rejoining'
  useEffect(() => {
    const previous = orientation.requested() ?? 'portrait'
    void orientation.apply(
      desiredOrientation({
        route: probeOpen ? 'probe' : route,
        watchingTxId: selectedTxId,
        noticeShown,
        rejoining,
        previous
      })
    )
  }, [route, selectedTxId, noticeShown, rejoining, probeOpen])

  if (probeOpen) {
    return (
      <div className="z-app">
        <div className="z-shell">
          <DeviceProbeScreen />
        </div>
        <button
          type="button"
          className="z-btn z-btn--secondary"
          style={{ margin: 'var(--space-3) var(--space-4)' }}
          onClick={() => setProbeOpen(false)}
          data-testid="probe-close"
        >
          Fechar sonda
        </button>
      </div>
    )
  }

  return (
    <div className="z-app">
      {bootError || route === 'boot' ? <BootScreen error={bootError} /> : null}
      {route === 'first-run' ? <FirstRunScreen nextRoute="join" /> : null}
      {route === 'home' ? <MobileHomeScreen onOpenProbe={() => setProbeOpen(true)} /> : null}
      {route === 'join' ? <JoinRoomScreen /> : null}
      {route === 'room' ? (
        <MobileRoomScreen lifecycle={mobileLifecycle} lifecycleStatus={lifecycleStatus} />
      ) : null}
      {route === 'ended' ? <EndedScreen /> : null}
      <div className={selectedTxId !== null ? 'z-notices z-notices--player' : 'z-notices'}>
        <ToastContainer />
      </div>
      <DoorsTransition />
    </div>
  )
}
