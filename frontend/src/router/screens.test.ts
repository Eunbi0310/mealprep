import { describe, expect, it } from 'vitest'
import { PATHS, ROUTE_SCREENS, SHEET_SCREENS } from './screens'

describe('화면 목록', () => {
  it('v1.0 화면은 20개 (경로 14 + 아래 창 6), 번호·경로가 겹치지 않음', () => {
    expect(ROUTE_SCREENS.length + SHEET_SCREENS.length).toBe(20)
    const ids = [...ROUTE_SCREENS, ...SHEET_SCREENS].map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    const paths = ROUTE_SCREENS.map((s) => s.path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('조건부·v1.1 화면(06·07·23·24)은 없음', () => {
    const ids = [...ROUTE_SCREENS, ...SHEET_SCREENS].map((s) => s.id)
    for (const excluded of ['06', '07', '23', '24']) expect(ids).not.toContain(excluded)
  })

  it('아래 탭 화면은 10·13·20·21', () => {
    expect(ROUTE_SCREENS.filter((s) => s.layout === 'tab').map((s) => s.id)).toEqual(['10', '13', '20', '21'])
    expect(PATHS.today).toBe('/today')
  })
})
