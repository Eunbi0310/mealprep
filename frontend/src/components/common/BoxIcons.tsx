/**
 * 통 수 그림 줄 (프로토타입 <mp-box-icons>, 03 통 수 정하기). 도시락 통 24px × 통 수
 * - 늘면 새 칸이 생기는 움직임(is-in) 200ms. 화면 읽기는 건너뜀 (옆 숫자가 같은 말)
 */
import { useState } from 'react'
import { Icon } from './Icon'

export function BoxIcons({ count }: { count: number }) {
  const n = Math.max(0, Math.floor(count))
  const [shown, setShown] = useState<{ n: number; before: number | null }>({ n, before: null })
  if (shown.n !== n) setShown({ n, before: shown.n })
  const before = shown.before
  return (
    <mp-box-icons aria-hidden="true">
      <span className="box-icons">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={`box-icons__one${before !== null && i >= before ? ' is-in' : ''}`}>
            <Icon name="lunchbox" />
          </span>
        ))}
      </span>
    </mp-box-icons>
  )
}
