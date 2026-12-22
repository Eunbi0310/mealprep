import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsEvent } from './events'

/** 모듈 안 "한 번만" 표시가 시험끼리 섞이지 않게 새로 불러옴 */
async function load() {
  vi.resetModules()
  const [gtm, track, invite] = await Promise.all([import('./gtm'), import('./track'), import('@/services/device/inviteCode')])
  return { ...gtm, ...track, ...invite }
}

const scripts = () => [...document.querySelectorAll<HTMLScriptElement>('script[src*="googletagmanager"]')]
const afterPaint = () => new Promise((resolve) => setTimeout(resolve, 60))
const PLAN_START: AnalyticsEvent = { name: 'plan_start', params: { meal_count: 5, container_count: 5, suggested_count: 5, followed_guide: 'yes' } }

beforeEach(() => {
  delete window.dataLayer
  sessionStorage.clear()
  scripts().forEach((s) => s.remove())
})

afterEach(() => {
  delete window.__runtime_config__
  window.history.replaceState(null, '', '/')
})

describe('GTM 불러오기', () => {
  it.each([undefined, '', 'GTM-', 'gtm-kj9c27cz', 'G-912C278941', 'GTM-ABC"></script>', ' GTM-ABC'])('GTM_ID가 %j면 불러오지 않고 아무것도 넣지 않음', async (id) => {
    window.__runtime_config__ = { GTM_ID: id }
    const a = await load()
    a.startGtm()
    a.track(PLAN_START)
    await afterPaint()
    expect(scripts()).toHaveLength(0)
    expect(window.dataLayer).toBeUndefined()
  })

  it('켜져 있으면 gtm.js를 한 번만, 바로가 아니라 첫 그림 뒤에 붙임', async () => {
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
    const a = await load()
    a.startGtm()
    a.startGtm()
    expect(scripts()).toHaveLength(0)
    expect(window.dataLayer?.slice(1)).toEqual([{ 'gtm.start': expect.any(Number), event: 'gtm.js' }])
    await vi.waitFor(() => expect(scripts()).toHaveLength(1))
    await afterPaint()
    expect(scripts()).toHaveLength(1)
    expect(scripts()[0].src).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-TEST1')
    expect(scripts()[0].async).toBe(true)
  })
})

describe('주소의 번호 지우기', () => {
  it('판·챌린지 번호와 유입 경로가 아닌 값은 지우고 utm은 남김', async () => {
    const { cleanUrl } = await load()
    expect(cleanUrl('https://a.test/review/result?planId=12')).toBe('https://a.test/review/result')
    expect(cleanUrl('https://a.test/challenge/7')).toBe('https://a.test/challenge/0')
    expect(cleanUrl('https://a.test/challenge/join?code=K7M2QX&utm_source=kakao#x')).toBe('https://a.test/challenge/join?utm_source=kakao')
    expect(cleanUrl('')).toBeUndefined()
  })

  it('GTM이 시작되기 전에 지운 주소를 먼저 정해 둠 (arguments 모양)', async () => {
    window.history.replaceState(null, '', '/review/result?planId=12')
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
    const a = await load()
    a.startGtm()
    const first = window.dataLayer?.[0] as ArrayLike<unknown>
    expect(Array.isArray(first)).toBe(false)
    expect(Array.from(first)).toEqual(['set', { page_location: `${window.location.origin}/review/result`, page_referrer: undefined, cookie_domain: 'auto' }])
    await afterPaint() // 늦게 붙는 조각이 다음 시험에 섞이지 않게
  })
})

