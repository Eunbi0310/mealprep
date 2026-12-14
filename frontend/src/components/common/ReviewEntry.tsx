/**
 * 판 돌아보기 띠 (프로토타입 <mp-review-entry>, 13 · 20 · 21 맨 위, uiux 5-3)
 * - 판이 끝난 상태(다 정함 · 기간 끝남)일 때만 부모가 놓음
 */
import { useId } from 'react'

interface ReviewEntryProps {
  title: string
  desc: string
  onStart: () => void
}

export function ReviewEntry({ title, desc, onStart }: ReviewEntryProps) {
  const id = useId()
  return (
    <mp-review-entry>
      <section className="card review-entry" aria-labelledby={id}>
        <p className="t-h3" id={id}>
          {title}
        </p>
        <p className="t-body2 t-sub">{desc}</p>
        <button type="button" className="btn btn-primary review-entry__btn" onClick={onStart}>
          판 돌아보기
        </button>
      </section>
    </mp-review-entry>
  )
}
