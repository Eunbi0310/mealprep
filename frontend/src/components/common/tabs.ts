import { PATHS } from '@/router/screens'
import type { IconName } from './icons'

/** 아래 탭 4개 (프로토타입 TABS 그대로: 라벨 · 경로 · 아이콘 · 차례) */
export const TABS: ReadonlyArray<{ id: 'today' | 'plan' | 'review' | 'me'; label: string; to: string; icon: IconName }> = [
  { id: 'today', label: '오늘', to: PATHS.today, icon: 'sun' },
  { id: 'plan', label: '이번 판', to: PATHS.plan, icon: 'calendar' },
  { id: 'review', label: '돌아보기', to: PATHS.history, icon: 'history' },
  { id: 'me', label: '내 정보', to: PATHS.me, icon: 'user' },
]
