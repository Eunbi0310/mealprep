/**
 * 로그인 (04 가입 안내 · 01 다시 로그인 · /auth/callback)
 * - AUTH_MODE=dev (D-01): 진입점 흉내가 `Bearer dev-{DEV_USER_SUB}`를 받음. "로그인"은 이 기기에 로그인 표시만 남김
 *   (요청 머리글은 store/authSession이 늘 붙임). 가입 계정 표시는 DEV_LOGIN_PROVIDER (D-24)
 * - AUTH_MODE=cognito (D-31, oidc-client-ts): Cognito 호스트 로그인으로 보냄 (identity_provider = 카카오 · 구글, 범위 openid만, T5)
 *   PKCE 코드 흐름. 토큰은 IndexedDB `mealprep-auth`에 둠 (갱신 토큰 30일, HL 6.6). 접근 토큰이 끝나면 갱신 토큰으로 새로 받음
 * - 배포(demo)는 구글만: COGNITO_IDP_KAKAO가 빈 값이면 카카오 단추를 숨김 (SignupSheet · getEnabledLoginProviders)
 * - 접근 토큰(access_token)을 Authorization: Bearer로 붙임 (ID 토큰 아님). 로그아웃은 Cognito /logout (logout_uri = 앱 첫 주소 /)
 * - cognito 값(COGNITO_*)이 빈 값이면 LoginConfigError → 로그인 단추 누를 때 알기 쉬운 오류 (화면은 죽지 않음)
 * - 실제 Cognito · 구글로는 시험하지 못함 (값이 아직 없었음). 단위 시험은 UserManager를 가짜로 바꿔 요청 값만 확인
 */
import { openDB, type IDBPDatabase } from 'idb'
import { UserManager, type StateStore, type User } from 'oidc-client-ts'
import { getAuthMode, getRuntimeConfig, type LoginProvider, type RuntimeConfig } from '@/config/runtime'
import { setIdTokenClaimsProvider, type IdTokenClaims } from '@/store/accountInfo'
import { peekDevSub, resolveDevSub } from '@/store/devSub'
import { setAccessTokenProvider, setSessionSubProvider } from '@/store/authSession'

export type { LoginProvider }

/** 로그인에서 돌아온 뒤 이어서 할 일 (다른 화면으로 다녀오므로 sessionStorage에 둠) */
export type LoginIntent =
  | { kind: 'startPlan'; over14Confirmed: boolean }
  | { kind: 'relogin'; over14Confirmed: boolean }

const DEV_LOGIN_KEY = 'mealprep.devLogin'
const INTENT_KEY = 'mealprep.loginIntent'
const AUTH_DB_NAME = 'mealprep-auth'
const AUTH_DB_VERSION = 1
const AUTH_STORE = 'tokens'

/* ---------------------------------------------------------------- 토큰 저장소 (IndexedDB) */

let authDb: Promise<IDBPDatabase | null> | null = null

function openAuthDb(): Promise<IDBPDatabase | null> {
  if (!authDb) {
    authDb =
      typeof indexedDB === 'undefined'
        ? Promise.resolve(null)
        : openDB(AUTH_DB_NAME, AUTH_DB_VERSION, {
            upgrade(db) {
              db.createObjectStore(AUTH_STORE)
            },
          }).catch(() => null)
  }
  return authDb
}

/** oidc-client-ts 사용자 저장소 (IndexedDB, 못 쓰면 메모리) */
class IndexedDbStateStore implements StateStore {
  private readonly memory = new Map<string, string>()

  async set(key: string, value: string): Promise<void> {
    this.memory.set(key, value)
    const db = await openAuthDb()
    await db?.put(AUTH_STORE, value, key).catch(() => undefined)
  }

  async get(key: string): Promise<string | null> {
    const db = await openAuthDb()
    const v = db ? ((await db.get(AUTH_STORE, key).catch(() => undefined)) as string | undefined) : undefined
    return v ?? this.memory.get(key) ?? null
  }

  async remove(key: string): Promise<string | null> {
    const v = await this.get(key)
    this.memory.delete(key)
    const db = await openAuthDb()
    await db?.delete(AUTH_STORE, key).catch(() => undefined)
    return v
  }

