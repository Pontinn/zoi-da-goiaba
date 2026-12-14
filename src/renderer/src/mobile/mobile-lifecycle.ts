// Ciclo de vida do celular (Feature 9.1): segundo plano, reentrada automatica
// FINITA e sala encerrada. O contexto de reentrada nasce na `Session`; aqui so
// se escuta, grava em `zoi:rejoin` e decide QUANDO reentrar.
//
// D22 P9 (1 aparelho): os timers NAO congelaram com a tela bloqueada. Os dois
// modos (congela e nao congela) sao tratados: o `pause` para o audio DE
// PROPOSITO e a saude no `resume` e julgada por PONG recebido depois dele.
import {
  MOBILE_REJOIN_MAX_ATTEMPTS,
  MOBILE_REJOIN_RETRY_INTERVAL_MS,
  MOBILE_REJOIN_SESSION_TTL_MS,
  MOBILE_RESUME_PROBE_MS
} from '@shared/config'
import type { RoomState } from '../core/room-state'
import {
  JoinRejectedError,
  JoinTimeoutError,
  OutdatedRoomError,
  RoomNotFoundError,
  RoomUnreachableError,
  type JoinContext,
  type PauseSnapshot
} from '../services/session'

/** Chave do contexto de reentrada no Preferences. */
export const MOBILE_REJOIN_KEY = 'zoi:rejoin'

/** Espera maxima pelo TX_START da transmissao retomada (RF-A52). */
const RESUME_TX_WAIT_MS = 3_000
const RESUME_TX_POLL_MS = 250

/** Rotas do celular que o controlador le ou para onde manda. */
export type MobileRoute = 'first-run' | 'home' | 'join' | 'room' | 'ended'

export type LifecycleStatus = 'idle' | 'rejoining' | 'rejoinFailed'

/** Recorte da `Session` usado aqui (fake nos testes). */
export interface LifecycleSession {
  getState(): RoomState
  onJoinContext(listener: (context: JoinContext) => void): () => void
  refreshAfterResume(resumedAt: number): void
  checkSignalingHealth(): void
  isTransportHealthy(resumedAt: number, pause: PauseSnapshot | null): boolean
  reset(): void
  rejoinRoom(context: JoinContext): Promise<void>
  clearRejoinState(code: string): void
}

/** Recorte do `@capacitor/app`. */
export interface LifecycleAppPlugin {
  addListener(eventName: 'pause' | 'resume', listener: () => void): Promise<{ remove(): unknown }>
}

/** Recorte do `@capacitor/preferences`. */
export interface LifecyclePreferences {
  get(options: { key: string }): Promise<{ value: string | null }>
  set(options: { key: string; value: string }): Promise<void>
  remove(options: { key: string }): Promise<void>
}

export interface MobileLifecycleDeps {
  session: LifecycleSession
  appPlugin: LifecycleAppPlugin
  preferences: LifecyclePreferences
  now: () => number
  setTimeout: (callback: () => void, ms: number) => unknown
  /** `document` para o gatilho por `visibilitychange`; ausente nos testes que nao usam. */
  document?: {
    readonly visibilityState: string
    addEventListener(type: 'visibilitychange', listener: () => void): void
  }
  route: () => MobileRoute
  navigate: (route: MobileRoute) => void
  selectTransmission: (txId: string | null) => void
  /** Player: pausa / retoma o video (via store). */
  pauseVideo: () => void
  playVideo: () => void
  sounds: { getVolume(): number; setVolume(volume: number): void }
  orientation: { reapply(): unknown }
  /** Wake lock do player (9.2). */
  wakeLock?: { suspend(): void; resume(): void }
  showToast: (text: string) => void
}

interface StoredRejoin extends JoinContext {
  savedAt: number
}

export interface MobileLifecycle {
  /** Liga os gatilhos; devolve o descarte. */
  start(): () => void
  /** Boot (RF-A51): reentra se `zoi:rejoin` estiver no prazo; devolve se reentrou. */
  boot(): Promise<boolean>
  pause(): void
  resume(): void
  /** "Tentar de novo" do aviso `rejoinFailed`. */
  retry(): Promise<void>
  /** Sair (RF-A34) ou kick/ban: apaga o contexto e desliga a reentrada. */
  forget(): Promise<void>
  status(): LifecycleStatus
  subscribe(listener: (status: LifecycleStatus) => void): () => void
  /** Toasts do app ficam mudos em segundo plano e durante a reentrada. */
  toastsSuppressed(): boolean
  /**
   * Diagnostico (E2E 13.4): poe o estado em `rejoinFailed` como o fim das
   * tentativas faria, sem derrubar a rede. So na sala e fora de uma reentrada.
   */
  debugFailRejoin(): boolean
}

function parseStored(raw: string | null): StoredRejoin | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<StoredRejoin>
    if (
      typeof value.code !== 'string' ||
      typeof value.previousPeerId !== 'string' ||
      typeof value.key !== 'string' ||
      typeof value.savedAt !== 'number'
    ) {
      return null
    }
    return value as StoredRejoin
  } catch {
    return null
  }
}

