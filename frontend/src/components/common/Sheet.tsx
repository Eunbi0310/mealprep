/**
 * 아래 창 (프로토타입 dialog.sheet · MP.openSheet/closeSheet)
 * - 부모가 open으로 열고 닫음. 닫을 때 내려가는 움직임 250ms 뒤 dialog.close()
 * - 손잡이 저절로 붙음. 밖 누르기 · Esc · 아래로 밀기 → onDismiss (사용자가 닫음)
 * - showModal이라 뒤 화면은 누를 수 없고 초점은 창 안에 머묾. 닫히면 브라우저가 앞 초점으로 돌려줌
 */
import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { MOTION_MS, prefersReducedMotion } from '@/utils/motion'

const SWIPE_CLOSE_PX = 60

interface SheetProps {
  open: boolean
  /** 밖 누르기 · Esc · 아래로 밀기 · data-sheet-close 단추 */
  onDismiss: () => void
  /** 완전히 닫힌 뒤 (움직임 끝) */
  onClosed?: () => void
  /** 제목 요소 id (aria-labelledby) */
  labelledBy: string
  id?: string
  className?: string
  children: ReactNode
}

export function Sheet({ open, onDismiss, onClosed, labelledBy, id, className, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const swipeY = useRef<number | null>(null)
  const dismissRef = useRef(onDismiss)
  const closedRef = useRef(onClosed)
  useEffect(() => {
    dismissRef.current = onDismiss
    closedRef.current = onClosed
  })

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open) {
      d.classList.remove('is-closing')
      if (!d.open && typeof d.showModal === 'function') d.showModal()
      return
    }
    if (!d.open) return
    d.classList.add('is-closing')
    const t = window.setTimeout(
      () => {
        d.classList.remove('is-closing')
        d.close()
        closedRef.current?.()
      },
      prefersReducedMotion() ? 0 : MOTION_MS.sheetClose,
    )
    return () => window.clearTimeout(t)
  }, [open])

  // 화면을 떠날 때 열린 창을 닫음 (뒤 화면이 inert로 남지 않게)
  useEffect(() => {
    const d = ref.current
    return () => {
      if (d?.open) d.close()
    }
  }, [])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      dismissRef.current()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [])

  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    const d = ref.current
    if (!d) return
    if ((e.target as Element).closest('[data-sheet-close]')) {
      dismissRef.current()
      return
    }
    if (e.target !== d) return
    const r = d.getBoundingClientRect()
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    if (!inside) dismissRef.current()
  }
  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    const d = ref.current
    if ((e.target as Element).classList.contains('sheet__handle') || d?.scrollTop === 0) swipeY.current = e.clientY
  }
  const onPointerUp = (e: PointerEvent<HTMLDialogElement>) => {
    if (swipeY.current !== null && e.clientY - swipeY.current > SWIPE_CLOSE_PX) dismissRef.current()
    swipeY.current = null
  }

  return (
    <dialog
      ref={ref}
      id={id}
      className={['sheet', className].filter(Boolean).join(' ')}
      aria-labelledby={labelledBy}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <div className="sheet__handle" aria-hidden="true" />
      {children}
    </dialog>
  )
}
