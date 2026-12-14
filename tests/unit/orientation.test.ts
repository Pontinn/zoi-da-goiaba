// Orientacao em tempo de execucao (Feature 9.3, D21): retrato fora do player,
// paisagem pelo sensor no player; o plugin so e chamado quando o modo muda.
import { describe, expect, it, vi } from 'vitest'
import {
  createOrientationController,
  desiredOrientation,
  type OrientationInput,
  type OrientationMode,
  type ZoiOrientationPlugin
} from '@renderer/mobile/orientation'

function input(overrides: Partial<OrientationInput>): OrientationInput {
  return {
    route: 'room',
    watchingTxId: null,
    noticeShown: false,
    rejoining: false,
    previous: 'portrait',
    ...overrides
  }
}

class FakePlugin implements ZoiOrientationPlugin {
  readonly calls: OrientationMode[] = []
  failing = false

  lock({ mode }: { mode: OrientationMode }): Promise<void> {
    this.calls.push(mode)
    return this.failing ? Promise.reject(new Error('UNIMPLEMENTED')) : Promise.resolve()
  }
}

describe('desiredOrientation (tabela D21)', () => {
  it.each([
    ['first-run', null, false, 'portrait'],
    ['home', null, false, 'portrait'],
    ['join', null, false, 'portrait'],
    ['ended', null, false, 'portrait'],
    ['ended', 'tx1', false, 'portrait'],
    ['room', null, false, 'portrait'],
    ['room', 'tx1', false, 'landscape'],
    ['room', 'tx1', true, 'portrait']
  ] as const)('rota %s, assistindo %s, aviso %s -> %s', (route, watching, notice, expected) => {
    expect(desiredOrientation(input({ route, watchingTxId: watching, noticeShown: notice }))).toBe(
      expected
    )
  })

  it('rejoining segura o modo anterior nos dois sentidos', () => {
    expect(desiredOrientation(input({ rejoining: true, previous: 'landscape' }))).toBe('landscape')
    expect(
      desiredOrientation(input({ rejoining: true, previous: 'portrait', watchingTxId: 'tx1' }))
    ).toBe('portrait')
  })
})

describe('createOrientationController', () => {
  it('apply idempotente: 1 chamada do plugin por mudanca', async () => {
    const plugin = new FakePlugin()
    const controller = createOrientationController({ plugin, log: () => {} })

    await controller.apply('portrait')
    await controller.apply('portrait')
    await controller.apply('landscape')
    await controller.apply('landscape')
    await controller.apply('portrait')

    expect(plugin.calls).toEqual(['portrait', 'landscape', 'portrait'])
    expect(controller.requested()).toBe('portrait')
  })

  it('falha do plugin loga 1 vez e o proximo apply tenta de novo', async () => {
    const plugin = new FakePlugin()
    const log = vi.fn()
    const controller = createOrientationController({ plugin, log })
    plugin.failing = true

    await controller.apply('landscape')
    await controller.apply('landscape')
    expect(plugin.calls).toEqual(['landscape', 'landscape'])
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toContain('[mobile] orientacao nao aplicada')

    plugin.failing = false
    await controller.apply('landscape')
    expect(plugin.calls).toHaveLength(3)
    await controller.apply('landscape')
    expect(plugin.calls).toHaveLength(3)
  })

  it('reapply repete o ultimo modo mesmo se igual; sem pedido nao faz nada', async () => {
    const plugin = new FakePlugin()
    const controller = createOrientationController({ plugin, log: () => {} })
    await controller.reapply()
    expect(plugin.calls).toEqual([])

    await controller.apply('landscape')
    await controller.reapply()
    await controller.reapply()
    expect(plugin.calls).toEqual(['landscape', 'landscape', 'landscape'])
  })
})
