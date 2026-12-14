// Camada FINA sobre o PeerJS: cria e destroi o member peer (mesh) e o door peer
// (porta de ingresso do dono), e traduz eventos do PeerJS em callbacks do app.
// Nenhuma decisao de sala vive aqui (isso e do reducer puro).
//
// Alem disso, e o dono da SAUDE DA SINALIZACAO (SPEC secao 2.7, item 1). O
// servidor publico do PeerJS derruba conexoes ociosas e a maquina pode dormir ou
// perder a rede por instantes. Quando isso acontece o PeerJS emite `disconnected`
// e o id do peer deixa de existir no servidor. Sem reconectar, o door peer do
// dono some da sinalizacao PARA SEMPRE: o mesh ja estabelecido continua vivo
// (ICE e direto) e a sala parece saudavel, mas ninguem mais consegue entrar
// ("Sala nao encontrada." do lado de quem tenta). Por isso:
//   - `disconnected` -> `reconnect()` com backoff, nos DOIS peers;
//   - reconnect que falha em definitivo -> door peer recriado e re-registrado;
//   - verificacao periodica (e sob demanda, ao voltar de suspensao) para o caso
//     de o evento nunca chegar (queda silenciosa do websocket).
import Peer, { type DataConnection, type MediaConnection, type PeerError } from 'peerjs'
import {
  DOOR_RECOVERY_MAX_BACKOFF_MS,
  DOOR_RECOVERY_WARN_AFTER_MS,
  DOOR_REGISTER_RETRY_INTERVAL_MS,
  DOOR_REGISTER_RETRY_WINDOW_MS,
  PEER_OPTIONS,
  SIGNALING_HEALTH_CHECK_INTERVAL_MS,
  SIGNALING_RECONNECT_MAX_BACKOFF_MS,
  SIGNALING_RECONNECT_TIMEOUT_MS
} from '@shared/config'
import { toPeerId } from '../core/room-code'
import { observeSignalingCandidates } from './ice-diagnostics'

/** Metadata de uma chamada de midia. `pull` = o espectador e quem discou. */
export interface CallMetadata {
  txId: string
  pull?: boolean
}

/** Metadata da conexao de admissao; viaja na OFERTA, pela sinalizacao. */
export interface DoorConnectionMetadata {
  memberPeerId: string
}

export type PeerErrorType = PeerError<string>['type']

/**
 * Estado da porta da sala do ponto de vista da SINALIZACAO:
 * `closed` (nao ha porta sob responsabilidade deste app), `open` (id registrado),
 * `recovering` (caiu e esta sendo re-registrada) e `failed` (segue caindo depois
 * de `DOOR_RECOVERY_WARN_AFTER_MS`, ou seja, o dono precisa saber).
 */
export type DoorHealth = 'closed' | 'open' | 'recovering' | 'failed'

export interface PeerManagerCallbacks {
  /** DataConnection de mesh recebida no member peer. */
  onMeshConnection(connection: DataConnection): void
  /** DataConnection efemera recebida no door peer (fluxo de admissao). */
  onDoorConnection(connection: DataConnection): void
  /** Chamada de midia recebida no member peer. */
  onCall(call: MediaConnection): void
  /** Sinalizacao caiu ou voltou (nao derruba o mesh ja estabelecido). */
  onSignalingChange(connected: boolean): void
  /** Mudou o estado de registro do door peer (so o dono tem door). */
  onDoorHealth(health: DoorHealth): void
  /** Erro nao fatal do member peer. */
  onMemberError(type: PeerErrorType, message: string): void
}

/** Fabrica de `Peer` (injetavel nos testes). `null` = id sorteado pelo servidor. */
export type PeerFactory = (id: string | null) => Peer

const defaultPeerFactory: PeerFactory = (id) =>
  id === null ? new Peer({ ...PEER_OPTIONS }) : new Peer(id, { ...PEER_OPTIONS })

export class RoomCodeUnavailableError extends Error {
  constructor(code: string) {
    super(`O codigo "${code}" ja esta em uso.`)
    this.name = 'RoomCodeUnavailableError'
  }
}

