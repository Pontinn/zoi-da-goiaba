// Ciclo de vida do celular (Feature 9.1): pause/resume, reentrada FINITA, sala
// encerrada, saida explicita e boot dentro/fora do TTL. Cenarios de bloqueio
// rodam nos DOIS modos de timer (congelado e rodando, D22 P9).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MOBILE_REJOIN_MAX_ATTEMPTS,
  MOBILE_REJOIN_RETRY_INTERVAL_MS,
  MOBILE_REJOIN_SESSION_TTL_MS,
  MOBILE_RESUME_PROBE_MS
} from '@shared/config'
import { createInitialState, type RoomState } from '@renderer/core/room-state'
import {
  createMobileLifecycle,
  MOBILE_REJOIN_KEY,
  type LifecycleSession,
  type MobileRoute
} from '@renderer/mobile/mobile-lifecycle'
import {
  JoinRejectedError,
  RoomNotFoundError,
  RoomUnreachableError,
  type JoinContext,
  type PauseSnapshot
} from '@renderer/services/session'

const CONTEXT: JoinContext = { code: 'ABC123', previousPeerId: 'cel-old', key: 'k'.repeat(43) }

function roomState(watching: string | null = null): RoomState {
  const base = createInitialState('cel', 'i-cel')
  return {
    ...base,
    phase: 'active',
    ownerPeerId: 'dono',
    members: [
      { peerId: 'dono', installId: 'i-dono', nickname: 'Dono', joinedAt: 1, isOwner: true },
      { peerId: 'cel', installId: 'i-cel', nickname: 'Cel', joinedAt: 2, isOwner: false }
    ],
    selfWatchingTxId: watching,
    transmissions: watching
      ? {
          [watching]: {
            txId: watching,
            peerId: 'dono',
            presetId: 'p720_30',
            hasAudio: true,
            sourceKind: 'screen',
            sourceLabel: 'Tela',
            startedAt: 0,
            status: 'live',
            videoCodec: 'VP8',
            pointersEnabled: false
          }
        }
      : {}
  }
}

class FakeSession implements LifecycleSession {
  state: RoomState = roomState()
  healthy = true
  contextListener: ((context: JoinContext) => void) | null = null
  rejoinOutcomes: (Error | null)[] = []
  readonly rejoinCalls: JoinContext[] = []
  readonly calls: string[] = []
  healthArgs: [number, PauseSnapshot | null] | null = null
  /** Estado depois de uma reentrada bem sucedida. */
  afterRejoin: RoomState = roomState()

  getState(): RoomState {
    return this.state
  }
  onJoinContext(listener: (context: JoinContext) => void): () => void {
    this.contextListener = listener
    return () => {
      this.contextListener = null
    }
  }
  refreshAfterResume(resumedAt: number): void {
    this.calls.push(`refresh:${resumedAt}`)
  }
  checkSignalingHealth(): void {
    this.calls.push('checkHealth')
  }
  isTransportHealthy(resumedAt: number, pause: PauseSnapshot | null): boolean {
    this.healthArgs = [resumedAt, pause]
    return this.healthy
  }
  reset(): void {
    this.calls.push('reset')
    this.state = createInitialState('cel', 'i-cel')
  }
  async rejoinRoom(context: JoinContext): Promise<void> {
    this.rejoinCalls.push(context)
    const outcome = this.rejoinOutcomes.shift() ?? null
    if (outcome) throw outcome
    this.state = this.afterRejoin
  }
  clearRejoinState(code: string): void {
    this.calls.push(`clear:${code}`)
  }
}

