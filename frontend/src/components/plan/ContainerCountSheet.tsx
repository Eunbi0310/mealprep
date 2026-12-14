/**
 * 12 통을 더 만들었나요 · 13 만든 통 수 고치기 (같은 아래 창, UFR-PREP-160 · 200)
 * - ask: 모든 통을 체크한 판에서 "먹음"을 또 누름 → "더 만들었어요"를 누르면 같은 창에서 fix로 이어짐
 * - fix: 수 맞추기. 체크한 통 수보다 적게 못 줄임. 범위는 P03 ranges.containerCount (서버 설정 값)
 * - ended: 판이 끝남 → 고치지 않고 안내만
 * - 늘린 통은 "안 정함"으로 붙어 오늘의 통이 됨. 저장은 부모가 보낼 목록으로 (기기 먼저)
 */
import { useId, useRef, useState } from 'react'
import { Sheet } from '@/components/common/Sheet'
import './planSheets.css'
import { Stepper } from '@/components/common/Stepper'
import { rangeErrorText, rangeHelpText, suggestedMoreCount, validateContainerCount } from '@/domain/plan/containerCount'
import type { IntRange } from '@/domain/plan/types'

export type CountSheetMode = 'ask' | 'fix' | 'ended'

export const PLAN_ENDED_COUNT_TEXT = '판이 끝났어요. 다음 판 통 수에서 +/- 로 맞춰 주세요'

interface ContainerCountSheetProps {
  open: boolean
  mode: CountSheetMode
  /** 지금 만든 통 수 */
  current: number
  /** 이미 체크한 통 수 (이보다 적게 못 줄임) */
  checked: number
  /** P03 통 수 범위. 아직 못 받았으면 null → 수 맞추기 대신 잠시 기다림 안내 */
  range: IntRange | null
  /** fix 위 작은 설명 (13: 늘린 통은 "안 정함"으로 붙어요) */
  note?: string
  onSubmit: (count: number) => void
  onClose: () => void
}

export function ContainerCountSheet({ open, mode, current, checked, range, note, onSubmit, onClose }: ContainerCountSheetProps) {
  const titleId = useId()
  const startValue = mode === 'ask' && range ? suggestedMoreCount(current, range) : current
  const [step, setStep] = useState<CountSheetMode>(mode)
  const [value, setValue] = useState(startValue)
  const inputRef = useRef<HTMLInputElement>(null)

  // 창을 열 때마다 처음 모양으로 (ask면 지금 수 + 1을 미리 넣음). 그리는 중에 열림 바뀜을 봄
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setStep(mode)
      setValue(startValue)
    }
  }

  const toFix = () => {
    setStep('fix')
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }

  // 묻기로 열었으면 "더 만들었어요" 뒤에도 같은 제목 그대로 (프로토타입 12)
  const title = step === 'ended' ? PLAN_ENDED_COUNT_TEXT : mode === 'ask' ? null : '만든 통 수 고치기'

  return (
    <Sheet open={open} onDismiss={onClose} labelledBy={titleId} id="sheet-more">
      <h2 className="sheet__title" id={titleId}>
        {title ?? (
          <>
            이 판은 {current}통 모두 체크했어요.
            <br />
            통을 더 만들었나요?
          </>
        )}
      </h2>
      {step === 'ask' && (
        <div className="sheet__actions count-sheet__ask">
          <button type="button" className="btn btn-secondary" onClick={toFix}>
            더 만들었어요
          </button>
          <button type="button" className="btn btn-text" onClick={onClose}>
            아니에요
          </button>
        </div>
      )}
      {step === 'fix' && (
        <div className="count-sheet__fix">
          {note && <p className="t-body2 t-sub count-sheet__note">{note}</p>}
          {range ? (
            <>
              <Stepper
                label="만든 통 수"
                min={range.min}
                max={range.max}
                value={value}
                onChange={setValue}
                unit="통"
                rangeText={rangeHelpText(range)}
                errorText={rangeErrorText(range)}
                validate={(n) => validateContainerCount(n, range, checked)}
                inputRef={inputRef}
              />
              <div className="sheet__actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (validateContainerCount(value, range, checked)) return
                    onSubmit(value)
                  }}
                >
                  {value}통으로 고치기
                </button>
                <button type="button" className="btn btn-text" data-sheet-close>
                  닫기
                </button>
              </div>
            </>
          ) : (
            <p className="paused-note" role="status">
              통 수 범위를 불러오는 중이에요
            </p>
          )}
        </div>
      )}
      {step === 'ended' && (
        <div className="sheet__actions">
          <button type="button" className="btn btn-text" data-sheet-close>
            닫기
          </button>
        </div>
      )}
    </Sheet>
  )
}
