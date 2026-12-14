// Ponte `window.zoi` do celular (SPEC 2.2, Feature 6.3).
//
// O codigo de servico continua lendo `window.zoi` como no PC; aqui o mesmo
// contrato `ZoiApi` e atendido pelos plugins do Capacitor. O que so existe no
// PC (captura, exclusao de audio, overlay de ponteiros, logs, atualizador)
// rejeita ou vira no-op. Instalado ANTES do React montar.
import { App } from '@capacitor/app'
import { Preferences } from '@capacitor/preferences'
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  type AppSettings,
  type NicknameErrorCode,
  type SettingsSetRequest,
  type ZoiApi
} from '@shared/ipc'
import { DEFAULT_FORCE_VP8 } from '@shared/codecs'
import { APP_VERSION } from '../platform'

/** Chave da identidade do celular no Preferences (SharedPreferences no Android). */
export const MOBILE_SETTINGS_KEY = 'zoi:settings'

/** Volume gravado na primeira leitura; o celular nao usa nem persiste volume (RF-A38). */
const MOBILE_DEFAULT_SOUND_VOLUME = 0.6

/** Recorte do `@capacitor/preferences` que a ponte usa (fake nos testes). */
export interface PreferencesLike {
  get(options: { key: string }): Promise<{ value: string | null }>
  set(options: { key: string; value: string }): Promise<void>
}

/** Recorte do `@capacitor/app` que a ponte usa (fake nos testes). */
export interface AppPluginLike {
  addListener(eventName: 'resume', listener: () => void): Promise<{ remove(): Promise<void> }>
}

export interface MobileBridgeDeps {
  preferences: PreferencesLike
  appPlugin: AppPluginLike
  randomUUID: () => string
}

const UNAVAILABLE = 'indisponivel no celular'

function unavailable(): Promise<never> {
  return Promise.reject(new Error(UNAVAILABLE))
}

function noopDispose(): void {}

function nicknameError(code: NicknameErrorCode): Error {
  const message =
    code === 'empty'
      ? 'O apelido nao pode ficar vazio.'
      : `O apelido deve ter no maximo ${NICKNAME_MAX_LENGTH} caracteres.`
  // Mesmo formato estruturado do `settings:set` do PC (`ui/validation.ts`).
  return new Error(`nickname_invalid:${code}:${message}`)
}

/** Le o que estiver gravado; JSON corrompido devolve o que der para salvar (o installId). */
function parseStored(raw: string | null): { nickname: string | null; installId: string | null } {
  if (raw === null) return { nickname: null, installId: null }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { nickname: null, installId: null }
    }
    const record = parsed as { nickname?: unknown; installId?: unknown }
    return {
      nickname: typeof record.nickname === 'string' ? record.nickname : null,
      installId:
        typeof record.installId === 'string' && record.installId !== '' ? record.installId : null
    }
  } catch {
    // Texto que nao e JSON: tenta resgatar o installId para nao trocar de identidade.
    const match = /"installId"\s*:\s*"([^"]+)"/.exec(raw)
    return { nickname: null, installId: match?.[1] ?? null }
  }
}

export function createMobileZoiApi(deps: MobileBridgeDeps): ZoiApi {
  const { preferences, appPlugin } = deps

  async function write(settings: AppSettings): Promise<void> {
    await preferences.set({ key: MOBILE_SETTINGS_KEY, value: JSON.stringify(settings) })
  }

  async function readSettings(): Promise<AppSettings> {
    const { value } = await preferences.get({ key: MOBILE_SETTINGS_KEY })
    const stored = parseStored(value)
    if (value !== null && isWellFormed(value) && stored.installId !== null) {
      return {
        nickname: stored.nickname,
        installId: stored.installId,
        soundVolume: MOBILE_DEFAULT_SOUND_VOLUME,
        forceVp8: DEFAULT_FORCE_VP8
      }
    }
    // Ausente, sem installId ou corrompido: regrava, preservando o installId legivel.
    const settings: AppSettings = {
      nickname: stored.nickname,
      installId: stored.installId ?? deps.randomUUID(),
      soundVolume: MOBILE_DEFAULT_SOUND_VOLUME,
      forceVp8: DEFAULT_FORCE_VP8
    }
    await write(settings)
    return settings
  }

  return {
    settings: {
      get: readSettings,
      async set(request: SettingsSetRequest): Promise<AppSettings> {
        const current = await readSettings()
        // So o apelido vale no celular; volume e modo compatibilidade sao ignorados (RF-A38).
        if (request?.nickname === undefined) return current
        const nickname = typeof request.nickname === 'string' ? request.nickname.trim() : ''
        if (nickname.length < NICKNAME_MIN_LENGTH) throw nicknameError('empty')
        if (nickname.length > NICKNAME_MAX_LENGTH) throw nicknameError('too_long')
        const next: AppSettings = { ...current, nickname }
        await write(next)
        return next
      }
    },
    capture: {
      listSources: unavailable,
      selectSource: unavailable
    },
    app: {
      getVersion: () => Promise.resolve(APP_VERSION),
      onCloseRequested: () => noopDispose,
      confirmClose: () => {}
    },
    logs: {
      openFolder: unavailable
    },
    update: {
      check: () => Promise.resolve(),
      install: () => Promise.resolve(),
      onStatus: () => noopDispose
    },
    audioExclusion: {
      // Contrato "nunca lanca": devolve indisponivel em vez de rejeitar.
      start: () => Promise.resolve({ mode: 'unavailable', reason: 'mobile' }),
      stop: unavailable,
      onStatus: () => noopDispose
    },
    pointerOverlay: {
      show: unavailable,
      hide: () => Promise.resolve(),
      sendFrame: () => {},
      onRender: () => noopDispose
    },
    system: {
      onResume(listener: () => void): () => void {
        // O plugin registra de forma assincrona; o descarte vale mesmo antes de registrar.
        let disposed = false
        let handle: { remove(): Promise<void> } | null = null
        void appPlugin.addListener('resume', listener).then((registered) => {
          if (disposed) void registered.remove()
          else handle = registered
        })
        return () => {
          disposed = true
          if (handle) void handle.remove()
          handle = null
        }
      }
    }
  }
}

function isWellFormed(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

/** Instala `window.zoi` com a ponte do celular. Lanca se `crypto.randomUUID` faltar. */
export function installMobileBridge(deps: Partial<MobileBridgeDeps> = {}): ZoiApi {
  let randomUUID = deps.randomUUID
  if (!randomUUID) {
    // Contexto nao seguro (sem https) nao tem randomUUID: falha no boot, com mensagem.
    if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
      throw new Error('crypto.randomUUID indisponivel: o app precisa de contexto seguro (https).')
    }
    randomUUID = () => crypto.randomUUID()
  }
  const api = createMobileZoiApi({
    preferences: deps.preferences ?? Preferences,
    appPlugin: deps.appPlugin ?? App,
    randomUUID
  })
  window.zoi = api
  return api
}
