import { APP_VERSION } from '../platform'
import { DeviceProbeScreen } from './DeviceProbeScreen'

// Casca minima do celular nas Sprints 6-9 (W-c): versao + sonda como tela
// inicial. Substituida pelo `AppMobile` na Feature 10.1 (este arquivo some la).
export function MobileShell(): JSX.Element {
  return (
    <div style={{ position: 'relative', height: '100%' }}>
      <DeviceProbeScreen />
      <span
        style={{
          position: 'fixed',
          right: 'max(12px, env(safe-area-inset-right))',
          bottom: 'max(8px, env(safe-area-inset-bottom))',
          color: 'var(--text-muted)',
          fontSize: 'var(--text-meta)',
          fontFamily: 'var(--font-family)',
          pointerEvents: 'none'
        }}
      >
        Zoi da Goiaba v{APP_VERSION}
      </span>
    </div>
  )
}
