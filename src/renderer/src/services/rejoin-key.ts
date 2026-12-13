// Chave de reentrada do celular (Feature 7.2): o celular gera uma chave por
// sessao, manda SO o hash na entrada e, ao voltar, prova a posse mandando a
// chave em claro (apenas ao dono). O dono compara o sha256 da chave com o hash
// gravado no roster NO MOMENTO DA ADMISSAO.

const KEY_BYTES = 32

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** 32 bytes aleatorios em base64url sem padding (43 chars). */
export function createRejoinKey(): string {
  const bytes = new Uint8Array(KEY_BYTES)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes)
}

/** sha256 da chave em base64url sem padding (43 chars). */
export async function hashRejoinKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return toBase64Url(new Uint8Array(digest))
}
