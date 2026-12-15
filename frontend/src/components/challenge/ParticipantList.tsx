/**
 * 27 참여자 목록 (결정 C-2 ~ C-5: 닉네임 · 먹은 통 · 완료율 · 순위 · 사진 수, 몇 명이든 모두)
 * - 순서는 서버가 정한 순위 차례 그대로 (화면이 다시 정렬하지 않음)
 * - 줄 열쇠는 participationId (닉네임이 같은 두 사람도 따로, TC-156). 얼굴은 프로필 그림 (G-2)
 * - 화면 읽기는 한 줄로 합쳐 읽음 (순위 · 닉네임 · 먹은 통 · 완료율 · 사진 수)
 */
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { participantSpoken, rankText, rateText } from '@/domain/challenge/challenge'
import type { ChallengeParticipantRow } from '@/domain/challenge/types'

export function ParticipantList({ rows }: { rows: readonly ChallengeParticipantRow[] }) {
  if (rows.length === 0) {
    return <p className="t-body1 t-sub">아직 참여한 사람이 없어요</p>
  }
  return (
    <ol className="row-list card-list participant-list" aria-label="참여자 순위">
      {rows.map((row) => (
        <li key={row.participationId} className={`participant${row.isMe ? ' is-me' : ''}`}>
          <span className="sr-only">{participantSpoken(row)}</span>
          <span className="participant__rank" aria-hidden="true">
            {rankText(row.rank)}
          </span>
          <ProfileAvatar className="participant__face" profile={row.profile} nickname={row.nickname} size={40} />
          <span className="participant__body" aria-hidden="true">
            <span className="participant__name">
              {row.nickname}
              {row.isMe && <span className="participant__me">나</span>}
              {row.completed === true && <span className="participant__done">완주</span>}
            </span>
            <span className="participant__sub">
              {row.madeCount > 0 ? `${row.madeCount}통 중 ${row.eatenCount}통 먹음 · 사진 ${row.photoCount}장` : '아직 만든 통이 없어요'}
            </span>
          </span>
          <span className="participant__rate" aria-hidden="true">
            {rateText(row.completionRate)}
          </span>
        </li>
      ))}
    </ol>
  )
}