export class SignalingError extends Error {
  readonly type: PeerErrorType

  constructor(type: PeerErrorType, message: string) {
    super(message)
    this.name = 'SignalingError'
    this.type = type
  }
}

/**
 * O registro da porta em voo foi cancelado por um `closeDoor`/`destroy` (ou por
 * um `openDoor` mais novo): nao e falha de sinalizacao e nao gera aviso (C3).
 */
export class DoorRegistrationCancelledError extends Error {
  constructor() {
    super('registro da porta cancelado')
    this.name = 'DoorRegistrationCancelledError'
  }
}

/** Registro da porta em voo (C3): o peer ainda nao abriu. */
interface PendingDoor {
  peer: Peer
  generation: number
  cancel(): void
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Backoff exponencial com teto; a tentativa 0 e imediata (evento ja confirmou a queda). */
function backoffMs(attempt: number, maxMs: number): number {
  if (attempt <= 0) return 0
  return Math.min(1_000 * 2 ** (attempt - 1), maxMs)
}

/** O peer perdeu (ou nunca teve) registro valido no servidor de sinalizacao. */
function isUnregistered(peer: Peer | null): boolean {
  if (!peer) return true
  return peer.destroyed || peer.disconnected || !peer.open
}

/**
 * Destroi o peer fechando ANTES cada conexao de cada par. Contorno do defeito
 * do PeerJS 1.5.5: `_cleanupPeer` (bundler.mjs:1745-1756) percorre o MESMO
 * array que `close()` encurta com `splice` via `_removeConnection`
 * (bundler.mjs:1695-1703), entao com 2+ conexoes para o mesmo par o
 * `destroy()` puro fecha so posicoes alternadas e perde as demais (PC e
 * sockets UDP vivos). Aqui cada array e COPIADO antes de fechar; `close()` de
 * conexao ja fechada e idempotente.
 */
export function destroyPeerSafely(peer: Peer): void {
  if (peer.destroyed) return
  const groups = Object.values(peer.connections as Record<string, Array<{ close(): void }>>)
  for (const group of groups) {
    for (const connection of [...group]) {
      try {
        connection.close()
      } catch (error) {
        console.warn('[peer] falha ao fechar conexao antes do destroy:', error)
      }
    }
  }
  peer.destroy()
}

function stamp(): string {
  return new Date().toISOString().slice(11, 23)
}

export class PeerManager {
  private memberPeer: Peer | null = null
  private doorPeer: Peer | null = null
  /** Codigo da sala cuja porta e responsabilidade deste app (null = sem porta). */
  private doorCode: string | null = null
  private doorHealth: DoorHealth = 'closed'
  private doorRecovering = false
  /** Serializa registro e recuperacao: dois registros paralelos se destruiriam. */
  private doorOperation: Promise<unknown> | null = null
  /**
   * Geracao da porta (C3): sobe em `closeDoor`, `destroy` e em todo `openDoor`.
   * Registro de geracao velha e cancelado e nunca marca a porta como aberta.
   */
  private doorGeneration = 0
  private pendingDoor: PendingDoor | null = null
  /** Descartes do contador de CANDIDATE na sinalizacao (diagnostico puro). */
  private disposeMemberSignaling: (() => void) | null = null
  private disposeDoorSignaling: (() => void) | null = null
  private memberReconnectTimer: ReturnType<typeof setTimeout> | null = null
  private healthTimer: ReturnType<typeof setInterval> | null = null
  private lastHealthTickAt = 0
  /**
   * Saida VOLUNTARIA em andamento (sair da sala, fechar o app). `peer.destroy()`
   * emite `disconnected` por dentro: sem esta trava o usuario veria o aviso de
   * "conexao caiu, reconectando..." justamente ao clicar em Sair.
   */
  private disposing = false

  constructor(
    private readonly callbacks: PeerManagerCallbacks,
    private readonly createPeer: PeerFactory = defaultPeerFactory
  ) {}

  get memberPeerId(): string {
    return this.memberPeer?.id ?? ''
  }

