/**
 * 런타임 설정 읽기 (public/runtime-env.js → window.__runtime_config__)
 * - 값은 tools/generate-runtime-env.sh가 뿌리 .env에서 만듦 (dev-plan 10-6 화면 표)
 * - API 주소는 코드에 적지 않음. 빠진 값은 조용히 넘기지 않고 RuntimeConfigError로 알림
 */

export type ServiceName = 'prep' | 'recipe'
export type AuthMode = 'dev' | 'cognito'
export type LoginProvider = 'kakao' | 'google'

export interface RuntimeConfig {
  APP_ENV: string
  APP_VERSION: string
  MOCK_MODE: string // ALLOW: Prism↔실제 API 전환 스위치(가짜 데이터 상수 아님)
  PREP_HOST: string
  RECIPE_HOST: string
  AUTH_MODE: string
  DEV_USER_SUB: string
  DEV_LOGIN_PROVIDER: string
  COGNITO_REGION: string
  COGNITO_USER_POOL_ID: string
  COGNITO_APP_CLIENT_ID: string
  COGNITO_DOMAIN: string
  OAUTH_REDIRECT_URI: string
  COGNITO_IDP_KAKAO: string
  COGNITO_IDP_GOOGLE: string
  FIREBASE_API_KEY: string
  FIREBASE_PROJECT_ID: string
  FIREBASE_APP_ID: string
  FIREBASE_MESSAGING_SENDER_ID: string
  FIREBASE_VAPID_KEY: string
  PRIVACY_POLICY_VERSION: string
}

declare global {
  interface Window {
    __runtime_config__?: Partial<RuntimeConfig>
  }
}

export class RuntimeConfigError extends Error {
  constructor(key: string) {
    super(`런타임 설정 ${key} 값이 없음 (tools/generate-runtime-env.sh 실행 여부 확인)`)
    this.name = 'RuntimeConfigError'
  }
}

const SERVICE_HOST_KEY: Record<ServiceName, 'PREP_HOST' | 'RECIPE_HOST'> = {
  prep: 'PREP_HOST',
  recipe: 'RECIPE_HOST',
}

export function getRuntimeConfig(): Partial<RuntimeConfig> {
  return window.__runtime_config__ ?? {}
}

/** 꼭 있어야 하는 값. 없으면 RuntimeConfigError */
export function requireConfig(key: keyof RuntimeConfig): string {
  const value = getRuntimeConfig()[key]
  if (value === undefined || value === null) {
    throw new RuntimeConfigError(key)
  }
  return value
}

/** 서비스 기본 주소 (끝의 / 는 뗌). yaml 경로에 /api/... 가 들어 있어 경로는 붙이지 않음 */
export function getServiceHost(service: ServiceName): string {
  const key = SERVICE_HOST_KEY[service]
  const host = requireConfig(key)
  if (host.trim() === '') {
    throw new RuntimeConfigError(key)
  }
  return host.replace(/\/+$/, '')
}

export function getAuthMode(): AuthMode {
  return requireConfig('AUTH_MODE') === 'cognito' ? 'cognito' : 'dev'
}

export function getAppVersion(): string {
  return getRuntimeConfig().APP_VERSION ?? ''
}

export function isMockMode(): boolean {
  return getRuntimeConfig().MOCK_MODE === 'true' // ALLOW: 전환 스위치 읽기
}

/**
 * 로그인 버튼으로 보일 곳 (04 가입 안내)
 * - dev: 카카오 · 구글 모두 (흉내 로그인, 동작 그대로)
 * - cognito: 연결 이름(COGNITO_IDP_*)이 빈 값이 아닌 곳만. 카카오 연결이 없으면 구글만 보임
 */
export function getEnabledLoginProviders(): LoginProvider[] {
  if (getAuthMode() === 'dev') return ['kakao', 'google']
  const config = getRuntimeConfig()
  const out: LoginProvider[] = []
  if ((config.COGNITO_IDP_KAKAO ?? '').trim() !== '') out.push('kakao')
  if ((config.COGNITO_IDP_GOOGLE ?? '').trim() !== '') out.push('google')
  return out
}
