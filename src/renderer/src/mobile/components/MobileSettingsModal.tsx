// Configuracoes do celular (Feature 10.2): SO o apelido (RF-A38). Sem volume,
// sem modo compatibilidade, sem logs e sem atualizacao.
import { useState } from 'react'
import { NICKNAME_MAX_LENGTH } from '@shared/ipc'
import { session } from '../../services/session'
import { useAppStore } from '../../store/app-store'
import { Button } from '../../ui/components/Button'
import { Modal } from '../../ui/components/Modal'
import { TextInput } from '../../ui/components/TextInput'
import { messageFromError, validateNickname } from '../../ui/validation'

export function MobileSettingsModal({ onClose }: { onClose: () => void }): JSX.Element {
  const nickname = useAppStore((state) => state.nickname)
  const setNickname = useAppStore((state) => state.setNickname)
  const pushToast = useAppStore((state) => state.pushToast)
  const [draft, setDraft] = useState(nickname)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async (): Promise<void> => {
    const validation = validateNickname(draft)
    if (!validation.ok) {
      setError(validation.error)
      return
    }
    setSaving(true)
    try {
      const settings = await window.zoi.settings.set({ nickname: validation.nickname })
      const saved = settings.nickname ?? validation.nickname
      setNickname(saved)
      session.updateNickname(saved)
      pushToast('success', 'Apelido atualizado.')
      onClose()
    } catch (saveError) {
      const text = messageFromError(saveError, 'Nao foi possivel salvar o apelido.')
      setError(text)
      pushToast('danger', text)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title="Configuracoes"
      subtitle="Seu apelido na sala."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={() => void save()}
            data-testid="settings-save"
          >
            Salvar
          </Button>
        </>
      }
    >
      <TextInput
        label="Apelido"
        value={draft}
        maxLength={NICKNAME_MAX_LENGTH}
        data-testid="settings-nickname"
        onFocus={(event) => event.currentTarget.scrollIntoView({ block: 'center' })}
        onChange={(event) => {
          setDraft(event.target.value)
          if (error) setError(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void save()
        }}
        error={error}
        counter={`${draft.trim().length}/${NICKNAME_MAX_LENGTH}`}
        hint="Aparece para todo mundo na sala."
      />
    </Modal>
  )
}
