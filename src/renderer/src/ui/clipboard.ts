// Copia para a area de transferencia com fallback: em ambiente sem Clipboard API
// o chamador exibe "selecione o codigo e copie com Ctrl+C".
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Texto do aviso quando o "Colar codigo" falha (o celular nao tem Ctrl+V). */
export const PASTE_FAILURE_TEXT = __ZOI_MOBILE__
  ? 'Nao consegui ler a area de transferencia; cole o codigo manualmente no campo.'
  : 'Nao consegui ler a area de transferencia; use Ctrl+V.'

let mobilePasteSupported = false
if (__ZOI_MOBILE__) {
  // Import dinamico com a CONSTANTE de build: o Rollup elimina o ramo no PC e
  // nenhum codigo `@capacitor` cai em `out/renderer`.
  // O plugin precisa estar registrado (import) antes da pergunta.
  void Promise.all([import('@capacitor/core'), import('@capacitor/clipboard')]).then(
    ([{ Capacitor }]) => {
      mobilePasteSupported = Capacitor.isPluginAvailable('Clipboard')
    }
  )
}

/** O botao "Colar codigo" so aparece onde a leitura existe (RF-A05). */
export function isPasteSupported(): boolean {
  return __ZOI_MOBILE__ ? mobilePasteSupported : true
}

// Le a area de transferencia (botao "Colar codigo"). `null` quando a leitura
// falha ou a API nao existe: o chamador mostra `PASTE_FAILURE_TEXT`.
export async function readText(): Promise<string | null> {
  try {
    if (__ZOI_MOBILE__) {
      const { Clipboard } = await import('@capacitor/clipboard')
      const result = await Clipboard.read()
      return result.type.startsWith('text') || result.type === '' ? result.value : null
    }
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}
