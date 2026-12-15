/**
 * G-5 장면 그림 적용 확인 (데브-프론트D): 화면마다 폭 390(오늘 첫 화면은 360×740도) 캡처
 * 캡처: docs/develop/design-compare/feedback-2/illust-applied/
 */
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { addDays, api, apiJoin, apiNewChallenge, apiSetStatus, apiSignup, kstToday, ROOT, shiftPlanToPast, uiLogin, watch, type Account } from './helpers'

const OUT = path.join(ROOT, 'docs', 'develop', 'design-compare', 'feedback-2', 'illust-applied')
const shot = (page: Page, name: string, full = false) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full })

async function planWithMenus(a: Account, menus: Array<{ name: string; imageKey: string | null } | null>) {
  const days = menus.length
  const mealDates = Array.from({ length: days }, (_, i) => addDays(kstToday(), i))
  const s = await api(a, 'POST', '/api/prep/plans', { mealDates, confirmedContainerCount: days, suggestedContainerCount: days, guideRuleNo: 1 })
  expect(s.status, `판 시작 ${JSON.stringify(s.json)}`).toBeLessThan(300)
  const planId: number = s.json?.planId ?? s.json?.plan?.planId
  const containers = []
  for (let i = 0; i < days; i++) {
    const m = menus[i]
    let menu: unknown = null
    if (m) {
      const r = await api(a, 'POST', `/api/prep/plans/${planId}/my-menus`, { name: m.name, imageKey: m.imageKey })
      expect(r.status, `메뉴 ${JSON.stringify(r.json)}`).toBeLessThan(300)
      menu = { myMenuId: r.json.myMenuId }
    }
    containers.push({ containerId: i + 1, mealDayOrder: i + 1, menu })
  }
  const c = await api(a, 'POST', `/api/prep/plans/${planId}/containers`, { containerCount: days, containers })
  expect(c.status, `통 기록 ${JSON.stringify(c.json)}`).toBeLessThan(300)
  return planId
}

const MENUS = [
  { name: '제육볶음', imageKey: 'm-jeyuk' },
  { name: '두부조림', imageKey: 'm-dubu' },
  { name: '감자조림', imageKey: 'm-gamja' },
  { name: '데리야끼 닭다리살', imageKey: 'm-teriyaki' },
  { name: '양배추 달걀볶음', imageKey: 'm-cabbage' },
  { name: '닭가슴살 브로콜리볶음', imageKey: 'm-broccoli' },
  { name: '엄마표 카레', imageKey: null },
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mealroutine.guide.v1', JSON.stringify({ done: [], skipped: true })))
})

test('GC 로그인 전 화면: 01 · 가입 · 로그인 · 없는 화면', async ({ page }) => {
  const w = watch(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /만든 도시락/ })).toBeVisible()
  await page.waitForTimeout(500)
  await shot(page, '01-start')
  await page.setViewportSize({ width: 360, height: 740 })
  await page.waitForTimeout(300)
  await shot(page, '01-start-360x740')
  const btn = await page.getByRole('link', { name: '회원가입' }).boundingBox()
  expect(btn!.y + btn!.height, '01 360x740에서 회원가입 단추가 첫 화면 안').toBeLessThanOrEqual(740)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await page.waitForTimeout(400)
  await shot(page, '23-login')
  await page.goto('/signup')
  await page.waitForTimeout(400)
  await shot(page, '24-signup')
  await page.goto('/no-such-screen')
  await page.waitForTimeout(400)
  await shot(page, '99-notfound')
  expect(w.pageErrors).toEqual([])
})

test('GC 새 회원: 02 · 03 · 20 · 쉬는 오늘 · 불러오기 실패', async ({ page }) => {
  const w = watch(page)
  const A = await apiSignup('ia')
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.goto('/plan/new/days')
  await page.waitForTimeout(700)
  await shot(page, '02-days')
  await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
  await expect(page).toHaveURL(/\/plan\/new\/count/)
  await page.waitForTimeout(500)
  await shot(page, '03-count')
  await page.goto('/history')
  await page.waitForTimeout(600)
  await shot(page, '20-history-empty')
  // 불러오기 실패 (진입점 막음 + 이 기기에 남긴 사본 지움 = 첫 실행 + 끊김)
  await page.evaluate(async () => {
    const dbs = (await indexedDB.databases?.()) ?? []
    await Promise.all(dbs.map((d) => new Promise((ok) => { const r = indexedDB.deleteDatabase(d.name!); r.onsuccess = r.onerror = r.onblocked = () => ok(null) })))
    for (const k of Object.keys(localStorage)) if (k !== 'mealroutine.guide.v1' && !/auth|token|session|login/i.test(k)) localStorage.removeItem(k)
  })
  await page.route('**/api/prep/today*', (r) => r.abort())
  await page.goto('/today')
  await expect(page.getByText('오늘 기록을 불러오지 못했어요')).toBeVisible({ timeout: 20_000 })
  await shot(page, '10-today-offline')
  await page.unroute('**/api/prep/today*')
  await page.route('**/api/prep/plans/current*', (r) => r.abort())
  await page.route('**/api/prep/today*', (r) => r.abort())
  await page.goto('/plan')
  await page.waitForTimeout(3000)
  await shot(page, '13-plan-error')
  expect(w.pageErrors).toEqual([])
})

