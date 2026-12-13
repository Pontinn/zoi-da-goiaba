// Aviso do celular em RETRATO (Feature 11.3 passo 6): falha de midia, corte
// por CPU do transmissor e reentrada que falhou. Mostrado pela sala, fora do
// player, com a mesma identidade dos overlays de falha (icone de alerta).
import { Button } from '../../ui/components/Button'
import { AlertIcon } from '../../ui/components/icons'

export interface MobileNoticeProps {
  text: string
  actionLabel: string
  onAction: () => void
  testId: string
}

export function MobileNotice({ text, actionLabel, onAction, testId }: MobileNoticeProps): JSX.Element {
  return (
    <div className="z-panel__card z-mnotice" role="status" data-testid={testId}>
      <span className="z-reconnect__icon">
        <AlertIcon size={24} />
      </span>
      <p className="z-mnotice__text">{text}</p>
      <Button variant="primary" size="lg" block onClick={onAction} data-testid={`${testId}-action`}>
        {actionLabel}
      </Button>
    </div>
  )
}
