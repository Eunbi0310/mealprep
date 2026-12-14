/**
 * 18 다음 판 날짜 (아래 창, UFR-PREP-400 · 430, uiux 4-18)
 * - "새 판 짜기": 지금 바로 02로 (P22 안 부름, 결정 D-23). 19 알림 동의는 묻지 않음
 * - "쉬었다가 할래요": 화면 숫자는 오늘부터 셈 (제품 검증 1차 M2). 0은 "오늘". 서버로 보낼 때 지난 날 수를 더하는 일은 부르는 쪽
 *   (review.ts nextDaysRuleOf · toServerDays). 고른 일수의 날짜(오늘 + n)를 보임 → "그날 시작할게요"
 * - 고를 수 있는 날이 없으면(판 끝난 지 60일 넘음) "쉬었다가 할래요"를 숨기고 "오늘 바로 새 판" 한 줄
 * - 범위 밖: 빨강 글자 "{최소}일부터 {최대}일 사이로 정해 주세요"(최소 0이면 "오늘부터 …"). 서버 거절 문구는 그대로 보임
 * - 서버가 400 OUT_OF_RANGE context.minDays로 최소를 올리면(날이 바뀜 등) 지금 값도 새 최소로 올림
 */
import { useId, useState } from 'react'
import { Icon } from '@/components/common/Icon'
import { Sheet } from '@/components/common/Sheet'
import { Stepper } from '@/components/common/Stepper'
import { nextDaysErrorText, validateNextDays } from '@/domain/review/review'
import { addDays, formatDate } from '@/utils/kstDate'

/** 고를 수 있는 날이 없을 때 한 줄 (sp-2 6장 제안 3 (나)) */
export const NO_REST_TEXT = '지난 판이 끝난 지 오래돼 오늘 바로 새 판을 짜요'

interface NextPlanSheetProps {
  open: boolean
  /** 처음 보일 화면 일수 (nextDaysRuleOf initial) */
  initialDays: number
  /** 화면에서 고를 수 있는 가장 작은 일수 (0 = 오늘, nextDaysRuleOf min) */
  minDays: number
  /** 화면에서 고를 수 있는 가장 큰 일수 (nextDaysRuleOf max) */
  maxDays: number
  /** "쉬었다가 할래요"를 보임 (고를 수 있는 날이 있을 때) */
  canRest: boolean
  /** 날짜 셈의 바탕 (오늘). 판 끝난 날을 몰라 화면 일수를 믿을 수 없으면 null → 날짜 줄을 숨김 */
  today: string | null
  busy: boolean
  /** 서버 거절 · 끊김 문구 */
  error: string | null
  onNewPlan: () => void
  onDecide: (days: number) => void
  onDismiss: () => void
}

export function NextPlanSheet({
  open,
  initialDays,
  minDays,
  maxDays,
  canRest,
  today,
  busy,
  error,
  onNewPlan,
  onDecide,
  onDismiss,
}: NextPlanSheetProps) {
  const titleId = useId()
  const [days, setDays] = useState(initialDays)
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) setDays(initialDays)
  }
  // 열린 채로 최소가 올라가면(서버 거절 context.minDays) 지금 값도 새 최소까지 올림
  const [seenMin, setSeenMin] = useState(minDays)
  if (seenMin !== minDays) {
    setSeenMin(minDays)
    if (days < minDays) setDays(minDays)
  }
  const range = { min: minDays, max: maxDays }
  const rangeError = validateNextDays(days, range)
  const rangeText = `${nextDaysErrorText(range)}.`

  return (
    <Sheet open={open} onDismiss={() => !busy && onDismiss()} labelledBy={titleId} id="sheet-next">
      <h2 className="sheet__title" id={titleId}>
        다음 판은 언제 시작할까요?
      </h2>
      <div className="sheet__actions" style={{ marginTop: 'var(--spacing-xl)' }}>
        <button type="button" className="btn btn-primary" onClick={onNewPlan} disabled={busy}>
          <span className="with-icon">
            <Icon name="calendarPlus" size={20} />새 판 짜기
          </span>
        </button>
      </div>
      {!canRest && <p className="range-help no-rest">{NO_REST_TEXT}</p>}
      {canRest && (
        <>
          <hr className="divider" style={{ margin: 'var(--spacing-xxl) 0 var(--spacing-l)' }} />
          <p className="t-h3">쉬었다가 할래요</p>
          <div style={{ marginTop: 'var(--spacing-l)' }}>
            <Stepper
              label="다음 판까지 일수"
              min={range.min}
              max={range.max}
              value={days}
              onChange={setDays}
              unit="일 뒤"
              rangeText={rangeText}
              errorText={nextDaysErrorText(range)}
              error={error}
            />
            {today && !rangeError && (
              <p className="next-date" aria-live="polite">
                {days === 0 ? `오늘 · ${formatDate(today)}` : formatDate(addDays(today, days))}
              </p>
            )}
            {/* 범위 안내는 날짜 아래 (uiux 4-18 · 프로토타입 18). 수 맞추기 안 안내는 화면 읽기용으로만 남김 */}
            <p className="range-help" aria-hidden="true">
              {rangeText}
            </p>
          </div>
          <div className="sheet__actions">
            <button
              type="button"
              className={`btn btn-secondary${busy ? ' is-busy' : ''}`}
              aria-label={busy ? '정하는 중이에요' : undefined}
              onClick={() => !rangeError && onDecide(days)}
            >
              그날 시작할게요
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