  async getAllKeys(): Promise<string[]> {
    const db = await openAuthDb()
    const keys = db ? ((await db.getAllKeys(AUTH_STORE).catch(() => [])) as string[]) : []
    return [...new Set([...keys, ...this.memory.keys()])]
  }
}

/* ---------------------------------------------------------------- Cognito (oidc-client-ts) */

let manager: UserManager | null = null
let currentSub: string | null = null
let currentClaims: IdTokenClaims | null = null

/** cognito 설정 값이 비어 있음 (배포에서 COGNITO_* 를 아직 넣지 않은 때) */
export class LoginConfigError extends Error {
  constructor(key: string) {
    super(`로그인 설정 ${key} 값이 비어 있음`)
    this.name = 'LoginConfigError'
  }
}

/** 값이 있어야 함. 없거나 빈 값이면 LoginConfigError */
function requireFilled(key: keyof RuntimeConfig): string {
  const v = (getRuntimeConfig()[key] ?? '').trim()
  if (v === '') throw new LoginConfigError(key)
  return v
}

/** 로그인 실패 문구: 설정이 빈 값이면 그 사실을, 아니면 기본 문구를 씀 */
export function loginErrorText(e: unknown, fallback: string): string {
  return e instanceof LoginConfigError ? '로그인 설정이 아직 준비되지 않았어요. 잠시 뒤에 다시 시도해 주세요' : fallback
}

/** Cognito 호스트 로그인 도메인 (https:// 가 없으면 붙임, 끝 / 뗌) */
function cognitoDomainUrl(): string {
  const raw = requireFilled('COGNITO_DOMAIN')
  return (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/\/+$/, '')
}

/** 로그아웃 뒤 돌아올 주소: 돌아올 주소(OAUTH_REDIRECT_URI)와 같은 출처의 첫 주소 `/` (PUBLIC_URL/) */
function logoutReturnUrl(): string {
  return new URL('/', requireFilled('OAUTH_REDIRECT_URI')).href
}

/** Cognito 로그아웃 주소 (Cognito는 end_session 대신 /logout?client_id&logout_uri) */
export function cognitoLogoutUrl(): string {
  const q = new URLSearchParams({ client_id: requireFilled('COGNITO_APP_CLIENT_ID'), logout_uri: logoutReturnUrl() })
  return `${cognitoDomainUrl()}/logout?${q.toString()}`
}

function cognitoManager(): UserManager {
  if (!manager) {
    const region = requireFilled('COGNITO_REGION')
    const poolId = requireFilled('COGNITO_USER_POOL_ID')
    manager = new UserManager({
      authority: `https://cognito-idp.${region}.amazonaws.com/${poolId}`,
      client_id: requireFilled('COGNITO_APP_CLIENT_ID'),
      redirect_uri: requireFilled('OAUTH_REDIRECT_URI'),
      response_type: 'code',
      scope: 'openid',
      userStore: new IndexedDbStateStore(),
      automaticSilentRenew: false,
    })
  }
  return manager
}

function idpOf(provider: LoginProvider): string {
  return requireFilled(provider === 'kakao' ? 'COGNITO_IDP_KAKAO' : 'COGNITO_IDP_GOOGLE')
}

/** 로그인한 사용자로 머리글 · 사용자 번호를 이어 붙임 (보낼 목록 · 판 사본이 사용자별로 동작, HL 6.6) */
function attachUser(user: User | null): void {
  currentSub = user?.profile.sub ?? null
  currentClaims = user ? (user.profile as IdTokenClaims) : null
  if (!user) {
    setAccessTokenProvider(null)
    setSessionSubProvider(null)
    setIdTokenClaimsProvider(null)
    return
  }
  setSessionSubProvider(() => currentSub)
  // 21 내 정보 가입 계정 표시 (ID 토큰 identities 클레임, D-24)
  setIdTokenClaimsProvider(() => currentClaims)
  setAccessTokenProvider(async () => {
    const um = cognitoManager()
    let u = await um.getUser()
    if (u?.expired && u.refresh_token) {
      try {
        u = await um.signinSilent()
      } catch {
        u = null
      }
    }
    return u && !u.expired ? u.access_token : null
  })
}

/* ---------------------------------------------------------------- 밖으로 내보내는 것 */

