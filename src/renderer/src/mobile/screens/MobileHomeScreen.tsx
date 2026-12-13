// Home do celular (Feature 10.2): retrato, coluna unica. Marca no topo, goiaba
// heroi sem parallax, saudacao e UMA acao grande no terco inferior (polegar).
import { useEffect, useRef, useState } from 'react'
import logoGoiaba from '../../assets/brand/logo-goiaba.png'
import { useAppStore } from '../../store/app-store'
import { Brand } from '../../ui/components/Brand'
import { IconButton } from '../../ui/components/Button'
import { GearIcon, KeyIcon } from '../../ui/components/icons'
import { pickGreeting, pickTagline } from '../../ui/taglines'
import { MobileSettingsModal } from '../components/MobileSettingsModal'

/** Toque longo no numero da versao que abre a sonda do aparelho. */
const PROBE_LONG_PRESS_MS = 3_000

export interface MobileHomeScreenProps {
  onOpenProbe: () => void
}

export function MobileHomeScreen({ onOpenProbe }: MobileHomeScreenProps): JSX.Element {
  const nickname = useAppStore((state) => state.nickname)
  const version = useAppStore((state) => state.version)
  const setRoute = useAppStore((state) => state.setRoute)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [greeting] = useState(() => pickGreeting())
  const [tagline] = useState(() => pickTagline())
  const pressTimer = useRef<number | null>(null)

  const cancelPress = (): void => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
  }
  useEffect(() => cancelPress, [])

  return (
    <div className="z-shell z-home z-mhome">
      <div className="z-atmos" aria-hidden="true">
        <span className="z-atmos__glow" />
        <span className="z-atmos__blob z-atmos__blob--1" />
        <span className="z-atmos__blob z-atmos__blob--2" />
        <span className="z-atmos__vignette" />
      </div>

      <div className="z-shell__topbar z-fade-enter">
        <Brand size="sm" />
        <IconButton
          label="Configuracoes"
          onClick={() => setSettingsOpen(true)}
          data-testid="open-settings"
        >
          <GearIcon />
        </IconButton>
      </div>

      <div className="z-mhome__body z-screen-enter">
        <div className="z-mhome__hero">
          <div className="z-hero__art z-logo-enter">
            <span className="z-hero__halo" />
            <img className="z-hero__goiaba" src={logoGoiaba} alt="" draggable={false} />
          </div>
          <div className="z-hero__text">
            <h2 className="z-hero__greeting" data-testid="greeting">
              {greeting.before}
              <span className="z-hero__name">{nickname}</span>
              {greeting.after}
            </h2>
            <p className="z-hero__tagline">{tagline}</p>
          </div>
        </div>

        <div className="z-mhome__bottom">
          <button className="z-action" onClick={() => setRoute('join')} data-testid="home-join">
            <span className="z-action__ring" aria-hidden="true" />
            <span className="z-action__inner">
              <span className="z-action__icon">
                <KeyIcon size={22} />
              </span>
              <span className="z-action__title">Entrar numa sala</span>
              <span className="z-action__desc">Digite o codigo que o seu amigo passou.</span>
            </span>
          </button>
          <span
            className="z-field__hint z-tabular z-mhome__version"
            data-testid="home-version"
            onPointerDown={() => {
              cancelPress()
              pressTimer.current = window.setTimeout(() => {
                pressTimer.current = null
                onOpenProbe()
              }, PROBE_LONG_PRESS_MS)
            }}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(event) => event.preventDefault()}
          >
            {version ? `v${version}` : ''}
          </span>
        </div>
      </div>

      {settingsOpen ? <MobileSettingsModal onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  )
}
