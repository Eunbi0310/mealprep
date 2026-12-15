/**
 * 런타임 설정 읽기 (public/runtime-env.js → window.__runtime_config__)
 * - 값은 tools/generate-runtime-env.sh가 뿌리 .env에서 만듦 (dev-plan 10-6 화면 표)
 * - API 주소는 코드에 적지 않음. 빠진 값은 조용히 넘기지 않고 RuntimeConfigError로 알림
 */

export type ServiceName = 'prep' | 'recipe'
/** token: 서버가 주는 토큰(기본), dev: Prism 목업만 쓸 때 `Bearer dev-{DEV_USER_SUB}` (dev-plan 15-7) */
export type AuthMode = 'dev' | 'token'

export interface RuntimeConfig {
  APP_ENV: string
  APP_VERSION: string
  MOCK_MODE: string // ALLOW: Prism↔실제 API 전환 스위치(가짜 데이터 상수 아님)
  PREP_HOST: string
  RECIPE_HOST: string
  AUTH_MODE: string
  DEV_USER_SUB: string
  FIREBASE_API_KEY: string
  FIREBASE_PROJECT_ID: string
  FIREBASE_APP_ID: string
  FIREBASE_MESSAGING_SENDER_ID: string
  FIREBASE_VAPID_KEY: string
  PRIVACY_POLICY_VERSION: string
  /** 구글 태그 관리자 번호 (GTM-…). 비우면 분석을 켜지 않음 */
  GTM_ID: string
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
  return requireConfig('AUTH_MODE') === 'dev' ? 'dev' : 'token'
}

export function getAppVersion(): string {
  return getRuntimeConfig().APP_VERSION ?? ''
}

export function isMockMode(): boolean {
  return getRuntimeConfig().MOCK_MODE === 'true' // ALLOW: 전환 스위치 읽기
}
