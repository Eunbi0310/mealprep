import { describe, expect, it } from 'vitest'
import { PATHS, ROUTE_SCREENS, SHEET_SCREENS } from './screens'

describe('화면 목록', () => {
  it('v1.0 화면 20개(경로 14 + 아래 창 6)가 그대로 있고, 번호·경로가 겹치지 않음', () => {
    const ids = [...ROUTE_SCREENS, ...SHEET_SCREENS].map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    const v10 = ['01', '02', '03', '04', '05', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22']
    for (const id of v10) expect(ids).toContain(id)
    const paths = ROUTE_SCREENS.map((s) => s.path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('v1.1 가입(23)·로그인(24)은 경로 화면, 조건부 화면(06·07)은 없음', () => {
    const ids = [...ROUTE_SCREENS, ...SHEET_SCREENS].map((s) => s.id)
    for (const excluded of ['06', '07']) expect(ids).not.toContain(excluded)
    expect(PATHS.signup).toBe('/signup')
    expect(PATHS.login).toBe('/login')
    expect(ROUTE_SCREENS.find((s) => s.id === '23')?.layout).toBe('step')
    expect(ROUTE_SCREENS.find((s) => s.id === '24')?.layout).toBe('step')
  })

  it('아래 탭 화면은 10·13·20·21', () => {
    expect(ROUTE_SCREENS.filter((s) => s.layout === 'tab').map((s) => s.id)).toEqual(['10', '13', '20', '21'])
    expect(PATHS.today).toBe('/today')
  })
})

describe('v1.1 챌린지 화면 (25 ~ 28)', () => {
  it('만들기·초대 번호·반 화면은 경로 화면, 먹음 사진(28)은 10·13에서 여는 아래 창', () => {
    expect(PATHS.challengeNew).toBe('/challenge/new')
    expect(PATHS.challengeJoin).toBe('/challenge/join')
    expect(PATHS.challengeBoard).toBe('/challenge/:challengeId')
    const sheet = SHEET_SCREENS.find((s) => s.id === '28')
    expect(sheet?.openedFrom).toEqual(['10', '13'])
  })
})

describe('G-6 사용 방법 보기 (29)', () => {
  it('내 정보 아래 단계 화면으로 번호 · 경로가 겹치지 않음', () => {
    expect(PATHS.guide).toBe('/me/guide')
    expect(ROUTE_SCREENS.find((s) => s.id === '29')?.layout).toBe('step')
  })
})
