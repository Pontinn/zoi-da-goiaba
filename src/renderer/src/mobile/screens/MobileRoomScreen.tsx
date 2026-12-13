// Sala do celular em RETRATO (Feature 11.2): topbar com o codigo e Sair, lista
// de transmissoes por NOME (sem video e sem miniatura, RF-A09), participantes
// recolhiveis abaixo e os avisos (11.3 passo 6) fora do player. Nenhum botao
// de transmitir (RF-A13). O player (11.3) cobre a tela quando ha transmissao
// escolhida e nenhum aviso.
import { useCallback, useMemo, useState } from 'react'
import { CLIENT_KIND_MOBILE } from '@shared/config'
import { colorOfSlot, resolvePersonSlots, type PersonColor } from '@shared/person-colors'
import { isOwner as computeIsOwner, nicknameOf, viewersOf } from '../../core/room-state'
import { session } from '../../services/session'
import { useAppStore } from '../../store/app-store'
import { retryWatch, selectTransmission, useRoomStore } from '../../store/room-store'
import { Button, IconButton } from '../../ui/components/Button'
import { Modal } from '../../ui/components/Modal'
import { ParticipantCard } from '../../ui/components/ParticipantCard'
import { BroadcastIcon, CheckIcon, CopyIcon, EyeIcon, LogoutIcon } from '../../ui/components/icons'
import { copyText } from '../../ui/clipboard'
import { MobileNotice } from '../components/MobileNotice'
import type { LifecycleStatus, MobileLifecycle } from '../mobile-lifecycle'
import { playPlayerVideo } from '../player-handle'
import { MobilePlayerView } from './MobilePlayerView'

const FALLBACK_PERSON_COLOR = colorOfSlot(0)

export const MOBILE_NOTICE_COPY = {
  mediaFailure: 'A conexao direta falhou. Se estiver no 4G/5G, tente pelo Wi-Fi.',
  senderCpu: (nickname: string): string =>
    `O PC de ${nickname} esta sem folga para mandar o video para o celular agora.`,
  rejoinFailed: 'Nao consegui voltar para a sala. Verifique a rede.'
}

export interface MobileRoomScreenProps {
  lifecycle: MobileLifecycle
  lifecycleStatus: LifecycleStatus
}

