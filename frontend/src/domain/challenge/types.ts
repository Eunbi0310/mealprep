/** 반 챌린지 도메인 형 (prep-service yaml 형을 그대로 씀) */
import type { PrepBody, PrepJson, PrepSchema } from '@/types/api'

export type ChallengeSummary = PrepSchema<'ChallengeSummary'>
export type ChallengeBoard = PrepSchema<'ChallengeProgressResponse'>
export type ChallengeParticipantRow = PrepSchema<'ChallengeParticipantRow'>
export type ChallengePhoto = PrepSchema<'ChallengePhoto'>
export type ChallengePhotoList = PrepSchema<'ChallengePhotoListResponse'>
export type ChallengePeriodStatus = PrepSchema<'ChallengePeriodStatus'>
export type CreateChallengeRequest = PrepBody<'createChallenge'>
export type CreateChallengeResponse = PrepJson<'createChallenge'>
export type JoinChallengeResponse = PrepJson<'joinChallenge'>
export type QuitChallengeResponse = PrepJson<'quitChallenge'>
export type MyChallengeList = PrepJson<'listMyChallenges'>
export type MyChallenge = MyChallengeList['challenges'][number]
export type EatenPhotoResponse = PrepJson<'checkEatenWithPhoto'>
export type ChallengeCalendar = PrepSchema<'ChallengeCalendarResponse'>
export type ChallengeCalendarParticipant = PrepSchema<'ChallengeCalendarParticipant'>
export type ChallengeCalendarDay = PrepSchema<'ChallengeCalendarDay'>
export type ChallengeCalendarMeal = PrepSchema<'ChallengeCalendarMeal'>
