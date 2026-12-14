import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Clipboard } from '@capacitor/clipboard'
import { MIN_WEBVIEW_MAJOR } from '@shared/config'
import { APP_VERSION } from '../platform'

// Sonda de capacidades do aparelho real (SPEC Feature 6.5, P1 a P9). Cada item
// mostra ok/falhou com detalhe; o resultado vai em JSON por "Copiar resultado"
// para o Pontin colar na conversa. Nada aqui e usado pelo app de verdade.

type ProbeId = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8' | 'P9'
type ProbeStatus = 'pendente' | 'rodando' | 'ok' | 'falhou'

interface ProbeItem {
  status: ProbeStatus
  detail: string
  data?: unknown
}

type ProbeResults = Record<ProbeId, ProbeItem>

const PROBE_LABELS: Record<ProbeId, string> = {
  P1: 'Video com som toca sem toque (autoplay)',
  P2: 'Video com som toca apos um toque',
  P3: 'AudioContext sem gesto e apos resume()',
  P4: 'canvas.captureStream gera video vivo',
  P5: 'Manter a tela acesa (wakeLock)',
  P6: 'Decodificacao WebRTC por codec',
  P7: 'Versao do WebView',
  P8: 'Area segura (recortes da tela)',
  P9: 'Timers com a tela bloqueada'
}

const PROBE_IDS = Object.keys(PROBE_LABELS) as ProbeId[]

/** Prazo por item: item travado vira "falhou: timeout". */
const ITEM_TIMEOUT_MS = 5_000
/** Ganho e duracao do tom de teste (avisado na tela). */
const TONE_GAIN = 0.02
const TONE_MS = 1_000
/** P9: espera a tela ser bloqueada e desbloqueada; acima disso, "nao medido". */
const LOCK_WAIT_MS = 30_000
const LOCK_TICK_MS = 1_000
/** Intervalo entre ticks acima disso conta como timer congelado. */
const LOCK_FROZEN_GAP_MS = 3_000

const DECODE_CODECS = ['VP8', 'VP9', 'H264', 'AV1'] as const

function initialResults(): ProbeResults {
  const results = {} as ProbeResults
  for (const id of PROBE_IDS) results[id] = { status: 'pendente', detail: '' }
  return results
}

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return String(error)
}

function withTimeout<T>(promise: Promise<T>, ms = ITEM_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    )
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/** MediaStream local com video (canvas) e audio (oscilador baixo), mais o descarte. */
function createToneStream(): { stream: MediaStream; dispose: () => void } {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 36
  const context2d = canvas.getContext('2d')
  let frame = 0
  const paint = window.setInterval(() => {
    frame += 1
    if (!context2d) return
    context2d.fillStyle = frame % 2 === 0 ? '#9d00ff' : '#2fd47a'
    context2d.fillRect(0, 0, canvas.width, canvas.height)
  }, 33)
  const stream = canvas.captureStream(30)
  const audio = new AudioContext()
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  gain.gain.value = TONE_GAIN
  const destination = audio.createMediaStreamDestination()
  oscillator.connect(gain).connect(destination)
  oscillator.start()
  for (const track of destination.stream.getAudioTracks()) stream.addTrack(track)
  return {
    stream,
    dispose: () => {
      window.clearInterval(paint)
      try {
        oscillator.stop()
      } catch {
        // ja parado
      }
      for (const track of stream.getTracks()) track.stop()
      void audio.close()
    }
  }
}

/**
 * Toca o stream de teste num `<video>` sem mudo. O `play()` e chamado de forma
 * SINCRONA aqui dentro, para que no P2 ele rode ainda dentro do toque.
 */
function playTone(video: HTMLVideoElement): Promise<ProbeItem> {
  const { stream, dispose } = createToneStream()
  video.muted = false
  video.srcObject = stream
  let playPromise: Promise<void>
  try {
    playPromise = video.play()
  } catch (error) {
    dispose()
    return Promise.resolve({ status: 'falhou', detail: errorText(error) })
  }
  return withTimeout(playPromise)
    .then(async (): Promise<ProbeItem> => {
      await delay(TONE_MS)
      const playing = !video.paused
      return playing
        ? { status: 'ok', detail: 'play() resolveu e o video seguiu tocando com som' }
        : { status: 'falhou', detail: 'play() resolveu mas o video pausou' }
    })
    .catch((error: unknown): ProbeItem => ({ status: 'falhou', detail: errorText(error) }))
    .finally(() => {
      video.pause()
      video.srcObject = null
      dispose()
    })
}

