/**
 * 로그인 상태 입구 (v1.1: 아이디 + 비밀번호 + 서버 토큰, 카카오·구글·Cognito 쓰지 않음)
 * - 실제 토큰 보관·갱신은 tokenSession, 서버 호출은 services/api/authService
 * - 이 파일은 화면·훅이 쓰는 짧은 이름만 모아 둠
 */
import { clearSession, hasSession, logoutSession, restoreSession } from './tokenSession'

/** 이 기기에 로그인이 남아 있는지 (01 건너뛰기 · 판 시작 때 확인) */
export function hasLoginSession(): boolean {
  return hasSession()
}

/** 앱을 열 때 한 번 (화면을 그리기 전): 갱신 쿠키로 접근 토큰을 받아 옴. 실패해도 던지지 않음 */
export async function restoreLogin(): Promise<void> {
  await restoreSession()
}

/** 이 기기의 로그인만 지움 (로그인이 풀렸을 때·탈퇴 뒤). 서버 세션은 건드리지 않음 */
export async function signOutOnDevice(): Promise<void> {
  clearSession()
}

/** 로그아웃 (A05 + 이 기기 로그인 지움). 서버가 못 받으면 던짐 */
export async function signOut(): Promise<void> {
  await logoutSession()
}
