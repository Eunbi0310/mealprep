/**
 * 처음 쓰는 사람 안내 "하나씩 따라하기" (G-6)
 * - 단계마다: 어느 화면(path)에 처음 들어오면, 화면 안의 어디(target, CSS 선택자)를 밝혀서 무슨 말을 하는지
 * - 순서는 실제 쓰는 순서: 먹을 날 고르기 → 통 수 → 만든 통 기록 → 먹음 누르기 → 돌아보기
 * - 선택자는 각 화면 파일의 클래스 이름과 맞춰야 함. 화면을 고쳐 바꾸면 여기와 GuideCoach 시험을 같이 확인
 */
import { PATHS } from '@/router/screens'

export interface GuideStep {
  id: string
  /** 이 화면(경로)에 들어오면 안내가 뜸 */
  path: string
  /** 밝혀 줄 곳 (CSS 선택자) */
  target: string
  title: string
  body: string
  /** 말풍선을 놓을 쪽 먼저 (기본 아래). 아래에 눌러야 할 곳이 이어지는 화면은 위 */
  prefer?: 'below' | 'above'
}

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'days',
    path: PATHS.planDays,
    target: '.cal-card',
    title: '먹을 날을 골라요',
    body: '먹을 날만 눌러 두고, 약속 있는 날은 다시 눌러 빼요.',
  },
  {
    id: 'count',
    path: PATHS.planCount,
    target: '.count-card',
    title: '몇 통 만들지 정해요',
    body: '먹을 날에 맞춰 알려 드려요. 다르게 만들 거라면 숫자를 눌러 바꿔요.',
  },
  {
    id: 'containers',
    path: PATHS.containers,
    target: 'main .card-hero',
    title: '만든 통을 기록해요',
    body: '실제로 담은 통 수를 적어요. 통마다 메뉴 붙이기는 안 해도 돼요.',
  },
  {
    id: 'eat',
    path: PATHS.today,
    target: '.btn-eat',
    title: '먹으면 한 번 눌러요',
    body: '끼니마다 "먹음"만 누르면 끝이에요. 못 먹었다면 옆의 "못 먹음"을 눌러요.',
  },
  {
    id: 'review',
    path: PATHS.history,
    target: '.history-cal',
    title: '돌아보기에서 확인해요',
    body: '달력에서 날을 누르면 먹은 끼니와 남은 통을 돌아볼 수 있어요.',
  },
]

/** 기기에 끝낸 단계를 적어 두는 이름 (localStorage) */
export const GUIDE_STORAGE_KEY = 'mealroutine.guide.v1'

/** 밝혀 줄 곳이 화면에 나타나길 기다리며 다시 찾는 간격(ms) */
export const GUIDE_POLL_MS = 300

/** 말풍선과 화면 가장자리 사이 여백 · 아래 탭이 가리는 높이(px) */
export const GUIDE_EDGE_PX = 8
/** 아래 고정 단추·탭을 못 찾을 때 쓰는 값 (찾으면 그 위 끝까지만 씀) */
export const GUIDE_BOTTOM_RESERVE_PX = 96
export const GUIDE_TOP_RESERVE_PX = 56
