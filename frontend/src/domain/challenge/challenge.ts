/**
 * 반 챌린지 규칙 (v1.1, 결정 C-1 ~ C-8)
 * - 초대 번호: 앞뒤 빈칸 · 하이픈을 빼고 대문자로 (서버 P24와 같은 처리)
 * - 순위는 서버가 정해 줌. 화면은 보여 주기만 함
 * - 공유 글의 주소는 코드에 적지 않고 지금 열린 주소(origin)로 만듦
 */
import { INVITE_CODE_PATTERN, CHALLENGE_JOIN_PATH } from '@/config/challenge'
import type { ApiError } from '@/services/api/errors'
import { addDays, formatShort } from '@/utils/kstDate'
import type { ChallengeParticipantRow, ChallengePeriodStatus, ChallengeSummary } from './types'

export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase()
}

export function isInviteCodeShape(code: string): boolean {
  return INVITE_CODE_PATTERN.test(code)
}

/** 초대 번호 보여 주기: 세 글자씩 끊어 읽기 쉽게 (K7M 2QX) */
export function spacedInviteCode(code: string): string {
  return code.replace(/(.{3})(?=.)/g, '$1 ')
}

export function inviteLink(origin: string, code: string): string {
  return `${origin}${CHALLENGE_JOIN_PATH}?code=${encodeURIComponent(code)}`
}

type InviteShareFields = Pick<ChallengeSummary, 'name' | 'inviteCode' | 'startDate' | 'endDate'>

/** 처음 보는 사람을 위한 서비스 소개 한 줄 (H-4) */
export const SERVICE_INTRO = 'MealRoutine은 만들어 둔 도시락을 끝까지 먹도록 돕는 완주 챌린지예요.'

/**
 * 공유 글 본문 (링크 빼고): 초대 한 줄 / 서비스 소개 한 줄 / 기간 / 초대 번호 / 링크 안내. 링크를 열면 번호가 이미 채워지므로 "번호를 넣으라"는 말은 안 적음 (H-3)
 * - Web Share에는 이 본문을 text로, 링크는 url로 따로 넘김 (공유 앱이 링크를 맨 끝에 한 번만 붙임)
 */
export function inviteShareBody(challenge: InviteShareFields): string {
  return [
    `'${challenge.name}' 챌린지에 초대해요!`,
    SERVICE_INTRO,
    '',
    `기간: ${periodText(challenge)}`,
    `초대 번호: ${challenge.inviteCode}`,
    '',
    '아래 링크에서 같이 시작해요',
  ].join('\n')
}

/** 복사용 공유 글: 본문 + 맨 끝 줄에 링크 하나 (대화방이 링크 미리 보기를 띄우도록) */
export function inviteShareText(challenge: InviteShareFields, origin: string): string {
  return `${inviteShareBody(challenge)}\n${inviteLink(origin, challenge.inviteCode)}`
}

/** 완료율 글자 (만든 통 0이면 "-") */
export function rateText(rate: number | null): string {
  return rate === null ? '-' : `${Math.round(rate * 100)}%`
}

/** 순위 글자 */
export function rankText(rank: number | null): string {
  return rank === null ? '-' : `${rank}위`
}

export function periodText(c: Pick<ChallengeSummary, 'startDate' | 'endDate'>): string {
  return `${formatShort(c.startDate)} ~ ${formatShort(c.endDate)}`
}

export function periodStatusText(status: ChallengePeriodStatus): string {
  switch (status) {
    case 'BEFORE_START':
      return '아직 시작 전이에요'
    case 'IN_PERIOD':
      return '진행 중이에요'
    case 'ENDED':
      return '기간이 끝났어요'
  }
}

/** 한 줄 읽기 (화면 읽기용): "1위 밥심, 5통 중 5통 먹음, 100%" */
export function participantSpoken(row: ChallengeParticipantRow): string {
  const who = row.isMe ? `${row.nickname}, 나` : row.nickname
  if (row.madeCount === 0) return `${who}, 아직 만든 통 없음`
  return `${rankText(row.rank)} ${who}, ${row.madeCount}통 중 ${row.eatenCount}통 먹음, ${rateText(row.completionRate)}, 사진 ${row.photoCount}장`
}

/** 체험판이 만들기 · 참여에서 받는 403 */
export function isMemberRequired(error: unknown): boolean {
  return (error as Partial<ApiError> | null)?.code === 'MEMBER_ACCOUNT_REQUIRED'
}

/** 다른 챌린지에 참여 중이면 그 번호 (409 CHALLENGE_ALREADY_JOINED, context.challengeId) */
export function alreadyJoinedChallengeId(error: unknown): number | null {
  const e = error as Partial<ApiError> | null
  if (e?.code !== 'CHALLENGE_ALREADY_JOINED') return null
  const id = e.context?.challengeId
  return typeof id === 'number' ? id : null
}

/** 시작일 후보 (오늘부터 maxAhead일 뒤까지) 범위 검사 */
export function startDateInRange(startDate: string, today: string, maxAhead: number): boolean {
  return startDate >= today && startDate <= addDays(today, maxAhead)
}

/** 끝날 = 시작일 + 일수 - 1 (서버와 같은 셈, 미리 보여 주기용) */
export function endDateOf(startDate: string, days: number): string {
  return addDays(startDate, days - 1)
}

export const OFFLINE_PHOTO_MESSAGE = '연결되면 다시 눌러 주세요'

/** 반 화면 경로 (router/screens.ts의 27 `/challenge/:challengeId`) */
export function challengeBoardPath(challengeId: number): string {
  return `/challenge/${challengeId}`
}

/** 반 이름 입력 → 보낼 값: 앞뒤 빈칸을 빼고 비었으면 null (서버가 기본 이름을 붙임) */
export function challengeNameBody(raw: string): string | null {
  const name = raw.trim()
  return name === '' ? null : name
}

/** 반 이름 길이 검사 (1 ~ max자, 빈칸은 괜찮음) */
export function challengeNameOk(raw: string, max: number): boolean {
  return Array.from(raw.trim()).length <= max
}