function harness(options: { route?: MobileRoute; stored?: string | null } = {}) {
  const session = new FakeSession()
  const store = new Map<string, string>()
  if (options.stored) store.set(MOBILE_REJOIN_KEY, options.stored)
  let route: MobileRoute = options.route ?? 'room'
  const navigations: MobileRoute[] = []
  const toasts: string[] = []
  const selected: (string | null)[] = []
  const events: string[] = []
  let volume = 0.6
  const appListeners = new Map<string, () => void>()
  const visibility = { state: 'visible', listener: null as (() => void) | null }
  const lifecycle = createMobileLifecycle({
    session,
    appPlugin: {
      addListener: async (eventName, listener) => {
        appListeners.set(eventName, listener)
        return { remove: () => appListeners.delete(eventName) }
      }
    },
    preferences: {
      get: async ({ key }) => ({ value: store.get(key) ?? null }),
      set: async ({ key, value }) => {
        store.set(key, value)
      },
      remove: async ({ key }) => {
        store.delete(key)
      }
    },
    now: () => Date.now(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    document: {
      get visibilityState() {
        return visibility.state
      },
      addEventListener: (_type, listener) => {
        visibility.listener = listener
      }
    },
    route: () => route,
    navigate: (next) => {
      route = next
      navigations.push(next)
    },
    selectTransmission: (txId) => selected.push(txId),
    pauseVideo: () => events.push('pauseVideo'),
    playVideo: () => events.push('playVideo'),
    sounds: {
      getVolume: () => volume,
      setVolume: (next) => {
        volume = next
      }
    },
    orientation: { reapply: () => events.push('reapply') },
    wakeLock: {
      suspend: () => events.push('wakeLock:suspend'),
      resume: () => events.push('wakeLock:resume')
    },
    showToast: (text) => toasts.push(text)
  })
  const stop = lifecycle.start()
  const setVisibility = (state: 'hidden' | 'visible'): void => {
    visibility.state = state
    visibility.listener?.()
  }
  return {
    session,
    store,
    lifecycle,
    stop,
    navigations,
    toasts,
    selected,
    events,
    appListeners,
    setVisibility,
    volume: () => volume,
    joined: () => session.contextListener?.(CONTEXT)
  }
}

type Mode = 'congelado' | 'rodando'

/** Bloqueio de 5 s: congelado = relogio parado e salto no resume; rodando = timers seguem. */
async function lockScreen(mode: Mode, ms = 5_000): Promise<void> {
  if (mode === 'congelado') vi.setSystemTime(Date.now() + ms)
  else await vi.advanceTimersByTimeAsync(ms)
}

describe('mobile-lifecycle (Feature 9.1)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('pause pelo evento OU por visibilitychange: um so efeito; resume restaura e reapplica', async () => {
    const h = harness()
    h.joined()
    h.appListeners.get('pause')?.()
    h.setVisibility('hidden')
    expect(h.events.filter((event) => event === 'pauseVideo')).toHaveLength(1)
    expect(h.events).toContain('wakeLock:suspend')
    expect(h.volume()).toBe(0)
    expect(h.lifecycle.toastsSuppressed()).toBe(true)

    h.appListeners.get('resume')?.()
    h.setVisibility('visible')
    expect(h.volume()).toBe(0.6)
    expect(h.events.filter((event) => event === 'reapply')).toHaveLength(1)
    expect(h.lifecycle.toastsSuppressed()).toBe(false)
    await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS)
    h.stop()
  })

  for (const mode of ['congelado', 'rodando'] as const) {
    it(`[${mode}] bloqueio de 5 s com links vivos: refresh + PONG, NAO reentra`, async () => {
      const h = harness()
      h.joined()
      h.lifecycle.pause()
      await lockScreen(mode)
      h.lifecycle.resume()
      const resumedAt = Date.now()
      expect(h.session.calls).toContain(`refresh:${resumedAt}`)
      expect(h.session.calls).toContain('checkHealth')
      await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS)
      expect(h.session.healthArgs?.[0]).toBe(resumedAt)
      expect(h.session.rejoinCalls).toEqual([])
      expect(h.events).toContain('playVideo')
      h.stop()
    })

    it(`[${mode}] bloqueio com links mortos: reentra com o contexto e retoma a transmissao`, async () => {
      const h = harness()
      h.joined()
      h.session.state = roomState('tx1')
      h.session.afterRejoin = roomState('tx1')
      h.lifecycle.pause()
      await lockScreen(mode)
      h.session.healthy = false
      h.lifecycle.resume()
      await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS)
      expect(h.session.calls).toContain('reset')
      expect(h.session.rejoinCalls).toEqual([CONTEXT])
      expect(h.navigations).toEqual(['room'])
      expect(h.selected).toEqual(['tx1'])
      expect(h.lifecycle.status()).toBe('idle')
      h.stop()
    })

    it(`[${mode}] o pause grava o retrato (dono? roster) que o julgamento recebe`, async () => {
      const h = harness()
      h.joined()
      h.lifecycle.pause()
      await lockScreen(mode)
      h.lifecycle.resume()
      await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS)
      expect(h.session.healthArgs?.[1]).toEqual({ selfIsOwner: false, roster: ['dono'] })
      h.stop()
    })
  }

  it('retomada (RF-A52): transmissao que acabou fica na lista', async () => {
    const h = harness()
    h.joined()
    h.session.state = roomState('tx1')
    h.session.afterRejoin = roomState(null)
    h.session.healthy = false
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS + 4_000)
    expect(h.navigations).toEqual(['room'])
    expect(h.selected).toEqual([])
    h.stop()
  })

  it('sala encerrada: 3 tentativas com RoomNotFoundError -> apaga, avisa e vai para a home', async () => {
    const h = harness()
    h.joined()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.store.has(MOBILE_REJOIN_KEY)).toBe(true)
    h.session.healthy = false
    h.session.rejoinOutcomes = [
      new RoomNotFoundError(),
      new RoomNotFoundError(),
      new RoomNotFoundError()
    ]
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(
      MOBILE_RESUME_PROBE_MS + MOBILE_REJOIN_RETRY_INTERVAL_MS * MOBILE_REJOIN_MAX_ATTEMPTS
    )
    expect(h.session.rejoinCalls).toHaveLength(MOBILE_REJOIN_MAX_ATTEMPTS)
    expect(h.toasts).toEqual(['A sala foi encerrada.'])
    expect(h.navigations).toEqual(['home'])
    expect(h.store.has(MOBILE_REJOIN_KEY)).toBe(false)
    expect(h.session.calls).toContain(`clear:${CONTEXT.code}`)
    h.stop()
  })

  it('rede: 3 falhas de rede -> rejoinFailed (finito); "Tentar de novo" entra', async () => {
    const h = harness()
    h.joined()
    h.session.healthy = false
    h.session.rejoinOutcomes = [
      new RoomUnreachableError(),
      new RoomUnreachableError(),
      new RoomUnreachableError()
    ]
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(
      MOBILE_RESUME_PROBE_MS + MOBILE_REJOIN_RETRY_INTERVAL_MS * MOBILE_REJOIN_MAX_ATTEMPTS
    )
    expect(h.session.rejoinCalls).toHaveLength(3)
    expect(h.lifecycle.status()).toBe('rejoinFailed')
    expect(h.toasts).toEqual([])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(h.session.rejoinCalls).toHaveLength(3)

    await h.lifecycle.retry()
    expect(h.session.rejoinCalls).toHaveLength(4)
    expect(h.lifecycle.status()).toBe('idle')
    expect(h.navigations).toEqual(['room'])
    h.stop()
  })

  it('recusa (sala cheia, banido): mensagem e home, sem novas tentativas', async () => {
    const h = harness()
    h.joined()
    h.session.healthy = false
    h.session.rejoinOutcomes = [new JoinRejectedError('room_full')]
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS + 10_000)
    expect(h.session.rejoinCalls).toHaveLength(1)
    expect(h.toasts).toEqual(['Sala cheia.'])
    expect(h.navigations).toEqual(['home'])
    h.stop()
  })

  it('saida explicita apaga o contexto: resume fora da sala nao reentra', async () => {
    const h = harness()
    h.joined()
    await vi.advanceTimersByTimeAsync(0)
    await h.lifecycle.forget()
    expect(h.store.has(MOBILE_REJOIN_KEY)).toBe(false)
    h.session.healthy = false
    h.navigations.push('home')
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS * 3)
    expect(h.session.rejoinCalls).toEqual([])
    h.stop()
  })

  it('resume repetido durante a reentrada e ignorado', async () => {
    const h = harness()
    h.joined()
    h.session.healthy = false
    h.session.rejoinOutcomes = [new RoomUnreachableError(), new RoomUnreachableError()]
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(MOBILE_RESUME_PROBE_MS)
    h.lifecycle.pause()
    h.lifecycle.resume()
    await vi.advanceTimersByTimeAsync(MOBILE_REJOIN_RETRY_INTERVAL_MS * 3 + MOBILE_RESUME_PROBE_MS)
    expect(h.session.rejoinCalls).toHaveLength(3)
    h.stop()
  })

  it('boot dentro dos 120 s reentra; fora apaga e vai para digitar o codigo (RF-A51)', async () => {
    const fresh = harness({
      route: 'home',
      stored: JSON.stringify({ ...CONTEXT, savedAt: Date.now() - MOBILE_REJOIN_SESSION_TTL_MS })
    })
    expect(await fresh.lifecycle.boot()).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(fresh.session.rejoinCalls).toEqual([CONTEXT])
    fresh.stop()

    const stale = harness({
      route: 'home',
      stored: JSON.stringify({ ...CONTEXT, savedAt: Date.now() - MOBILE_REJOIN_SESSION_TTL_MS - 1 })
    })
    expect(await stale.lifecycle.boot()).toBe(false)
    expect(stale.session.rejoinCalls).toEqual([])
    expect(stale.store.has(MOBILE_REJOIN_KEY)).toBe(false)
    expect(stale.navigations).toEqual(['join'])
    stale.stop()
  })

  it('o pause em sala atualiza o savedAt do contexto gravado', async () => {
    const h = harness()
    h.joined()
    await vi.advanceTimersByTimeAsync(0)
    vi.setSystemTime(Date.now() + 50_000)
    h.lifecycle.pause()
    await vi.advanceTimersByTimeAsync(0)
    const stored = JSON.parse(h.store.get(MOBILE_REJOIN_KEY) ?? '{}') as { savedAt: number }
    expect(stored.savedAt).toBe(Date.now())
    h.stop()
  })
})