  /** Feature 9.1: o member peer esta registrado na sinalizacao AGORA. */
  isMemberRegistered(): boolean {
    return !isUnregistered(this.memberPeer)
  }

  /** Ha uma porta sob responsabilidade deste app (aberta ou em recuperacao). */
  get hasDoor(): boolean {
    return this.doorCode !== null
  }

  get doorStatus(): DoorHealth {
    return this.doorHealth
  }

  /** Cria o peer de membro (id aleatorio do servidor) e resolve com o id aberto. */
  async startMemberPeer(): Promise<string> {
    if (this.memberPeer) return this.memberPeer.id
    // Sessao nova depois de um `reset()`: a trava de saida volta ao normal (os
    // eventos atrasados do peer antigo continuam ignorados pela identidade).
    this.disposing = false

    const peer = this.createPeer(null)
    this.memberPeer = peer

    const peerId = await new Promise<string>((resolve, reject) => {
      const onOpen = (id: string): void => {
        peer.off('error', onError)
        resolve(id)
      }
      const onError = (error: PeerError<string>): void => {
        peer.off('open', onOpen)
        // C4: o peer abortado nunca e reaproveitado (a proxima tentativa sobe
        // um novo) e nao fica com o WebSocket aberto.
        if (this.memberPeer === peer) this.memberPeer = null
        destroyPeerSafely(peer)
        reject(new SignalingError(error.type, error.message))
      }
      peer.once('open', onOpen)
      peer.once('error', onError)
    })

    peer.on('connection', (connection) => this.callbacks.onMeshConnection(connection))
    peer.on('call', (call) => this.callbacks.onCall(call))
    this.disposeMemberSignaling = observeSignalingCandidates(peer, 'member')

    // `open` volta a ser emitido a cada reconexao bem-sucedida: e a confirmacao
    // de que a sinalizacao voltou (um unico listener, registrado aqui).
    peer.on('open', () => {
      if (peer !== this.memberPeer) return
      console.info(`[peer ${stamp()}] member open (${peer.id})`)
      this.clearMemberReconnectTimer()
      if (!this.disposing) this.callbacks.onSignalingChange(true)
    })

    peer.on('disconnected', () => {
      if (peer !== this.memberPeer || this.disposing) return
      console.warn(`[peer ${stamp()}] member disconnected da sinalizacao`)
      this.callbacks.onSignalingChange(false)
      this.scheduleMemberReconnect(0)
    })

    peer.on('close', () => {
      if (peer !== this.memberPeer || this.disposing) return
      console.warn(`[peer ${stamp()}] member peer destruido pelo PeerJS`)
      this.callbacks.onSignalingChange(false)
    })

    peer.on('error', (error) => {
      this.callbacks.onMemberError(error.type, error.message)
      if (this.disposing || peer !== this.memberPeer) return
      // `network` e as falhas de socket significam servidor inalcancavel: o
      // PeerJS ja marca o peer como desconectado, so falta insistir.
      if (error.type === 'network' || error.type === 'socket-error') {
        this.scheduleMemberReconnect(0)
      }
    })

    console.info(`[peer ${stamp()}] member peer registrado (${peerId})`)
    return peerId
  }

  /**
   * Registra o door peer com o id derivado do codigo da sala.
   * `mode: 'create'` falha imediatamente em `unavailable-id` (RF-04).
   * `mode: 'takeover'` faz retry com backoff ate 10s, pois o servidor PeerJS leva
   * alguns segundos para liberar o id do dono anterior (risco R5).
   */
  async openDoor(code: string, mode: 'create' | 'takeover'): Promise<void> {
    this.closeDoor()
    this.doorCode = code
    const generation = this.doorGeneration
    try {
      await this.runDoorOperation(() => this.registerWithRetry(code, mode, generation))
      if (generation === this.doorGeneration) this.setDoorHealth('open')
    } catch (error) {
      // Cancelado por uma operacao mais nova: o estado da porta e DELA, nada a
      // desfazer aqui (zerar `doorCode` ou recuperar estragaria o mais novo).
      if (error instanceof DoorRegistrationCancelledError) throw error
      // Criacao que falha nao deixa porta pendurada: nao existe sala nenhuma.
      // No takeover a porta continua sendo responsabilidade deste app e a
      // verificacao periodica segue tentando reabri-la.
      if (mode === 'create') {
        this.doorCode = null
        this.setDoorHealth('closed')
      } else {
        this.setDoorHealth('failed')
        this.ensureDoorHealthy()
      }
      throw error
    }
  }

