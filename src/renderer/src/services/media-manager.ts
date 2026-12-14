// Pipeline de midia: captura com preset, configuracao dos senders, distribuicao
// N-copias para o roster e recepcao correlacionada por txId (SPEC Sprint 5).
// Pilar de performance: nada aqui roda por frame; tudo e eventual.
import type { MediaConnection } from 'peerjs'
import {
  nextLowerCodec,
  pickRoomCodec,
  preferVideoCodec,
  VIDEO_CODEC_PRIORITY,
  type VideoCodecId
} from '@shared/codecs'
import {
  CALL_METADATA_WAIT_MS,
  CODEC_CPU_PERSISTENT_SAMPLES,
  CODEC_CPU_WARMUP_SAMPLES,
  CODEC_LOG_EVERY_N_SAMPLES,
  CODEC_MAX_DOWNGRADES,
  CODEC_MEMBER_GRACE_MS,
  ICE_ATTACH_MAX_ATTEMPTS,
  ICE_ATTACH_RETRY_INTERVAL_MS,
  MEDIA_STALL_TIMEOUT_MS,
  MOBILE_COPY_LEVELS,
  MOBILE_RECALL_CLEAR_SAMPLES,
  OUTGOING_ANSWER_TIMEOUT_MS,
  PULL_ANSWER_TIMEOUT_MS
} from '@shared/config'
import type { AudioExclusionUnavailableReason, ZoiApi } from '@shared/ipc'
import { PRESETS } from '@shared/presets'
import type { PresetId, SourceKind, TxStopReason } from '@shared/protocol'
import {
  createAudioExclusionClient,
  type AudioExclusionClient,
  type AudioExclusionSession
} from './audio-exclusion'
import {
  ensureEncodeProbe,
  getEncodeCandidates,
  isForceVp8,
  subscribeForceVp8
} from './codec-capabilities'
import { findMember, isMobileMember } from '../core/room-state'
import { IS_MOBILE } from '../platform'
import { cursorHub } from './cursor-hub'
import { observePeerJsIce, shortPeerId } from './ice-diagnostics'
import { session, type MediaHooks, type Session } from './session'
import type { InboundEntry, OutboundEntry, OutboundVideoStats } from './stats-monitor'

/**
 * Acesso DEFENSIVO a ponte de overlay, no molde de `onSystemResume` da sessao: o
 * teste unitario roda sem `window.zoi` completo, e a ponte pode nao existir num
 * boot antigo. Sem esta guarda, parar uma transmissao quebraria no teste.
 */
function pointerOverlayApi(): ZoiApi['pointerOverlay'] | null {
  if (typeof window === 'undefined') return null
  const api = (window as { zoi?: Partial<ZoiApi> }).zoi
  return api?.pointerOverlay ?? null
}

export interface StartTransmissionOptions {
  sourceId: string
  sourceLabel: string
  sourceKind: SourceKind
  presetId: PresetId
  withAudio: boolean
  /** Ponteiros dos espectadores escolhidos no seletor de fonte (RF-01). */
  pointers: boolean
  /** Monitor fisico da fonte; sem ele o overlay nao sabe o que cobrir (RF-08). */
  displayId: string | null
}

/**
 * De onde veio o audio da transmissao. `excluded` = captura por aplicativo com
 * Discord e Zoi fora do mix; `full-loopback` = som do sistema inteiro (caminho
 * degradado, identico ao comportamento antigo); `none` = transmissao sem audio.
 */
export type AudioMode = 'excluded' | 'full-loopback' | 'none'

export interface LocalTransmission {
  txId: string
  presetId: PresetId
  sourceId: string
  sourceLabel: string
  sourceKind: SourceKind
  hasAudio: boolean
  audioMode: AudioMode
  stream: MediaStream
  /** Codec em uso AGORA (muda em rebaixamento/acomodacao). */
  videoCodec: VideoCodecId
  /**
   * Ponteiros dos espectadores LIGADOS nesta transmissao (RF-02). Nasce sempre
   * `false` e so vira `true` depois de o overlay subir de fato.
   */
  pointers: boolean
  /** Monitor fisico compartilhado; `null` quando a fonte e uma janela (RF-08). */
  displayId: string | null
  /** Descarte do writer/port da captura com exclusao (null nos outros modos). */
  stopAudioExclusion: (() => void) | null
}

export class TransmissionInProgressError extends Error {
  constructor() {
    super('Ja existe uma transmissao ativa. Pare a atual antes de iniciar outra.')
    this.name = 'TransmissionInProgressError'
  }
}

export class CaptureFailedError extends Error {
  constructor(cause: unknown) {
    super('Nao foi possivel capturar a fonte escolhida.')
    this.name = 'CaptureFailedError'
    this.cause = cause
  }
}

type StreamsListener = (streams: ReadonlyMap<string, MediaStream>) => void
type FailuresListener = (failures: ReadonlySet<string>) => void

interface PendingCall {
  call: MediaConnection
  receivedAt: number
}

/** Stream ficticia da chamada reversa + o que ela precisa soltar no fim. */
export interface PullStream {
  stream: MediaStream
  /** Fecha o AudioContext da faixa muda (as tracks sao paradas a parte). */
  release: () => void
}

