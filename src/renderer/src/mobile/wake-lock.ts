// Tela acesa enquanto assiste (Feature 9.2, RF-A49/A21). So segura a tela
// enquanto um video esta TOCANDO: lista, espera do primeiro quadro, aviso de
// falha/corte e video pausado nao seguram. Sonda 6.5 P5 ok no aparelho medido:
// caminho pela API; API ausente vira no-op sem erro.

/** Recorte de `WakeLockSentinel` usado aqui (fake nos testes). */
export interface WakeLockSentinelLike {
  release(): Promise<void>
  addEventListener?(type: 'release', listener: () => void): void
}

/** Recorte de `navigator.wakeLock` usado aqui (fake nos testes). */
export interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>
}

/** Recorte do `<video>` do player usado aqui. */
export interface WakeLockVideo {
  readonly paused: boolean
  readonly ended: boolean
  addEventListener(type: string, listener: () => void): void
  removeEventListener(type: string, listener: () => void): void
}

export interface VideoWakeLockDeps {
  /** `navigator.wakeLock`; `null`/`undefined` quando a API nao existe. */
  wakeLock?: WakeLockLike | null
  log?: (text: string) => void
}

export interface VideoWakeLock {
  /** App foi para segundo plano: solta o lock (o sistema solta de qualquer jeito). */
  suspend(): void
  /** App voltou: readquire se o video estiver tocando. */
  resume(): void
  /** Player desmontado ou saida da sala: solta e para de ouvir o video. */
  dispose(): void
}

/** Eventos do video que encerram o "tocando". */
const STOP_EVENTS = ['pause', 'ended', 'emptied'] as const

function defaultWakeLock(): WakeLockLike | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as { wakeLock?: WakeLockLike }).wakeLock ?? null
}

export function createVideoWakeLock(
  video: WakeLockVideo,
  deps: VideoWakeLockDeps = {}
): VideoWakeLock {
  const api = deps.wakeLock === undefined ? defaultWakeLock() : deps.wakeLock
  const log = deps.log ?? ((text: string) => console.info(text))
  let sentinel: WakeLockSentinelLike | null = null
  /** Pedido em voo: impede um segundo `request` para o mesmo "tocando". */
  let requesting = false
  /** O lock ainda e desejado? Falso solta o que chegar de um pedido em voo. */
  let wanted = false
  let disposed = false

  const releaseHeld = (): void => {
    const held = sentinel
    sentinel = null
    if (!held) return
    held.release().catch((error: unknown) => {
      log(`[mobile] falha ao soltar o wake lock: ${String(error)}`)
    })
  }

  const acquire = (): void => {
    if (disposed || !api) return
    wanted = true
    if (sentinel || requesting) return
    requesting = true
    api
      .request('screen')
      .then((granted) => {
        requesting = false
        if (!wanted || disposed) {
          granted.release().catch(() => {})
          return
        }
        sentinel = granted
        // O sistema solta sozinho ao bloquear a tela: so esquece o objeto.
        granted.addEventListener?.('release', () => {
          if (sentinel === granted) sentinel = null
        })
      })
      .catch((error: unknown) => {
        requesting = false
        log(`[mobile] wake lock negado: ${String(error)}`)
      })
  }

  const release = (): void => {
    wanted = false
    releaseHeld()
  }

  const onPlaying = (): void => acquire()
  const onStop = (): void => release()

  video.addEventListener('playing', onPlaying)
  for (const type of STOP_EVENTS) video.addEventListener(type, onStop)

  return {
    suspend: release,
    resume: () => {
      if (!video.paused && !video.ended) acquire()
    },
    dispose: () => {
      if (disposed) return
      release()
      disposed = true
      video.removeEventListener('playing', onPlaying)
      for (const type of STOP_EVENTS) video.removeEventListener(type, onStop)
    }
  }
}