  /** Libera a porta de forma DELIBERADA (transferencia de posse, saida da sala). */
  closeDoor(): void {
    this.doorGeneration += 1
    this.doorCode = null
    this.disposeDoorPeer()
    this.setDoorHealth('closed')
  }

  /** Abre uma DataConnection confiavel de mesh com outro membro. */
  connectToMember(peerId: string): DataConnection {
    const peer = this.requireMemberPeer()
    return peer.connect(peerId, { reliable: true, serialization: 'json' })
  }

  /**
   * Abre a DataConnection efemera de ingresso com o door da sala. O metadata
   * viaja na OFERTA (pela sinalizacao), entao chega ao dono mesmo quando o ICE
   * nunca completa: e o que permite o dial-back da admissao.
   */
  connectToDoor(code: string): DataConnection {
    const peer = this.requireMemberPeer()
    const metadata: DoorConnectionMetadata = { memberPeerId: peer.id }
    return peer.connect(toPeerId(code), { reliable: true, serialization: 'json', metadata })
  }

  /**
   * Fallback de direcao na admissao: o DONO disca de volta a partir do door peer.
   * Do lado do candidato a conexao chega com `peer` igual ao doorId da sala, o
   * que mantem a validacao 5c identica a do canal normal.
   */
  connectFromDoor(memberPeerId: string): DataConnection {
    const peer = this.doorPeer
    if (!peer || peer.destroyed || !peer.open) {
      throw new Error('a porta nao esta registrada na sinalizacao')
    }
    return peer.connect(memberPeerId, { reliable: true, serialization: 'json' })
  }

  /**
   * Chamada de midia para um membro, com o txId no metadata (correlacao RF-24).
   *
   * `sdpTransform` e o UNICO gancho de preferencia de codec disponivel no PeerJS
   * 1.5.5: quando `call()` retorna, a oferta ja foi criada por dentro, entao
   * `setCodecPreferences` chegaria tarde demais. Sem transform (caminho VP8) a
   * negociacao sai byte a byte igual a de hoje.
   */
  call(
    peerId: string,
    stream: MediaStream,
    metadata: CallMetadata,
    sdpTransform?: (sdp: string) => string
  ): MediaConnection {
    return this.requireMemberPeer().call(
      peerId,
      stream,
      sdpTransform ? { metadata, sdpTransform } : { metadata }
    )
  }

  // --- saude da sinalizacao -------------------------------------------------

  /** Liga a verificacao periodica (idempotente). */
  startHealthChecks(): void {
    if (this.healthTimer !== null || this.disposing) return
    this.lastHealthTickAt = Date.now()
    this.healthTimer = setInterval(() => {
      const now = Date.now()
      const gap = now - this.lastHealthTickAt
      this.lastHealthTickAt = now
      // Salto grande no relogio = a maquina dormiu (ou a aba congelou): os
      // eventos do websocket podem ter se perdido no caminho.
      if (gap > SIGNALING_HEALTH_CHECK_INTERVAL_MS * 2) {
        console.info(`[peer ${stamp()}] retomada apos ${Math.round(gap / 1000)}s parado`)
      }
      this.checkSignalingHealth()
    }, SIGNALING_HEALTH_CHECK_INTERVAL_MS)
  }

  /**
   * Verifica AGORA se member peer e door peer continuam registrados e dispara a
   * recuperacao do que estiver caido. Chamada pelo timer, ao voltar de suspensao
   * (powerMonitor) e pelo gancho de diagnostico.
   */
  checkSignalingHealth(): void {
    if (this.disposing) return
    const member = this.memberPeer
    if (member && !member.destroyed && isUnregistered(member)) {
      console.warn(`[peer ${stamp()}] member peer sem registro; reconectando`)
      this.callbacks.onSignalingChange(false)
      this.scheduleMemberReconnect(0)
    }
    this.ensureDoorHealthy()
  }

