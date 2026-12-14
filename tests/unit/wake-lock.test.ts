// Tela acesa enquanto assiste (Feature 9.2): o lock so existe entre `playing` e
// `pause`/`ended`/desmontagem, com request/release pareados.
import { describe, expect, it, vi } from 'vitest'
import {
  createVideoWakeLock,
  type WakeLockLike,
  type WakeLockSentinelLike
} from '@renderer/mobile/wake-lock'

class FakeVideo {
  paused = true
  ended = false
  private readonly listeners = new Map<string, Set<() => void>>()

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  emit(type: string): void {
    if (type === 'playing') this.paused = false
    if (type === 'pause') this.paused = true
    if (type === 'ended') this.ended = true
    for (const listener of this.listeners.get(type) ?? []) listener()
  }

  get listenerCount(): number {
    let total = 0
    for (const set of this.listeners.values()) total += set.size
    return total
  }
}

class FakeWakeLock implements WakeLockLike {
  requests = 0
  releases = 0
  held = 0
  reject = false

  request(): Promise<WakeLockSentinelLike> {
    this.requests += 1
    if (this.reject) return Promise.reject(new Error('NotAllowedError'))
    this.held += 1
    return Promise.resolve({
      release: () => {
        this.releases += 1
        this.held -= 1
        return Promise.resolve()
      }
    })
  }
}

async function settle(): Promise<void> {
  for (let index = 0; index < 5; index += 1) await Promise.resolve()
}

describe('wake lock do player (Feature 9.2)', () => {
  it('lock so entre playing e pause; playing repetido nao pede de novo', async () => {
    const video = new FakeVideo()
    const api = new FakeWakeLock()
    createVideoWakeLock(video, { wakeLock: api })

    expect(api.requests).toBe(0)
    video.emit('playing')
    video.emit('playing')
    await settle()
    expect(api.requests).toBe(1)
    expect(api.held).toBe(1)

    video.emit('pause')
    await settle()
    expect(api.releases).toBe(1)
    expect(api.held).toBe(0)
  })

  it('ended, emptied e desmontagem soltam; desmontado para de ouvir o video', async () => {
    const api = new FakeWakeLock()
    for (const stop of ['ended', 'emptied']) {
      const video = new FakeVideo()
      createVideoWakeLock(video, { wakeLock: api })
      video.emit('playing')
      await settle()
      video.emit(stop)
      await settle()
      expect(api.held).toBe(0)
    }

    const video = new FakeVideo()
    const lock = createVideoWakeLock(video, { wakeLock: api })
    video.emit('playing')
    await settle()
    lock.dispose()
    await settle()
    expect(api.held).toBe(0)
    expect(video.listenerCount).toBe(0)
    expect(api.requests).toBe(api.releases)
  })

  it('pause chegando com o pedido em voo solta o lock que chegar depois', async () => {
    const video = new FakeVideo()
    const api = new FakeWakeLock()
    createVideoWakeLock(video, { wakeLock: api })
    video.emit('playing')
    video.emit('pause')
    await settle()
    expect(api.requests).toBe(1)
    expect(api.releases).toBe(1)
    expect(api.held).toBe(0)
  })

  it('app em segundo plano solta; ao voltar readquire so se o video esta tocando', async () => {
    const video = new FakeVideo()
    const api = new FakeWakeLock()
    const lock = createVideoWakeLock(video, { wakeLock: api })
    video.emit('playing')
    await settle()

    lock.suspend()
    await settle()
    expect(api.held).toBe(0)
    lock.resume()
    await settle()
    expect(api.held).toBe(1)
    expect(api.requests).toBe(2)

    video.emit('pause')
    lock.suspend()
    lock.resume()
    await settle()
    expect(api.requests).toBe(2)
    expect(api.held).toBe(0)
  })

  it('API ausente nao faz nada; request rejeitado loga e nao quebra', async () => {
    const video = new FakeVideo()
    const lock = createVideoWakeLock(video, { wakeLock: null })
    video.emit('playing')
    lock.dispose()

    const log = vi.fn()
    const api = new FakeWakeLock()
    api.reject = true
    const denied = new FakeVideo()
    createVideoWakeLock(denied, { wakeLock: api, log })
    denied.emit('playing')
    await settle()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[mobile] wake lock negado'))
  })
})
