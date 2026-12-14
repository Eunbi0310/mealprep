import { createContext, useContext } from 'react'

export interface ToastOptions {
  /** 알림 띠 오른쪽 버튼 글자 (예: "되돌리기") */
  actionText?: string
  onAction?: () => void
  /** 보이는 시간(ms). 기본: 버튼 있으면 5초, 없으면 3초 (uiux 5-7) */
  duration?: number
}

export interface Feedback {
  /** 알림 띠 하나 (새 띠가 오면 앞 띠는 바로 사라짐) */
  toast: (message: string, options?: ToastOptions) => void
  hideToast: () => void
  /** 화면 읽기 프로그램에 한 줄 알림 (aria-live polite) */
  announce: (text: string) => void
  /** 완료 확인: 원 안 체크 0.8초 뒤 then */
  showDone: (text: string, then?: () => void) => void
}

export const FeedbackContext = createContext<Feedback | null>(null)

export function useFeedback(): Feedback {
  const value = useContext(FeedbackContext)
  if (!value) throw new Error('FeedbackProvider 밖에서 useFeedback을 부름')
  return value
}
