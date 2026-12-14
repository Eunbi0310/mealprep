/**
 * 다시 로그인 요청 (로그인이 풀렸을 때 막다른 길 없애기, 제품 검증 1차 M6)
 * - 라우터 밖(OutboxSyncBridge 알림 띠)에서 누른 "다시 로그인"을 라우터 안(ReloginNavigator)으로 넘김
 * - 이 기기 로그인만 지움. 보낼 목록 · 판 사본 · 사진 등 기기 기록은 지우지 않음 (다시 로그인하면 이어서 보냄)
 */
import { signOutOnDevice } from './login'

type ReloginListener = () => void

const listeners = new Set<ReloginListener>()

/** 다시 로그인 시작: 이 기기 로그인을 지운 뒤 듣는 곳(01로 옮기는 부품)에 알림 */
export async function requestRelogin(): Promise<void> {
  await signOutOnDevice()
  listeners.forEach((listener) => listener())
}

/** 다시 로그인 요청을 들음. 돌려준 함수로 그만 들음 */
export function onReloginRequest(listener: ReloginListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
