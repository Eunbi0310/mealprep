/**
 * 다음 통 미리 보기 (프로토타입 <mp-next-box>, 10 상태 A)
 * - 누를 수 없는 보기 전용 (통을 고르는 기능 아님, NFR-P3). Tab 초점 없음
 * - next가 null이면 오늘의 통이 이번 판 마지막 통 → 도시락 통 + "이번 판 마지막 통이에요"
 */
import { useEffect, useRef } from 'react'
import { menuNameOf } from '@/domain/plan/status'
import type { ContainerMenu } from '@/domain/plan/types'
import { prefersReducedMotion } from '@/utils/motion'
import { MenuThumb } from './MenuThumb'

interface NextBoxProps {
  next: { containerId: number; menu?: ContainerMenu | null } | null
}

export function NextBox({ next }: NextBoxProps) {
  const key = next ? `${next.containerId}|${next.menu?.name ?? ''}` : 'last'
  const prevKey = useRef(key)
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (prevKey.current === key) return
    prevKey.current = key
    const el = boxRef.current
    if (!el || prefersReducedMotion()) return
    el.classList.remove('is-swap')
    void el.offsetWidth
    el.classList.add('is-swap')
  }, [key])

  const spoken = next ? `다음 통, ${next.containerId}번째 통, ${menuNameOf(next.menu)}` : '이번 판 마지막 통이에요'
  return (
    <mp-next-box>
      <div ref={boxRef} className="next-box" aria-hidden="true">
        <MenuThumb menu={next?.menu ?? null} size={40} />
        <div className="next-box__body">
          {next ? (
            <>
              <p className="next-box__sub">다음 통 · {next.containerId}번째 통</p>
              <p className="next-box__menu">{menuNameOf(next.menu)}</p>
            </>
          ) : (
            <p className="next-box__menu">이번 판 마지막 통이에요</p>
          )}
        </div>
      </div>
      <p className="sr-only">{spoken}</p>
    </mp-next-box>
  )
}
