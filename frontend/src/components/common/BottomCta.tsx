import { Children, useEffect, useRef, type ReactNode } from 'react'

/**
 * 단계 화면 아래 고정 버튼 (프로토타입 <div class="bottom-cta">)
 * - 본문 아래 여백 body.has-cta(버튼 2개면 has-cta-2)를 저절로 붙였다 뗌
 * - 실제 키를 재어 body에 --cta-h로 넘김: 글꼴을 크게 키운 기기에서도 본문 끝이 버튼 뒤에 숨지 않게 (global.css)
 */
export function BottomCta({ children, spaced }: { children: ReactNode; spaced?: boolean }) {
  const two = Children.count(children) > 1
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    document.body.classList.add('has-cta')
    if (two) document.body.classList.add('has-cta-2')
    return () => document.body.classList.remove('has-cta', 'has-cta-2')
  }, [two])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => document.body.style.setProperty('--cta-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    set()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      document.body.style.removeProperty('--cta-h')
    }
  }, [])
  return (
    <div className={spaced ? 'bottom-cta bottom-cta--gap' : 'bottom-cta'} ref={ref}>
      {children}
    </div>
  )
}