export function createMobileLifecycle(deps: MobileLifecycleDeps): MobileLifecycle {
  let context: JoinContext | null = null
  let backgrounded = false
  let rejoining = false
  let current: LifecycleStatus = 'idle'
  let savedVolume: number | null = null
  let pauseSnapshot: PauseSnapshot | null = null
  /** Transmissao assistida antes da queda (RF-A52), guardada entre tentativas. */
  let resumeTxId: string | null = null
  /** Incrementado a cada `resume`: um probe velho nao decide nada. */
  let resumeGeneration = 0
  const listeners = new Set<(status: LifecycleStatus) => void>()

  const setStatus = (next: LifecycleStatus): void => {
    if (current === next) return
    current = next
    for (const listener of listeners) listener(next)
  }

  const delay = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      deps.setTimeout(resolve, ms)
    })

  const persist = async (savedAt: number): Promise<void> => {
    if (!context) return
    const stored: StoredRejoin = { ...context, savedAt }
    await deps.preferences.set({ key: MOBILE_REJOIN_KEY, value: JSON.stringify(stored) })
  }

  const forgetStored = async (): Promise<void> => {
    if (context) deps.session.clearRejoinState(context.code)
    context = null
    resumeTxId = null
    await deps.preferences.remove({ key: MOBILE_REJOIN_KEY })
  }

  /** RF-A52: reabre a mesma transmissao se ela ainda existir apos a entrada. */
  const resumeWatching = async (txId: string | null): Promise<void> => {
    if (txId === null) return
    for (let waited = 0; waited <= RESUME_TX_WAIT_MS; waited += RESUME_TX_POLL_MS) {
      if (deps.session.getState().transmissions[txId]) {
        deps.selectTransmission(txId)
        return
      }
      await delay(RESUME_TX_POLL_MS)
    }
  }

  const rejoin = async (): Promise<void> => {
    if (rejoining) return
    const target = context
    if (!target) {
      deps.navigate('home')
      return
    }
    rejoining = true
    setStatus('rejoining')
    const watching = deps.session.getState().selfWatchingTxId
    if (watching !== null) resumeTxId = watching
    // Sem LEAVE: o transporte ja morreu.
    deps.session.reset()

    let allNotFound = true
    for (let attempt = 0; attempt < MOBILE_REJOIN_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) await delay(MOBILE_REJOIN_RETRY_INTERVAL_MS)
      try {
        await deps.session.rejoinRoom(target)
        rejoining = false
        setStatus('idle')
        deps.navigate('room')
        const txId = resumeTxId
        resumeTxId = null
        await resumeWatching(txId)
        return
      } catch (error) {
        // Subclasse PRIMEIRO: inalcancavel e rede, nao "sala nao existe".
        if (error instanceof RoomUnreachableError || error instanceof JoinTimeoutError) {
          allNotFound = false
          continue
        }
        if (error instanceof RoomNotFoundError) continue
        if (error instanceof JoinRejectedError || error instanceof OutdatedRoomError) {
          rejoining = false
          setStatus('idle')
          await forgetStored()
          deps.showToast(error.message)
          deps.navigate('home')
          return
        }
        // SignalingError e o resto: rede.
        allNotFound = false
      }
    }

    rejoining = false
    if (allNotFound) {
      setStatus('idle')
      await forgetStored()
      deps.showToast('A sala foi encerrada.')
      deps.navigate('home')
      return
    }
    setStatus('rejoinFailed')
  }

  const pause = (): void => {
    if (backgrounded) return
    backgrounded = true
    deps.pauseVideo()
    savedVolume = deps.sounds.getVolume()
    deps.sounds.setVolume(0)
    deps.wakeLock?.suspend()
    const state = deps.session.getState()
    pauseSnapshot = {
      selfIsOwner: state.ownerPeerId !== null && state.ownerPeerId === state.selfPeerId,
      roster: state.members
        .map((member) => member.peerId)
        .filter((peerId) => peerId !== state.selfPeerId)
    }
    if (deps.route() === 'room') void persist(deps.now())
  }

  const resume = (): void => {
    if (!backgrounded) return
    backgrounded = false
    if (savedVolume !== null) deps.sounds.setVolume(savedVolume)
    savedVolume = null
    void deps.orientation.reapply()
    if (rejoining || deps.route() !== 'room') return
    deps.wakeLock?.resume()
    const resumedAt = deps.now()
    const snapshot = pauseSnapshot
    resumeGeneration += 1
    const generation = resumeGeneration
    deps.session.refreshAfterResume(resumedAt)
    deps.session.checkSignalingHealth()
    deps.setTimeout(() => {
      if (generation !== resumeGeneration || backgrounded || rejoining) return
      if (deps.session.isTransportHealthy(resumedAt, snapshot)) {
        deps.playVideo()
        return
      }
      void rejoin()
    }, MOBILE_RESUME_PROBE_MS)
  }

  return {
    start: () => {
      const offContext = deps.session.onJoinContext((next) => {
        context = next
        void persist(deps.now())
      })
      const handles: Promise<{ remove(): unknown }>[] = [
        deps.appPlugin.addListener('pause', pause),
        deps.appPlugin.addListener('resume', resume)
      ]
      const onVisibility = (): void => {
        if (deps.document?.visibilityState === 'hidden') pause()
        else resume()
      }
      deps.document?.addEventListener('visibilitychange', onVisibility)
      return () => {
        offContext()
        for (const handle of handles) void handle.then((listener) => listener.remove())
      }
    },
    boot: async () => {
      const { value } = await deps.preferences.get({ key: MOBILE_REJOIN_KEY })
      const stored = parseStored(value)
      if (!stored) {
        if (value !== null) await deps.preferences.remove({ key: MOBILE_REJOIN_KEY })
        return false
      }
      context = { code: stored.code, previousPeerId: stored.previousPeerId, key: stored.key }
      if (deps.now() - stored.savedAt > MOBILE_REJOIN_SESSION_TTL_MS) {
        await forgetStored()
        deps.navigate('join')
        return false
      }
      void rejoin()
      return true
    },
    pause,
    resume,
    retry: () => rejoin(),
    forget: async () => {
      rejoining = false
      setStatus('idle')
      await forgetStored()
    },
    status: () => current,
    debugFailRejoin: () => {
      if (rejoining || deps.route() !== 'room') return false
      setStatus('rejoinFailed')
      return true
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    toastsSuppressed: () => backgrounded || rejoining
  }
}