function probeCaptureStream(): ProbeItem {
  try {
    if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
      return { status: 'falhou', detail: 'captureStream ausente' }
    }
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    canvas.getContext('2d')?.fillRect(0, 0, 16, 16)
    const stream = canvas.captureStream(30)
    const track = stream.getVideoTracks()[0]
    const state = track?.readyState ?? 'sem track'
    for (const t of stream.getTracks()) t.stop()
    return state === 'live'
      ? { status: 'ok', detail: 'track de video live' }
      : { status: 'falhou', detail: `readyState=${state}` }
  } catch (error) {
    return { status: 'falhou', detail: errorText(error) }
  }
}

async function probeWakeLock(): Promise<ProbeItem> {
  if (!('wakeLock' in navigator)) return { status: 'falhou', detail: 'navigator.wakeLock ausente' }
  try {
    const sentinel = await withTimeout(navigator.wakeLock.request('screen'))
    await sentinel.release()
    return { status: 'ok', detail: 'request("screen") resolveu' }
  } catch (error) {
    return { status: 'falhou', detail: errorText(error) }
  }
}

function decodeContentTypes(): Record<string, string> {
  // Usa o mimeType/sdpFmtpLine reais do WebView quando ele expoe (como o PC).
  const byCodec: Record<string, string> = {}
  try {
    const caps =
      typeof RTCRtpReceiver !== 'undefined' && RTCRtpReceiver.getCapabilities
        ? RTCRtpReceiver.getCapabilities('video')
        : null
    for (const entry of caps?.codecs ?? []) {
      const codec = entry.mimeType.replace(/^video\//i, '').toUpperCase()
      if (!(DECODE_CODECS as readonly string[]).includes(codec) || byCodec[codec]) continue
      byCodec[codec] = entry.sdpFmtpLine ? `${entry.mimeType};${entry.sdpFmtpLine}` : entry.mimeType
    }
  } catch {
    // cai no mimeType puro abaixo
  }
  for (const codec of DECODE_CODECS) byCodec[codec] ??= `video/${codec}`
  return byCodec
}

async function probeDecoding(): Promise<ProbeItem> {
  if (!('mediaCapabilities' in navigator)) {
    return { status: 'falhou', detail: 'navigator.mediaCapabilities ausente' }
  }
  const data: Record<string, unknown> = {}
  const approved: string[] = []
  for (const [codec, contentType] of Object.entries(decodeContentTypes())) {
    try {
      const info = await withTimeout(
        navigator.mediaCapabilities.decodingInfo({
          type: 'webrtc',
          video: { contentType, width: 1280, height: 720, bitrate: 2_500_000, framerate: 30 }
        })
      )
      data[codec] = {
        contentType,
        supported: info.supported,
        smooth: info.smooth,
        powerEfficient: info.powerEfficient
      }
      if (info.supported && info.smooth && info.powerEfficient) approved.push(codec)
    } catch (error) {
      data[codec] = { contentType, erro: errorText(error) }
    }
  }
  return {
    status: approved.includes('VP8') ? 'ok' : 'falhou',
    detail: `supported+smooth+powerEfficient: ${approved.length > 0 ? approved.join(', ') : 'nenhum'}`,
    data
  }
}

function probeWebViewVersion(): ProbeItem {
  const match = /Chrome\/(\d+)/.exec(navigator.userAgent)
  const major = match ? Number.parseInt(match[1] ?? '0', 10) : 0
  return {
    status: major >= MIN_WEBVIEW_MAJOR ? 'ok' : 'falhou',
    detail: `Chrome/${major > 0 ? major : 'desconhecido'} (minimo ${MIN_WEBVIEW_MAJOR})`,
    data: { major, userAgent: navigator.userAgent }
  }
}

function probeSafeArea(): ProbeItem {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const data = {
    left: Number.parseFloat(style.paddingLeft) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
    top: Number.parseFloat(style.paddingTop) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0
  }
  probe.remove()
  return {
    status: 'ok',
    detail: `esquerda ${data.left}px, direita ${data.right}px, topo ${data.top}px, baixo ${data.bottom}px`,
    data
  }
}

/** P9: ticks de 1 s enquanto a tela e bloqueada; mede o maior intervalo na volta. */
function probeLockedTimers(): Promise<ProbeItem> {
  return new Promise((resolve) => {
    const ticks: number[] = [Date.now()]
    let wasHidden = false
    let finished = false
    const interval = window.setInterval(() => ticks.push(Date.now()), LOCK_TICK_MS)
    const finish = (item: ProbeItem): void => {
      if (finished) return
      finished = true
      window.clearInterval(interval)
      window.clearTimeout(giveUp)
      document.removeEventListener('visibilitychange', onVisibility)
      resolve(item)
    }
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        wasHidden = true
        return
      }
      if (!wasHidden) return
      // Deixa 2 ticks na volta para o intervalo do retorno entrar na conta.
      window.setTimeout(() => {
        let maxGap = 0
        for (let i = 1; i < ticks.length; i += 1) {
          maxGap = Math.max(maxGap, (ticks[i] ?? 0) - (ticks[i - 1] ?? 0))
        }
        const frozen = maxGap > LOCK_FROZEN_GAP_MS
        finish({
          status: 'ok',
          detail: frozen
            ? `timers CONGELARAM com a tela bloqueada (maior intervalo ${maxGap} ms)`
            : `timers seguiram com a tela bloqueada (maior intervalo ${maxGap} ms)`,
          data: { maxGapMs: maxGap, frozen, ticks: ticks.length }
        })
      }, 2 * LOCK_TICK_MS + 200)
    }
    document.addEventListener('visibilitychange', onVisibility)
    const giveUp = window.setTimeout(
      () =>
        finish({
          status: 'falhou',
          detail: 'nao medido: a tela nao foi bloqueada e desbloqueada a tempo'
        }),
      LOCK_WAIT_MS
    )
  })
}