/** 이 기기에 로그인이 남아 있는지 (01 건너뛰기 · 03 판 시작 때 가입 안내 열기) */
export function hasLoginSession(): boolean {
  if (getAuthMode() === 'dev') {
    try {
      const sub = peekDevSub()
      return sub !== null && window.localStorage.getItem(DEV_LOGIN_KEY) === sub
    } catch {
      return false
    }
  }
  return currentSub !== null
}

/** 앱을 열 때 한 번 (화면을 그리기 전): cognito면 기기에 둔 토큰을 읽어 이어 붙임 */
export async function restoreLogin(): Promise<void> {
  if (getAuthMode() !== 'cognito') return
  try {
    const user = await cognitoManager().getUser()
    attachUser(user && (!user.expired || user.refresh_token) ? user : null)
  } catch {
    attachUser(null)
  }
}

/**
 * 로그인 시작
 * - dev: 바로 로그인 표시를 남기고 'done'
 * - cognito: 이어서 할 일을 남기고 Cognito 로그인 화면으로 떠남 ('redirected')
 */
export async function startLogin(provider: LoginProvider, intent: LoginIntent): Promise<'done' | 'redirected'> {
  if (getAuthMode() === 'dev') {
    window.localStorage.setItem(DEV_LOGIN_KEY, resolveDevSub())
    return 'done'
  }
  const idp = idpOf(provider) // 설정이 비면 여기서 LoginConfigError (이어서 할 일은 남기지 않음)
  const um = cognitoManager()
  window.sessionStorage.setItem(INTENT_KEY, JSON.stringify(intent))
  await um.signinRedirect({ extraQueryParams: { identity_provider: idp } })
  return 'redirected'
}

/** 로그인 전에 남긴 이어서 할 일을 꺼냄 (한 번만) */
export function takeLoginIntent(): LoginIntent | null {
  try {
    const raw = window.sessionStorage.getItem(INTENT_KEY)
    window.sessionStorage.removeItem(INTENT_KEY)
    return raw ? (JSON.parse(raw) as LoginIntent) : null
  } catch {
    return null
  }
}

/** /auth/callback: 인가 코드를 토큰으로 바꿈. 실패 · 취소면 false (둘러본 값은 그대로) */
export async function completeLoginCallback(url: string = window.location.href): Promise<boolean> {
  if (getAuthMode() !== 'cognito') return hasLoginSession()
  try {
    const user = await cognitoManager().signinRedirectCallback(url)
    attachUser(user)
    return true
  } catch {
    attachUser(null)
    return false
  }
}

/** 이 기기의 로그인 지움 (22 탈퇴 · 로그아웃 확인 뒤, 기기 저장소 비우기와 함께) */
export async function signOutOnDevice(): Promise<void> {
  try {
    window.localStorage.removeItem(DEV_LOGIN_KEY)
  } catch {
    // 저장소를 못 쓰는 기기
  }
  if (getAuthMode() === 'cognito') {
    await cognitoManager()
      .removeUser()
      .catch(() => undefined)
    attachUser(null)
  }
}

/**
 * 로그아웃 뒤 Cognito 호스트 로그인의 로그인 상태까지 끝냄 (22 탈퇴 끝에 씀)
 * - cognito: Cognito /logout 으로 보냄 (돌아오는 곳은 `/`). 그 전에 이 기기 로그인은 signOutOnDevice로 지워 둘 것
 * - dev · 설정이 빈 값: 보내지 않고 false (호출한 쪽이 앱 안에서 옮김)
 */
export function redirectToCognitoLogout(): boolean {
  if (getAuthMode() !== 'cognito') return false
  try {
    window.location.assign(cognitoLogoutUrl())
    return true
  } catch {
    return false
  }
}

/** 카카오톡 안 인터넷 화면인지 (구글이 로그인을 막을 수 있음, uiux 4-4) */
export function isKakaoInAppBrowser(userAgent: string = navigator.userAgent): boolean {
  return /KAKAOTALK/i.test(userAgent)
}

/** 카카오톡 밖 인터넷 앱으로 이 주소를 여는 주소 (카카오톡 바깥 브라우저 열기 규칙) */
export function kakaoExternalOpenUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`
}

/** 시험용: 모듈 상태 비움 */
export function resetLoginForTest(): void {
  manager = null
  currentSub = null
  currentClaims = null
  authDb = null
}
