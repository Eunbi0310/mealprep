/**
 * 로그인이 풀렸을 때 알림 띠의 "다시 로그인" 단추 (제품 검증 1차 M6, uiux 4-1 · 4-4 다시 로그인)
 * - 누르면 이 기기 로그인을 지우고 01로 감. 01은 다시 로그인 창(04 다시 로그인 모습)을 연 채 보이고,
 *   못 보낸 체크가 있으면 "로그인하면 보내지 못한 체크 n개를 이어서 보내요" 줄을 보임
 * - 보낼 목록에 남은 기록은 지우지 않음 (같은 계정으로 다시 로그인하면 이어서 보냄)
 * - 라우터 밖(OutboxSyncBridge)에서는 requestRelogin()을 부르고, 레이아웃의 ReloginNavigator가 01로 옮김
 */
import { useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router'
import type { ToastOptions } from '@/components/common/feedbackContext'
import { PATHS } from '@/router/screens'
import { signOutOnDevice } from '@/services/auth/login'
import { onReloginRequest, requestRelogin } from '@/services/auth/relogin'

/** 알림 띠 단추 글자 */
export const RELOGIN_ACTION_TEXT = '다시 로그인'

/** 01이 받는 표시: 다시 로그인 창을 연 채 보임 */
export interface StartPageState {
  relogin?: boolean
}

/** 로그인 풀림 알림 띠 옵션 ("다시 로그인" 단추). 라우터 밖에서 씀 (레이아웃의 ReloginNavigator가 01로 옮김) */
export function reloginToastOptions(): ToastOptions {
  return { actionText: RELOGIN_ACTION_TEXT, onAction: () => void requestRelogin() }
}

/** 01 다시 로그인으로 옮김 (라우터 안에서만) */
function useGoRelogin(): () => void {
  const navigate = useNavigate()
  return useCallback(() => {
    const state: StartPageState & { navDir: string } = { navDir: 'fade', relogin: true }
    navigate(PATHS.start, { replace: true, state })
  }, [navigate])
}

/** 레이아웃에 한 번 놓음: 다시 로그인 요청이 오면 01로 */
export function ReloginNavigator() {
  const goRelogin = useGoRelogin()
  useEffect(() => onReloginRequest(goRelogin), [goRelogin])
  return null
}

/** 화면(라우터 안)에서 쓰는 로그인 풀림 알림 띠 옵션: 누르면 이 기기 로그인을 지우고 바로 01 다시 로그인으로 */
export function useReloginToastOptions(): ToastOptions {
  const goRelogin = useGoRelogin()
  return {
    actionText: RELOGIN_ACTION_TEXT,
    onAction: () => {
      void signOutOnDevice().then(goRelogin)
    },
  }
}