function statusColor(status: ProbeStatus): string {
  if (status === 'ok') return 'var(--success)'
  if (status === 'falhou') return 'var(--danger)'
  if (status === 'rodando') return 'var(--warning)'
  return 'var(--text-muted)'
}

const styles: Record<string, CSSProperties> = {
  screen: {
    boxSizing: 'border-box',
    height: '100%',
    overflowY: 'auto',
    padding:
      'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) ' +
      'max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
    background: 'var(--bg-app)',
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-family)',
    fontSize: 'var(--text-body)'
  },
  title: { fontSize: 'var(--text-title)', fontWeight: 600, margin: '0 0 4px' },
  hint: { color: 'var(--text-secondary)', fontSize: 'var(--text-secondary-size)', margin: '0 0 12px' },
  actions: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 12px' },
  button: {
    minHeight: 44,
    padding: '0 20px',
    border: 'none',
    borderRadius: 10,
    background: 'var(--accent)',
    color: 'var(--text-primary)',
    fontFamily: 'inherit',
    fontSize: 'var(--text-body)',
    fontWeight: 600
  },
  secondary: { background: 'var(--bg-elevated)', border: '1px solid var(--border)' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 },
  row: {
    display: 'grid',
    gridTemplateColumns: '36px 1fr auto',
    gap: 8,
    alignItems: 'baseline',
    padding: '8px 12px',
    borderRadius: 8,
    background: 'var(--bg-surface)'
  },
  detail: { gridColumn: '2 / 4', color: 'var(--text-secondary)', fontSize: 'var(--text-meta)' },
  video: { position: 'fixed', width: 2, height: 2, opacity: 0.01, pointerEvents: 'none' }
}

