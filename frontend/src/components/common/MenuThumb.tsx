/**
 * 메뉴 작은 그림 (프로토타입 <mp-menu-thumb>, 64 · 40px)
 * - 그림 열쇠(imageKey)가 있으면 그 그림, 레시피 메뉴는 열쇠가 없으면 이름으로, 나머지 = 첫 글자, 메뉴 안 붙임 = 도시락 통 아이콘
 * - 모르는 열쇠 · null은 첫 글자 (D-83), 옛 메뉴는 이름이 같아도 그림을 짐작해 붙이지 않음 (D-84)
 * - 그림을 못 불러오면 첫 글자 모습으로 (빈 네모·깨진 그림 표시 없음). 꾸밈이라 화면 읽기 건너뜀
 */
import { useState } from 'react'
import type { ContainerMenu } from '@/domain/plan/types'
import { Icon } from './Icon'
import { imageOfKey, MENU_IMAGES } from './menuImages'

/** 40 · 64 기본, 72 · 88은 오늘 화면의 큰 그림 (그 밖의 값은 인라인으로 크기를 줌) */
export type ThumbSize = 40 | 64 | 72 | 88

function firstChar(s: string): string {
  return Array.from(s.trim())[0] ?? ''
}

export function MenuThumb({ menu, size = 64 }: { menu: ContainerMenu | null | undefined; size?: ThumbSize }) {
  const name = menu?.name?.trim() ?? ''
  const src = !name ? undefined : (imageOfKey(menu?.imageKey) ?? (menu?.kind === 'RECIPE' ? MENU_IMAGES[name] : undefined))
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const kind = !name ? 'none' : src && failedSrc !== src ? 'image' : 'mine'
  return (
    <mp-menu-thumb aria-hidden="true">
      <span
        className={`menu-thumb is-${size} menu-thumb--${kind}`}
        style={size === 40 || size === 64 ? undefined : { width: size, height: size, borderRadius: Math.round(size / 4), fontSize: Math.round(size * 0.375) }}
      >
        {kind === 'image' && (
          <img src={src} alt="" width={size} height={size} decoding="async" onError={() => setFailedSrc(src ?? null)} />
        )}
        {kind === 'mine' && <span>{firstChar(name)}</span>}
        {kind === 'none' && <Icon name="lunchbox" />}
      </span>
    </mp-menu-thumb>
  )
}

function menuKey(m: ContainerMenu): string {
  return `${m.kind}|${m.name}|${m.imageKey ?? ''}`
}

/** 메뉴 그림 겹쳐 놓기 (프로토타입 <mp-menu-stack>): 40px를 겹쳐 최대 4개 + "+n", 같은 메뉴는 1번, 없으면 숨김 */
export function MenuStack({ menus, max = 4 }: { menus: ReadonlyArray<ContainerMenu | null | undefined>; max?: number }) {
  const seen = new Set<string>()
  const list: ContainerMenu[] = []
  for (const m of menus) {
    if (!m?.name?.trim()) continue
    const key = menuKey(m)
    if (seen.has(key)) continue
    seen.add(key)
    list.push(m)
  }
  if (!list.length) return null
  const shown = list.slice(0, max)
  const more = list.length - shown.length
  return (
    <mp-menu-stack aria-hidden="true">
      <span className="menu-stack">
        {shown.map((m) => (
          <MenuThumb key={menuKey(m)} menu={m} size={40} />
        ))}
        {more > 0 && <span className="menu-stack__more">+{more}</span>}
      </span>
    </mp-menu-stack>
  )
}
