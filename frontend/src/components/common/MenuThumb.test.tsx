import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ContainerMenu } from '@/domain/plan/types'
import { MenuStack, MenuThumb } from './MenuThumb'

afterEach(cleanup)

const mine = (name: string, imageKey?: string | null): ContainerMenu => ({
  kind: 'MY_MENU',
  recipeId: null,
  recipeVersion: null,
  name,
  myMenuId: 1,
  imageKey,
})

describe('MenuThumb 그림 열쇠 (G-4)', () => {
  it('열쇠가 있으면 내 메뉴도 그림', () => {
    const { container } = render(<MenuThumb menu={mine('엄마표 제육', 'm-jeyuk')} />)
    expect(container.querySelector('img')).not.toBeNull()
  })
  it('열쇠가 없거나 모르는 열쇠면 첫 글자', () => {
    for (const key of [null, undefined, 'x-unknown']) {
      const { container, unmount } = render(<MenuThumb menu={mine('엄마표 제육', key)} />)
      expect(container.querySelector('img')).toBeNull()
      expect(container.textContent).toBe('엄')
      unmount()
    }
  })
  it('내 메뉴는 이름이 그림 메뉴와 같아도 열쇠 없으면 그림을 짐작해 붙이지 않음 (D-84)', () => {
    const { container } = render(<MenuThumb menu={mine('제육볶음')} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('제')
  })
  it('레시피 메뉴는 열쇠가 없어도 이름으로 그림 (지금처럼)', () => {
    const { container } = render(<MenuThumb menu={{ ...mine('제육볶음'), kind: 'RECIPE' }} />)
    expect(container.querySelector('img')).not.toBeNull()
  })
  it('메뉴가 없으면 도시락 통 아이콘, 그림은 화면 읽기에서 숨김', () => {
    const { container } = render(<MenuThumb menu={null} />)
    expect(container.querySelector('.menu-thumb--none')).not.toBeNull()
    expect(container.querySelector('mp-menu-thumb')?.getAttribute('aria-hidden')).toBe('true')
  })
  it('큰 크기 72 · 88은 크기를 줌, 40 · 64는 기본 모양', () => {
    const big = render(<MenuThumb size={88} menu={mine('밥', 'f-bap')} />)
    const el = big.container.querySelector<HTMLElement>('.menu-thumb')
    expect(el?.style.width).toBe('88px')
    expect(el?.style.height).toBe('88px')
    expect(big.container.querySelector('img')?.getAttribute('width')).toBe('88')
    big.unmount()
    const base = render(<MenuThumb size={64} menu={mine('밥', 'f-bap')} />)
    expect(base.container.querySelector<HTMLElement>('.menu-thumb')?.style.width).toBe('')
  })
})

describe('MenuStack 같은 메뉴 판정에 열쇠도 넣음', () => {
  it('이름이 같아도 그림이 다르면 따로, 같으면 하나', () => {
    const { container } = render(
      <MenuStack menus={[mine('카레', 'f-curry'), mine('카레', 'f-curry'), mine('카레', null), mine('밥', 'f-bap')]} />,
    )
    expect(container.querySelectorAll('.menu-thumb')).toHaveLength(3)
  })
  it('5개 이상이면 4개 + "+n"', () => {
    const { container } = render(<MenuStack menus={['a', 'b', 'c', 'd', 'e', 'f'].map((n) => mine(n))} />)
    expect(container.querySelectorAll('.menu-thumb')).toHaveLength(4)
    expect(container.querySelector('.menu-stack__more')?.textContent).toBe('+2')
  })
})
