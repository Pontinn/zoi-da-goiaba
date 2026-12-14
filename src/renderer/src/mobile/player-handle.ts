// Ponte entre o ciclo de vida (pause/resume) e o `<video>` do player do
// celular. O player registra o elemento e o wake lock ao montar e limpa ao
// desmontar; sem player montado, pausar e retomar nao fazem nada.
import type { VideoWakeLock } from './wake-lock'

interface PlayerHandle {
  video: HTMLVideoElement | null
  wakeLock: VideoWakeLock | null
}

export const playerHandle: PlayerHandle = { video: null, wakeLock: null }

export function pausePlayerVideo(): void {
  playerHandle.video?.pause()
}

export function playPlayerVideo(): void {
  void playerHandle.video?.play().catch(() => undefined)
}
