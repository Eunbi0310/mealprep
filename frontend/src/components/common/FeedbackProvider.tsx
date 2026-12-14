/**
 * 알림 띠 · 화면 읽기 알림 · 완료 확인 (프로토타입 MP.toast · MP.announce · MP.showDone)
 * - 알림 띠: 버튼 있으면 5초, 없으면 3초. 아래로 밀면 바로 닫힘. 그림자 1단계는 CSS
 * - 저절로 뜨는 창이 아니라 사용자가 한 일 뒤에만 띄움 (uiux 1-1 원칙 4)
 * - 아래 창(showModal)이 열려 있으면 창 밖은 모두 누를 수 없게 됨(inert). 그래서 알림 띠를 맨 위에 열린 창 안으로 옮겨 그림
 *   → 13 사진 빼기 · 상태 고치기처럼 창을 연 채 띄운 "되돌리기"도 누를 수 있음 (uiux 5-7 알림 띠 (사진 빼기))
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MOTION_MS, prefersReducedMotion } from '@/utils/motion'
import { FeedbackContext, type Feedback, type ToastOptions } from './feedbackContext'

const TOAST_MS = { withAction: 5000, plain: 3000 } as const
const SWIPE_CLOSE_PX = 24
const ANNOUNCE_DELAY_MS = 50

/** 지금 맨 위에 열려 있는 아래 창 (닫히는 중인 창은 뺌). 없으면 null */
function topOpenDialog(): HTMLDialogElement | null {
  if (typeof document === 'undefined') return null
  const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((d) => !d.classList.contains('is-closing'))
  return open.length ? open[open.length - 1] : null
}

/** 열린 아래 창을 따라감: 창이 열리고 닫힐 때마다(open 속성 · is-closing 클래스) 다시 셈 */
function useTopDialog(active: boolean): HTMLDialogElement | null {
  const [top, setTop] = useState<HTMLDialogElement | null>(null)
  useEffect(() => {
    if (!active) return
    const update = () => setTop(topOpenDialog())
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open', 'class'] })
    return () => observer.disconnect()
  }, [active])
  return active ? top : null
}

interface ToastState extends ToastOptions {
  id: number
  message: string
  leaving: boolean
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toastState, setToastState] = useState<ToastState | null>(null)
  const [liveText, setLiveText] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const seq = useRef(0)
  const swipeY = useRef<number | null>(null)

  const hideToast = useCallback(() => {
    window.clearTimeout(timer.current)
    setToastState((t) => (t ? { ...t, leaving: true } : t))
    const id = seq.current
    window.setTimeout(
      () => setToastState((t) => (t && t.id === id && t.leaving ? null : t)),
      prefersReducedMotion() ? 0 : MOTION_MS.toastLeave,
    )
  }, [])

  const toast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      window.clearTimeout(timer.current)
      seq.current += 1
      setToastState({ ...options, id: seq.current, message, leaving: false })
      const duration = options.duration ?? (options.actionText ? TOAST_MS.withAction : TOAST_MS.plain)
      timer.current = window.setTimeout(hideToast, duration)
    },
    [hideToast],
  )

  const announce = useCallback((text: string) => {
    setLiveText('')
    window.setTimeout(() => setLiveText(text), ANNOUNCE_DELAY_MS)
  }, [])

  const showDone = useCallback((text: string, then?: () => void) => {
    setDone(text)
    window.setTimeout(() => {
      setDone(null)
      then?.()
    }, MOTION_MS.doneHold)
  }, [])

  const value = useMemo<Feedback>(() => ({ toast, hideToast, announce, showDone }), [toast, hideToast, announce, showDone])

  // 알림 띠를 밀어 닫을 때 뒤의 아래 창까지 밀려 닫히지 않게 이벤트를 여기서 멈춤
  const onPointerDown = (e: PointerEvent) => {
    e.stopPropagation()
    swipeY.current = e.clientY
  }
  const onPointerUp = (e: PointerEvent) => {
    e.stopPropagation()
    if (swipeY.current !== null && e.clientY - swipeY.current > SWIPE_CLOSE_PX) hideToast()
    swipeY.current = null
  }
  const dialogHost = useTopDialog(toastState !== null)

  const toastWrap = (
    <div className="toast-wrap" role="status" aria-live="polite">
      {toastState && (
        <div
          key={toastState.id}
          className={`toast${toastState.leaving ? ' is-leaving' : ''}`}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <span className="toast__msg">{toastState.message}</span>
          {toastState.actionText && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                const action = toastState.onAction
                hideToast()
                action?.()
              }}
            >
              {toastState.actionText}
            </button>
          )}
        </div>
      )}
    </div>
  )

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {dialogHost ? createPortal(toastWrap, dialogHost) : toastWrap}
      <div className="sr-only" aria-live="polite" role="status">
        {liveText}
      </div>
      {done !== null && (
        <div className="done-overlay" role="status" aria-live="assertive">
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <circle className="done-circle" cx="40" cy="40" r="36" />
            <path className="done-check" d="M24 41 35 52 57 29" />
          </svg>
          <p>{done}</p>
        </div>
      )}
    </FeedbackContext.Provider>
  )
}
