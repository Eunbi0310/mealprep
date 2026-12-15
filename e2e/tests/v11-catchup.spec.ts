/**
 * 밀린 체크 한 번에 하기(P12) · 판 결과 고치기(P21) 브라우저 시험 (가디언, 2026-12-15)
 * - 근거: UFR-PREP-240 · 350, docs/develop/dev-plan.md 15장. 준비는 API, 사용자가 보는 것은 화면으로 확인
 * - 지난 날이 있는 판은 DB 날짜를 시험용으로 당겨 만듦 (서버 시계를 못 돌리므로)
 */
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { ROOT, api, apiNewChallenge, apiPlanWithContainers, apiSetStatus, apiSignup, containersOf, db, memberInChallenge, saveLog, shot, uiLoginAs, watch, type Watch } from './helpers'

const PIC = (name: string) => path.join(ROOT, '.temp', 'catchup', `${name}.png`)
let w: Watch
test.beforeEach(({ page }) => void (w = watch(page)))
test.afterEach(async ({ page }, info) => {
  await shot(page, info)
  saveLog(info, w, [])
})

/** 진행 중 판의 먹을 날을 k일 앞으로 당김 → 지난 날 k일이 빈 날이 됨 */
function shiftRunningBack(planId: number, k: number): void {
  db(`update prep.plans set meal_dates = (select array_agg(d - ${k} order by d) from unnest(meal_dates) d), started_at = started_at - interval '${k} days' where plan_id=${planId}`)
}
const card = (page: Page) => page.getByText(/돌아왔네요\. 지난 통 \d+개를 한 번에 정할까요/)
const statuses = (planId: number) => containersOf(planId).map((c) => c.status)

test('TC-167 [10·30] 화면: 지난 이틀 비움 → 돌아옴 카드 → 모두 먹음 → 오늘로 돌아오고 카드가 다시 안 뜸', async ({ page }) => {
  const a = await apiSignup('c167')
  const { planId } = await apiPlanWithContainers(a, { days: 5, count: 5 })
  shiftRunningBack(planId, 2)
  await uiLoginAs(page, a)
  await page.goto('/today')
  await expect(card(page)).toContainText('지난 통 2개', { timeout: 15_000 })
  await page.screenshot({ path: PIC('1-card'), fullPage: true })
  await page.getByRole('button', { name: '정하기', exact: true }).click()
  await expect(page).toHaveURL(/\/catch-up$/)
  await expect(page.getByRole('button', { name: '정했어요', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: '모두 먹음' }).click()
  await page.screenshot({ path: PIC('2-all'), fullPage: true })
  const sent = page.waitForResponse((r) => r.url().endsWith('/containers/bulk-status-changes'))
  await page.getByRole('button', { name: '2개 정했어요' }).click()
  expect((await sent).status()).toBe(200)
  await expect(page).toHaveURL(/\/today$/)
  expect(statuses(planId)).toEqual(['EATEN', 'EATEN', 'UNDECIDED', 'UNDECIDED', 'UNDECIDED'])
  await page.reload()
  await expect(page.getByText(/\/ 5통/).first()).toBeVisible({ timeout: 15_000 })
  await expect(card(page)).toHaveCount(0)
  await page.screenshot({ path: PIC('3-after'), fullPage: true })
})

test('TC-168 [10] 화면: "나중에" → 새로 열어도 그날은 안 뜸, 통은 그대로', async ({ page }) => {
  const a = await apiSignup('c168')
  const { planId } = await apiPlanWithContainers(a, { days: 4, count: 4 })
  shiftRunningBack(planId, 2)
  await uiLoginAs(page, a)
  await page.goto('/today')
  await expect(card(page)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: '나중에', exact: true }).click()
  await expect(card(page)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/\/ 4통/).first()).toBeVisible({ timeout: 15_000 })
  await expect(card(page)).toHaveCount(0)
  expect(statuses(planId).every((s) => s === 'UNDECIDED')).toBe(true)
})

test('TC-169 [30] 화면: 반 챌린지 판은 먹음을 고를 수 없고 못 먹음만 남김', async ({ page }) => {
  const host = await apiSignup('c169h')
  const ch = await apiNewChallenge(host)
  const { a, planId } = await memberInChallenge('c169', ch, { days: 5, count: 5 })
  shiftRunningBack(planId, 2)
  await uiLoginAs(page, a)
  await page.goto('/catch-up')
  await expect(page.getByRole('note')).toContainText('사진과 함께', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: '모두 먹음' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: '먹음', exact: true })).toHaveCount(0)
  await page.screenshot({ path: PIC('4-challenge'), fullPage: true })
  await page.getByRole('radio', { name: '못 먹음', exact: true }).first().click()
  await page.getByRole('button', { name: '1개 정했어요' }).click()
  await expect(page).toHaveURL(/\/today$/)
  await expect.poll(() => statuses(planId)[0]).toBe('NOT_EATEN')
})

test('TC-170 [17] 화면: 끝난 판 결과 고치기 → 완료율이 바뀜 → 다음 판을 시작하면 막힘', async ({ page }) => {
  const a = await apiSignup('c170')
  const { planId } = await apiPlanWithContainers(a, { days: 2, count: 2 })
  await apiSetStatus(a, planId, 1, 'EATEN')
  await apiSetStatus(a, planId, 2, 'NOT_EATEN')
  const before = await api(a, 'GET', `/api/prep/plans/${planId}/result`)
  expect(before.status, JSON.stringify(before.json)).toBe(200)
  const confirmed = db(`select confirmed_numbers::text from prep.plan_results where plan_id=${planId}`)
  await uiLoginAs(page, a)
  await page.goto('/review/result')
  await expect(page.getByRole('button', { name: '판 결과 고치기' })).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: PIC('5-result'), fullPage: true })
  await page.getByRole('button', { name: '판 결과 고치기' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('어느 통을 고칠까요?')
  await sheet.getByRole('listitem').nth(1).getByRole('radio', { name: '먹음', exact: true }).click()
  await page.screenshot({ path: PIC('6-sheet') })
  const sent = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith(`/plans/${planId}/result`))
  await sheet.getByRole('button', { name: '이렇게 고치기' }).click()
  const res = await sent
  expect(res.status()).toBe(200)
  expect((await res.json()).numbers.completionRate).toBe(1)
  await expect(page.getByText('판 결과를 고쳤어요').first()).toBeVisible()
  await page.waitForTimeout(800)
  await page.screenshot({ path: PIC('7-corrected'), fullPage: true })
  expect(db(`select confirmed_numbers::text from prep.plan_results where plan_id=${planId}`), '확정 값은 그대로').toBe(confirmed)
  await apiPlanWithContainers(a, { days: 2, count: 2, startOffset: 1 })
  const late = await api(a, 'PATCH', `/api/prep/plans/${planId}/result`, { containerId: 1, newStatus: 'NOT_EATEN' }, { 'Idempotency-Key': crypto.randomUUID() })
  expect(late.status, JSON.stringify(late.json)).toBe(409)
})
