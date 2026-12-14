// Player do celular (Feature 11.3): a UNICA tela em paisagem (pedida pelo
// AppMobile, nunca por aqui). Video com som por padrao, ponteiros dos OUTROS
// por cima, controles por toque. Nunca envia ponteiro (RF-A18): nenhum
// handler de movimento no video e nenhuma chamada ao cursorHub.
import { useEffect, useRef, useState } from 'react'
import { contentRectOf, type ContentRect } from '@shared/geometry'
import type { RosterMember } from '@shared/protocol'
import type { InboundVideoStats } from '../../services/stats-monitor'
import { Button, IconButton } from '../../ui/components/Button'
import { CursorLayer } from '../../ui/components/CursorLayer'
import { ReconnectOverlay } from '../../ui/components/ReconnectOverlay'
import { WaitingOverlay } from '../../ui/components/WaitingOverlay'
import {
  ArrowLeftIcon,
  FullscreenIcon,
  VolumeIcon,
  VolumeMuteIcon
} from '../../ui/components/icons'
import { useFirstFrameWatch } from '../../ui/screens/PlayerView'
import { playerHandle } from '../player-handle'
import { createVideoWakeLock } from '../wake-lock'

/** Controles somem sozinhos depois deste tempo sem toque. */
const CONTROLS_HIDE_MS = 3_000

export interface MobilePlayerViewProps {
  txId: string
  stream: MediaStream | null
  nickname: string
  reconnecting: boolean
  failed: boolean
  videoStats: InboundVideoStats | undefined
  pointersEnabled: boolean
  members: RosterMember[]
  selfPeerId: string
  onBack: () => void
}

export function MobilePlayerView({
  txId,
  stream,
  nickname,
  reconnecting,
  failed,
  videoStats,
  pointersEnabled,
  members,
  selfPeerId,
  onBack
}: MobilePlayerViewProps): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const contentRectRef = useRef<ContentRect | null>(null)
  const attachedRef = useRef<MediaStream | null>(null)
  const hideTimer = useRef<number | null>(null)
  // RF-A48: mudo SEMPRE comeca desligado e nunca e persistido.
  const [muted, setMuted] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [needsUnlock, setNeedsUnlock] = useState(false)

  const scheduleHide = (): void => {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), CONTROLS_HIDE_MS)
  }

  const showControls = (): void => {
    setControlsVisible(true)
    scheduleHide()
  }

  useEffect(() => {
    scheduleHide()
    return () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
    }
  }, [])

  const tryPlay = (): void => {
    const element = videoRef.current
    if (!element) return
    void element.play().then(
      () => setNeedsUnlock(false),
      (error: unknown) => {
        // Sonda P1 ok no aparelho medido: isto e so o FALLBACK.
        if (error instanceof DOMException && error.name === 'NotAllowedError') setNeedsUnlock(true)
      }
    )
  }

  // Stream atribuida UMA vez por stream, como no PC.
  useEffect(() => {
    const element = videoRef.current
    if (!element || !stream || attachedRef.current === stream) return
    attachedRef.current = stream
    element.srcObject = stream
    tryPlay()
  }, [stream, txId])

  const { shown: shownStage, stage: waitStage, exiting } = useFirstFrameWatch(
    txId,
    videoRef,
    stream,
    reconnecting,
    failed,
    videoStats
  )

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  // Ciclo de vida (9.1) e tela acesa (9.2) enxergam este video.
  useEffect(() => {
    const element = videoRef.current
    if (!element) return undefined
    const wakeLock = createVideoWakeLock(element, {
      wakeLock: 'wakeLock' in navigator ? (navigator.wakeLock as never) : null,
      log: (text) => console.warn(text)
    })
    playerHandle.video = element
    playerHandle.wakeLock = wakeLock
    return () => {
      wakeLock.dispose()
      if (playerHandle.video === element) playerHandle.video = null
      if (playerHandle.wakeLock === wakeLock) playerHandle.wakeLock = null
    }
  }, [])

  // Retangulo do conteudo para os ponteiros (rotacao e metadados remedem).
  useEffect(() => {
    const element = videoRef.current
    if (!element) return undefined
    const measure = (): void => {
      const box = element.getBoundingClientRect()
      contentRectRef.current = contentRectOf(
        box.width,
        box.height,
        element.videoWidth,
        element.videoHeight
      )
    }
    measure()
    element.addEventListener('loadedmetadata', measure)
    element.addEventListener('resize', measure)
    window.addEventListener('resize', measure)
    return () => {
      element.removeEventListener('loadedmetadata', measure)
      element.removeEventListener('resize', measure)
      window.removeEventListener('resize', measure)
    }
  }, [])

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void containerRef.current?.requestFullscreen().catch(() => undefined)
  }

  return (
    <div
      className="z-mplayer"
      ref={containerRef}
      data-testid="player"
      onClick={(event) => {
        // Toque em area vazia: mostra; com controles visiveis, esconde.
        if (event.target !== event.currentTarget && event.target !== videoRef.current) return
        if (controlsVisible) setControlsVisible(false)
        else showControls()
      }}
    >
      <video ref={videoRef} className="z-mplayer__video" playsInline autoPlay />
      <CursorLayer
        txId={txId}
        enabled={pointersEnabled}
        videoRef={videoRef}
        contentRectRef={contentRectRef}
        members={members}
        selfPeerId={selfPeerId}
      />
      {reconnecting ? (
        <ReconnectOverlay nickname={nickname} />
      ) : waitStage === 'notice' || waitStage === 'escalated' || exiting ? (
        <WaitingOverlay nickname={nickname} stage={shownStage} exiting={exiting} />
      ) : null}

      {needsUnlock ? (
        <div className="z-mplayer__unlock">
          <Button variant="primary" size="lg" onClick={tryPlay} data-testid="player-unlock-audio">
            Toque para ativar o som
          </Button>
        </div>
      ) : null}

      <div
        className="z-mplayer__controls"
        data-testid="player-controls"
        data-visible={controlsVisible ? 'true' : 'false'}
        onClick={scheduleHide}
      >
        <IconButton label="Voltar" onClick={onBack} data-testid="player-back">
          <ArrowLeftIcon />
        </IconButton>
        <span className="z-mplayer__name">{nickname}</span>
        <IconButton
          label={muted ? 'Ativar som' : 'Silenciar'}
          onClick={() => setMuted((value) => !value)}
          data-testid="player-mute"
          data-muted={muted ? 'true' : 'false'}
        >
          {muted ? <VolumeMuteIcon /> : <VolumeIcon />}
        </IconButton>
        <IconButton label="Tela cheia" onClick={toggleFullscreen} data-testid="player-fullscreen">
          <FullscreenIcon />
        </IconButton>
      </div>
    </div>
  )
}