/** Chamada REVERSA aberta pelo espectador + a stream ficticia que ela exige. */
interface PullCall {
  call: MediaConnection
  stream: MediaStream
  release: () => void
  /** Prazo de atendimento da reversa (C1c). */
  answerTimer: ReturnType<typeof setTimeout> | null
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

/**
 * Faixa de audio MUDA para a stream ficticia. Sem ela a oferta do espectador sai
 * so com m-line de video: o transmissor responde com video+audio, o audio nao
 * acha transceiver e some sem aviso (o PeerJS nao renegocia). Um destino de
 * MediaStream SEM nenhuma fonte ligada nao processa nada, entao o custo e
 * praticamente zero (pilar de performance).
 */
function attachSilentAudio(stream: MediaStream): () => void {
  try {
    const audioContext = new AudioContext()
    const track = audioContext.createMediaStreamDestination().stream.getAudioTracks()[0]
    if (!track) {
      void audioContext.close()
      return () => {}
    }
    stream.addTrack(track)
    return () => {
      audioContext.close().catch((error: unknown) => {
        console.warn('[media] falha ao fechar o audio da chamada reversa:', error)
      })
    }
  } catch (error) {
    // Degrada para video-only: a chamada reversa continua valendo, mas sem som.
    console.warn('[media] sem faixa de audio muda na chamada reversa; ela vai sem som:', error)
    return () => {}
  }
}

/**
 * Stream exigida pelo PeerJS no `call`. O espectador nao tem nada para enviar,
 * entao vai um canvas 2x2 com `captureStream(0)`: sem timer por quadro, sem
 * captura de nada e custo praticamente zero (pilar de performance). Junto vai
 * uma faixa de audio muda, para que a resposta do transmissor caiba inteira.
 */
export function createDummyStream(): PullStream | null {
  try {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const context = canvas.getContext('2d')
    if (context) {
      context.fillStyle = '#000000'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    const stream = canvas.captureStream(0)
    if (stream.getTracks().length === 0) return null
    return { stream, release: attachSilentAudio(stream) }
  } catch (error) {
    console.warn('[media] nao foi possivel criar a stream ficticia da chamada reversa:', error)
    return null
  }
}

/** Chamada de saida + o descarte do diagnostico de ICE dela. */
interface OutgoingCall {
  call: MediaConnection
  disposeIce: () => void
  /** Prazo de atendimento (C1); `null` em chamada ja atendida (pull). */
  answerTimer: ReturnType<typeof setTimeout> | null
  /** D7: codec desta copia (celular: o dele, CONGELADO; PC: o da sala). */
  codec: VideoCodecId
  /** A18: degrau da copia do celular; `null` em copia de PC (preset puro). */
  mobileLevel: number | null
}

/**
 * Vigia de uma chamada RECEBIDA. O evento `stream` do PeerJS dispara ainda na
 * negociacao, entao ter stream nao significa ter video: sem este vigia um ICE
 * que nunca fecha fica para sempre como um retangulo preto.
 */
interface IncomingWatch {
  call: MediaConnection
  /** Prazo unico para a midia dar sinal de vida. */
  timer: ReturnType<typeof setTimeout> | null
  /** Espera pela `peerConnection` do PeerJS (ela nasce alguns ticks depois). */
  connectionTimer: ReturnType<typeof setTimeout> | null
  connectionAttempts: number
  disposeIce: () => void
  detachConnection: (() => void) | null
  detachTrack: (() => void) | null
}

export class MediaManager implements MediaHooks {
  private local: LocalTransmission | null = null
  /** txId -> stream recebida (RF-23: a mesma stream serve miniatura e player). */
  private readonly remoteStreams = new Map<string, MediaStream>()
  /** peerId -> chamada de saida ativa da transmissao local. */
  private readonly outgoingCalls = new Map<string, OutgoingCall>()
  /** txId -> chamada de entrada. */
  private readonly incomingCalls = new Map<string, MediaConnection>()
  /** txId -> vigia da chamada de entrada (watchdog + diagnostico). */
  private readonly incomingWatches = new Map<string, IncomingWatch>()
  /** txIds cuja midia foi anunciada e nunca chegou (AC-25). */
  private readonly mediaFailures = new Set<string>()
  /** txId -> chamada reversa aberta por ESTE espectador (fallback de direcao). */
  private readonly pullCalls = new Map<string, PullCall>()
  /** txIds que ja tentaram a chamada reversa nesta falha (uma tentativa so). */
  private readonly pullAttempts = new Set<string>()
  /**
   * peerId -> quando ESTA maquina viu aquele par no roster pela primeira vez.
   * E a base da carencia por membro: sem isso, a primeira leitura aconteceria
   * dentro do `startTransmission` e todo mundo pareceria "recem chegado",
   * inclusive o par de versao antiga que esta na sala ha dez minutos.
   */
  private readonly memberFirstSeenAt = new Map<string, number>()
  /** Modo nitidez (RF-16..RF-19): escopo de SESSAO, nunca persistido. */
  private sharpness = false
  /** peerId -> cadencia do log de codec de saida (RF-21). */
  private readonly codecLogState = new Map<string, { samples: number; signature: string }>()
  /** Amostras consecutivas com `qualityLimitationReason === 'cpu'`. */
  private cpuStreak = 0
  /** Amostras desde o inicio da transmissao ou desde a ultima troca de codec. */
  private samplesSinceCodecChange = 0
  /** Rebaixamentos por CPU nesta transmissao (teto CODEC_MAX_DOWNGRADES). */
  private downgrades = 0
  /** A18: degrau atual das copias mobile desta transmissao (0..2). */
  private mobileLevel = 0
  /** A18: celulares cortados por CPU nesta transmissao. */
  private readonly mobileCut = new Set<string>()
  /** A18/RF-A47: amostras consecutivas SEM cpu (volta do celular cortado). */
  private nonCpuStreak = 0
  /** Diagnostico (`__zoiDebugMedia.simulateCpuLimited`): toda amostra de saida vale 'cpu'. */
  private debugCpuLimited = false
  private readonly pendingCalls: PendingCall[] = []
  private pendingTimer: ReturnType<typeof setInterval> | null = null
  private readonly streamsListeners = new Set<StreamsListener>()
  private readonly failuresListeners = new Set<FailuresListener>()

  constructor(
    private readonly session: Session,
    /** Injetavel nos testes: o canvas e o AudioContext so existem no renderer. */
    private readonly createPullStream: () => PullStream | null = createDummyStream,
    /** Injetavel nos testes: depende de IPC e do breakout box do Chromium. */
    private readonly audioExclusion: AudioExclusionClient = createAudioExclusionClient(),
    /** Injetavel nos testes: esta instancia roda no celular (lado receptor de D8). */
    private readonly isMobile: boolean = IS_MOBILE
  ) {
    // Ligar o escape durante uma transmissao rebaixa para VP8 na hora. Desligar
    // NAO promove nada: o codec so desce durante uma transmissao (regra
    // monotonica); o valor novo vale da proxima transmissao em diante.
    subscribeForceVp8((value) => {
      if (value && this.local && this.local.videoCodec !== 'VP8') {
        this.applyCodecChange('VP8', 'modo compatibilidade')
      }
    })
  }

  // --- consulta ------------------------------------------------------------

  getLocalTransmission(): LocalTransmission | null {
    return this.local
  }

  getStream(txId: string): MediaStream | null {
    return this.remoteStreams.get(txId) ?? this.localStreamFor(txId)
  }

  getStreams(): ReadonlyMap<string, MediaStream> {
    const all = new Map(this.remoteStreams)
    if (this.local) all.set(this.local.txId, this.local.stream)
    return all
  }

  subscribeStreams(listener: StreamsListener): () => void {
    this.streamsListeners.add(listener)
    listener(this.getStreams())
    return () => this.streamsListeners.delete(listener)
  }

  /** txIds cuja midia foi atendida mas nunca chegou (a UI mostra o erro). */
  getMediaFailures(): ReadonlySet<string> {
    return new Set(this.mediaFailures)
  }

  subscribeMediaFailures(listener: FailuresListener): () => void {
    this.failuresListeners.add(listener)
    listener(this.getMediaFailures())
    return () => this.failuresListeners.delete(listener)
  }

  private notifyMediaFailures(): void {
    const snapshot = this.getMediaFailures()
    for (const listener of this.failuresListeners) listener(snapshot)
  }

  private localStreamFor(txId: string): MediaStream | null {
    return this.local && this.local.txId === txId ? this.local.stream : null
  }

  private notifyStreams(): void {
    const snapshot = this.getStreams()
    for (const listener of this.streamsListeners) listener(snapshot)
  }

  // --- assinatura por assistir (D8) ----------------------------------------

  /** Membro do roster que se declarou celular. */
  private isMobileReceiver(peerId: string): boolean {
    return isMobileMember(findMember(this.session.getState(), peerId))
  }

  /**
   * D8: o celular so recebe a transmissao que esta assistindo. PC recebe todas
   * (fluxo de hoje, inalterado). Sem transmissao local nunca chama.
   */
  private wantsCopy(peerId: string): boolean {
    const transmission = this.local
    if (!transmission) return false
    if (!this.isMobileReceiver(peerId)) return true
    // A18: celular cortado so volta pela regra de volta (RF-A47).
    if (this.mobileCut.has(peerId)) return false
    return this.session.getState().watching[peerId] === transmission.txId
  }

  /** A18: transmissao nova (ou fim/saida) zera a escada do celular. */
  private resetMobileLadder(): void {
    this.mobileLevel = 0
    this.mobileCut.clear()
    this.nonCpuStreak = 0
  }

  /**
   * RF-A47: celular cortado pediu de novo (watch ou pull). Volta so se as
   * ultimas `MOBILE_RECALL_CLEAR_SAMPLES` amostras nao tiveram cpu; senao o
   * corte e reafirmado. Devolve `true` quando a volta foi liberada.
   */
  private allowCutReturn(peerId: string): boolean {
    const transmission = this.local
    if (!transmission) return false
    if (this.nonCpuStreak >= MOBILE_RECALL_CLEAR_SAMPLES) {
      this.mobileCut.delete(peerId)
      // Volta no menor degrau e nao sobe mais nesta transmissao.
      this.mobileLevel = MOBILE_COPY_LEVELS.length - 1
      return true
    }
    this.sendMediaCut(peerId)
    return false
  }

  private sendMediaCut(peerId: string): void {
    const transmission = this.local
    if (!transmission) return
    this.session.sendTo(peerId, {
      type: 'MEDIA_CUT',
      payload: { txId: transmission.txId, reason: 'sender_cpu' }
    })
  }

  // --- escolha de codec ----------------------------------------------------

  /**
   * Transform do PeerJS, ou `undefined` quando `codec` e null ou 'VP8'.
   *
   * VP8 e o que o Chromium ja negocia sozinho hoje: no caminho de base (par de
   * versao antiga, modo compatibilidade, maquina sem encoder de hardware)
   * NENHUMA manipulacao de SDP acontece em ponta nenhuma. Isso protege a persona
   * mais fraca (risco R5) e faz do modo compatibilidade um retorno exato ao
   * comportamento de hoje.
   */
  private codecTransform(codec: VideoCodecId | null): ((sdp: string) => string) | undefined {
    if (codec === null || codec === 'VP8') return undefined
    return (sdp: string) => preferVideoCodec(sdp, codec)
  }

  /**
   * Registra em `memberFirstSeenAt` todo membro do roster ainda desconhecido e
   * apaga quem saiu. Roda a CADA tick de 3s, transmitindo ou nao.
   */
  private syncMemberSeen(now: number): void {
    const state = this.session.getState()
    const current = new Set<string>()
    for (const member of state.members) {
      if (member.peerId === state.selfPeerId) continue
      current.add(member.peerId)
      if (!this.memberFirstSeenAt.has(member.peerId)) {
        this.memberFirstSeenAt.set(member.peerId, now)
      }
    }
    for (const peerId of [...this.memberFirstSeenAt.keys()]) {
      if (!current.has(peerId)) this.memberFirstSeenAt.delete(peerId)
    }
  }

  /**
   * Listas de decodificacao dos OUTROS membros, ja aplicando a CARENCIA POR
   * MEMBRO: quem nunca anunciou e esta ha menos de `CODEC_MEMBER_GRACE_MS` no
   * roster fica FORA da lista (ainda pode estar a caminho); passada a carencia,
   * entra como ['VP8'] para sempre (RF-06).
   *
   * `now` e parametro (nao `Date.now()` interno) para o teste ser deterministico.
   */
  private memberDecodes(now: number): VideoCodecId[][] {
    this.syncMemberSeen(now)
    const state = this.session.getState()
    const lists: VideoCodecId[][] = []
    for (const member of state.members) {
      if (member.peerId === state.selfPeerId) continue
      // D7/RF-A27: celular fica FORA da escolha da sala (copia propria).
      if (isMobileMember(member)) continue
      const announced = state.decodeCapabilities[member.peerId]
      if (announced) {
        lists.push([...announced])
        continue
      }
      const firstSeenAt = this.memberFirstSeenAt.get(member.peerId) ?? now
      if (now - firstSeenAt >= CODEC_MEMBER_GRACE_MS) lists.push(['VP8'])
    }
    return lists
  }

  /**
   * D7: codec da copia de UM receptor. Celular: o melhor que esta maquina
   * codifica e que ELE decodifica (sem anuncio, VP8). PC: o da sala.
   */
  private codecForReceiver(peerId: string): VideoCodecId {
    const transmission = this.local
    if (!this.isMobileReceiver(peerId)) return transmission?.videoCodec ?? 'VP8'
    if (isForceVp8()) return 'VP8'
    const decodes = this.session.getState().decodeCapabilities[peerId] ?? ['VP8']
    return pickRoomCodec(getEncodeCandidates(), [decodes])
  }

  /** Melhor codec que esta maquina codifica e que TODA a sala decodifica. */
  private chooseRoomCodec(now: number): VideoCodecId {
    return pickRoomCodec(getEncodeCandidates(), this.memberDecodes(now))
  }

  /**
   * Troca o codec da transmissao local e refaz as chamadas de saida. Devolve
   * `true` SO quando a troca aconteceu de fato, para o chamador nunca ter que
   * adivinhar (e para um rebaixamento que nao aconteceu nao gastar o teto).
   */
  private applyCodecChange(next: VideoCodecId, reason: string): boolean {
    const transmission = this.local
    if (!transmission || next === transmission.videoCodec) return false

    console.info(
      `[codec] trocando de ${transmission.videoCodec} para ${next} (${reason}); refazendo as chamadas de saida`
    )
    transmission.videoCodec = next
    this.cpuStreak = 0
    this.samplesSinceCodecChange = 0

    // As chaves sao copiadas ANTES de iterar: `callPeer` mexe no mapa. So quem
    // AINDA esta no roster e rechamado (C1b); chave de quem saiu e fechada.
    const roster = new Set(this.session.otherMemberPeerIds())
    for (const peerId of [...this.outgoingCalls.keys()]) {
      if (!roster.has(peerId)) this.closeOutgoing(peerId)
      // D7: a copia do celular esta no codec DELE e nao e refeita.
      else if (!this.isMobileReceiver(peerId)) this.callPeer(peerId)
    }

    // Reanuncio SILENCIOSO: sem ele o espectador ficaria preso no codec
    // ABANDONADO e uma chamada reversa dele ofertaria justamente o codec que
    // este lado acabou de largar. O reducer do outro lado trata TX_START de
    // transmissao conhecida como atualizacao, sem som e sem toast.
    for (const peerId of this.session.otherMemberPeerIds()) {
      // D7: celular recebe o codec CONGELADO da copia dele.
      if (this.isMobileReceiver(peerId)) {
        this.sendTxStartTo(peerId)
        continue
      }
      this.session.sendTo(peerId, {
        type: 'TX_START',
        payload: {
          txId: transmission.txId,
          presetId: transmission.presetId,
          hasAudio: transmission.hasAudio,
          sourceKind: transmission.sourceKind,
          sourceLabel: transmission.sourceLabel,
          startedAt: Date.now(),
          videoCodec: next
        }
      })
    }
    return true
  }

  /**
   * Rebaixamento por COMPOSICAO DA SALA: alguem entrou (ou anunciou) e o codec
   * atual ja nao serve a todos. Nunca PROMOVE: subir exigiria refazer as
   * chamadas para melhorar algo que ja esta funcionando.
   */
  private reviewRoomCodec(now: number): boolean {
    const transmission = this.local
    if (!transmission) return false
    const desired = this.chooseRoomCodec(now)
    const isLower =
      VIDEO_CODEC_PRIORITY.indexOf(desired) > VIDEO_CODEC_PRIORITY.indexOf(transmission.videoCodec)
    if (!isLower) return false
    return this.applyCodecChange(desired, 'sala mudou')
  }

  /**
   * Gancho de diagnostico permanente (precedente de `debugDropSignaling`): e o
   * unico jeito honesto de exercitar o redial sem uma CPU realmente saturada.
   */
  debugDowngradeCodec(): void {
    const now = Date.now()
    const current = this.local?.videoCodec ?? 'VP8'
    const next = nextLowerCodec(current, getEncodeCandidates(), this.memberDecodes(now))
    if (next === null) {
      console.info('[codec] nao ha degrau abaixo do codec atual')
      return
    }
    this.applyCodecChange(next, 'diagnostico')
  }

  /**
   * Diagnostico (E2E 13.4, AC-A19): com `on`, toda amostra de saida conta como
   * `qualityLimitationReason === 'cpu'`, pelo MESMO caminho da escada do
   * celular e do rebaixamento dos PCs. So o motivo e forcado: os ticks, o
   * aquecimento e a contagem continuam os reais.
   */
  debugSimulateCpuLimited(on: boolean): void {
    this.debugCpuLimited = on
    console.info(`[codec] diagnostico: cpu limitada simulada ${on ? 'ligada' : 'desligada'}`)
  }

  /**
   * Diagnostico (E2E do celular, 13.4): txIds com chamada de midia de ENTRADA
   * aberta, atendida ou puxada. Leitura pura.
   */
  debugIncomingMedia(): { calls: string[]; pulls: string[] } {
    return { calls: [...this.incomingCalls.keys()], pulls: [...this.pullCalls.keys()] }
  }

  /**
   * Diagnostico (E2E do celular, 13.4): marca a falha de midia de `txId` como o
   * prazo do watchdog faria, SEM a chamada reversa (o aviso precisa ficar na
   * tela para ser verificado). Mesmo caminho de notificacao da falha real.
   */
  debugForceMediaFailure(txId: string): void {
    if (this.mediaFailures.has(txId)) return
    this.mediaFailures.add(txId)
    this.notifyMediaFailures()
  }

  // --- transmissao local ---------------------------------------------------

  /** RF-16/RF-17/RF-18: inicia a unica transmissao local permitida. */
  async startTransmission(options: StartTransmissionOptions): Promise<LocalTransmission> {
    if (this.local) throw new TransmissionInProgressError()
    // RF-19: toda transmissao nova comeca com o modo nitidez DESLIGADO.
    this.sharpness = false
    this.cpuStreak = 0
    this.samplesSinceCodecChange = 0
    this.downgrades = 0
    this.resetMobileLadder()

    const preset = PRESETS[options.presetId]
    // A sonda de codificacao depende do preset escolhido e e aguardada: quem
    // escolhe o codec da sala precisa da lista pronta. Cacheada por preset, na
    // pior hipotese resolve com ['VP8'].
    await ensureEncodeProbe(options.presetId)

    // A exclusao e armada ANTES da captura de video: com ela ativa o audio nao
    // vem mais do getDisplayMedia, e sim da nossa track gerada.
    let exclusion: AudioExclusionSession | null = null
    /** Alimentam a linha de estado de captura escrita mais abaixo (RF-04/RF-08). */
    let exclusionReason: AudioExclusionUnavailableReason | null = null
    let captureId: string | null = null
    if (options.withAudio) {
      const outcome = await this.audioExclusion.start()
      exclusion = outcome.session
      exclusionReason = outcome.reason
      captureId = outcome.captureId
      if (!exclusion) {
        console.warn(
          `[media] captura por aplicativo indisponivel (${outcome.reason ?? 'sem motivo'})`
        )
      }
    }
    const useSystemLoopback = options.withAudio && exclusion === null

    await window.zoi.capture.selectSource({
      sourceId: options.sourceId,
      withAudio: useSystemLoopback
    })

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: preset.frameRate }
        },
        audio: useSystemLoopback
      })
    } catch (error) {
      // Nao deixar worker armado para tras quando o usuario cancela o seletor.
      exclusion?.stop()
      throw new CaptureFailedError(error)
    }

    const videoTrack = stream.getVideoTracks()[0]
    if (!videoTrack) {
      stream.getTracks().forEach((track) => track.stop())
      exclusion?.stop()
      throw new CaptureFailedError(new Error('a fonte nao devolveu video'))
    }
    // Conteudo de tela em movimento (filme/jogo): prioriza taxa de quadros.
    videoTrack.contentHint = 'motion'

    // A track entra na stream ANTES do announce e das chamadas: os dois
    // caminhos de midia (direto e pull) herdam o audio sem tocar em nada.
    if (exclusion) stream.addTrack(exclusion.track)

    const hasAudio = stream.getAudioTracks().length > 0
    if (options.withAudio && !hasAudio) {
      // RNF-10: loopback indisponivel para esta fonte; segue so com video.
      console.warn('[media] audio do sistema nao foi capturado; seguindo apenas com video')
    }

    // O usuario pode encerrar a captura pelo proprio SO (RF-20).
    videoTrack.addEventListener('ended', () => {
      if (this.local?.txId === transmission.txId) void this.stopTransmission('manual')
    })

    const transmission: LocalTransmission = {
      txId: crypto.randomUUID(),
      presetId: options.presetId,
      sourceId: options.sourceId,
      sourceLabel: options.sourceLabel,
      sourceKind: options.sourceKind,
      hasAudio,
      audioMode: !options.withAudio ? 'none' : exclusion ? 'excluded' : 'full-loopback',
      stream,
      videoCodec: this.chooseRoomCodec(Date.now()),
      // Nasce SEMPRE desligado: quem liga e o `setPointersMode(true)` logo
      // abaixo, e so depois de a janela de overlay subir de verdade.
      pointers: false,
      displayId: options.displayId,
      stopAudioExclusion: exclusion ? () => exclusion.stop() : null
    }
    this.local = transmission
    console.info(`[codec] transmissao ${transmission.txId} vai sair em ${transmission.videoCodec}`)

    // Estado de captura de audio, UMA linha por transmissao (RF-04). As tres
    // formas sao distintas de proposito: e por elas que o log do dia responde
    // qual dos tres caminhos estava valendo, sem depender de um booleano. Esta
    // e tambem a PONTE entre o `txId` do renderer e o `captureId` do main.
    if (transmission.audioMode === 'excluded') {
      console.info(
        `[audio] transmissao ${transmission.txId} captura=process-exclusion sessao=${captureId ?? 'sem-sessao'}`
      )
    } else if (transmission.audioMode === 'full-loopback') {
      console.info(
        `[audio] transmissao ${transmission.txId} captura=full-loopback motivo=${exclusionReason ?? 'sem-motivo'}`
      )
    } else {
      console.info(`[audio] transmissao ${transmission.txId} captura=none`)
    }

    // Anuncia primeiro para que o TX_START chegue antes ou junto do `call`.
    this.session.announceTransmissionStart({
      txId: transmission.txId,
      presetId: transmission.presetId,
      hasAudio: transmission.hasAudio,
      sourceKind: transmission.sourceKind,
      sourceLabel: transmission.sourceLabel,
      videoCodec: transmission.videoCodec,
      pointers: false
    })
    // D7: o broadcast acima leva o codec da SALA; celular recebe o dele.
    this.resendMobileTxStarts()

    for (const peerId of this.session.otherMemberPeerIds()) {
      if (this.wantsCopy(peerId)) this.callPeer(peerId)
    }

    // O `await` e obrigatorio: quem chama le `transmission.pointers` DEPOIS do
    // `startTransmission` para decidir se mostra o aviso de falha. Sem esperar,
    // o aviso seria codigo morto e o switch poderia ficar ligado com o overlay
    // caido. No caminho feliz saem dois TX_START (o do inicio com `false` e o
    // reanuncio silencioso com `true`), e o segundo e idempotente e sem som.
    if (options.pointers && options.sourceKind === 'screen') {
      await this.setPointersMode(true)
    }

    this.notifyStreams()
    return transmission
  }

  /** RF-20: encerra por qualquer via (manual, troca de fonte, saida da sala). */
  stopTransmission(reason: TxStopReason): void {
    const transmission = this.local
    if (!transmission) return
    this.local = null
    this.sharpness = false
    this.codecLogState.clear()
    this.cpuStreak = 0
    this.samplesSinceCodecChange = 0
    this.downgrades = 0
    this.resetMobileLadder()

    for (const outgoing of this.outgoingCalls.values()) this.disposeOutgoing(outgoing)
    this.outgoingCalls.clear()
    transmission.stream.getTracks().forEach((track) => track.stop())
    transmission.stopAudioExclusion?.()

    // Cobre os TRES motivos de uma vez (`manual`, `source_switch`, `leaving`),
    // e portanto RF-10 e RF-11 por construcao.
    this.hidePointerOverlay()

    this.session.announceTransmissionStop(reason)
    this.notifyStreams()
  }

  /**
   * RF-16..RF-19: liga/desliga o modo nitidez AO VIVO, sem parar a transmissao.
   * Ligado, a imagem prefere manter RESOLUCAO (texto legivel) e sacrifica taxa
   * de quadros; desligado volta ao padrao de movimento. Idempotente.
   */
  setSharpnessMode(on: boolean): void {
    if (!this.local) {
      this.sharpness = on
      return
    }
    this.sharpness = on

    const videoTrack = this.local.stream.getVideoTracks()[0]
    if (videoTrack) videoTrack.contentHint = on ? 'detail' : 'motion'

    for (const outgoing of this.outgoingCalls.values()) {
      const connection = outgoing.call.peerConnection
      if (!connection) continue
      const videoSender = connection.getSenders().find((sender) => sender.track?.kind === 'video')
      if (!videoSender) continue
      const parameters = videoSender.getParameters()
      // Nada de mexer em `encodings` aqui: bitrate e framerate sao do preset.
      parameters.degradationPreference = on ? 'maintain-resolution' : 'maintain-framerate'
      videoSender.setParameters(parameters).catch((error: unknown) => {
        console.warn('[media] falha ao aplicar o modo nitidez:', error)
      })
    }

    console.info(`[codec] modo nitidez ${on ? 'ligado' : 'desligado'}`)
  }

  /** Estado corrente do modo nitidez (sempre false fora de transmissao). */
  isSharpnessMode(): boolean {
    return this.sharpness
  }

  /**
   * RF-02/RF-04/RF-07: liga ou desliga os ponteiros dos espectadores AO VIVO,
   * sem parar nem reiniciar a transmissao. Devolve `false` quando nao foi
   * possivel (sem transmissao local, fonte de janela, ou o overlay nao subiu):
   * a UI usa esse retorno para reverter o switch e avisar. NUNCA deixar o switch
   * ligado com o overlay caido.
   */
  async setPointersMode(on: boolean): Promise<boolean> {
    const transmission = this.local
    if (!transmission) return false
    // RF-04 defensivo: compartilhamento de JANELA nunca tem ponteiro.
    if (transmission.sourceKind !== 'screen') return false

    if (on) {
      const bridge = pointerOverlayApi()
      const result = await bridge?.show({ displayId: transmission.displayId })
      if (!result?.ok) {
        console.warn(
          `[pointer] a camada de ponteiros nao subiu (${result?.ok === false ? result.reason : 'indisponivel'})`
        )
        return false
      }
    } else {
      this.hidePointerOverlay()
    }

    transmission.pointers = on
    this.session.setTransmissionPointers(on)
    // O reanuncio de ponteiros e broadcast com o codec da sala (D7).
    this.resendMobileTxStarts()
    cursorHub.setOverlayContext({ txId: transmission.txId, enabled: on })
    console.info(
      `[pointer] ponteiros ${on ? 'ligados' : 'desligados'} na transmissao ${transmission.txId}`
    )
    return true
  }

  /** Derruba o overlay e desliga o frame agregado. Idempotente. */
  private hidePointerOverlay(): void {
    void pointerOverlayApi()?.hide()
    cursorHub.setOverlayContext({ txId: null, enabled: false })
  }

  /** RF-19: trocar fonte = parar a atual e comecar a nova. */
  async switchSource(options: StartTransmissionOptions): Promise<LocalTransmission> {
    this.stopTransmission('source_switch')
    return this.startTransmission(options)
  }

  private callPeer(peerId: string): void {
    const transmission = this.local
    if (!transmission) return
    const mobile = this.isMobileReceiver(peerId)
    // Calculado UMA vez: e o codec da copia nova (celular) ou o da sala (PC).
    const codec = mobile ? this.codecForReceiver(peerId) : transmission.videoCodec
    this.closeOutgoing(peerId)
    // D7: o TX_START do celular sai ANTES do call, com o codec desta copia.
    if (mobile) this.sendTxStartTo(peerId, codec)
    try {
      const call = this.session.callPeer(
        peerId,
        transmission.stream,
        { txId: transmission.txId },
        this.codecTransform(codec)
      )
      this.outgoingCalls.set(peerId, {
        call,
        disposeIce: observePeerJsIce(call, `media-out:${shortPeerId(peerId)}`),
        answerTimer: setTimeout(
          () => this.expireUnanswered(peerId, call),
          OUTGOING_ANSWER_TIMEOUT_MS
        ),
        codec,
        mobileLevel: mobile ? this.mobileLevel : null
      })
      call.on('close', () => {
        if (this.outgoingCalls.get(peerId)?.call === call) this.closeOutgoing(peerId)
      })
      call.on('error', (error) => {
        console.warn(`[media] erro na chamada para ${peerId}:`, error)
      })
      this.applySenderParameters(call, transmission.presetId, mobile ? this.mobileLevel : null)
    } catch (error) {
      console.warn(`[media] nao foi possivel chamar ${peerId}:`, error)
    }
  }

  /**
   * Prazo de atendimento vencido (C1). Fecha SO se a chamada ainda for a deste
   * par (uma substituida por pull ou rechamada nunca e tocada, RF-B14) e se ela
   * de fato nao foi respondida: oferta local sem descricao remota.
   */
  private expireUnanswered(peerId: string, call: MediaConnection): void {
    const outgoing = this.outgoingCalls.get(peerId)
    if (outgoing?.call !== call) return
    outgoing.answerTimer = null
    if (call?.peerConnection?.signalingState !== 'have-local-offer') return
    console.warn(
      `[media] chamada para ${shortPeerId(peerId)} sem resposta em ${OUTGOING_ANSWER_TIMEOUT_MS}ms; fechada`
    )
    this.closeOutgoing(peerId)
  }

  /** Solta o canal de saida (prazo, diagnostico e a chamada em si). */
  private disposeOutgoing(outgoing: OutgoingCall): void {
    if (outgoing.answerTimer !== null) clearTimeout(outgoing.answerTimer)
    outgoing.answerTimer = null
    outgoing.disposeIce()
    outgoing.call.close()
  }

  /** Encerra a chamada de saida de um par e o diagnostico dela. */
  private closeOutgoing(peerId: string): void {
    const outgoing = this.outgoingCalls.get(peerId)
    this.codecLogState.delete(peerId)
    if (!outgoing) return
    this.outgoingCalls.delete(peerId)
    this.disposeOutgoing(outgoing)
  }

  /**
   * RF-24: parametros IDENTICOS em todos os senders. Os transceivers so existem
   * depois que a oferta e criada, entao a aplicacao e retentada por alguns ticks.
   */
  private applySenderParameters(
    call: MediaConnection,
    presetId: PresetId,
    level: number | null = null
  ): void {
    let attempts = 0

    const apply = (): void => {
      attempts += 1
      if (this.writeSenderParameters(call, presetId, level)) return
      if (attempts < 20) setTimeout(apply, 250)
    }

    setTimeout(apply, 250)
  }

  /**
   * Escreve os parametros no sender de video; `false` se ele ainda nao existe.
   * `level` (A18, so copia de celular): degrau de `MOBILE_COPY_LEVELS`.
   */
  private writeSenderParameters(
    call: MediaConnection,
    presetId: PresetId,
    level: number | null
  ): boolean {
    const preset = PRESETS[presetId]
    const connection = call.peerConnection
    const senders = connection ? connection.getSenders() : []
    const videoSender = senders.find((sender) => sender.track?.kind === 'video')
    if (!videoSender) return false

    const parameters = videoSender.getParameters()
    if (!parameters.encodings || parameters.encodings.length === 0) {
      parameters.encodings = [{}]
    }
    const step = level === null ? null : MOBILE_COPY_LEVELS[level]
    for (const encoding of parameters.encodings) {
      encoding.maxBitrate = preset.maxBitrate
      encoding.maxFramerate = preset.frameRate
      if (step) {
        encoding.scaleResolutionDownBy = step.scaleResolutionDownBy
        encoding.maxFramerate = Math.min(preset.frameRate, step.maxFramerateCap)
        encoding.maxBitrate = Math.min(preset.maxBitrate, step.maxBitrateCap)
      }
    }
    // Quem entra depois (membro novo, redial de rebaixamento) herda o modo
    // nitidez corrente sem que ninguem precise reaplicar nada.
    parameters.degradationPreference = this.sharpness ? 'maintain-resolution' : 'maintain-framerate'
    videoSender.setParameters(parameters).catch((error: unknown) => {
      console.warn('[media] falha ao aplicar parametros do sender:', error)
    })
    return true
  }

  /** A18: reaplica o degrau em todas as copias mobile ativas (sem renegociar). */
  private applyMobileLevel(level: number): void {
    const transmission = this.local
    if (!transmission) return
    for (const outgoing of this.outgoingCalls.values()) {
      if (outgoing.mobileLevel === null) continue
      outgoing.mobileLevel = level
      if (!this.writeSenderParameters(outgoing.call, transmission.presetId, level)) {
        this.applySenderParameters(outgoing.call, transmission.presetId, level)
      }
    }
  }

  // --- ganchos da sessao (MediaHooks) --------------------------------------

  /** Membro novo com transmissao local ativa: re-`call` + TX_START direto. */
  onMemberJoined(peerId: string): void {
    if (!this.local) return
    this.sendTxStartTo(peerId)
    if (this.wantsCopy(peerId)) this.callPeer(peerId)
  }

  /**
   * TX_START da transmissao local so para `peerId` (estado ATUAL, sem broadcast).
   * D7: celular recebe o codec da copia dele (`codec` explicito, senao o
   * CONGELADO da copia existente, senao o calculado); PC, o da sala.
   */
  private sendTxStartTo(peerId: string, codec?: VideoCodecId): void {
    const transmission = this.local
    if (!transmission) return
    const videoCodec = this.isMobileReceiver(peerId)
      ? (codec ?? this.outgoingCalls.get(peerId)?.codec ?? this.codecForReceiver(peerId))
      : transmission.videoCodec
    // Reenvia o TX_START pelo mesh para garantir o metadata no espectador tardio.
    this.session.sendTo(peerId, {
      type: 'TX_START',
      payload: {
        txId: transmission.txId,
        presetId: transmission.presetId,
        hasAudio: transmission.hasAudio,
        sourceKind: transmission.sourceKind,
        sourceLabel: transmission.sourceLabel,
        startedAt: Date.now(),
        videoCodec,
        // Sem este repasse, quem entra com os ponteiros JA ligados nunca saberia.
        pointers: transmission.pointers
      }
    })
  }

  /** D7: TX_START por destinatario para cada celular do roster. */
  private resendMobileTxStarts(): void {
    if (!this.local) return
    for (const peerId of this.session.otherMemberPeerIds()) {
      if (this.isMobileReceiver(peerId)) this.sendTxStartTo(peerId)
    }
  }

  /** Par voltou de reconexao: refaz a chamada de midia (so membro do roster, C1b). */
  onPeerRecovered(peerId: string): void {
    if (!this.local) return
    if (!this.session.otherMemberPeerIds().includes(peerId)) return
    // D20: cobre a perda fora da corrida (queda logica + redial, desempate
    // divergente, `send` a par sem entrada no mesh): TX_START atual ao par.
    this.sendTxStartTo(peerId)
    if (this.wantsCopy(peerId)) this.callPeer(peerId)
  }

  /**
   * D8: um celular passou a assistir outra coisa. Assistindo a local e sem
   * copia -> chama; deixou de assistir a local e com copia -> fecha a copia
   * (re-assinatura nunca deixa a chamada antiga pendurada).
   */
  onWatchingChanged(peerId: string, txId: string | null): void {
    const transmission = this.local
    if (!transmission || !this.isMobileReceiver(peerId)) return
    const hasCall = this.outgoingCalls.has(peerId)
    if (txId === transmission.txId) {
      if (hasCall) return
      if (this.mobileCut.has(peerId) && !this.allowCutReturn(peerId)) return
      this.callPeer(peerId)
      return
    }
    if (hasCall) this.closeOutgoing(peerId)
  }

  /**
   * D8 lado celular: o commit do `watch` (fora do debounce de 300 ms) solta a
   * entrada da transmissao que deixou de ser assistida.
   */
  onSelfWatchCommitted(previous: string | null, next: string | null): void {
    if (!this.isMobile || previous === next) return
    if (previous !== null) this.releaseRemote(previous)
  }

  /**
   * Membro saiu do roster (C1): fecha a chamada de saida para ele, descarta as
   * chamadas recebidas dele que esperavam TX_START e o estado guardado por par.
   */
  onMemberLeft(peerId: string): void {
    this.closeOutgoing(peerId)
    for (let index = this.pendingCalls.length - 1; index >= 0; index -= 1) {
      const pending = this.pendingCalls[index]
      if (!pending || pending.call.peer !== peerId) continue
      this.pendingCalls.splice(index, 1)
      pending.call.close()
    }
    if (this.pendingCalls.length === 0 && this.pendingTimer !== null) {
      clearInterval(this.pendingTimer)
      this.pendingTimer = null
    }
    this.memberFirstSeenAt.delete(peerId)
    this.codecLogState.delete(peerId)
  }

  /** Matriz 5c: so atende chamada de peer do roster com txId conhecido. */
  onIncomingCall(call: MediaConnection): void {
    const state = this.session.getState()
    const inRoster = state.members.some((member) => member.peerId === call.peer)
    if (!inRoster) {
      call.close()
      return
    }

    const metadata = call.metadata as { txId?: unknown; pull?: unknown } | null | undefined
    const txId = typeof metadata?.txId === 'string' ? metadata.txId : null
    if (!txId) {
      call.close()
      return
    }

    // Chamada REVERSA: o espectador esta puxando a midia porque a chamada que
    // saiu daqui nunca chegou nele.
    if (metadata?.pull === true) {
      this.answerPull(call, txId)
      return
    }

    // D8: celular nunca transmite; chamada de midia (nao pull) vinda dele e
    // recusada em qualquer plataforma.
    if (isMobileMember(findMember(state, call.peer))) {
      call.close()
      return
    }
    // D8 lado celular: so atende a transmissao que esta assistindo.
    if (this.isMobile && txId !== state.selfWatchingTxId) {
      call.close()
      return
    }

    const transmission = state.transmissions[txId]
    if (transmission && transmission.peerId === call.peer) {
      this.answerCall(call, txId)
      return
    }

    // TX_START ainda nao chegou: aguarda ate 5s pela correlacao.
    this.pendingCalls.push({ call, receivedAt: Date.now() })
    this.ensurePendingTimer()
  }

  private ensurePendingTimer(): void {
    if (this.pendingTimer !== null) return
    this.pendingTimer = setInterval(() => this.drainPendingCalls(), 250)
  }

  private drainPendingCalls(): void {
    const now = Date.now()
    const state = this.session.getState()

    for (let index = this.pendingCalls.length - 1; index >= 0; index -= 1) {
      const pending = this.pendingCalls[index]
      if (!pending) continue
      const metadata = pending.call.metadata as { txId?: unknown } | null | undefined
      const txId = typeof metadata?.txId === 'string' ? metadata.txId : ''
      const transmission = state.transmissions[txId]

      if (transmission && transmission.peerId === pending.call.peer) {
        this.pendingCalls.splice(index, 1)
        this.answerCall(pending.call, txId)
        continue
      }
      if (now - pending.receivedAt > CALL_METADATA_WAIT_MS) {
        this.pendingCalls.splice(index, 1)
        console.warn(`[media] chamada sem TX_START correspondente descartada (${txId})`)
        pending.call.close()
      }
    }

    if (this.pendingCalls.length === 0 && this.pendingTimer !== null) {
      clearInterval(this.pendingTimer)
      this.pendingTimer = null
    }
  }

  private answerCall(call: MediaConnection, txId: string): void {
    this.incomingCalls.get(txId)?.close()
    this.stopIncomingWatch(txId)
    // Espectador nao devolve midia: a chamada e unidirecional.
    call.answer()
    this.bindIncoming(call, txId, `media-in:${shortPeerId(call.peer)}`)
  }

  /** Liga uma chamada de ENTRADA (recebida ou puxada) ao txId dela. */
  private bindIncoming(call: MediaConnection, txId: string, tag: string): void {
    this.incomingCalls.set(txId, call)
    this.startIncomingWatch(call, txId, tag)
    call.on('stream', (stream: MediaStream) => {
      this.remoteStreams.set(txId, stream)
      this.watchIncomingTrack(txId, stream)
      this.notifyStreams()
    })
    call.on('close', () => {
      if (this.incomingCalls.get(txId) !== call) return
      this.incomingCalls.delete(txId)
      this.stopIncomingWatch(txId)
      this.clearMediaFailure(txId)
      this.closePull(txId)
      this.remoteStreams.delete(txId)
      this.notifyStreams()
    })
    call.on('error', (error) => {
      console.warn(`[media] erro na chamada de midia com ${call.peer}:`, error)
    })
  }

  /** Solta a chamada de entrada atual do txId SEM apagar o estado de falha. */
  private detachIncoming(txId: string): void {
    const previous = this.incomingCalls.get(txId)
    this.incomingCalls.delete(txId)
    this.stopIncomingWatch(txId)
    if (!previous) return
    previous.close()
    if (this.remoteStreams.delete(txId)) this.notifyStreams()
  }

  // --- fallback de direcao da midia ---------------------------------------

  /**
   * Lado ESPECTADOR: a chamada do transmissor nao chegou. Sem TURN (RF-42) uma
   * das duas direcoes pode simplesmente nunca fechar o ICE, entao vale tentar a
   * outra: quem disca agora e quem quer assistir. Uma tentativa por falha.
   */
  private startMediaPull(txId: string): void {
    if (this.pullAttempts.has(txId)) return
    const state = this.session.getState()
    const txPeerId = state.transmissions[txId]?.peerId ?? ''
    if (txPeerId === '' || txPeerId === state.selfPeerId) return
    if (!state.members.some((member) => member.peerId === txPeerId)) return
    this.pullAttempts.add(txId)

    const dummy = this.createPullStream()
    if (!dummy) return

    // Aqui quem OFERTA e o espectador, e no WebRTC quem envia escolhe o codec a
    // partir da descricao REMOTA: sem repetir o codec da transmissao na oferta,
    // o transmissor cairia no default do Chromium (VP8).
    const wanted = isForceVp8() ? 'VP8' : (state.transmissions[txId]?.videoCodec ?? null)

    let call: MediaConnection
    try {
      call = this.session.callPeer(
        txPeerId,
        dummy.stream,
        { txId, pull: true },
        this.codecTransform(wanted)
      )
    } catch (error) {
      console.warn(`[media] nao foi possivel puxar a transmissao ${txId}:`, error)
      stopTracks(dummy.stream)
      dummy.release()
      return
    }
    // S7: com o member peer `disconnected` o PeerJS devolve `undefined` em vez
    // de lancar; sem esta checagem o canvas e o AudioContext mudos ficariam vivos.
    if (!call) {
      console.warn(`[media] nao foi possivel puxar a transmissao ${txId}: sinalizacao fora`)
      stopTracks(dummy.stream)
      dummy.release()
      return
    }

    console.info(`[media] a chamada de ${txPeerId} nao chegou; puxando ${txId} na outra direcao`)
    this.closePull(txId)
    this.detachIncoming(txId)
    const pull: PullCall = {
      call,
      stream: dummy.stream,
      release: dummy.release,
      answerTimer: null
    }
    this.pullCalls.set(txId, pull)
    this.bindIncoming(call, txId, `media-pull-out:${shortPeerId(txPeerId)}`)
    // Reversa sem resposta (recusada ou perdida) depois do prazo: solta a
    // chamada e a stream ficticia. A falha continua marcada (overlay visivel) e
    // `pullAttempts` continua marcado (sem laco de novas tentativas).
    pull.answerTimer = setTimeout(() => {
      pull.answerTimer = null
      if (this.pullCalls.get(txId)?.call !== call) return
      if (call.peerConnection?.signalingState !== 'have-local-offer') return
      console.warn(`[media] pull de ${txId} sem resposta; fechado`)
      // `detachIncoming` ANTES: assim o `close` da reversa nao passa pelo
      // handler de `bindIncoming`, que limparia a falha e liberaria um novo pull.
      this.detachIncoming(txId)
      this.closePull(txId)
    }, PULL_ANSWER_TIMEOUT_MS)
  }

  /**
   * Lado TRANSMISSOR: um espectador puxou a transmissao LOCAL ativa. A chamada
   * reversa vira o canal de envio para aquele par, no lugar da que falhou.
   */
  private answerPull(call: MediaConnection, txId: string): void {
    const transmission = this.local
    if (!transmission || transmission.txId !== txId) {
      console.warn(`[media] ${call.peer} pediu uma transmissao que nao esta no ar (${txId})`)
      call.close()
      return
    }

    const peerId = call.peer
    // A18/RF-A47: celular cortado puxando de volta passa pela regra de volta.
    if (this.mobileCut.has(peerId) && !this.allowCutReturn(peerId)) {
      call.close()
      return
    }
    console.info(`[media] ${peerId} puxou a transmissao ${txId}; respondendo pela outra direcao`)
    const codec = this.codecForReceiver(peerId)
    const mobileLevel = this.isMobileReceiver(peerId) ? this.mobileLevel : null
    // A chamada antiga para este par morreu: a nova toma o lugar dela.
    this.closeOutgoing(peerId)
    this.outgoingCalls.set(peerId, {
      call,
      disposeIce: observePeerJsIce(call, `media-pull-in:${shortPeerId(peerId)}`),
      // Atendida aqui mesmo: sem prazo de atendimento.
      answerTimer: null,
      codec,
      mobileLevel
    })
    // A oferta da reversa tem m-line de video E de audio: vai a transmissao
    // inteira. Sem audio na captura (hasAudio false) o m-line de audio fica
    // vazio e a chamada segue so com video, como antes.
    // Simetria defensiva barata: munjir a propria resposta nao dirige o que o
    // transmissor ENVIA (isso quem dita e a oferta do outro lado), mas ajuda se
    // o outro lado nao for Chromium.
    call.answer(transmission.stream, {
      sdpTransform: this.codecTransform(codec)
    })
    call.on('close', () => {
      if (this.outgoingCalls.get(peerId)?.call === call) this.closeOutgoing(peerId)
    })
    call.on('error', (error) => {
      console.warn(`[media] erro na chamada puxada por ${peerId}:`, error)
    })
    this.applySenderParameters(call, transmission.presetId, mobileLevel)
  }

  /** Encerra a chamada reversa de um txId e solta a stream ficticia dela. */
  private closePull(txId: string): void {
    const pull = this.pullCalls.get(txId)
    if (!pull) return
    this.pullCalls.delete(txId)
    if (pull.answerTimer !== null) clearTimeout(pull.answerTimer)
    pull.answerTimer = null
    stopTracks(pull.stream)
    pull.release()
    pull.call.close()
  }

  // --- vigia da midia recebida (tela preta silenciosa) ---------------------

  private startIncomingWatch(call: MediaConnection, txId: string, tag: string): void {
    const watch: IncomingWatch = {
      call,
      timer: null,
      connectionTimer: null,
      connectionAttempts: 0,
      disposeIce: observePeerJsIce(call, tag),
      detachConnection: null,
      detachTrack: null
    }
    this.incomingWatches.set(txId, watch)
    watch.timer = setTimeout(() => {
      watch.timer = null
      this.reviewIncoming(txId, 'deadline')
    }, MEDIA_STALL_TIMEOUT_MS)
    this.trackConnectionState(txId, watch)
  }

  /** A `peerConnection` do PeerJS nasce alguns ticks depois do `answer()`. */
  private trackConnectionState(txId: string, watch: IncomingWatch): void {
    if (this.incomingWatches.get(txId) !== watch) return
    const connection = watch.call.peerConnection
    if (!connection) {
      watch.connectionAttempts += 1
      if (watch.connectionAttempts >= ICE_ATTACH_MAX_ATTEMPTS) return
      watch.connectionTimer = setTimeout(() => {
        watch.connectionTimer = null
        this.trackConnectionState(txId, watch)
      }, ICE_ATTACH_RETRY_INTERVAL_MS)
      return
    }

    const listener = (): void => {
      if (connection.connectionState === 'failed') this.markMediaFailure(txId)
      else if (connection.connectionState === 'connected') this.reviewIncoming(txId, 'recovery')
    }
    connection.addEventListener('connectionstatechange', listener)
    watch.detachConnection = () => connection.removeEventListener('connectionstatechange', listener)
  }

  /** A track remota nasce `muted` e so desmuta quando o primeiro RTP chega. */
  private watchIncomingTrack(txId: string, stream: MediaStream): void {
    const watch = this.incomingWatches.get(txId)
    if (!watch) return
    watch.detachTrack?.()
    watch.detachTrack = null
    const track = stream.getVideoTracks()[0]
    if (!track) return
    const onUnmute = (): void => this.reviewIncoming(txId, 'recovery')
    track.addEventListener('unmute', onUnmute)
    watch.detachTrack = () => track.removeEventListener('unmute', onUnmute)
  }

  /** Chegou video de verdade: conexao estabelecida E track recebendo quadros. */
  private isIncomingHealthy(txId: string): boolean {
    const watch = this.incomingWatches.get(txId)
    if (!watch) return true
    const connection = watch.call.peerConnection
    if (!connection || connection.connectionState !== 'connected') return false
    const track = this.remoteStreams.get(txId)?.getVideoTracks()[0]
    return track !== undefined && !track.muted
  }

  /**
   * `deadline`: passou o prazo, o veredito e final (falhou ou nao).
   * `recovery`: algo melhorou; so serve para LIMPAR uma falha ja marcada.
   */
  private reviewIncoming(txId: string, moment: 'deadline' | 'recovery'): void {
    if (this.isIncomingHealthy(txId)) {
      this.clearMediaFailure(txId)
      return
    }
    if (moment === 'deadline') this.markMediaFailure(txId)
  }

  private markMediaFailure(txId: string): void {
    if (this.mediaFailures.has(txId)) return
    const peerId = this.incomingWatches.get(txId)?.call.peer ?? ''
    this.mediaFailures.add(txId)
    this.notifyMediaFailures()
    this.session.notifyMediaFailure(txId, peerId)
    // Ultimo recurso: tentar a direcao contraria antes de desistir de vez.
    this.startMediaPull(txId)
  }

  private clearMediaFailure(txId: string): void {
    // A falha acabou: uma falha futura tem direito a uma nova chamada reversa.
    this.pullAttempts.delete(txId)
    if (!this.mediaFailures.delete(txId)) return
    console.info(`[media] a transmissao ${txId} finalmente chegou; erro removido`)
    this.notifyMediaFailures()
  }

  private stopIncomingWatch(txId: string): void {
    const watch = this.incomingWatches.get(txId)
    if (!watch) return
    this.incomingWatches.delete(txId)
    if (watch.timer !== null) clearTimeout(watch.timer)
    if (watch.connectionTimer !== null) clearTimeout(watch.connectionTimer)
    watch.detachConnection?.()
    watch.detachTrack?.()
    watch.disposeIce()
  }

  stopLocal(reason: TxStopReason): void {
    this.stopTransmission(reason)
  }

  /**
   * Conexoes de ENTRADA para o monitor de qualidade (RF-38), ETIQUETADAS pela
   * transmissao: cada chamada de entrada corresponde a exatamente um txId, e a
   * etiqueta e o que permite ler contadores de quadro por transmissao sem um
   * segundo laco de `getStats()`. Leitura passiva: nao decide nada de conexao.
   */
  inboundEntries(): InboundEntry[] {
    const entries: InboundEntry[] = []
    for (const [txId, call] of this.incomingCalls.entries()) {
      if (call.peerConnection) entries.push({ txId, connection: call.peerConnection })
    }
    return entries
  }

  /**
   * Conexoes de SAIDA da transmissao local, etiquetadas por par (RF-11/RF-21).
   * Vazio sem transmissao local: o monitor nao faz nenhum `getStats()` a toa.
   */
  outboundEntries(): OutboundEntry[] {
    const transmission = this.local
    if (!transmission) return []
    const entries: OutboundEntry[] = []
    for (const [peerId, outgoing] of this.outgoingCalls.entries()) {
      const connection = outgoing.call.peerConnection
      if (connection) entries.push({ peerId, txId: transmission.txId, connection })
    }
    return entries
  }

  /**
   * Amostra de saida do MESMO tick de 3s do monitor de qualidade (RNF-07).
   * A primeira linha vale SEMPRE, transmitindo ou nao: este tick e o relogio que
   * alimenta o mapa de membros vistos, base da carencia por membro.
   */
  onOutboundVideoStats(stats: ReadonlyMap<string, OutboundVideoStats>): void {
    this.syncMemberSeen(Date.now())
    if (!this.local) return

    for (const [peerId, entry] of stats) {
      const signature = `${entry.codec}|${entry.encoderImplementation}|${entry.qualityLimitationReason}`
      const previous = this.codecLogState.get(peerId)
      const samples = previous ? previous.samples : 0
      if (!previous || previous.signature !== signature || samples % CODEC_LOG_EVERY_N_SAMPLES === 0) {
        console.info(
          `[codec] envio ${shortPeerId(peerId)}: ${entry.codec ?? 'desconhecido'} impl=${entry.encoderImplementation ?? 'desconhecida'} fps=${entry.framesPerSecond ?? '?'} limite=${entry.qualityLimitationReason ?? 'nenhum'}`
        )
      }
      this.codecLogState.set(peerId, { samples: samples + 1, signature })
    }

    this.samplesSinceCodecChange += 1
    const now = Date.now()

    // Composicao da sala primeiro: se ela ja trocou o codec, o tick acaba aqui
    // (a troca zerou os contadores do watcher de cpu).
    if (this.reviewRoomCodec(now)) return

    let cpuLimited = this.debugCpuLimited
    for (const entry of stats.values()) {
      if (entry.qualityLimitationReason === 'cpu') cpuLimited = true
    }
    // RF-A47: contado ANTES do aquecimento, para a volta do celular cortado
    // enxergar as amostras logo depois do corte (que reinicia o aquecimento).
    this.nonCpuStreak = cpuLimited ? 0 : this.nonCpuStreak + 1

    // Aquecimento: o arranque do encoder produz 'cpu' transitorio.
    if (this.samplesSinceCodecChange <= CODEC_CPU_WARMUP_SAMPLES) return

    // Uma amostra que NAO e de cpu zera a contagem: esse e o anti-flapping.
    this.cpuStreak = cpuLimited ? this.cpuStreak + 1 : 0

    if (this.cpuStreak < CODEC_CPU_PERSISTENT_SAMPLES) return

    // A18: com copia de celular ativa, o celular paga primeiro (degrau 1, 2,
    // corte); so sem copia mobile segue o rebaixamento dos PCs (RF-A46).
    const mobilePeers = [...this.outgoingCalls.entries()]
      .filter(([, outgoing]) => outgoing.mobileLevel !== null)
      .map(([peerId]) => peerId)
    if (mobilePeers.length > 0) {
      if (this.mobileLevel < MOBILE_COPY_LEVELS.length - 1) {
        this.mobileLevel += 1
        console.info(`[codec] cpu apertada: copia do celular nivel ${this.mobileLevel}`)
        this.applyMobileLevel(this.mobileLevel)
      } else {
        console.info('[codec] cpu apertada: celular cortado')
        for (const peerId of mobilePeers) {
          this.closeOutgoing(peerId)
          this.mobileCut.add(peerId)
          this.sendMediaCut(peerId)
        }
      }
      this.cpuStreak = 0
      this.samplesSinceCodecChange = 0
      return
    }

    if (this.downgrades >= CODEC_MAX_DOWNGRADES) return

    const next = nextLowerCodec(
      this.local.videoCodec,
      getEncodeCandidates(),
      this.memberDecodes(now)
    )
    // Ja em VP8 (ou sem degrau que sirva a sala): nada a fazer, e correto.
    if (next === null) return
    if (this.applyCodecChange(next, 'cpu limitada')) this.downgrades += 1
  }

  /** Remove uma transmissao remota que saiu do roster/parou. */
  dropRemote(txId: string): void {
    this.releaseRemote(txId)
  }

  /**
   * Solta a entrada de um txId (chamada, vigia, reversa e stream) SEM mexer na
   * transmissao do estado. NUNCA chamado pela UI (D8: so pelo commit do watch).
   */
  releaseRemote(txId: string): void {
    this.stopIncomingWatch(txId)
    this.clearMediaFailure(txId)
    this.closePull(txId)
    this.incomingCalls.get(txId)?.close()
    this.incomingCalls.delete(txId)
    if (this.remoteStreams.delete(txId)) this.notifyStreams()
  }

  teardown(): void {
    if (this.pendingTimer !== null) {
      clearInterval(this.pendingTimer)
      this.pendingTimer = null
    }
    for (const pending of this.pendingCalls.splice(0)) pending.call.close()
    for (const txId of [...this.pullCalls.keys()]) this.closePull(txId)
    this.pullAttempts.clear()
    for (const txId of [...this.incomingWatches.keys()]) this.stopIncomingWatch(txId)
    if (this.mediaFailures.size > 0) {
      this.mediaFailures.clear()
      this.notifyMediaFailures()
    }
    for (const call of this.incomingCalls.values()) call.close()
    this.incomingCalls.clear()
    for (const outgoing of this.outgoingCalls.values()) this.disposeOutgoing(outgoing)
    this.outgoingCalls.clear()
    this.remoteStreams.clear()
    // Saida da sala: o mapa de "visto pela primeira vez" so morre AQUI. Limpar
    // no `stopTransmission` faria a transmissao seguinte enxergar todo mundo
    // como recem chegado e ignorar de novo o par de versao antiga.
    this.memberFirstSeenAt.clear()
    this.sharpness = false
    this.codecLogState.clear()
    this.cpuStreak = 0
    this.samplesSinceCodecChange = 0
    this.downgrades = 0
    this.resetMobileLadder()
    if (this.local) {
      this.local.stream.getTracks().forEach((track) => track.stop())
      this.local.stopAudioExclusion?.()
      this.local = null
    }
    // Sair da sala sem passar por `stopTransmission` tambem nao pode deixar a
    // janela de overlay de pe (RF-10).
    this.hidePointerOverlay()
    this.notifyStreams()
  }
}

