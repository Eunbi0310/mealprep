/**
 * 22 탈퇴 확인 (UFR-PREP-040, uiux 4-22)
 * - 확인 1번 (이 화면 자체). 빨강 "탈퇴하기" → P16 DELETE /members/me
 * - 지우는 동안 단추 잠금 + 뒤로 · 다른 화면으로 못 나감 (useBlocker)
 * - 지워지는 것에 반 챌린지에 올린 사진도 적음 (v1.1, 서버에서 지움). 체험판도 같은 화면
 * - 끝나면 이 휴대폰의 기록(판 사본 · 보낼 목록 · 통 사진 · 판 짜기 값 · 앱 값)과 로그인을 지우고 "탈퇴가 끝났어요" → 01
 * - 실패: "탈퇴가 끝나지 않았어요. 다시 눌러 주세요" (기기 기록은 그대로 둠)
 * - 이미 탈퇴된 계정(401 · 404)도 끝난 것으로 보고 기기를 비움
 */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useBlocker, useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { useWithdraw } from '@/hooks/useReview'
import { PATHS } from '@/router/screens'
import { ApiError } from '@/services/api/errors'
import { clearDeviceSub } from '@/store/devSub'
import { signOutOnDevice } from '@/services/auth/login'
import { clearPlanDraftData } from '@/services/device/planDraft'
import { wipeDeviceData } from '@/services/device/wipe'
import './MePage.css'

const ERASED_ITEMS = [
  '판·통·끼니 기록과 판 결과',
  '나만의 기준, 내 메뉴 이름',
  '알림 설정과 예약된 알림',
  '반 챌린지에 올린 먹음 사진 (서버에 있는 사진도)',
  '이 휴대폰에 남은 기록 (통 사진 포함)',
] as const

const FAIL_TEXT = '탈퇴가 끝나지 않았어요. 다시 눌러 주세요'

/** 서버에 계정이 이미 없을 때 (다른 기기에서 탈퇴 · 로그인 끝남) */
function alreadyGone(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 401)
}

export default function WithdrawPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showDone, announce } = useFeedback()
  const withdraw = useWithdraw()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useBlocker(busy)

  const finish = async () => {
    await wipeDeviceData()
    clearPlanDraftData()
    await signOutOnDevice() // 서버는 P16 응답에서 갱신 쿠키까지 지움. 화면은 메모리의 접근 토큰을 버림
    clearDeviceSub() // v1.0 옛 체험 번호가 남아 있어도 다시 쓰지 않음
    queryClient.clear()
    setBusy(false)
    showDone('탈퇴가 끝났어요', () => navigate(PATHS.start, { replace: true, state: { navDir: 'forward' } }))
  }

  const onWithdraw = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    announce('지우는 중이에요')
    try {
      await withdraw.mutateAsync()
    } catch (e) {
      if (!alreadyGone(e)) {
        setBusy(false)
        setError(FAIL_TEXT)
        return
      }
    }
    await finish()
  }

  return (
    <>
      <AppHeader title="탈퇴하기" back={busy ? undefined : PATHS.me} />
      <main id="main" className="page stack-xxl" aria-busy={busy || undefined}>
        <section aria-labelledby="withdraw-title">
          <h2 className="t-h1" id="withdraw-title">
            탈퇴하면 기록이 모두 지워져요
          </h2>
          <p className="t-body1 withdraw-sub">되돌릴 수 없어요.</p>
        </section>
        <section className="card-info" aria-labelledby="erase-title">
          <h3 className="t-h3" id="erase-title">
            지워지는 것
          </h3>
          <ul className="erase-list t-body2 stack-s">
            {ERASED_ITEMS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <p className="t-body2 t-sub">같은 계정으로 다시 오면 처음부터 시작해요.</p>
      </main>
      <BottomCta>
        {error && (
          <p className="error-text withdraw-error" role="alert">
            <Icon name="alert" />
            <span>{error}</span>
          </p>
        )}
        <button
          type="button"
          className={`btn btn-danger${busy ? ' is-busy' : ''}`}
          aria-label={busy ? '지우는 중이에요' : undefined}
          aria-disabled={busy || undefined}
          onClick={() => void onWithdraw()}
        >
          탈퇴하기
        </button>
        {busy ? (
          <p className="busy-note" role="status">
            지우는 중이에요
          </p>
        ) : (
          <button type="button" className="btn btn-text is-sub" onClick={() => navigate(PATHS.me, { state: { navDir: 'back' } })}>
            그만두기
          </button>
        )}
      </BottomCta>
    </>
  )
}
