// Primeira camada do bloqueio de auto-visualizacao (RF-09): a propria
// transmissao nunca vira selecao, entao nenhum caminho de UI consegue montar o
// player com a propria stream (e o retorno de audio deixa de existir).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WATCHING_UPDATE_DEBOUNCE_MS } from '@shared/config'
import { createInitialState, type TransmissionState } from '@renderer/core/room-state'
import type { MediaConnection } from 'peerjs'
import { MediaManager } from '@renderer/services/media-manager'
import { session, type MediaHooks } from '@renderer/services/session'
import { retryWatch, selectTransmission, useRoomStore } from '@renderer/store/room-store'

const SELF = 'peer-eu'
const OTHER = 'peer-outro'

function transmission(txId: string, peerId: string): TransmissionState {
  return {
    txId,
    peerId,
    presetId: 'p720_30',
    hasAudio: false,
    sourceKind: 'screen',
    sourceLabel: 'Tela 1',
    startedAt: 0,
    status: 'live',
    videoCodec: null,
    pointersEnabled: false
  }
}

/** Estado montado direto: o alvo aqui e o guard da store, nao o reducer. */
function seedRoom(): void {
  const room = createInitialState(SELF, 'install-eu')
  useRoomStore.setState({
    room: {
      ...room,
      transmissions: {
        'tx-meu': transmission('tx-meu', SELF),
        'tx-dele': transmission('tx-dele', OTHER)
      }
    },
    selectedTxId: null
  })
}

describe('selectTransmission', () => {
  let watch: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    watch = vi.spyOn(session, 'watch').mockImplementation(() => {})
    seedRoom()
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
    watch.mockRestore()
  })

  it('ignora a propria transmissao: nao seleciona nem avisa o mesh', () => {
    selectTransmission('tx-meu')

    expect(useRoomStore.getState().selectedTxId).toBeNull()
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS * 2)
    expect(watch).not.toHaveBeenCalled()
  })

  it('nao derruba uma selecao valida ao tentar selecionar a propria', () => {
    selectTransmission('tx-dele')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS)
    expect(useRoomStore.getState().selectedTxId).toBe('tx-dele')

    selectTransmission('tx-meu')

    expect(useRoomStore.getState().selectedTxId).toBe('tx-dele')
  })

  it('seleciona transmissao de terceiro e agenda o WATCHING_UPDATE', () => {
    selectTransmission('tx-dele')

    expect(useRoomStore.getState().selectedTxId).toBe('tx-dele')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS)
    expect(watch).toHaveBeenCalledWith('tx-dele')
  })

  it('fecha o player com null', () => {
    selectTransmission('tx-dele')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS)

    selectTransmission(null)

    expect(useRoomStore.getState().selectedTxId).toBeNull()
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS)
    expect(watch).toHaveBeenLastCalledWith(null)
  })
})

// --- D8 lado celular: commit do watch e "Tentar de novo" (Feature 8.1) -------

type Handler = (arg: never) => void

/** Chamada recebida minima: o que o vigia e o `answer` leem. */
class PhoneCall {
  answered = false
  closed = false
  readonly peerConnection = {
    connectionState: 'connecting',
    iceConnectionState: 'checking',
    iceGatheringState: 'gathering',
    signalingState: 'stable',
    addEventListener: () => {},
    removeEventListener: () => {},
    getStats: () => Promise.resolve(new Map())
  }
  private readonly handlers = new Map<string, Handler[]>()

  constructor(
    readonly peer: string,
    readonly metadata: unknown
  ) {}

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
    return this
  }

  answer(): void {
    this.answered = true
  }

  close(): void {
    this.closed = true
    for (const handler of this.handlers.get('close') ?? []) handler(undefined as never)
  }
}

describe('D8 no celular: debounce do watch e retryWatch', () => {
  const internals = session as unknown as {
    state: ReturnType<typeof createInitialState>
    mediaHooks: MediaHooks
    mesh: { broadcast: (message: { type: string; payload: unknown }) => void }
  }
  let originalState: typeof internals.state
  let originalHooks: MediaHooks
  let phone: MediaManager
  let watchingUpdates: unknown[]

  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'info').mockImplementation(() => {})
    originalState = internals.state
    originalHooks = internals.mediaHooks
    const room = createInitialState(SELF, 'install-eu')
    const seeded = {
      ...room,
      phase: 'active' as const,
      members: [
        {
          peerId: SELF,
          installId: 'install-eu',
          nickname: 'Eu',
          joinedAt: 2,
          isOwner: false,
          clientKind: 'mobile'
        },
        { peerId: OTHER, installId: 'install-outro', nickname: 'Outro', joinedAt: 1, isOwner: true }
      ],
      transmissions: { A: transmission('A', OTHER), B: transmission('B', OTHER) },
      selfWatchingTxId: 'A',
      watching: { [SELF]: 'A' }
    }
    internals.state = seeded
    useRoomStore.setState({ room: seeded, selectedTxId: 'A' })
    phone = new MediaManager(session, () => null, undefined, true)
    session.setMediaHooks(phone)
    watchingUpdates = []
    vi.spyOn(internals.mesh, 'broadcast').mockImplementation((message) => {
      if (message.type === 'WATCHING_UPDATE') watchingUpdates.push(message.payload)
    })
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    phone.teardown()
    session.setMediaHooks(originalHooks)
    internals.state = originalState
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  function bindIncomingA(): PhoneCall {
    const incoming = new PhoneCall(OTHER, { txId: 'A' })
    phone.onIncomingCall(incoming as unknown as MediaConnection)
    return incoming
  }

  function watchdogs(): Map<string, unknown> {
    return (phone as unknown as { incomingWatches: Map<string, unknown> }).incomingWatches
  }

  it('A -> B -> A em menos de 300 ms: nada solto, nenhum WATCHING_UPDATE, A intacta', () => {
    const incoming = bindIncomingA()
    expect(incoming.answered).toBe(true)
    const released = vi.spyOn(phone, 'releaseRemote')

    selectTransmission('B')
    vi.advanceTimersByTime(100)
    selectTransmission('A')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS * 2)

    expect(released).not.toHaveBeenCalled()
    expect(watchingUpdates).toEqual([])
    expect(incoming.closed).toBe(false)
    expect(watchdogs().has('A')).toBe(true)
  })

  it('A -> B depois de 300 ms: releaseRemote(A) exatamente 1x no commit', () => {
    const incoming = bindIncomingA()
    const released = vi.spyOn(phone, 'releaseRemote')

    selectTransmission('B')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS - 1)
    expect(released).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)

    expect(released).toHaveBeenCalledTimes(1)
    expect(released).toHaveBeenCalledWith('A')
    expect(incoming.closed).toBe(true)
    expect(watchingUpdates).toEqual([{ watchingTxId: 'B' }])
  })

  it('retryWatch: 2 WATCHING_UPDATE (null e txId) mesmo com selectTransmission pendente', () => {
    selectTransmission('B')
    retryWatch('A')
    vi.advanceTimersByTime(WATCHING_UPDATE_DEBOUNCE_MS * 2)

    expect(watchingUpdates).toEqual([{ watchingTxId: null }, { watchingTxId: 'A' }])
    expect(session.getState().selfWatchingTxId).toBe('A')
  })
})
