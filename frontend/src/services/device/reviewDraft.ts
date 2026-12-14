/**
 * 판 돌아보기 중간 답 (sessionStorage, 판 번호별)
 * - 15 · 16에서 "뒤로"로 10에 나갔다 와도 고른 답이 남음 (uiux 4-15)
 * - 단계 표시: 15를 거치면 3단계, 빈칸이 없어 건너뛰면 2단계 (프로토타입 mp.reviewSteps)
 * - 17 숫자 올라감은 판마다 한 번 (18에서 돌아와도 다시 올라가지 않음)
 */
import type { DecidedStatus, PortionAnswer, Reason, StandardChange } from '@/domain/review/review'

export const REVIEW_KEY_PREFIX = 'mealprep.review.'

export interface ReviewDraft {
  steps?: 2 | 3
  blankPicks?: Array<[number, DecidedStatus]>
  reasons?: Array<[number, Reason]>
  same?: boolean
  sameReason?: Reason | null
  portion?: PortionAnswer | null
  /** 16까지 마치고 17로 왔는지 (17이 "판 돌아보기" 흐름으로 보임) */
  flow?: boolean
  counted?: boolean
  /** P19 응답: 나만의 기준이 처음 정해짐(SET) · 고쳐짐(UPDATED). 보낼 목록이 받으면 남김 → 17 카드 제목 (m-7) */
  standardChange?: StandardChange
}

function key(planId: number): string {
  return `${REVIEW_KEY_PREFIX}${planId}`
}

export function loadReviewDraft(planId: number | null): ReviewDraft {
  if (planId === null) return {}
  try {
    const raw = window.sessionStorage.getItem(key(planId))
    return raw ? (JSON.parse(raw) as ReviewDraft) : {}
  } catch {
    return {}
  }
}

export function saveReviewDraft(planId: number | null, patch: ReviewDraft): void {
  if (planId === null) return
  try {
    window.sessionStorage.setItem(key(planId), JSON.stringify({ ...loadReviewDraft(planId), ...patch }))
  } catch {
    // 저장소를 못 쓰는 기기: 답은 이 화면 안에서만 남음
  }
}

export function clearReviewDraft(planId: number | null): void {
  if (planId === null) return
  try {
    window.sessionStorage.removeItem(key(planId))
  } catch {
    // 무시
  }
}