export function DeviceProbeScreen(): JSX.Element {
  const [results, setResults] = useState<ProbeResults>(initialResults)
  const [phase, setPhase] = useState<'idle' | 'running' | 'lock' | 'done'>('idle')
  const [copyNote, setCopyNote] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const autoRan = useRef(false)
  const audioNoGesture = useRef<string>('nao medido')
  const resultsRef = useRef(results)
  useEffect(() => {
    resultsRef.current = results
  }, [results])

  const update = useCallback((id: ProbeId, item: ProbeItem) => {
    setResults((current) => ({ ...current, [id]: item }))
  }, [])

  // Sem gesto, logo no carregamento: P1 e o estado inicial do AudioContext (P3).
  useEffect(() => {
    if (autoRan.current) return
    autoRan.current = true
    try {
      const context = new AudioContext()
      audioNoGesture.current = context.state
      void context.close()
    } catch (error) {
      audioNoGesture.current = `erro: ${errorText(error)}`
    }
    const video = videoRef.current
    if (!video) return
    update('P1', { status: 'rodando', detail: '' })
    void playTone(video).then((item) => update('P1', item))
  }, [update])

  const run = useCallback(() => {
    const video = videoRef.current
    if (!video || phase === 'running' || phase === 'lock') return
    setPhase('running')
    setCopyNote('')
    // P2 e o resume do P3 PRECISAM comecar sincronos, dentro do toque.
    update('P2', { status: 'rodando', detail: '' })
    const p2 = playTone(video)
    let resumed: Promise<string>
    try {
      const context = new AudioContext()
      resumed = withTimeout(context.resume())
        .then(() => context.state as string)
        .catch((error: unknown) => `erro: ${errorText(error)}`)
        .finally(() => void context.close())
    } catch (error) {
      resumed = Promise.resolve(`erro: ${errorText(error)}`)
    }
    void (async () => {
      update('P2', await p2)
      const afterResume = await resumed
      update('P3', {
        status: afterResume === 'running' ? 'ok' : 'falhou',
        detail: `sem gesto: ${audioNoGesture.current}; apos resume(): ${afterResume}`,
        data: { semGesto: audioNoGesture.current, aposResume: afterResume }
      })
      update('P4', probeCaptureStream())
      update('P5', { status: 'rodando', detail: '' })
      update('P5', await probeWakeLock())
      update('P6', { status: 'rodando', detail: '' })
      update('P6', await probeDecoding())
      update('P7', probeWebViewVersion())
      update('P8', probeSafeArea())
      setPhase('lock')
      update('P9', { status: 'rodando', detail: 'bloqueie a tela agora' })
      update('P9', await probeLockedTimers())
      setPhase('done')
    })()
  }, [phase, update])

  const copy = useCallback(async () => {
    const current = resultsRef.current
    const payload = {
      sonda: 'zoi-mobile-probe',
      versaoApp: APP_VERSION,
      data: new Date().toISOString(),
      userAgent: navigator.userAgent,
      tela: { largura: window.innerWidth, altura: window.innerHeight, dpr: window.devicePixelRatio },
      itens: Object.fromEntries(
        PROBE_IDS.map((id) => [
          id,
          { status: current[id].status, detalhe: current[id].detail, dados: current[id].data ?? null }
        ])
      )
    }
    const text = JSON.stringify(payload, null, 2)
    try {
      await Clipboard.write({ string: text })
      setCopyNote('Resultado copiado. Cole na conversa.')
    } catch (error) {
      setCopyNote(`Nao deu para copiar: ${errorText(error)}`)
    }
  }, [])

  const running = phase === 'running' || phase === 'lock'

  return (
    <div style={styles.screen}>
      <h1 style={styles.title}>Sonda do aparelho</h1>
      <p style={styles.hint}>
        Ao rodar, o app toca um som bem baixo por 1 segundo. No fim ele pede para bloquear a tela
        por uns 5 segundos e desbloquear.
      </p>
      {phase === 'lock' && (
        <p style={{ ...styles.hint, color: 'var(--warning)', fontWeight: 600 }}>
          Agora bloqueie a tela (botao de ligar), espere 5 segundos e desbloqueie.
        </p>
      )}
      {phase === 'done' && <p style={{ ...styles.hint, color: 'var(--success)' }}>Sonda concluida.</p>}
      <div style={styles.actions}>
        <button type="button" style={styles.button} onClick={run} disabled={running}>
          {running ? 'Rodando...' : 'Rodar sonda'}
        </button>
        <button
          type="button"
          style={{ ...styles.button, ...styles.secondary }}
          onClick={() => void copy()}
        >
          Copiar resultado
        </button>
      </div>
      {copyNote && <p style={styles.hint}>{copyNote}</p>}
      <ul style={styles.list}>
        {PROBE_IDS.map((id) => (
          <li key={id} style={styles.row} data-probe={id} data-status={results[id].status}>
            <strong>{id}</strong>
            <span>{PROBE_LABELS[id]}</span>
            <span style={{ color: statusColor(results[id].status), fontWeight: 600 }}>
              {results[id].status}
            </span>
            {results[id].detail && <span style={styles.detail}>{results[id].detail}</span>}
          </li>
        ))}
      </ul>
      <video ref={videoRef} style={styles.video} playsInline />
    </div>
  )
}
