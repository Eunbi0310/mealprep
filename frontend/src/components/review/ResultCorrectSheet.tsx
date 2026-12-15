/**
 * 판 결과 고치기 (아래 창, UFR-PREP-350, uiux 4-17 [v1.1])
 * - 통을 하나 골라 새 상태로 바꿈 (먹음 · 못 먹음 · 상해서 버림). 한 번에 한 통, 바꾸면 17의 숫자가 새 값으로 보임
 * - 챌린지 판: 사진 없는 통은 "먹음" 칸을 숨기고 안내 (서버는 409 PHOTO_REQUIRED)
 * - 거절·끊김 문구는 창 안에 탓하지 않는 말로 (부르는 쪽이 정함)
 */
import { useId, useState } from 'react'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Sheet } from '@/components/common/Sheet'
import { ChoiceChips } from '@/components/review/ChoiceChips'
import { menuNameOf, STATUS_LABEL } from '@/domain/plan/status'
import type { SnapshotContainer } from '@/domain/plan/types'
import { BLANK_CHOICES, PHOTO_ON_REVIEW_NOTE, type DecidedStatus } from '@/domain/review/review'

const CHOICES = BLANK_CHOICES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))
const NO_EATEN_CHOICES = CHOICES.filter((c) => c.value !== 'EATEN')

interface ResultCorrectSheetProps {
  open: boolean
  containers: readonly SnapshotContainer[]
  /** 챌린지 판 (사진 없는 통은 먹음으로 못 고침) */
  photoRequired: boolean
  busy: boolean
  error: string | null
  onSubmit: (containerId: number, newStatus: DecidedStatus) => void
  onClose: () => void
}

export function ResultCorrectSheet({ open, containers, photoRequired, busy, error, onSubmit, onClose }: ResultCorrectSheetProps) {
  const titleId = useId()
  const [pick, setPick] = useState<{ containerId: number; status: DecidedStatus } | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) setPick(null)
  }
  const current = pick ? containers.find((c) => c.containerId === pick.containerId) : null
  const changed = !!pick && !!current && current.status !== pick.status

  return (
    <Sheet open={open} onDismiss={onClose} labelledBy={titleId} id="sheet-result-correct">
      <h2 className="sheet__title" id={titleId}>
        어느 통을 고칠까요?
      </h2>
      <p className="t-body2 t-sub">고르면 이번 판 결과가 바로 새로 계산돼요.</p>
      {photoRequired && (
        <p className="card-info t-body2" role="note" style={{ marginTop: 'var(--spacing-m)' }}>
          {PHOTO_ON_REVIEW_NOTE}. 사진이 없는 통은 못 먹음 · 상해서 버림으로만 고칠 수 있어요.
        </p>
      )}
      <ul className="review-cards" aria-label="이번 판의 통">
        {containers.map((c) => {
          const labelId = `correct-${c.containerId}`
          const hideEaten = photoRequired && !c.challengePhotoId
          const shown = pick?.containerId === c.containerId ? pick.status : c.status
          return (
            <li key={c.containerId} className="card-list review-card">
              <div className="review-card__head">
                <MenuThumb menu={c.menu} size={40} />
                <p className="review-card__name" id={labelId}>
                  {c.containerId}번째 통 · {menuNameOf(c.menu)}
                </p>
              </div>
              <ChoiceChips
                className={hideEaten ? 'is-three is-two' : 'is-three'}
                options={hideEaten ? NO_EATEN_CHOICES : CHOICES}
                value={shown === 'UNDECIDED' ? undefined : shown}
                onChange={(s) => setPick({ containerId: c.containerId, status: s })}
                labelledBy={labelId}
                checkMark={false}
              />
            </li>
          )
        })}
      </ul>
      {error && (
        <p className="card-info t-body2" role="alert" style={{ marginTop: 'var(--spacing-m)' }}>
          {error}
        </p>
      )}
      <div className="sheet__actions">
        <button type="button" className="btn btn-primary" disabled={!changed || busy} onClick={() => pick && onSubmit(pick.containerId, pick.status)}>
          {busy ? '고치는 중이에요' : '이렇게 고치기'}
        </button>
        <button type="button" className="btn btn-text" data-sheet-close>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