/** Instancia unica ligada a sessao do app. */
export const mediaManager = new MediaManager(session)
session.setMediaHooks(mediaManager)
// UNICO ponto de ligacao do hub de cursores com o transporte. Ele segue a MESMA
// regra do mediaManager: `session.ts` nao importa nenhum dos dois, e
// `cursor-hub.ts` nao importa `session.ts`. A ordem fica garantida por
// construcao, porque este modulo importa `session` e portanto o modulo dela ja
// esta totalmente avaliado quando estas duas linhas rodam.
session.setCursorHooks(cursorHub)
cursorHub.attach(session)

/**
 * Gancho de DIAGNOSTICO do caminho de midia (mesmo espirito de
 * `__zoiDebug.dropSignaling`). Vive aqui porque `session.ts` nao importa o
 * mediaManager: a dependencia e ao contrario.
 * Uso: `__zoiDebugMedia.sharpness(true)` no DevTools.
 */
if (typeof window !== 'undefined') {
  ;(window as unknown as { __zoiDebugMedia: unknown }).__zoiDebugMedia = {
    sharpness: (on: boolean) => mediaManager.setSharpnessMode(on),
    downgrade: () => mediaManager.debugDowngradeCodec(),
    cursors: () => cursorHub.debugSnapshot(),
    pointers: (on: boolean) => mediaManager.setPointersMode(on),
    simulateCpuLimited: (on: boolean) => mediaManager.debugSimulateCpuLimited(on)
  }
}
