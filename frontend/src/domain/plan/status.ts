/**
 * 통 상태 표시 규칙 (uiux 5-6: 색 + 모양 + 글자, 프로토타입 common.js STATUS_*)
 */
import type { IconName } from '@/components/common/icons'
import type { ContainerMenu, ContainerStatus } from './types'

export const STATUS_LABEL: Record<ContainerStatus, string> = {
  UNDECIDED: '안 정함',
  EATEN: '먹음',
  NOT_EATEN: '못 먹음',
  DISCARDED_SPOILED: '상해서 버림',
}

/** CSS 이름 꼬리 (box--{x}, status-chip--{x}) */
export const STATUS_CLASS: Record<ContainerStatus, 'none' | 'eaten' | 'missed' | 'spoiled'> = {
  UNDECIDED: 'none',
  EATEN: 'eaten',
  NOT_EATEN: 'missed',
  DISCARDED_SPOILED: 'spoiled',
}

export const STATUS_ICON: Record<ContainerStatus, IconName> = {
  UNDECIDED: 'circleDashed',
  EATEN: 'check',
  NOT_EATEN: 'minus',
  DISCARDED_SPOILED: 'squareSlash',
}

/** 못 먹음 쪽 두 상태 (11 못 먹음 고르기 줄 차례) */
export const MISS_STATUSES = ['NOT_EATEN', 'DISCARDED_SPOILED'] as const satisfies readonly ContainerStatus[]
export type MissStatus = (typeof MISS_STATUSES)[number]

export const NO_MENU_LABEL = '메뉴 안 붙임'

/** 메뉴 이름 또는 "메뉴 안 붙임" */
export function menuNameOf(menu: ContainerMenu | null | undefined): string {
  return menu?.name?.trim() ? menu.name : NO_MENU_LABEL
}

/** 알림 띠 문구 "4번째 통을 먹음으로 남겼어요" (상태 글자가 모두 받침 ㅁ으로 끝나 "으로") */
export function checkedMessage(containerId: number, status: ContainerStatus): string {
  return `${containerId}번째 통을 ${STATUS_LABEL[status]}으로 남겼어요`
}
