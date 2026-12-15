/**
 * 화면 목록 (v1.0 화면 20개 = 경로 화면 14 + 아래 창 6, dev-plan 5장)
 * - 경로는 데브-프론트 초안 3-1 (가정, 구현 때 바꿀 수 있음)
 * - 아래 창(sheet)은 경로 없이 부모 화면 안에서 열림
 * - 빠진 화면: 06·07(조건부). v1.1에서 23·24(가입·로그인)를 더함
 */
export type ScreenLayout = 'tab' | 'step'

export interface RouteScreen {
  id: string
  name: string
  title: string
  path: string
  layout: ScreenLayout
}

export interface SheetScreen {
  id: string
  name: string
  title: string
  /** 이 아래 창을 여는 화면 id */
  openedFrom: string[]
}

export const ROUTE_SCREENS = [
  { id: '01', name: 'start', title: '첫 화면', path: '/', layout: 'step' },
  { id: '23', name: 'signup', title: '회원가입', path: '/signup', layout: 'step' },
  { id: '24', name: 'login', title: '로그인', path: '/login', layout: 'step' },
  { id: '02', name: 'planDays', title: '먹을 날 고르기', path: '/plan/new/days', layout: 'step' },
  { id: '03', name: 'planCount', title: '통 수 정하기', path: '/plan/new/count', layout: 'step' },
  { id: '05', name: 'privacy', title: '개인정보 처리방침', path: '/privacy', layout: 'step' },
  { id: '08', name: 'containers', title: '만든 통 기록', path: '/plan/containers', layout: 'step' },
  { id: '10', name: 'today', title: '오늘', path: '/today', layout: 'tab' },
  { id: '13', name: 'plan', title: '이번 판', path: '/plan', layout: 'tab' },
  { id: '14', name: 'storageGuide', title: '보관 안내 다시 보기', path: '/storage-guide', layout: 'step' },
  { id: '15', name: 'reviewBlanks', title: '빈칸 메우기', path: '/review/blanks', layout: 'step' },
  { id: '16', name: 'reviewReasons', title: '까닭과 양', path: '/review/reasons', layout: 'step' },
  { id: '17', name: 'reviewResult', title: '판 결과', path: '/review/result', layout: 'step' },
  { id: '20', name: 'history', title: '돌아보기', path: '/history', layout: 'tab' },
  { id: '21', name: 'me', title: '내 정보', path: '/me', layout: 'tab' },
  { id: '22', name: 'withdraw', title: '탈퇴 확인', path: '/me/withdraw', layout: 'step' },
  { id: '29', name: 'guide', title: '사용 방법 보기', path: '/me/guide', layout: 'step' },
  { id: '25', name: 'challengeNew', title: '챌린지 만들기', path: '/challenge/new', layout: 'step' },
  { id: '26', name: 'challengeJoin', title: '초대 번호 넣기', path: '/challenge/join', layout: 'step' },
  { id: '30', name: 'catchUp', title: '밀린 체크 한 번에 하기', path: '/catch-up', layout: 'step' },
  { id: '27', name: 'challengeBoard', title: '반 화면', path: '/challenge/:challengeId', layout: 'step' },
] as const satisfies readonly RouteScreen[]

export const SHEET_SCREENS = [
  { id: '04', name: 'trialStart', title: '체험판 시작 안내', openedFrom: ['01'] },
  { id: '09', name: 'myMenu', title: '내 메뉴 이름 적기', openedFrom: ['08'] },
  { id: '11', name: 'missReason', title: '못 먹음 고르기', openedFrom: ['10', '13'] },
  { id: '12', name: 'moreContainers', title: '통을 더 만들었나요', openedFrom: ['10', '13'] },
  { id: '18', name: 'nextPlanDate', title: '다음 판 날짜', openedFrom: ['17'] },
  { id: '19', name: 'notificationConsent', title: '알림 동의', openedFrom: ['18', '21'] },
  { id: '28', name: 'eatenPhoto', title: '먹음 사진', openedFrom: ['10', '13'] },
] as const satisfies readonly SheetScreen[]

export type RouteScreenName = (typeof ROUTE_SCREENS)[number]['name']

/** 화면 이름 → 경로 (화면 사이 이동은 이 표로만 함) */
export const PATHS = Object.fromEntries(ROUTE_SCREENS.map((s) => [s.name, s.path])) as Record<
  RouteScreenName,
  string
>
