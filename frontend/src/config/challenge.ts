/**
 * 반 챌린지 화면 값 (v1.1, 결정 C-1 · D-61)
 * - 서버 설정 값과 같은 기본값. 서버가 다르게 정하면 만들 때 400으로 알려 줌 (화면은 서버 문구를 그대로 보임)
 * - 초대 번호 모양은 yaml `^[A-Z0-9]{6,10}$` 그대로
 */
export const CHALLENGE_FORM = {
  /** 일수 범위와 처음 골라 둔 값 (1 ~ 14, 기본 7) */
  days: { min: 1, max: 14 },
  defaultDays: 7,
  /** 시작일은 오늘부터 며칠 뒤까지 고를 수 있는지 (오늘 ~ 오늘 + 30일) */
  startMaxAheadDays: 30,
} as const

/** 반 이름 길이 (1 ~ 40자, 비우면 서버가 "우리 반 {일수}일 완주 챌린지"로 정함) */
export const CHALLENGE_NAME_MAX = 40

export const INVITE_CODE_PATTERN = /^[A-Z0-9]{6,10}$/

/** 챌린지 사진 올리기 시간 제한(ms). 사진이 있어 일반 요청(10초)보다 길게 */
export const CHALLENGE_UPLOAD_TIMEOUT_MS = 30_000

/** 반 사진 목록 한 번에 받는 장 수 (P33 기본 30) */
export const CHALLENGE_PHOTO_PAGE_SIZE = 30

/** 초대 링크 경로 (공유 글 `{origin}/challenge/join?code=…`) */
export const CHALLENGE_JOIN_PATH = '/challenge/join'

/** 참여하기 위 안내 (26) */
export const JOIN_VISIBILITY_NOTE = '참여하면 챌린지 판의 먹은 날·메뉴 이름·사진이 같은 반에 보여요'

/** 만들기·참여 화면, 진행 중 판이 있을 때 누르기 전 안내 (H-1) */
export const LINK_RUNNING_PLAN_NOTE = '지금 하고 있는 판도 반에 보여요. 이미 먹은 통·메뉴 이름·찍어 둔 사진이 함께 올라가요'
/** 결과 문구 (P30 · P25 응답 countsFromNextPlan에 맞춤) */
export const LINKED_NOW_TEXT = '하고 있던 판도 바로 반에 보여요'
export const FROM_NEXT_PLAN_TEXT = '다음에 시작하는 판부터 세요'
