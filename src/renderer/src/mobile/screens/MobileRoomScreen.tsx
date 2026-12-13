// Sala do celular em RETRATO (base da Sprint 10; a Feature 11.2 completa com a
// escolha da transmissao, participantes e avisos, e a 11.3 com o player).
// Hoje: topbar com o codigo e Sair, e a lista de transmissoes por nome, SEM
// video e SEM miniatura (RF-A09). Nenhum botao de transmitir (RF-A13).
import { useMemo } from 'react'
import { session } from '../../services/session'
import { useAppStore } from '../../store/app-store'
import { useRoomStore } from '../../store/room-store'
import { Button } from '../../ui/components/Button'
import { BroadcastIcon, LogoutIcon } from '../../ui/components/icons'
import type { LifecycleStatus, MobileLifecycle } from '../mobile-lifecycle'

export interface MobileRoomScreenProps {
  lifecycle: MobileLifecycle
  lifecycleStatus: LifecycleStatus
}

export function MobileRoomScreen({ lifecycle }: MobileRoomScreenProps): JSX.Element {
  const room = useRoomStore((state) => state.room)
  const setRoute = useAppStore((state) => state.setRoute)
  const code = room.roomMeta?.code ?? ''
  const transmissions = useMemo(() => Object.values(room.transmissions), [room.transmissions])

  const leave = (): void => {
    // Sair voluntario: sem reentrada (RF-A34).
    void lifecycle.forget()
    session.leaveRoom()
    setRoute('home')
    setTimeout(() => session.reset(), 800)
  }

  const nicknameOf = (peerId: string): string =>
    room.members.find((member) => member.peerId === peerId)?.nickname ?? 'alguem'

  return (
    <div className="z-shell">
      <div className="z-shell__topbar">
        <span className="z-room__code">
          <span className="z-room__code-value" data-testid="room-code">
            {code}
          </span>
        </span>
        <Button variant="danger" icon={<LogoutIcon />} onClick={leave} data-testid="leave-room">
          Sair
        </Button>
      </div>
      <div className="z-shell__center">
        {transmissions.length === 0 ? (
          <div className="z-empty">
            <span className="z-empty__icon">
              <BroadcastIcon size={26} />
            </span>
            <span className="z-empty__title">Ninguem esta transmitindo ainda</span>
          </div>
        ) : (
          <div className="z-panel">
            {transmissions.map((transmission) => (
              <div className="z-panel__card" key={transmission.txId} data-testid="stream-item">
                {nicknameOf(transmission.peerId)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
