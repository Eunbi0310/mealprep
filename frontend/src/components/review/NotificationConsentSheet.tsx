/**
 * 19 알림 동의 (아래 창, UFR-PREP-410 · 425, uiux 4-19)
 * - 18 "그날 시작할게요" 쪽에서만, P22가 askNotificationConsent=true를 줄 때 한 번 물음
 * - 받을래요 → (알림 되는 기기) 휴대폰 허락 창 → 기기 토큰 → P15 받음
 *   (안 되는 기기) 허락 창 대신 "홈 화면에 추가" 안내 갈래, P15 안 부름 (결정 D-25)
 * - 안 받을래요 · 휴대폰 허락 거절 → P15 안 받음 (예약 안 함, 다음 접속 때 10 상태 C에서 예정일)
 */
import { useId, useState } from 'react'
import { useFeedback } from '@/components/common/feedbackContext'
import { IconMark } from '@/components/common/Icon'
import { Sheet } from '@/components/common/Sheet'
import { useNotificationConsent } from '@/hooks/useReview'
import { ApiError, CLIENT_ERROR_MESSAGES } from '@/services/api/errors'
import { PUSH_FAILED_TEXT, PUSH_UNSUPPORTED_TEXT, requestPushToken } from '@/services/device/push'
import { addDays, formatDate } from '@/utils/kstDate'

interface NotificationConsentSheetProps {
  open: boolean
  /** 다음 판 예정일 (알림은 하루 전) */
  scheduledDate: string | null
  /** 답했거나 닫음 → 부모가 10으로 */
  onDone: () => void
}

type Step = 'ask' | 'unsupported'

export function NotificationConsentSheet({ open, scheduledDate, onDone }: NotificationConsentSheetProps) {
  const titleId = useId()
  const bodyId = useId()
  const { toast } = useFeedback()
  const consent = useNotificationConsent()
  const [step, setStep] = useState<Step>('ask')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const send = async (accepted: boolean, deviceToken: string | null) => {
    try {
      await consent.mutateAsync({ accepted, deviceToken })
      toast(accepted ? '예정일 하루 전에 알려 드릴게요' : '알림 없이 예정일을 오늘 화면에서 보여 드릴게요')
      onDone()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : CLIENT_ERROR_MESSAGES.UNKNOWN_ERROR)
    }
  }

  const onYes = async () => {
    setBusy(true)
    setError(null)
    const result = await requestPushToken()
    if (result.kind === 'token') await send(true, result.token)
    else if (result.kind === 'denied') await send(false, null)
    else if (result.kind === 'unsupported') setStep('unsupported')
    else setError(PUSH_FAILED_TEXT)
    setBusy(false)
  }

  const onNo = async () => {
    setBusy(true)
    setError(null)
    await send(false, null)
    setBusy(false)
  }

  const before = scheduledDate ? formatDate(addDays(scheduledDate, -1), { weekday: false }) : null

  return (
    <Sheet open={open} onDismiss={() => !busy && onDone()} labelledBy={titleId} id="sheet-notify">
      {step === 'ask' ? (
        <>
          <h2 className="sheet__title with-icon" id={titleId}>
            <IconMark name="bell" size={20} />
            <span>예정일 하루 전에 알려 드릴까요?</span>
          </h2>
          <p className="t-body1" id={bodyId} style={{ marginTop: 'var(--spacing-s)' }}>
            {before && <>{before}에 </>}
            <span style={{ fontWeight: 'var(--fw-bold)' }}>"내일 새 판을 시작해 볼까요?"</span>
            <br />
            알림이 한 번 와요. 내 정보에서 언제든 끌 수 있어요.
          </p>
          {error && (
            <p className="error-text" role="alert" style={{ marginTop: 'var(--spacing-m)' }}>
              {error}
            </p>
          )}
          <div className="sheet__actions">
            <button type="button" className={`btn btn-primary${busy ? ' is-busy' : ''}`} onClick={() => void onYes()} disabled={busy}>
              받을래요
            </button>
            <button type="button" className="btn btn-text" onClick={() => void onNo()} disabled={busy}>
              안 받을래요
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 className="sheet__title with-icon" id={titleId}>
            <IconMark name="bell" size={20} />
            <span>홈 화면에 추가하면 알림을 받을 수 있어요</span>
          </h2>
          <p className="t-body1" style={{ marginTop: 'var(--spacing-s)' }}>
            {PUSH_UNSUPPORTED_TEXT}
            <br />
            예정일은 오늘 화면에서 보여 드려요.
          </p>
          <div className="sheet__actions">
            <button type="button" className="btn btn-primary" onClick={onDone}>
              확인
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