  /** Diagnostico: simula a queda do websocket exatamente como o servidor faz. */
  debugDropSignaling(target: 'door' | 'member' | 'both' = 'both'): void {
    if (target !== 'member' && this.doorPeer && !this.doorPeer.disconnected) {
      console.warn(`[door ${stamp()}] queda simulada do websocket`)
      this.doorPeer.disconnect()
    }
    if (target !== 'door' && this.memberPeer && !this.memberPeer.disconnected) {
      console.warn(`[peer ${stamp()}] queda simulada do websocket`)
      this.memberPeer.disconnect()
    }
  }

  destroy(): void {
    this.disposing = true
    this.clearMemberReconnectTimer()
    if (this.healthTimer !== null) {
      clearInterval(this.healthTimer)
      this.healthTimer = null
    }
    this.doorGeneration += 1
    this.doorCode = null
    this.disposeDoorPeer()
    this.setDoorHealth('closed')
    this.disposeMemberSignaling?.()
    this.disposeMemberSignaling = null
    if (this.memberPeer) {
      destroyPeerSafely(this.memberPeer)
      this.memberPeer = null
    }
  }

  // --- internals ------------------------------------------------------------

  private requireMemberPeer(): Peer {
    if (!this.memberPeer) throw new Error('member peer ainda nao foi iniciado')
    return this.memberPeer
  }

  private setDoorHealth(health: DoorHealth): void {
    if (this.doorHealth === health) return
    this.doorHealth = health
    this.callbacks.onDoorHealth(health)
  }

  private disposeDoorPeer(): void {
    // So um registro de geracao VELHA e cancelado: `reopenDoor` chama este
    // metodo sem mudar a geracao e nunca derruba um registro legitimo.
    const pending = this.pendingDoor
    if (pending !== null && pending.generation !== this.doorGeneration) {
      this.pendingDoor = null
      pending.cancel()
    }
    this.disposeDoorSignaling?.()
    this.disposeDoorSignaling = null
    if (!this.doorPeer) return
    const peer = this.doorPeer
    this.doorPeer = null
    destroyPeerSafely(peer)
  }

  private clearMemberReconnectTimer(): void {
    if (this.memberReconnectTimer === null) return
    clearTimeout(this.memberReconnectTimer)
    this.memberReconnectTimer = null
  }

  /**
   * Queda da SINALIZACAO do member peer: o mesh ja estabelecido segue vivo (ICE e
   * direto), mas novos ingressos e novos dials ficam indisponiveis ate reconectar.
   * O id do member peer e sorteado pelo servidor e esta no roster de todo mundo,
   * entao ele NUNCA e recriado: so reconectado, quantas vezes for preciso.
   */
  private scheduleMemberReconnect(attempt: number): void {
    if (this.disposing || this.memberReconnectTimer !== null) return
    const peer = this.memberPeer
    if (!peer || peer.destroyed) return

    this.memberReconnectTimer = setTimeout(() => {
      this.memberReconnectTimer = null
      const current = this.memberPeer
      if (this.disposing || !current || current.destroyed) return
      if (!current.disconnected) {
        this.callbacks.onSignalingChange(true)
        return
      }
      try {
        console.info(`[peer ${stamp()}] member reconnect (tentativa ${attempt + 1})`)
        current.reconnect()
      } catch (error) {
        console.warn('[peer] falha ao reconectar a sinalizacao:', error)
      }
      // O `open` confirma e cancela o ciclo; enquanto nao vier, insiste.
      this.scheduleMemberReconnect(attempt + 1)
    }, backoffMs(attempt, SIGNALING_RECONNECT_MAX_BACKOFF_MS))
  }

