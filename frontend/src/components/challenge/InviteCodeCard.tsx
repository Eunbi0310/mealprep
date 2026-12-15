/**
 * 초대 번호 카드 (25 만든 뒤 · 27 반 화면, 결정 C-1 · H-3)
 * - 번호를 크게 보여 주고 "번호 복사" · "반에 공유"
 * - "반에 공유"는 창 없이 바로: 휴대폰(손가락 화면 + 공유 기능 Web Share 있음)은 공유 창, 그 밖은 공유 글 복사 + 안내
 *   Web Share에는 본문(text)과 링크(url)를 따로 넘겨 링크가 두 번 들어가지 않게 함. 링크 미리 보기 그림은 서버(nginx)가 한 장으로 줌
 */
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { inviteLink, inviteShareBody, inviteShareText, spacedInviteCode } from '@/domain/challenge/challenge'
import type { ChallengeSummary } from '@/domain/challenge/types'
import { track } from '@/services/analytics/track'

export type InviteShareChallenge = Pick<ChallengeSummary, 'name' | 'inviteCode' | 'startDate' | 'endDate'>

/** 손가락으로 쓰는 화면이고 공유 기능이 있는 기기 */
function canNativeShare(): boolean {
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return touch && typeof navigator.share === 'function'
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function InviteCodeCard({ challenge }: { challenge: InviteShareChallenge }) {
  const { toast, announce } = useFeedback()

  const share = async () => {
    const origin = window.location.origin
    if (canNativeShare()) {
      try {
        await navigator.share({ title: challenge.name, text: inviteShareBody(challenge), url: inviteLink(origin, challenge.inviteCode) })
        track({ name: 'invite_share', params: { share_method: 'share_sheet' } })
        return
      } catch (e) {
        // 공유 창을 닫은 것은 아무 일 없음. 그 밖의 실패만 복사로 넘어감
        if ((e as { name?: string }).name === 'AbortError') return
      }
    }
    const ok = await copyText(inviteShareText(challenge, origin))
    if (ok) track({ name: 'invite_share', params: { share_method: 'copy' } })
    const message = ok ? '초대 글을 복사했어요. 대화방에 붙여 넣어 주세요' : '복사하지 못했어요. 초대 번호를 알려 주세요'
    toast(message)
    announce(message)
  }

  const copyCode = async () => {
    const ok = await copyText(challenge.inviteCode)
    if (ok) track({ name: 'invite_share', params: { share_method: 'copy' } })
    const message = ok ? '초대 번호를 복사했어요' : '복사하지 못했어요. 번호를 눌러 직접 복사해 주세요'
    toast(message)
    announce(message)
  }

  return (
    <section className="card invite-card" aria-labelledby="invite-title">
      <h2 className="t-h3" id="invite-title">
        초대 번호
      </h2>
      <p className="invite-code" aria-label={`초대 번호 ${challenge.inviteCode.split('').join(' ')}`}>
        <span aria-hidden="true">{spacedInviteCode(challenge.inviteCode)}</span>
      </p>
      <div className="btn-pair">
        <button type="button" className="btn btn-secondary" onClick={() => void copyCode()}>
          번호 복사
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void share()}>
          <Icon name="users" />
          반에 공유
        </button>
      </div>
    </section>
  )
}
