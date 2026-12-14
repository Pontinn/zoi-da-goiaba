import { describe, expect, it, vi } from 'vitest'
import {
  createMobileZoiApi,
  MOBILE_SETTINGS_KEY,
  type AppPluginLike,
  type PreferencesLike
} from '@renderer/mobile/mobile-bridge'

class FakePreferences implements PreferencesLike {
  readonly store = new Map<string, string>()
  sets = 0

  async get({ key }: { key: string }): Promise<{ value: string | null }> {
    return { value: this.store.get(key) ?? null }
  }

  async set({ key, value }: { key: string; value: string }): Promise<void> {
    this.sets += 1
    this.store.set(key, value)
  }
}

class FakeAppPlugin implements AppPluginLike {
  readonly listeners: Array<() => void> = []
  removed = 0

  async addListener(_eventName: 'resume', listener: () => void): Promise<{ remove(): Promise<void> }> {
    this.listeners.push(listener)
    return {
      remove: async () => {
        this.removed += 1
        const index = this.listeners.indexOf(listener)
        if (index >= 0) this.listeners.splice(index, 1)
      }
    }
  }
}

function setup(initial?: string) {
  const preferences = new FakePreferences()
  if (initial !== undefined) preferences.store.set(MOBILE_SETTINGS_KEY, initial)
  const appPlugin = new FakeAppPlugin()
  let counter = 0
  const randomUUID = vi.fn(() => `uuid-${++counter}`)
  const api = createMobileZoiApi({ preferences, appPlugin, randomUUID })
  return { api, preferences, appPlugin, randomUUID }
}

describe('mobile-bridge settings', () => {
  it('gera o installId uma vez so e o mantem nas leituras seguintes', async () => {
    const { api, preferences, randomUUID } = setup()
    const first = await api.settings.get()
    const second = await api.settings.get()
    expect(first.installId).toBe('uuid-1')
    expect(second.installId).toBe('uuid-1')
    expect(randomUUID).toHaveBeenCalledTimes(1)
    expect(first.nickname).toBeNull()
    const stored = JSON.parse(preferences.store.get(MOBILE_SETTINGS_KEY) ?? '{}') as {
      installId: string
    }
    expect(stored.installId).toBe('uuid-1')
  })

  it('round-trip do apelido com trim', async () => {
    const { api } = setup()
    const saved = await api.settings.set({ nickname: '  Pontin  ' })
    expect(saved.nickname).toBe('Pontin')
    const read = await api.settings.get()
    expect(read.nickname).toBe('Pontin')
    expect(read.installId).toBe(saved.installId)
  })

  it('apelido invalido rejeita com o erro estruturado do PC e nao grava', async () => {
    const { api, preferences } = setup()
    await api.settings.get()
    const setsBefore = preferences.sets
    await expect(api.settings.set({ nickname: '   ' })).rejects.toThrow(/^nickname_invalid:empty:/)
    await expect(api.settings.set({ nickname: 'x'.repeat(25) })).rejects.toThrow(
      /^nickname_invalid:too_long:/
    )
    expect(preferences.sets).toBe(setsBefore)
  })

  it('ignora volume e modo compatibilidade (RF-A38)', async () => {
    const { api } = setup()
    const before = await api.settings.get()
    const after = await api.settings.set({ soundVolume: 0.1, forceVp8: true })
    expect(after.soundVolume).toBe(before.soundVolume)
    expect(after.forceVp8).toBe(false)
    const read = await api.settings.get()
    expect(read.soundVolume).toBe(before.soundVolume)
    expect(read.forceVp8).toBe(false)
  })

  it('JSON corrompido regrava preservando o installId legivel', async () => {
    const { api, randomUUID } = setup('{"installId":"antigo-123","nickname":"A"')
    const settings = await api.settings.get()
    expect(settings.installId).toBe('antigo-123')
    expect(randomUUID).not.toHaveBeenCalled()
  })

  it('registro sem installId gera um novo e preserva o apelido', async () => {
    const { api } = setup('{"nickname":"Zoi"}')
    const settings = await api.settings.get()
    expect(settings.installId).toBe('uuid-1')
    expect(settings.nickname).toBe('Zoi')
  })
})

describe('mobile-bridge superficie do PC', () => {
  it('versao vem do build e fechamento/atualizador sao no-op', async () => {
    const { api } = setup()
    await expect(api.app.getVersion()).resolves.toMatch(/^\d+\.\d+\.\d+$/)
    expect(typeof api.app.onCloseRequested(() => {})).toBe('function')
    expect(() => api.app.confirmClose()).not.toThrow()
    await expect(api.update.check()).resolves.toBeUndefined()
  })

  it('captura e logs rejeitam; exclusao de audio nunca lanca', async () => {
    const { api } = setup()
    await expect(api.capture.listSources({ thumbnailWidth: 1 })).rejects.toThrow(
      'indisponivel no celular'
    )
    await expect(api.logs.openFolder()).rejects.toThrow('indisponivel no celular')
    await expect(api.audioExclusion.start()).resolves.toEqual({
      mode: 'unavailable',
      reason: 'mobile'
    })
    await expect(api.pointerOverlay.hide()).resolves.toBeUndefined()
  })

  it('system.onResume liga no resume do App e o descarte remove', async () => {
    const { api, appPlugin } = setup()
    const listener = vi.fn()
    const dispose = api.system.onResume(listener)
    await Promise.resolve()
    expect(appPlugin.listeners).toHaveLength(1)
    appPlugin.listeners[0]?.()
    expect(listener).toHaveBeenCalledTimes(1)
    dispose()
    await Promise.resolve()
    expect(appPlugin.listeners).toHaveLength(0)
  })

  it('descarte antes do registro assincrono tambem remove', async () => {
    const { api, appPlugin } = setup()
    const dispose = api.system.onResume(() => {})
    dispose()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(appPlugin.listeners).toHaveLength(0)
    expect(appPlugin.removed).toBe(1)
  })
})