  /** Uma operacao de porta por vez (registro inicial, takeover, recuperacao). */
  private async runDoorOperation<T>(task: () => Promise<T>): Promise<T> {
    while (this.doorOperation !== null) {
      try {
        await this.doorOperation
      } catch {
        // O resultado da operacao anterior nao interessa a esta.
      }
    }
    const promise = task()
    this.doorOperation = promise
    try {
      return await promise
    } finally {
      if (this.doorOperation === promise) this.doorOperation = null
    }
  }

  private async registerWithRetry(
    code: string,
    mode: 'create' | 'takeover',
    generation: number
  ): Promise<void> {
    const doorId = toPeerId(code)
    const deadline = Date.now() + DOOR_REGISTER_RETRY_WINDOW_MS

    for (;;) {
      // Lancar (nunca `return`): um `return` deixaria o `openDoor` antigo marcar
      // a porta como aberta depois de um `closeDoor`.
      this.throwIfDoorCancelled(generation)
      try {
        await this.registerDoor(doorId, generation)
        return
      } catch (error) {
        if (error instanceof DoorRegistrationCancelledError) throw error
        const isTaken = error instanceof SignalingError && error.type === 'unavailable-id'
        if (isTaken && mode === 'create') throw new RoomCodeUnavailableError(code)
        if (!isTaken || Date.now() >= deadline) throw error
        await delay(DOOR_REGISTER_RETRY_INTERVAL_MS)
        this.throwIfDoorCancelled(generation)
      }
    }
  }

  private throwIfDoorCancelled(generation: number): void {
    if (this.disposing || generation !== this.doorGeneration) {
      throw new DoorRegistrationCancelledError()
    }
  }