export function MobileRoomScreen({ lifecycle, lifecycleStatus }: MobileRoomScreenProps): JSX.Element {
  const room = useRoomStore((state) => state.room)
  const streams = useRoomStore((state) => state.streams)
  const mediaFailures = useRoomStore((state) => state.mediaFailures)
  const inboundVideoStats = useRoomStore((state) => state.inboundVideoStats)
  const qualityTick = useRoomStore((state) => state.qualityTick)
  const selectedTxId = useRoomStore((state) => state.selectedTxId)
  const setRoute = useAppStore((state) => state.setRoute)
  const pushToast = useAppStore((state) => state.pushToast)
  const [participantsOpen, setParticipantsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [banTarget, setBanTarget] = useState<{ peerId: string; nickname: string } | null>(null)

  const iAmOwner = computeIsOwner(room)
  const code = room.roomMeta?.code ?? ''
  const transmissions = useMemo(
    () => Object.values(room.transmissions).filter((tx) => tx.peerId !== room.selfPeerId),
    [room.transmissions, room.selfPeerId]
  )
  const personColors = useMemo(() => {
    const slots = resolvePersonSlots(room.members)
    const out: Record<string, PersonColor> = {}
    for (const member of room.members) out[member.peerId] = colorOfSlot(slots[member.peerId] ?? 0)
    return out
  }, [room.members])
  const transmittingPeers = useMemo(
    () => new Set(Object.values(room.transmissions).map((tx) => tx.peerId)),
    [room.transmissions]
  )

  const selected = selectedTxId === null ? null : (room.transmissions[selectedTxId] ?? null)
  const failed = selected !== null && mediaFailures.has(selected.txId)
  const cut = selected !== null && room.mediaCuts[selected.txId] === 'sender_cpu'
  const rejoinFailed = lifecycleStatus === 'rejoinFailed'

  const copy = async (): Promise<void> => {
    const ok = await copyText(code)
    if (!ok) {
      pushToast('warning', 'Nao consegui copiar o codigo.')
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1_600)
  }

  const leave = (): void => {
    // Sair voluntario: apaga `zoi:rejoin` e nao reentra (RF-A34).
    void lifecycle.forget()
    session.leaveRoom()
    setRoute('home')
    setTimeout(() => session.reset(), 800)
  }

  const choose = (txId: string): void => {
    selectTransmission(txId)
    // Mesmo toque: desbloqueio de audio se o player ja estiver montado.
    playPlayerVideo()
  }

  const onKick = useCallback((peerId: string) => session.kick(peerId), [])
  const onBan = useCallback(
    (peerId: string) => {
      const target = room.members.find((member) => member.peerId === peerId)
      setBanTarget({ peerId, nickname: target?.nickname ?? 'essa pessoa' })
    },
    [room.members]
  )

  let notice: JSX.Element | null = null
  if (rejoinFailed) {
    notice = (
      <MobileNotice
        text={MOBILE_NOTICE_COPY.rejoinFailed}
        actionLabel="Tentar de novo"
        onAction={() => void lifecycle.retry()}
        testId="notice-rejoin-failed"
      />
    )
  } else if (selected && cut) {
    notice = (
      <MobileNotice
        text={MOBILE_NOTICE_COPY.senderCpu(nicknameOf(room, selected.peerId))}
        actionLabel="Tentar de novo"
        onAction={() => retryWatch(selected.txId)}
        testId="notice-sender-cpu"
      />
    )
  } else if (selected && failed) {
    notice = (
      <MobileNotice
        text={MOBILE_NOTICE_COPY.mediaFailure}
        actionLabel="Voltar"
        onAction={() => selectTransmission(null)}
        testId="notice-media-failure"
      />
    )
  }

  return (
    <div className="z-shell z-mroom">
      <div className="z-shell__topbar z-mroom__topbar">
        <span className="z-room__code">
          <span className="z-room__code-value" data-testid="room-code">
            {code}
          </span>
          <IconButton label="Copiar codigo da sala" onClick={() => void copy()}>
            {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
          </IconButton>
        </span>
        <Button variant="danger" icon={<LogoutIcon />} onClick={leave} data-testid="leave-room">
          Sair
        </Button>
      </div>

      <div className="z-mroom__body">
        {notice}

        {transmissions.length === 0 ? (
          <div className="z-empty">
            <span className="z-empty__icon">
              <BroadcastIcon size={26} />
            </span>
            <span className="z-empty__title">Ninguem esta transmitindo ainda</span>
            <span className="z-empty__text">Quando alguem comecar, a transmissao aparece aqui.</span>
          </div>
        ) : (
          <div className="z-mroom__list">
            <span className="z-mroom__section">Transmissoes</span>
            {transmissions.map((transmission) => (
              <button
                key={transmission.txId}
                type="button"
                className="z-mstream"
                onClick={() => choose(transmission.txId)}
                data-testid="stream-item"
              >
                <span className="z-live-dot" aria-hidden="true" />
                <span className="z-mstream__name">{nicknameOf(room, transmission.peerId)}</span>
                <span className="z-mstream__viewers">
                  <EyeIcon size={14} /> assistindo {viewersOf(room, transmission.txId)}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="z-mroom__participants">
          <button
            type="button"
            className="z-mroom__toggle"
            onClick={() => setParticipantsOpen((open) => !open)}
            aria-expanded={participantsOpen}
            data-testid="participants-toggle"
          >
            <span>Participantes</span>
            <span className="z-tabular">
              {room.members.length}/{room.roomMeta?.limit ?? 0}
            </span>
          </button>
          {participantsOpen
            ? room.members.map((member) => (
                <ParticipantCard
                  key={member.peerId}
                  peerId={member.peerId}
                  nickname={member.nickname}
                  isSelf={member.peerId === room.selfPeerId}
                  isOwner={member.isOwner}
                  color={personColors[member.peerId] ?? FALLBACK_PERSON_COLOR}
                  canModerate={iAmOwner}
                  transmitting={transmittingPeers.has(member.peerId)}
                  watchingLabel={null}
                  quality={room.quality[member.peerId]}
                  qualityTick={qualityTick}
                  linkStatus={room.peerLinks[member.peerId]?.status}
                  onPhone={member.clientKind === CLIENT_KIND_MOBILE}
                  onKick={onKick}
                  onBan={onBan}
                />
              ))
            : null}
        </div>
      </div>

      {selected && notice === null ? (
        <MobilePlayerView
          key={selected.txId}
          txId={selected.txId}
          stream={streams.get(selected.txId) ?? null}
          nickname={nicknameOf(room, selected.peerId)}
          reconnecting={selected.status === 'reconnecting'}
          failed={failed}
          videoStats={inboundVideoStats.get(selected.txId)}
          pointersEnabled={selected.pointersEnabled}
          members={room.members}
          selfPeerId={room.selfPeerId}
          onBack={() => selectTransmission(null)}
        />
      ) : null}

      <Modal
        open={banTarget !== null}
        title="Banir da sala?"
        subtitle={`${banTarget?.nickname ?? ''} sai agora e nao consegue mais entrar nesta sala.`}
        onClose={() => setBanTarget(null)}
        footer={
          <>
            <Button onClick={() => setBanTarget(null)}>Cancelar</Button>
            <Button
              variant="danger"
              data-testid="confirm-ban"
              onClick={() => {
                if (banTarget) session.ban(banTarget.peerId)
                setBanTarget(null)
              }}
            >
              Banir
            </Button>
          </>
        }
      >
        <p className="z-secondary" style={{ marginTop: 0 }}>
          O banimento vale enquanto a sala existir. Para so tirar da sala agora, use desconectar.
        </p>
      </Modal>
    </div>
  )
}
