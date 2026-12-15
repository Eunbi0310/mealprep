/**
 * 04 체험판 시작 안내 아래 창 (UFR-PREP-020, uiux 4-4, dev-plan 15-4)
 * - 01 "체험판으로 진행"에서 열림. 처리방침에 동의해야 시작할 수 있음 (14세 확인란 없음, 결정 K-1)
 * - 동의 전에는 시작 단추가 흐림. 누르면 화면 읽기로 "먼저 동의해 주세요"만 알림
 * - 체험판은 이 브라우저에만 기록이 남고, 로그아웃·기록 지우기 뒤에는 다시 들어올 수 없다고 미리 알림.
 *   회원가입하면 그때까지 기록이 그대로 이어짐
 */
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { Sheet } from '@/components/common/Sheet'
import { PATHS } from '@/router/screens'

interface SignupSheetProps {
  open: boolean
  /** 시작 실패 문구 */
  errorText?: string | null
  busy?: boolean
  onDismiss: () => void
  onStart: () => void
}

export const AGREE_FIRST = '개인정보 처리방침에 먼저 동의해 주세요'

export function SignupSheet({ open, errorText, busy, onDismiss, onStart }: SignupSheetProps) {
  const titleId = useId()
  const whyId = useId()
  const { announce } = useFeedback()
  const [agreed, setAgreed] = useState(false)

  const press = () => {
    if (!agreed) {
      announce(AGREE_FIRST)
      return
    }
    if (busy) return
    onStart()
  }

  return (
    <Sheet open={open} onDismiss={onDismiss} labelledBy={titleId} className="login-sheet">
      <div>
        <p className="error-text login-msg" role="alert">
          {errorText && (
            <>
              <Icon name="alert" />
              <span>{errorText}</span>
            </>
          )}
        </p>
        <h2 className="sheet__title" id={titleId}>
          체험판으로 시작해요
        </h2>
        <div className="card-guide t-body2">
          <Icon name="fileText" size={20} />
          <div className="card-guide__body">
            <p>
              <b>이 브라우저에만 기록이 남아요</b>
            </p>
            <p>로그아웃하거나 기록을 지우면 다시 들어올 수 없어요.</p>
            <p>회원가입하면 지금까지 기록이 그대로 이어져요.</p>
          </div>
        </div>
        <label className="check-row card-press">
          <input type="checkbox" name="agreePolicy" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span className="check-mark">
            <Icon name="check" />
          </span>
          <span>개인정보 처리방침에 동의해요 (필수)</span>
        </label>
        <Link className="policy-link" to={PATHS.privacy} state={{ navDir: 'forward' }}>
          개인정보 처리방침 보기
          <Icon name="chevronRight" size={16} />
        </Link>
        <div className="sheet__actions">
          <button
            type="button"
            className={`btn btn-primary${busy ? ' is-busy' : ''}`}
            aria-disabled={!agreed || undefined}
            aria-describedby={whyId}
            onClick={press}
          >
            체험판 시작하기
          </button>
          <span className="sr-only" id={whyId}>
            {agreed ? '' : `누를 수 없음, ${AGREE_FIRST}`}
          </span>
          <button type="button" className="btn btn-text is-sub" data-sheet-close>
            닫기
          </button>
        </div>
      </div>
    </Sheet>
  )
}
