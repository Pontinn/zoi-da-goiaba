import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_CLOSE_LEAVE_TIMEOUT_MS } from '@shared/config'
import { IPC } from '@shared/ipc'
import {
  attachCloseHandshake,
  type CloseHandshakeIpc,
  type CloseHandshakeWindow
} from '../../src/main/close-handshake'

type Listener = (event: { sender: unknown }) => void

function makeIpc(): CloseHandshakeIpc & {
  emit(channel: string, sender: unknown): void
  count(channel: string): number
} {
  const listeners = new Map<string, Set<Listener>>()
  return {
    on(channel, listener) {
      if (!listeners.has(channel)) listeners.set(channel, new Set())
      listeners.get(channel)!.add(listener)
    },
    removeListener(channel, listener) {
      listeners.get(channel)?.delete(listener)
    },
    emit(channel, sender) {
      for (const listener of [...(listeners.get(channel) ?? [])]) listener({ sender })
    },
    count(channel) {
      return listeners.get(channel)?.size ?? 0
    }
  }
}

function makeWindow(): CloseHandshakeWindow & {
  sent: string[]
  destroyCalls: number
  requestClose(): boolean
} {
  let closeListener: ((event: { preventDefault(): void }) => void) | null = null
  let destroyed = false
  const window = {
    sent: [] as string[],
    destroyCalls: 0,
    webContents: {
      send(channel: string) {
        window.sent.push(channel)
      }
    },
    on(_event: 'close', listener: (event: { preventDefault(): void }) => void) {
      closeListener = listener
    },
    isDestroyed: () => destroyed,
    destroy() {
      window.destroyCalls++
      destroyed = true
    },
    /** Simula o clique em fechar; devolve se o fechamento foi impedido. */
    requestClose(): boolean {
      let prevented = false
      closeListener?.({ preventDefault: () => (prevented = true) })
      return prevented
    }
  }
  return window
}

describe('handshake de fechamento da janela', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('impede o fechamento, pede a saida ao renderer e destroi ao receber a confirmacao', () => {
    const window = makeWindow()
    const ipc = makeIpc()
    attachCloseHandshake(window, ipc)

    expect(window.requestClose()).toBe(true)
    expect(window.sent).toEqual([IPC.appCloseRequested])
    expect(window.destroyCalls).toBe(0)

    ipc.emit(IPC.appCloseReady, window.webContents)
    expect(window.destroyCalls).toBe(1)
    expect(ipc.count(IPC.appCloseReady)).toBe(0)

    // A guarda foi cancelada: nada acontece depois.
    vi.advanceTimersByTime(APP_CLOSE_LEAVE_TIMEOUT_MS * 2)
    expect(window.destroyCalls).toBe(1)
  })

  it('renderer travado: a guarda de 1,5 s fecha mesmo sem resposta', () => {
    const window = makeWindow()
    const ipc = makeIpc()
    attachCloseHandshake(window, ipc)
    expect(APP_CLOSE_LEAVE_TIMEOUT_MS).toBe(1_500)

    window.requestClose()
    vi.advanceTimersByTime(APP_CLOSE_LEAVE_TIMEOUT_MS - 1)
    expect(window.destroyCalls).toBe(0)
    vi.advanceTimersByTime(1)
    expect(window.destroyCalls).toBe(1)
    expect(ipc.count(IPC.appCloseReady)).toBe(0)
  })

  it('confirmacao de outro webContents nao fecha esta janela', () => {
    const window = makeWindow()
    const ipc = makeIpc()
    attachCloseHandshake(window, ipc)

    window.requestClose()
    ipc.emit(IPC.appCloseReady, { outro: true })
    expect(window.destroyCalls).toBe(0)
    vi.advanceTimersByTime(APP_CLOSE_LEAVE_TIMEOUT_MS)
    expect(window.destroyCalls).toBe(1)
  })

  it('segundo clique em fechar durante o handshake nao reentra', () => {
    const window = makeWindow()
    const ipc = makeIpc()
    attachCloseHandshake(window, ipc)

    window.requestClose()
    expect(window.requestClose()).toBe(false)
    expect(window.sent).toEqual([IPC.appCloseRequested])
    expect(ipc.count(IPC.appCloseReady)).toBe(1)

    ipc.emit(IPC.appCloseReady, window.webContents)
    expect(window.destroyCalls).toBe(1)
  })
})
