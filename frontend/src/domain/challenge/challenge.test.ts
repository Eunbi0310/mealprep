import { describe, expect, it } from 'vitest'
import { ApiError } from '@/services/api/errors'
import {
  alreadyJoinedChallengeId,
  challengeNameBody,
  challengeNameOk,
  challengeBoardPath,
  endDateOf,
  inviteLink,
  inviteShareBody,
  inviteShareText,
  isInviteCodeShape,
  isMemberRequired,
  normalizeInviteCode,
  participantSpoken,
  periodText,
  rankText,
  rateText,
  spacedInviteCode,
  startDateInRange,
} from './challenge'

const sample = { name: '우리 반', inviteCode: 'K7M2QX', startDate: '2026-12-16', endDate: '2026-12-22' }

function apiError(code: string, context: Record<string, unknown> | null = null): ApiError {
  return new ApiError({ status: 409, code: code as never, message: 'm', details: [], context, retryAfterSeconds: null })
}

describe('초대 번호', () => {
  it('빈칸·하이픈을 빼고 대문자로 바꿈 (서버 P24와 같은 처리)', () => {
    expect(normalizeInviteCode(' k7m-2qx ')).toBe('K7M2QX')
    expect(normalizeInviteCode('k7m 2qx')).toBe('K7M2QX')
  })

  it('모양은 영문 대문자·숫자 6 ~ 10자', () => {
    expect(isInviteCodeShape('K7M2QX')).toBe(true)
    expect(isInviteCodeShape('K7M2Q')).toBe(false)
    expect(isInviteCodeShape('k7m2qx')).toBe(false)
    expect(isInviteCodeShape('K7M2QX!')).toBe(false)
  })

  it('세 글자씩 끊어 보여 줌', () => {
    expect(spacedInviteCode('K7M2QX')).toBe('K7M 2QX')
  })

  it('공유 글의 주소는 받은 origin으로 만듦 (코드에 주소 없음)', () => {
    expect(inviteLink('https://a.test', 'K7M2QX')).toBe('https://a.test/challenge/join?code=K7M2QX')
    expect(inviteShareText(sample, 'https://a.test')).toContain('https://a.test/challenge/join?code=K7M2QX')
  })

  it('공유 글은 초대 / 서비스 소개 / 기간 / 초대 번호 / 링크 차례이고 링크가 맨 끝 한 줄에 하나뿐', () => {
    const text = inviteShareText(sample, 'https://a.test')
    const lines = text.split('\n')
    expect(lines).toEqual([
      "'우리 반' 챌린지에 초대해요!",
      'MealRoutine은 만들어 둔 도시락을 끝까지 먹도록 돕는 완주 챌린지예요.',
      '',
      '기간: 12/16 ~ 12/22',
      '초대 번호: K7M2QX',
      '',
      '아래 링크에서 같이 시작해요',
      'https://a.test/challenge/join?code=K7M2QX',
    ])
    expect(text.match(/https?:\/\//g)).toHaveLength(1)
  })

  it('Web Share용 본문에는 링크가 없음 (링크는 url로 따로)', () => {
    expect(inviteShareBody(sample)).not.toContain('http')
  })
})

describe('보여 주는 글자', () => {
  it('완료율·순위는 없으면 "-"', () => {
    expect(rateText(0.6)).toBe('60%')
    expect(rateText(1)).toBe('100%')
    expect(rateText(null)).toBe('-')
    expect(rankText(2)).toBe('2위')
    expect(rankText(null)).toBe('-')
  })

  it('기간 글자', () => {
    expect(periodText({ startDate: '2027-02-01', endDate: '2027-02-07' })).toBe('2/1 ~ 2/7')
  })

  it('화면 읽기 한 줄', () => {
    const row = { participationId: 501, profile: { avatarKey: null, photoId: null }, nickname: '밥심', isMe: false, madeCount: 5, eatenCount: 5, completionRate: 1, rank: 1, planStatus: 'IN_PROGRESS', completed: null, photoCount: 5 } as const
    expect(participantSpoken(row)).toBe('1위 밥심, 5통 중 5통 먹음, 100%, 사진 5장')
    expect(participantSpoken({ ...row, madeCount: 0, eatenCount: 0, completionRate: null, rank: null, photoCount: 0, isMe: true })).toBe('밥심, 나, 아직 만든 통 없음')
  })
})

describe('만들기 날짜', () => {
  it('시작일은 오늘 ~ 오늘 + 30일 안 (경계 포함)', () => {
    expect(startDateInRange('2027-02-01', '2027-02-01', 30)).toBe(true)
    expect(startDateInRange('2027-03-03', '2027-02-01', 30)).toBe(true)
    expect(startDateInRange('2027-03-04', '2027-02-01', 30)).toBe(false)
    expect(startDateInRange('2027-01-31', '2027-02-01', 30)).toBe(false)
  })

  it('끝날 = 시작일 + 일수 - 1', () => {
    expect(endDateOf('2027-02-01', 7)).toBe('2027-02-07')
    expect(endDateOf('2027-02-01', 1)).toBe('2027-02-01')
    expect(endDateOf('2027-02-26', 14)).toBe('2027-03-11')
  })
})

describe('서버 오류 읽기', () => {
  it('체험판 403', () => {
    expect(isMemberRequired(apiError('MEMBER_ACCOUNT_REQUIRED'))).toBe(true)
    expect(isMemberRequired(apiError('CHALLENGE_ENDED'))).toBe(false)
    expect(isMemberRequired(null)).toBe(false)
  })

  it('다른 챌린지 참여 중이면 그 번호', () => {
    expect(alreadyJoinedChallengeId(apiError('CHALLENGE_ALREADY_JOINED', { challengeId: 30 }))).toBe(30)
    expect(alreadyJoinedChallengeId(apiError('CHALLENGE_ALREADY_JOINED', null))).toBeNull()
    expect(alreadyJoinedChallengeId(apiError('CHALLENGE_ENDED', { challengeId: 30 }))).toBeNull()
  })

  it('반 화면 경로', () => {
    expect(challengeBoardPath(31)).toBe('/challenge/31')
  })
})

describe('반 이름', () => {
  it('앞뒤 빈칸을 빼고, 비었으면 null (서버가 기본 이름)', () => {
    expect(challengeNameBody('  수요일반 ')).toBe('수요일반')
    expect(challengeNameBody('   ')).toBeNull()
    expect(challengeNameBody('')).toBeNull()
  })

  it('길이는 앞뒤 빈칸을 뺀 글자 수로 셈 (이모지도 한 글자)', () => {
    expect(challengeNameOk('가'.repeat(40), 40)).toBe(true)
    expect(challengeNameOk('가'.repeat(41), 40)).toBe(false)
    expect(challengeNameOk(' ' + '가'.repeat(40) + ' ', 40)).toBe(true)
    expect(challengeNameOk('🍱'.repeat(40), 40)).toBe(true)
  })
})