  private registerDoor(doorId: string, generation: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const peer = this.createPeer(doorId)
      let settled = false
      const pending: PendingDoor = {
        peer,
        generation,
        cancel: () => {
          if (settled) return
          settled = true
          peer.off('open', onOpen)
          peer.off('error', onError)
          destroyPeerSafely(peer)
          reject(new DoorRegistrationCancelledError())
        }
      }
      this.pendingDoor = pending
      const release = (): void => {
        settled = true
        if (this.pendingDoor === pending) this.pendingDoor = null
      }
      const onOpen = (): void => {
        if (settled) return
        release()
        peer.off('error', onError)
        if (generation !== this.doorGeneration || this.disposing || this.doorCode === null) {
          destroyPeerSafely(peer)
          reject(new DoorRegistrationCancelledError())
          return
        }
        this.doorPeer = peer
        this.attachDoorHandlers(peer)
        console.info(`[door ${stamp()}] porta registrada (${doorId})`)
        resolve()
      }
      const onError = (error: PeerError<string>): void => {
        if (settled) return
        release()
        peer.off('open', onOpen)
        destroyPeerSafely(peer)
        reject(new SignalingError(error.type, error.message))
      }
      peer.once('open', onOpen)
      peer.once('error', onError)
    })
  }

  private attachDoorHandlers(peer: Peer): void {
    this.disposeDoorSignaling?.()
    this.disposeDoorSignaling = observeSignalingCandidates(peer, 'door')
    peer.on('connection', (connection) => this.callbacks.onDoorConnection(connection))
    // O door nunca carrega midia: qualquer chamada e recusada.
    peer.on('call', (call) => call.close())

    peer.on('disconnected', () => {
      if (peer !== this.doorPeer || this.disposing || this.doorCode === null) return
      console.warn(`[door ${stamp()}] porta perdeu a sinalizacao; recuperando`)
      this.setDoorHealth('recovering')
      this.ensureDoorHealthy()
    })

    peer.on('close', () => {
      if (peer !== this.doorPeer || this.disposing || this.doorCode === null) return
      console.warn(`[door ${stamp()}] peer da porta destruido pelo PeerJS; recriando`)
      this.doorPeer = null
      this.setDoorHealth('recovering')
      this.ensureDoorHealthy()
    })

    peer.on('error', (error) => {
      console.warn('[door] erro no peer da porta:', error.type, error.message)
      if (peer !== this.doorPeer || this.disposing || this.doorCode === null) return
      if (error.type === 'network' || error.type === 'socket-error') this.ensureDoorHealthy()
    })
  }

  /** Se a porta caiu, comeca (ou deixa seguir) o ciclo de recuperacao. */
  private ensureDoorHealthy(): void {
    if (this.disposing || this.doorCode === null || this.doorRecovering) return
    // Registro ou takeover em voo: o tick de saude nao dispara recuperacao
    // concorrente (que cancelaria ou duplicaria o registro).
    if (this.pendingDoor !== null || this.doorOperation !== null) return
    if (!isUnregistered(this.doorPeer)) {
      this.setDoorHealth('open')
      return
    }
    void this.recoverDoor()
  }

  /**
   * Ciclo de recuperacao da porta: reconecta o peer existente e, se isso falhar
   * em definitivo, recria e re-registra o id (mesma maquinaria de retry do
   * takeover). Persiste enquanto a sala existir: uma porta fechada e uma sala
   * na qual ninguem mais consegue entrar.
   */
  private async recoverDoor(): Promise<void> {
    this.doorRecovering = true
    const generation = this.doorGeneration
    const startedAt = Date.now()
    let attempt = 0
    try {
      while (!this.disposing && this.doorCode !== null && generation === this.doorGeneration) {
        if (!isUnregistered(this.doorPeer)) {
          this.setDoorHealth('open')
          return
        }
        this.setDoorHealth(
          Date.now() - startedAt >= DOOR_RECOVERY_WARN_AFTER_MS ? 'failed' : 'recovering'
        )
        if (await this.reopenDoor(generation)) {
          this.setDoorHealth('open')
          console.info(`[door ${stamp()}] porta reaberta apos ${Date.now() - startedAt}ms`)
          return
        }
        attempt += 1
        await delay(backoffMs(attempt, DOOR_RECOVERY_MAX_BACKOFF_MS))
      }
    } finally {
      this.doorRecovering = false
      // Saiu porque um `openDoor` mais novo assumiu: se ele falhar, a porta nao
      // pode ficar fechada ate o proximo tick de saude.
      if (generation !== this.doorGeneration && this.doorCode !== null) this.ensureDoorHealthy()
    }
  }

  /** Uma rodada: `reconnect()` no peer atual ou, falhando, um peer novo. */
  private async reopenDoor(generation: number): Promise<boolean> {
    const peer = this.doorPeer
    if (peer && !peer.destroyed && peer.disconnected) {
      try {
        console.info(`[door ${stamp()}] reconnect da porta`)
        peer.reconnect()
        await this.waitForOpen(peer)
        return true
      } catch (error) {
        console.warn('[door] reconnect falhou; recriando a porta:', error)
      }
    }

    const code = this.doorCode
    if (code === null || this.disposing || generation !== this.doorGeneration) return false
    this.disposeDoorPeer()
    try {
      // Sempre "takeover": o servidor pode segurar o id antigo por alguns
      // segundos (mesma janela do risco R5).
      await this.runDoorOperation(() => this.registerWithRetry(code, 'takeover', generation))
      return true
    } catch (error) {
      if (error instanceof DoorRegistrationCancelledError) return false
      console.warn('[door] nao foi possivel re-registrar a porta:', error)
      return false
    }
  }

  private waitForOpen(peer: Peer): Promise<void> {
    return new Promise((resolve, reject) => {
      const done = (action: () => void): void => {
        clearTimeout(timer)
        peer.off('open', onOpen)
        peer.off('error', onError)
        peer.off('close', onClose)
        action()
      }
      const onOpen = (): void => done(resolve)
      const onError = (error: PeerError<string>): void =>
        done(() => reject(new SignalingError(error.type, error.message)))
      // Peer destruido nunca mais abre: esperar o timeout inteiro so atrasaria
      // a recriacao da porta.
      const onClose = (): void =>
        done(() => reject(new SignalingError('network', 'peer destruido durante o reconnect')))
      const timer = setTimeout(() => {
        done(() => reject(new SignalingError('network', 'reconnect sem resposta')))
      }, SIGNALING_RECONNECT_TIMEOUT_MS)
      peer.on('open', onOpen)
      peer.on('error', onError)
      peer.on('close', onClose)
    })
  }
}
