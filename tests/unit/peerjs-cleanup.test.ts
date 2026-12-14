// Caracterizacao do defeito de iteracao do PeerJS 1.5.5 (SPEC 2.1, "Defeito
// PeerJS"): `_cleanupPeer` percorre o MESMO array que `close()` encurta com
// `splice` (via `_removeConnection`), entao com 2+ conexoes para o mesmo
// peerId o `peer.destroy()` puro fecha so posicoes alternadas. Usa o `peerjs`
// REAL; so as conexoes sao falsas (contam `close()` e se removem do provider
// exatamente como as do PeerJS fazem).
import { describe, expect, it, vi } from 'vitest'
import Peer from 'peerjs'
import { destroyPeerSafely } from '@renderer/services/peer-manager'

interface FakeConnection {
  peer: string
  connectionId: string
  closes: number
  close(): void
}

/** Peer real sem servidor: o socket nunca e aberto (sem `id` nem `start`). */
function offlinePeer(): Peer {
  // O construtor abriria o websocket da sinalizacao: aqui o objeto nasce do
  // prototipo real com so o estado que `destroy` le, e um socket inerte.
  const peer = Object.create(Peer.prototype) as Peer
  const internals = peer as unknown as Record<string, unknown>
  internals['_connections'] = new Map()
  internals['_lostMessages'] = new Map()
  internals['_destroyed'] = false
  internals['_disconnected'] = true
  internals['_open'] = false
  internals['_socket'] = { removeAllListeners: vi.fn(), close: vi.fn() }
  // Estado do EventEmitter (eventemitter3) que o construtor criaria.
  internals['_events'] = Object.create(null)
  internals['_eventsCount'] = 0
  return peer
}

function addConnections(peer: Peer, peerId: string, count: number): FakeConnection[] {
  const internals = peer as unknown as {
    _connections: Map<string, FakeConnection[]>
    _removeConnection(connection: FakeConnection): void
  }
  const list: FakeConnection[] = []
  for (let index = 0; index < count; index++) {
    let provider: typeof internals | null = internals
    const connection: FakeConnection = {
      peer: peerId,
      connectionId: `${peerId}-${index}`,
      closes: 0,
      close() {
        connection.closes += 1
        if (provider) {
          provider._removeConnection(connection)
          provider = null
        }
      }
    }
    list.push(connection)
  }
  internals._connections.set(peerId, [...list])
  return list
}

describe('peerjs / defeito de iteracao no destroy (caracterizacao)', () => {
  it('peer.destroy() puro deixa conexoes do mesmo par sem close()', () => {
    const peer = offlinePeer()
    const connections = addConnections(peer, 'par', 3)
    peer.destroy()
    const closed = connections.filter((connection) => connection.closes > 0).length
    // Posicoes alternadas: a 2a conexao nunca recebe close().
    expect(connections[1]?.closes).toBe(0)
    expect(closed).toBeLessThan(3)
  })

  it('destroyPeerSafely fecha todas as conexoes de todos os pares', () => {
    const peer = offlinePeer()
    const first = addConnections(peer, 'par', 3)
    const second = addConnections(peer, 'outro', 2)
    destroyPeerSafely(peer)
    for (const connection of [...first, ...second]) expect(connection.closes).toBe(1)
    expect(peer.destroyed).toBe(true)
  })

  it('destroyPeerSafely em peer ja destruido nao faz nada', () => {
    const peer = offlinePeer()
    const connections = addConnections(peer, 'par', 2)
    peer.destroy()
    const before = connections.map((connection) => connection.closes)
    destroyPeerSafely(peer)
    expect(connections.map((connection) => connection.closes)).toEqual(before)
  })

  it('close() que lanca nao impede as demais nem o destroy', () => {
    const peer = offlinePeer()
    const connections = addConnections(peer, 'par', 3)
    const broken = connections[0]
    if (!broken) throw new Error('conexao esperada')
    // Falha so na primeira vez (o `destroy` do PeerJS chama de novo).
    const realClose = broken.close
    let failed = false
    broken.close = () => {
      if (!failed) {
        failed = true
        throw new Error('falha simulada')
      }
      realClose()
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    destroyPeerSafely(peer)
    expect(connections[1]?.closes).toBe(1)
    expect(connections[2]?.closes).toBe(1)
    expect(peer.destroyed).toBe(true)
    warn.mockRestore()
  })
})
