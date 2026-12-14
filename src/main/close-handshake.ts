// Handshake de fechamento da janela principal (RF-B15..RF-B17): fechar a janela
// pede ao renderer para sair da sala pelo mesmo caminho da saida voluntaria
// (LEAVE pelo mesh, eleicao de dono, fim da transmissao) e so entao destroi a
// janela. A guarda garante que um renderer travado nunca prenda o app aberto.
import { IPC } from '@shared/ipc'
import { APP_CLOSE_LEAVE_TIMEOUT_MS } from '@shared/config'

/** O pedaco de `BrowserWindow` que o handshake usa (fake nos testes). */
export interface CloseHandshakeWindow {
  on(event: 'close', listener: (event: { preventDefault(): void }) => void): unknown
  isDestroyed(): boolean
  destroy(): void
  webContents: { send(channel: string): void }
}

/** O pedaco de `ipcMain` que o handshake usa (fake nos testes). */
export interface CloseHandshakeIpc {
  on(channel: string, listener: (event: { sender: unknown }) => void): unknown
  removeListener(channel: string, listener: (event: { sender: unknown }) => void): unknown
}

export function attachCloseHandshake(
  window: CloseHandshakeWindow,
  ipc: CloseHandshakeIpc,
  log: (message: string) => void = () => undefined
): void {
  // Segundo clique em fechar durante o handshake (ou o `close` que o proprio
  // `destroy` nao emite, mas o atualizador pode emitir) nao reentra.
  let closeHandshakeDone = false
  window.on('close', (event) => {
    if (closeHandshakeDone) return
    event.preventDefault()
    closeHandshakeDone = true
    log('[app] fechando: saindo da sala')
    const finish = (): void => {
      clearTimeout(guard)
      ipc.removeListener(IPC.appCloseReady, onReady)
      if (!window.isDestroyed()) window.destroy()
    }
    const onReady = (readyEvent: { sender: unknown }): void => {
      if (readyEvent.sender === window.webContents) finish()
    }
    ipc.on(IPC.appCloseReady, onReady)
    const guard = setTimeout(() => {
      log('[app] fechando: renderer nao respondeu a tempo, fechando mesmo assim')
      finish()
    }, APP_CLOSE_LEAVE_TIMEOUT_MS)
    window.webContents.send(IPC.appCloseRequested)
  })
}