test('GC 오늘 응원 4단계 · 이번 판 (13)', async ({ page }) => {
  const w = watch(page)
  const A = await apiSignup('ib')
  const planId = await planWithMenus(A, MENUS)
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.waitForTimeout(700)
  await shot(page, '10-today-stage0')
  await page.setViewportSize({ width: 360, height: 740 })
  await page.waitForTimeout(300)
  await shot(page, '10-today-stage0-360x740')
  const eat = await page.getByRole('button', { name: /먹음으로 남기기$/ }).boundingBox()
  expect(eat!.y + eat!.height, '10 360x740에서 먹음 단추가 첫 화면 안').toBeLessThanOrEqual(740)
  await page.setViewportSize({ width: 390, height: 844 })
  const stages: Array<[number, string]> = [[2, 'stage1'], [4, 'stage2'], [6, 'stage3']]
  let done = 0
  for (const [target, name] of stages) {
    while (done < target) {
      done += 1
      expect((await apiSetStatus(A, planId, done, 'EATEN')).status).toBeLessThan(300)
    }
    await page.goto('/today')
    await page.waitForTimeout(900)
    await shot(page, `10-today-${name}`)
  }
  await page.goto('/plan')
  await page.waitForTimeout(800)
  await shot(page, '13-plan')
  expect(w.pageErrors).toEqual([])
})

test('GC 판 돌아보기 18 · 19 · 17 (아쉬움)', async ({ page }) => {
  const w = watch(page)
  const A = await apiSignup('ic')
  const planId = await planWithMenus(A, MENUS.slice(0, 4))
  await apiSetStatus(A, planId, 1, 'EATEN')
  await apiSetStatus(A, planId, 2, 'NOT_EATEN')
  shiftPlanToPast(A.sub, 1, true)
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.goto('/today')
  await page.getByRole('button', { name: '판 돌아보기' }).click()
  await expect(page).toHaveURL(/\/review\/blanks/, { timeout: 15_000 })
  await page.waitForTimeout(500)
  await shot(page, '18-blanks')
  for (let i = 0; i < 6 && !/\/review\/result/.test(page.url()); i++) {
    if (/\/review\/reasons/.test(page.url())) {
      await page.waitForTimeout(900)
      await shot(page, '19-reasons')
    }
    const next = page.getByRole('button', { name: '다음', exact: true })
    await page.waitForTimeout(700)
    if (await next.isVisible().catch(() => false)) await next.click()
  }
  await expect(page).toHaveURL(/\/review\/result/, { timeout: 15_000 })
  await page.waitForTimeout(1200)
  await shot(page, '17-result-miss')
  expect(w.pageErrors).toEqual([])
})

test('GC 판 결과 17 (완주)', async ({ page }) => {
  const w = watch(page)
  const A = await apiSignup('id')
  const planId = await planWithMenus(A, MENUS.slice(0, 3))
  for (const n of [1, 2, 3]) await apiSetStatus(A, planId, n, 'EATEN')
  shiftPlanToPast(A.sub, 1, true)
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.goto('/today')
  await page.getByRole('button', { name: '판 돌아보기' }).click()
  for (let i = 0; i < 6 && !/\/review\/result/.test(page.url()); i++) {
    await page.waitForTimeout(800)
    const next = page.getByRole('button', { name: '다음', exact: true })
    if (await next.isVisible().catch(() => false)) await next.click()
  }
  await expect(page).toHaveURL(/\/review\/result/, { timeout: 15_000 })
  await page.waitForTimeout(1500)
  await shot(page, '17-result-done')
  expect(w.pageErrors).toEqual([])
})

test('GC 반 화면 27', async ({ page }) => {
  const w = watch(page)
  const A = await apiSignup('ie')
  const B = await apiSignup('if')
  const ch = await apiNewChallenge(A, { startOffset: 0, days: 7 })
  expect((await apiJoin(B, ch.challengeId)).status).toBeLessThan(300)
  await planWithMenus(A, MENUS.slice(0, 3))
  await planWithMenus(B, MENUS.slice(3, 6))
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.goto(`/challenge/${ch.challengeId}`)
  await page.waitForTimeout(1200)
  await shot(page, '27-class')
  expect(w.pageErrors).toEqual([])
})
