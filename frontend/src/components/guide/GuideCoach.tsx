/**
 * 처음 쓰는 사람 따라하기 말풍선 (G-6)
 * - 실제 화면 위에서 그 화면에 처음 들어왔을 때만, 눌러야 할 곳을 테두리로 밝히고 짧은 말풍선을 띄움
 * - 화면을 막지 않음: 어두운 막 없음, 초점을 가져오지 않음, 밝힌 곳은 그대로 눌림 (하루 10초 체크 보호).
 *   말풍선은 밝힌 곳을 가리지 않게 아래 → 위 → 위쪽 순서로 자리를 찾음
 * - "건너뛰기"(남은 안내 모두 안 봄) · "다음"(이 단계 끝, 마지막은 "끝내기"). 밝힌 곳을 직접 눌러도 이 단계는 끝남
 * - 키보드: Esc = 이 단계 닫기, Tab으로 말풍선 단추에 닿음(문서 맨 끝). 화면 읽기: 나타날 때 한 번 읽어 줌(role=status)
 * - 아래 창(dialog)이 열려 있으면 숨김
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router'
import { GUIDE_BOTTOM_RESERVE_PX, GUIDE_EDGE_PX, GUIDE_POLL_MS, GUIDE_TOP_RESERVE_PX } from '@/config/guide'
import { completeStep, currentStep, isRectVisible, placeBubble, skipAll, stepNumber, type Rect } from '@/domain/guide/guide'
import { getGuideState, saveGuideState, subscribeGuideState } from '@/services/device/guideState'
import './guide.css'

function rectOf(el: Element): Rect {
  const r = el.getBoundingClientRect()
  return { top: r.top, left: r.left, width: r.width, height: r.height }
}

export function GuideCoach() {
  const { pathname } = useLocation()
  const state = useSyncExternalStore(subscribeGuideState, getGuideState)
  const step = currentStep(pathname, state)
  const [rect, setRect] = useState<Rect | null>(null)
  const [found, setFound] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [bubbleH, setBubbleH] = useState(140)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const targetRef = useRef<Element | null>(null)

  // 밝힐 곳 찾기 · 자리 따라가기 (화면이 늦게 그려지거나 움직여도 따라감)
  useEffect(() => {
    if (!step) return
    const update = () => {
      const el = document.querySelector(step.target)
      targetRef.current = el
      setFound(!!el)
      const next = el ? rectOf(el) : null
      setRect((prev) => (prev && next && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.height === next.height ? prev : next))
      setBlocked(!!document.querySelector('dialog[open]'))
    }
    update()
    const timer = window.setInterval(update, GUIDE_POLL_MS)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      targetRef.current = null
      setFound(false)
      setRect(null)
    }
  }, [step])

  const finish = useCallback(() => {
    if (step) saveGuideState(completeStep(getGuideState(), step.id))
  }, [step])
  const skip = () => saveGuideState(skipAll(getGuideState()))

  // 밝힌 곳을 직접 누르면 이 단계 끝 (누른 일은 그대로 일어남: 막지 않음)
  useEffect(() => {
    if (!step) return
    const onClick = (e: MouseEvent) => {
      const el = targetRef.current
      if (el && e.target instanceof Node && el.contains(e.target)) finish()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) finish()
    }
    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [step, finish])

  useLayoutEffect(() => {
    const h = bubbleRef.current?.offsetHeight
    if (h && h !== bubbleH) setBubbleH(h)
  }, [step, found, blocked, bubbleH])

  if (!step || !found || blocked) return null
  const { index, total, isLast, next } = stepNumber(step)
  const visible = rect && isRectVisible(rect, window.innerHeight, window.innerWidth)
  // 아래 쪽 한계: 눌러야 하는 고정 단추(아래 단추 · 탭)의 위쪽 끝까지만 씀 (단추는 안 가리고, 글만 있는 띠는 가릴 수 있음)
  const fixedTop = Array.from(document.querySelectorAll('.bottom-cta .btn, app-tabbar'))
    .map((el) => el.getBoundingClientRect().top)
    .filter((t) => t > 0)
  const bottomReserve = fixedTop.length ? window.innerHeight - Math.min(...fixedTop) + GUIDE_EDGE_PX / 2 : GUIDE_BOTTOM_RESERVE_PX
  const place = placeBubble(visible ? rect : null, bubbleH, window.innerHeight, GUIDE_EDGE_PX, GUIDE_TOP_RESERVE_PX, bottomReserve, step.prefer)

  return (
    <>
      {visible && rect && (
        <div
          className="guide-ring"
          aria-hidden="true"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      )}
      <div className="guide-bubble" ref={bubbleRef} data-side={place.side} style={{ top: place.top }} data-guide-bubble>
        <div role="status" className="guide-bubble__text">
          <p className="guide-bubble__step">
            따라하기 {index} / {total}
            {next && <span className="sr-only">{`. 다음 단계: ${next.title}`}</span>}
          </p>
          <p className="guide-bubble__title">{step.title}</p>
          <p className="guide-bubble__body">{step.body}</p>
        </div>
        <div className="guide-bubble__actions">
          <button type="button" className="guide-btn guide-btn--text" onClick={skip}>
            건너뛰기
          </button>
          <button type="button" className="guide-btn guide-btn--next" onClick={finish}>
            {isLast ? '끝내기' : '다음'}
          </button>
        </div>
      </div>
    </>
  )
}