describe('track', () => {
  it('event_params를 먼저 비우고, 그다음 이벤트와 값(site: app)을 넣음', async () => {
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
    const { track } = await load()
    track(PLAN_START)
    expect(window.dataLayer).toEqual([
      { event_params: null },
      { event: 'plan_start', event_params: { meal_count: 5, container_count: 5, suggested_count: 5, followed_guide: 'yes', site: 'app' } },
    ])
  })

  it('dataLayer가 망가져도 예외를 밖으로 던지지 않음', async () => {
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
    const { track } = await load()
    window.dataLayer = { push: () => { throw new Error('x') } } as unknown as unknown[]
    expect(() => track(PLAN_START)).not.toThrow()
  })

  it('목록 밖 이름 · 값은 컴파일이 안 됨 (typecheck가 확인)', () => {
    // @ts-expect-error 목록에 없는 이벤트
    const a: AnalyticsEvent = { name: 'menu_add', params: {} }
    // @ts-expect-error 목록에 없는 값
    const b: AnalyticsEvent = { name: 'login', params: { method: 'login_id', login_id: 'bab' } }
    // @ts-expect-error 정해 둔 글자만
    const c: AnalyticsEvent = { name: 'app_screen_view', params: { screen_name: '/challenge/31' } }
    expect([a, b, c]).toHaveLength(3)
  })

  it('걸린 초: 0 이상 정수, 연 시각을 모르면 값을 넣지 않음', async () => {
    const { secondsToCheck } = await load()
    expect(secondsToCheck('2026-12-15T12:00:00+09:00', '2026-12-15T12:00:07+09:00')).toEqual({ seconds_to_check: 7 })
    expect(secondsToCheck('2026-12-15T12:00:07+09:00', '2026-12-15T12:00:00+09:00')).toEqual({ seconds_to_check: 0 })
    expect(secondsToCheck(null)).toEqual({})
    expect(secondsToCheck('이상한 값')).toEqual({})
  })

  it('판 결과는 한 방문에서 판마다 한 번. 새로고침(모듈 다시 불러옴) 뒤에도 다시 세지 않고, 판 번호는 안 나감', async () => {
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
    const params = { made_count: 5, eaten_count: 4, completion_rate: 80, opened_from: 'flow' } as const
    const first = await load()
    first.trackPlanResultOnce(90417, params)
    first.trackPlanResultOnce(90417, params)
    const reloaded = await load()
    reloaded.trackPlanResultOnce(90417, params)
    expect(window.dataLayer).toHaveLength(2)
    expect(JSON.stringify(window.dataLayer)).not.toContain('90417')
    reloaded.trackPlanResultOnce(90418, params)
    expect(window.dataLayer).toHaveLength(4)
  })
})

describe('초대 번호 가리기', () => {
  beforeEach(() => {
    window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
  })

  it('초대 링크로 열면 번호만 주소에서 사라지고(다른 값은 그대로) 이 탭에 남음. GTM은 켜짐', async () => {
    window.history.replaceState({ a: 1 }, '', '/challenge/join?utm_source=kakao&code=K7M2QX#top')
    const a = await load()
    a.hideInviteCodeFromUrl()
    expect(window.location.href).not.toContain('K7M2QX')
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/challenge/join?utm_source=kakao#top')
    expect(window.history.state).toEqual({ a: 1 })
    expect(a.loadInviteCode()).toBe('K7M2QX')
    expect(a.activeGtmId()).toBe('GTM-TEST1')
  })

  it('새로고침(번호 없는 주소로 다시 열림) 뒤에도 남고, 지우면 사라짐', async () => {
    window.history.replaceState(null, '', '/Challenge/Join/?code=K7M2QX')
    ;(await load()).hideInviteCodeFromUrl()
    expect(window.location.search).toBe('')
    const reloaded = await load()
    reloaded.hideInviteCodeFromUrl()
    expect(reloaded.loadInviteCode()).toBe('K7M2QX')
    reloaded.clearInviteCode()
    expect(reloaded.loadInviteCode()).toBe('')
  })

  it('다른 화면의 code는 건드리지 않음', async () => {
    window.history.replaceState(null, '', '/today?code=abc')
    const a = await load()
    a.hideInviteCodeFromUrl()
    expect(window.location.search).toBe('?code=abc')
    expect(a.loadInviteCode()).toBe('')
  })

  it('저장소를 못 쓰면 주소를 그대로 두고 그 방문에서는 GTM을 켜지 않음. 앱 안에서는 번호를 이어 씀', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => { throw new Error('막힘') },
      setItem: () => { throw new Error('막힘') },
      removeItem: () => { throw new Error('막힘') },
    })
    window.history.replaceState(null, '', '/challenge/join?code=K7M2QX')
    const a = await load()
    a.hideInviteCodeFromUrl()
    expect(window.location.search).toBe('?code=K7M2QX')
    expect(a.loadInviteCode()).toBe('K7M2QX')
    a.startGtm()
    a.track(PLAN_START)
    await afterPaint()
    expect(scripts()).toHaveLength(0)
    expect(window.dataLayer).toBeUndefined()
  })
})
