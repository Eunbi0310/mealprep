import { describe, expect, it } from 'vitest'
import { FOOD_PICKS, imageLabelOfKey, imageOfKey, MENU_IMAGES, MENU_IMAGE_BY_KEY, PICTURE_MENUS } from './menuImages'

const KEY_SHAPE = /^[a-z][a-z0-9-]{0,29}$/

describe('메뉴 그림 열쇠 (G-4)', () => {
  it('그림 메뉴 6개 + 음식 그림 12개, 열쇠는 서버 모양을 지키고 겹치지 않음', () => {
    expect(PICTURE_MENUS).toHaveLength(6)
    expect(FOOD_PICKS).toHaveLength(12)
    const keys = [...PICTURE_MENUS, ...FOOD_PICKS].map((p) => p.key)
    expect(new Set(keys).size).toBe(18)
    for (const k of keys) {
      expect(k).toMatch(KEY_SHAPE)
      expect(imageOfKey(k)).toBeTruthy()
    }
  })
  it('음식 그림 이름(대체 글)이 모두 있고 서로 다름', () => {
    const labels = FOOD_PICKS.map((p) => p.label)
    expect(new Set(labels).size).toBe(12)
    expect(labels.every((l) => l.trim().length > 0)).toBe(true)
  })
  it('모르는 열쇠 · null · 빈 글자는 그림 없음 (첫 글자로 감, D-83)', () => {
    expect(imageOfKey('x-unknown')).toBeUndefined()
    expect(imageOfKey(null)).toBeUndefined()
    expect(imageOfKey('')).toBeUndefined()
    expect(imageLabelOfKey('x-unknown')).toBeNull()
    expect(imageLabelOfKey('f-guk')).toBe('국·찌개')
  })
  it('이름으로 찾는 길(레시피 메뉴)은 6개 그대로', () => {
    expect(Object.keys(MENU_IMAGES)).toHaveLength(6)
    expect(MENU_IMAGES['제육볶음']).toBe(MENU_IMAGE_BY_KEY['m-jeyuk'])
  })
})
