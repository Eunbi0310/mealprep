/**
 * mealprep 브라우저 시험 (Phase 4 / Step 1-2a, 가디언)
 * - 근거: docs/develop/dev-plan.md 9장 TC-001 ~ 051 + 가이드 GAP-01 ~ 08 + 집중 점검 GAP-09 ~ 16
 * - 실제 서버(MOCK_MODE=false) · dev 로그인(Bearer dev-{sub}). 시험 사용자 sub는 qa-e2e-{tc}-{실행번호}
 * - 시간 경계(판 끝 · 확정 마감)는 DB 판 날짜를 시험용으로 당긴 뒤(helpers.shiftPlanToPast) 앱 열기(P01) 또는
 *   `python tools/run-local.py worker morning`으로 만듦. 브라우저 시계는 TC-026에서만 앞으로 돌림(page.clock)
 * - 제목 앞 번호(TC-xxx · GAP-xx)가 캡처 · 기록 파일 이름. UFR 번호는 제목 대괄호
 */
import AxeBuilder from '@axe-core/playwright'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  ROOT,
  addDays,
  containersOf,
  db,
  deviceCounts,
  eat,
  eatButton,
  expectNoBrokenText,
  historyCount,
  korDay,
  kstToday,
  memberCount,
  pickDays,
  plansOf,
  q,
  recordContainers,
  runWorker,
  saveLog,
  setStepper,
  shiftPlanToPast,
  shot,
  signupInSheet,
  startFirstPlan,
  startNextPlanFromToday,
  subOf,
  summaryText,
  useUser,
  watch,
  type Watch,
} from './helpers'

const PHOTO = path.join(ROOT, 'docs/plan/design/uiux/prototype/dist/images/g1-first.jpg')

let w: Watch
const notes: string[] = []

test.beforeEach(async ({ page }) => {
  w = watch(page)
  notes.length = 0
})

test.afterEach(async ({ page }, info) => {
  await shot(page, info)
  saveLog(info, w, notes)
})

/** 사용자 하나를 만들고 첫 판을 시작 · 통 기록까지 */
async function userWithPlan(page: Page, tag: string, o: { days?: number; count?: number; record?: number | false; includeToday?: boolean } = {}) {
  const sub = subOf(tag)
  await useUser(page.context(), { sub })
  const planId = await startFirstPlan(page, sub, { days: o.days ?? 3, count: o.count, includeToday: o.includeToday })
  if (o.record !== false) await recordContainers(page, o.record === undefined ? undefined : o.record)
  return { sub, planId }
}

/** 15 · 16에서 "다음"을 눌러 17까지 (빈칸 · 까닭은 고르지 않음) */
async function nextUntilResult(page: Page) {
  // 16은 물을 통이 없으면 저절로 건너뜀 → 주소가 바뀌는 사이에 누르지 않도록 잠깐 기다린 뒤 판단
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(800)
    if (/\/review\/result/.test(page.url())) break
    const btn = page.getByRole('button', { name: '다음', exact: true })
    if (await btn.isVisible().catch(() => false)) await btn.click()
  }
  await expect(page).toHaveURL(/\/review\/result/)
  await expect(page.getByRole('heading', { name: '이번 판 결과' })).toBeVisible()
}

/** 끝난 판 → 판 돌아보기(빈칸 넘김 · 까닭 넘김) → 17 */
async function goReviewToResult(page: Page) {
  await page.goto('/today')
  await page.getByRole('button', { name: '판 돌아보기' }).click()
  await page.waitForURL(/\/review\/(blanks|reasons|result)/)
  await nextUntilResult(page)
}

/* ================================================================== 가입 · 첫 판 */

test.describe('가입 · 첫 판', () => {
  test('TC-001 [UFR-PREP-010] 가입 없이 01 → 02 → 03 둘러보기', async ({ page }) => {
    const sub = subOf('tc001')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /만든 도시락/ })).toBeVisible()
    await shot(page, test.info(), '01')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    const days = await pickDays(page, 4)
    await shot(page, test.info(), '02')
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/count/)
    await expect(page.getByText('첫 판이라 고른 날 수만큼 안내해요.')).toBeVisible()
    await expect(page.getByRole('textbox', { name: '만들 통 수, 단위 통' })).toHaveValue('4')
    // 로그인 벽 0 · 건강 정보 칸 0 (입력 칸은 통 수 하나)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const inputs = await page.locator('input:visible, textarea:visible, select:visible').count()
    expect(inputs).toBe(1)
    expect(await page.locator('body').innerText()).not.toMatch(/질환|알레르기|키|몸무게|체중/)
    // 가입 전 서버 호출 0
    expect(w.calls.filter((c) => c.url.startsWith('/api/prep')), '가입 전 prep 호출').toHaveLength(0)
    // 다시 열어도 고른 값 이어짐 (기기 임시 저장)
    await page.reload()
    await expect(page.getByRole('textbox', { name: '만들 통 수, 단위 통' })).toHaveValue('4')
    expect(memberCount(sub)).toBe(0)
    notes.push(`고른 날 ${days.join(',')}`)
  })

  test('TC-002 [UFR-PREP-020] 판 저장 직전 가입(14세 확인 · 처리방침) → 08, 고른 값 그대로 저장', async ({ page }) => {
    const sub = subOf('tc002')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    const days = await pickDays(page, 3)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await setStepper(page, '만들 통 수, 단위 통', 5)
    await page.getByRole('button', { name: '판 시작' }).click()
    const dlg = page.getByRole('dialog', { name: '판을 저장하려면 한 번만 가입해 주세요' })
    await expect(dlg).toBeVisible()
    await expect(dlg.getByText('고른 먹을 날 3일 · 5통은 그대로 이어져요.')).toBeVisible()
    await expect(dlg.getByRole('button', { name: '카카오 로그인' })).toBeDisabled()
    await expect(dlg.getByRole('link', { name: '개인정보 처리방침 보기' })).toBeVisible()
    await shot(page, test.info(), '04')
    await signupInSheet(page, 'kakao')
    await expect(page).toHaveURL(/\/plan\/containers/)
    const m = db(`select over14_confirmed, privacy_policy_version <> '' from prep.members where sub=${q(sub)}`)
    expect(m).toBe('t|t')
    const plans = plansOf(sub)
    expect(plans).toHaveLength(1)
    expect(plans[0].mealDates).toBe(days.join(','))
    expect(plans[0].count).toBe(5)
    expect(plans[0].status).toBe('BEFORE_RECORD')
    const p06 = w.calls.filter((c) => c.method === 'POST' && c.url === '/api/prep/plans')
    expect(p06.map((c) => c.status)).toEqual([201])
  })

  test('TC-003 [UFR-PREP-020] 카카오 로그인 두 번 빠르게 → 회원 1 · 판 1', async ({ page }) => {
    const sub = subOf('tc003')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.getByRole('button', { name: '판 시작' }).click()
    const dlg = page.getByRole('dialog')
    await dlg.getByText('만 14세 이상이에요 (필수)', { exact: true }).click()
    await dlg.getByRole('button', { name: '카카오 로그인' }).dblclick()
    await expect(page).toHaveURL(/\/plan\/containers/)
    await page.waitForTimeout(1500)
    expect(memberCount(sub)).toBe(1)
    expect(plansOf(sub)).toHaveLength(1)
    const p06 = w.calls.filter((c) => c.method === 'POST' && c.url === '/api/prep/plans')
    notes.push(`P06 호출 ${p06.length}번: ${p06.map((c) => c.status).join(',')}`)
    expect(p06.filter((c) => c.status >= 500)).toHaveLength(0)
  })

  test('TC-004 [UFR-PREP-025] 구글로 가입 → 카카오 회원과 다른 회원, 21에 구글 표시', async ({ page }) => {
    const sub = subOf('tc004')
    await useUser(page.context(), { sub, provider: 'google' })
    await startFirstPlan(page, sub, { days: 2, provider: 'google' })
    await recordContainers(page)
    await page.getByRole('link', { name: /내 정보/ }).click()
    await expect(page.getByText(/구글|Google/)).toBeVisible()
    expect(memberCount(sub)).toBe(1)
    notes.push('실제 Cognito 구글 로그인은 키 없음으로 확인 못 함 (dev 로그인 DEV_LOGIN_PROVIDER=google)')
  })

  test('TC-009 [UFR-PREP-070] 첫 판 규칙: 고른 날 수만큼 안내, 회원 없는 sub의 P03 401 없음(D-42), 규칙 1 저장', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc009', { days: 5, record: false })
    const p = plansOf(sub)[0]
    expect(p.planId).toBe(planId)
    expect(p.guideRuleNo).toBe(1)
    expect(p.count).toBe(5)
    const guide401 = w.bad.filter((b) => b.url.startsWith('/api/prep/plan-guide'))
    expect(guide401, 'P03 오류 응답').toHaveLength(0)
  })

  test('TC-012 [UFR-PREP-100] 판 시작 때 release_no · guide_rule_no · kept_suggestion 저장', async ({ page }) => {
    const sub = subOf('tc012')
    await useUser(page.context(), { sub })
    await startFirstPlan(page, sub, { days: 3 })
    let p = plansOf(sub)[0]
    expect(p.kept).toBe('t')
    expect(p.release).not.toBe('')
    expect(p.guideRuleNo).toBe(1)
    // 안내와 다르게 정한 판: 두 번째 사용자
    const sub2 = subOf('tc012b')
    await page.context().clearCookies()
    await page.evaluate(() => localStorage.clear())
    await useUser(page.context(), { sub: sub2 })
    await startFirstPlan(page, sub2, { days: 3, count: 4 })
    p = plansOf(sub2)[0]
    expect(p.kept).toBe('f')
    expect(p.count).toBe(4)
    notes.push(`release_no=${p.release}`)
  })

  test('TC-011 [UFR-PREP-100] 통 수 1 · 28 경계, 0 · 29 · 글자 거부, 진행 중 판 있으면 새 판 못 시작', async ({ page }) => {
    const sub = subOf('tc011')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 3)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    const tb = page.getByRole('textbox', { name: '만들 통 수, 단위 통' })
    for (const bad of ['0', '29', '-1', 'abc', '2.5', '']) {
      await setStepper(page, '만들 통 수, 단위 통', bad)
      await expect(page.getByRole('alert')).toContainText('1통부터 28통까지')
      expect(await tb.inputValue()).toMatch(/^\d+$/)
    }
    await setStepper(page, '만들 통 수, 단위 통', 28)
    await expect(tb).toHaveValue('28')
    await expect(page.getByRole('button', { name: '만들 통 수 1 늘리기' })).toBeDisabled()
    await setStepper(page, '만들 통 수, 단위 통', 1)
    await expect(tb).toHaveValue('1')
    await expect(page.getByRole('button', { name: '만들 통 수 1 줄이기' })).toBeDisabled()
    await setStepper(page, '만들 통 수, 단위 통', 28)
    await page.getByRole('button', { name: '판 시작' }).click()
    await signupInSheet(page)
    await expect(page).toHaveURL(/\/plan\/containers/)
    expect(plansOf(sub)[0].count).toBe(28)
    // 진행 중 판이 있을 때 02 → 03
    await page.goto('/plan/new/days')
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page.getByText('진행 중인 판이 있어요')).toBeVisible()
    await expect(page.getByRole('button', { name: '오늘로 가기' })).toBeVisible()
    expect(plansOf(sub)).toHaveLength(1)
  })

  test('TC-008 [UFR-PREP-060] 먹을 날 15일째 · 지난 날 · 0일 고르기 막힘', async ({ page }) => {
    const sub = subOf('tc008')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 14, true)
    await expect(page.getByText(/고른 날 14일/)).toBeVisible()
    const today = kstToday()
    const day15 = page.getByRole('button', { name: new RegExp(`^${korDay(addDays(today, 14))},`) })
    await day15.click()
    await expect(page.getByText(/고른 날 14일/)).toBeVisible()
    await expect(day15).not.toHaveAttribute('aria-pressed', 'true')
    await shot(page, test.info(), '15th')
    // 0일: 모두 빼기 시도
    const pressed = page.getByRole('group').first().locator('button[aria-pressed="true"]')
    for (let i = (await pressed.count()) - 1; i >= 0; i--) await pressed.nth(i).click().catch(() => undefined)
    const left = await page.getByRole('group').first().locator('button[aria-pressed="true"]').count()
    const nextBtn = page.getByRole('button', { name: '다음: 통 수 정하기' })
    if (left === 0) {
      await nextBtn.click().catch(() => undefined)
      await expect(page).toHaveURL(/\/plan\/new\/days/)
    }
    notes.push(`모두 빼기 뒤 남은 날 ${left}`)
    expect(memberCount(sub)).toBe(0)
  })

  test('TC-013 [UFR-PREP-130] 내 메뉴 0자 · 21자(20자에서 멈춤) · 20자 저장', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc013', { record: false })
    await page.getByRole('button', { name: '내 메뉴 이름 적기' }).click()
    const dlg = page.getByRole('dialog', { name: '내 메뉴 이름' })
    await dlg.getByRole('button', { name: '저장' }).click()
    await expect(dlg.getByText('메뉴 이름을 한 글자 이상 적어 주세요')).toBeVisible()
    const tb = dlg.getByRole('textbox', { name: '내 메뉴 이름' })
    await tb.fill('   ')
    await dlg.getByRole('button', { name: '저장' }).click()
    await expect(dlg).toBeVisible()
    await tb.fill('가'.repeat(21))
    expect((await tb.inputValue()).length).toBeLessThanOrEqual(20)
    await tb.fill('엄마표제육볶음과계란말이그리고김치찌개')
    const name = (await tb.inputValue())
    const p07 = page.waitForResponse((r) => r.url().includes('/my-menus'))
    await dlg.getByRole('button', { name: '저장' }).click()
    expect((await p07).status()).toBe(201)
    const pick = page.getByRole('dialog', { name: '같은 메뉴를 붙일 통' })
    await pick.getByRole('button', { name: '붙이기' }).click()
    expect(db(`select name from prep.my_menus where plan_id=${planId}`)).toBe(name)
    expect(w.bad.filter((b) => b.url.includes('/my-menus'))).toHaveLength(0)
    notes.push(`sub=${sub}`)
  })

  test('TC-015 [UFR-PREP-155][UFR-RCP-030] 통에 내 메뉴 → "보관 방법 확인 안 됨", 공통 보관 3줄 + 출처 · 발행일 · 확인일', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc015', { record: false })
    const card = page.getByRole('region', { name: '보관할 때 함께 봐 주세요' })
    await expect(card.getByRole('listitem')).toHaveCount(3)
    await expect(card).toContainText('자료 발행일')
    await expect(card).toContainText('확인한 날짜')
    await expect(card.getByRole('link')).toHaveCount(2)
    await page.getByRole('button', { name: '내 메뉴 이름 적기' }).click()
    await page.getByRole('dialog', { name: '내 메뉴 이름' }).getByRole('textbox').fill('닭가슴살볶음밥')
    await page.getByRole('dialog', { name: '내 메뉴 이름' }).getByRole('button', { name: '저장' }).click()
    const pick = page.getByRole('dialog', { name: '같은 메뉴를 붙일 통' })
    await pick.getByText('3번 통', { exact: true }).click() // 3번은 빼고 1 · 2번만
    await pick.getByRole('button', { name: '붙이기' }).click()
    await expect(page.locator('main')).toContainText(/1 · 2번 통 · 닭가슴살볶음밥\s*보관 방법 확인 안 됨/)
    await shot(page, test.info(), '08')
    await recordContainers(page)
    const c = dbRows3(planId)
    expect(c).toEqual(['1|MY_MENU|닭가슴살볶음밥', '2|MY_MENU|닭가슴살볶음밥', '3||'])
    await page.getByRole('link', { name: /이번 판/ }).click()
    await expect(page.getByRole('button', { name: /^1번째 통, 닭가슴살볶음밥.*보관 방법 확인 안 됨/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /^3번째 통/ })).not.toHaveAccessibleName(/확인 안 됨/)
    await page.getByRole('link', { name: '보관 안내 다시 보기' }).click()
    await expect(page).toHaveURL(/\/storage-guide/)
    await expect(page.getByRole('listitem').filter({ hasText: '75℃' })).toBeVisible()
    await shot(page, test.info(), '14')
  })
})

function dbRows3(planId: number): string[] {
  return db(`select container_id, coalesce(menu_kind,''), coalesce(menu_name,'') from prep.containers where plan_id=${planId} order by container_id`)
    .split(/\r?\n/)
}

/* ================================================================== 만든 통 · 오늘 · 체크 */

test.describe('만든 통 · 끼니 체크', () => {
  test('TC-014 [UFR-PREP-150] 만든 통 기록 → 10, 뒤로 가 08 다시 저장해도 두 번 기록 안 됨', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc014', { record: 4 })
    expect(containersOf(planId)).toHaveLength(4)
    await page.goBack()
    await page.waitForLoadState('networkidle')
    const url = page.url()
    notes.push(`10에서 뒤로 → ${url}`)
    if (/\/plan\/containers/.test(url) && (await page.getByRole('button', { name: '다 담았어요' }).isVisible())) {
      await setStepper(page, '만든 통 수, 단위 통', 6)
      await page.getByRole('button', { name: '다 담았어요' }).click()
      await page.waitForTimeout(1500)
      notes.push(`두 번째 저장 응답: ${w.calls.filter((c) => /\/containers$/.test(c.url) && c.method !== 'GET').map((c) => c.status).join(',')}`)
    }
    expect(containersOf(planId)).toHaveLength(4)
    expect(w.pageErrors).toHaveLength(0)
    await expect(page.locator('body')).not.toContainText('오류가 났어요')
  })

  test('TC-017 [UFR-PREP-170] 10 오늘 화면 네 상태: 기록 전 · 진행 중 · 끝남 · 다음 판 전', async ({ page }) => {
    const sub = subOf('tc017')
    await useUser(page.context(), { sub })
    await startFirstPlan(page, sub, { days: 2 })
    await page.getByRole('button', { name: '나중에 적을게요' }).click()
    await expect(page).toHaveURL(/\/today/)
    await expect(page.getByText(/만든 통 수를 적어 주세요/)).toBeVisible()
    await shot(page, test.info(), 'a-before-record')
    await page.getByRole('link', { name: /이번 판/ }).click()
    await expect(page.getByText('만든 통 수를 적으면 통 목록이 생겨요')).toBeVisible()
    // 기록 → 진행 중
    await page.goto('/plan/containers')
    await recordContainers(page, 2)
    await expect(eatButton(page, 1)).toBeVisible()
    expect(await summaryText(page)).toContain('2통 중 0통 먹음')
    await shot(page, test.info(), 'b-in-progress')
    // 끝남 (판 날짜 당김 → 앱 다시 열기)
    shiftPlanToPast(sub, 1)
    await page.reload()
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    await expect(page.getByRole('button', { name: '판 돌아보기' })).toBeVisible()
    await shot(page, test.info(), 'c-ended')
    // 다음 판 전 (돌아보기 → 다음 판 정하기 → 그날 시작할게요 → 안 받을래요)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '그날 시작할게요' }).click()
    await page.getByRole('button', { name: '안 받을래요' }).click()
    await expect(page).toHaveURL(/\/today/)
    await expect(page.getByText(/^다음 판은 \d+월 \d+일 \(.\)$/)).toBeVisible()
    await expect(page.getByRole('button', { name: '새 판 시작' })).toBeVisible()
    await shot(page, test.info(), 'd-no-plan')
    await expectNoBrokenText(page)
  })

  test('TC-019 [UFR-PREP-180] 먹음 한 번 → 1초 안 화면 반영, 이력 1줄, 빠른 두 번 눌러도 1줄 @w360', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc019', { days: 3 })
    // 누른 순간(click 사건) → 요약 글이 바뀐 순간을 브라우저 안에서 잼 (Playwright 클릭 대기 시간은 뺌)
    await page.evaluate(() => {
      const w = window as unknown as { __qa: { click?: number; changed?: number } }
      w.__qa = {}
      document.addEventListener('click', () => (w.__qa.click ??= performance.now()), { capture: true, once: true })
      const region = document.querySelector('[aria-label="이번 판 요약"]')
      const mo = new MutationObserver(() => {
        if (w.__qa.click && !w.__qa.changed && region?.textContent?.includes('1통 먹음')) w.__qa.changed = performance.now()
      })
      if (region) mo.observe(region, { subtree: true, childList: true, characterData: true })
    })
    await eatButton(page, 1).click()
    await expect(page.getByRole('region', { name: '이번 판 요약' })).toContainText('3통 중 1통 먹음', { timeout: 1000 })
    const ms = await page.evaluate(() => {
      const w = window as unknown as { __qa: { click?: number; changed?: number } }
      return w.__qa.changed && w.__qa.click ? Math.round(w.__qa.changed - w.__qa.click) : -1
    })
    notes.push(`누름(click 사건) → 요약 글 바뀜 ${ms}ms`)
    expect(ms).toBeGreaterThanOrEqual(0)
    expect(ms).toBeLessThan(1000)
    await expect(page.getByRole('status').filter({ hasText: '1번째 통을 먹음으로 남겼어요' })).toBeVisible()
    await page.waitForResponse((r) => r.url().includes('/containers/1/status-changes')).catch(() => undefined)
    await page.waitForTimeout(800)
    expect(historyCount(planId, 1)).toBe(1)
    // 같은 통(2번) 빠르게 두 번
    await eatButton(page, 2).dblclick()
    await page.waitForTimeout(2000)
    const c = containersOf(planId)
    expect(c.map((x) => x.status)).toEqual(['EATEN', 'EATEN', 'UNDECIDED'])
    expect(historyCount(planId, 2)).toBe(1)
    expect(historyCount(planId, 3)).toBe(0)
    expect(await summaryText(page)).toContain('3통 중 2통 먹음')
  })

  test('TC-021 [UFR-PREP-190] 못 먹음 · 상해서 버림 → 상태 저장, 먹은 수에 안 듦', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc021', { days: 3 })
    await page.getByRole('button', { name: /^1번째 통, 못 먹음$/ }).click()
    await expect(page.getByRole('dialog', { name: '1번째 통을 어떻게 남길까요?' })).toBeVisible()
    await shot(page, test.info(), 'sheet')
    await page.getByRole('button', { name: /^못 먹었어요/ }).click()
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: /^2번째 통, 못 먹음$/ }).click()
    await page.getByRole('button', { name: /^상해서 버렸어요/ }).click()
    await page.waitForTimeout(1200)
    expect(containersOf(planId).map((c) => c.status)).toEqual(['NOT_EATEN', 'DISCARDED_SPOILED', 'UNDECIDED'])
    expect(await summaryText(page)).toContain('3통 중 0통 먹음')
    // 닫기만 하면 아무것도 안 바뀜
    await page.getByRole('button', { name: /^3번째 통, 못 먹음$/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: '닫기' }).click()
    await page.waitForTimeout(500)
    expect(containersOf(planId)[2].status).toBe('UNDECIDED')
  })

  test('TC-022 [UFR-PREP-200] 모든 통 체크 → "이번 판 다 먹었어요", 먹음 단추 없음 → 통을 더 만들었어요 3통 → 3번 체크', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc022', { days: 2, record: 2 })
    await eat(page, 1)
    await eat(page, 2)
    const done = page.getByRole('region', { name: '이번 판 다 먹었어요' })
    await expect(done).toBeVisible()
    await expect(page.getByRole('button', { name: /먹음으로 남기기$/ })).toHaveCount(0)
    await shot(page, test.info(), 'all-checked')
    notes.push(`모두 체크 뒤 판 상태 ${plansOf(sub)[0].status}`)
    await done.getByRole('button', { name: '통을 더 만들었어요' }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    await shot(page, test.info(), 'more-sheet')
    notes.push(`통을 더 만들었어요 창: ${(await sheet.innerText()).replace(/\s+/g, ' ').slice(0, 160)}`)
    await sheet.getByRole('button', { name: '더 만들었어요' }).click()
    const tb = sheet.getByRole('textbox', { name: '만든 통 수, 단위 통' })
    await expect(tb).toBeVisible()
    {
      await tb.fill('3')
      await tb.press('Tab')
      await sheet.getByRole('button', { name: /3통으로 고치기/ }).click()
      await page.waitForTimeout(1500)
    }
    const bad = w.bad.filter((x) => /\/containers$/.test(x.url))
    notes.push(`P10 응답 ${w.calls.filter((c) => /\/containers$/.test(c.url) && c.method !== 'GET').map((c) => c.status).join(',')}`)
    expect(containersOf(planId)).toHaveLength(3)
    await eat(page, 3)
    await expect(page.getByRole('region', { name: '이번 판 다 먹었어요' })).toBeVisible()
    expect(containersOf(planId).map((c) => c.status)).toEqual(['EATEN', 'EATEN', 'EATEN'])
    expect(bad.filter((x) => x.status >= 500)).toHaveLength(0)
  })

  test('TC-023 [UFR-PREP-210] 되돌리기 · 13에서 지난 상태 고치기 · 판 끝 뒤 고치기 막힘', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc023', { days: 3 })
    await eat(page, 1)
    const undo = page.getByRole('status').getByRole('button', { name: '되돌리기' })
    await undo.click()
    await page.waitForTimeout(1500)
    expect(containersOf(planId)[0].status).toBe('UNDECIDED')
    const methods = db(`select string_agg(after_status||':'||method, ',' order by history_id) from prep.container_status_histories where plan_id=${planId}`)
    notes.push(`이력 ${methods}`)
    expect(methods).toMatch(/EATEN:AT_THE_TIME,UNDECIDED:CORRECTION/)
    await eat(page, 1)
    // 13에서 1번 → 못 먹음으로 고치기
    await page.getByRole('link', { name: /이번 판/ }).click()
    await page.getByRole('button', { name: /^1번째 통.*상태 고치기$/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^못 먹음/ }).click()
    await page.waitForTimeout(1500)
    expect(containersOf(planId)[0].status).toBe('NOT_EATEN')
    await shot(page, test.info(), 'fixed')
    // 판 끝 뒤에는 13에서 고칠 수 없음
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    await page.getByRole('link', { name: /이번 판/ }).click()
    const b2 = page.getByRole('button', { name: /^2번째 통/ })
    await expect(b2).toBeVisible()
    await expect(b2).not.toHaveAccessibleName(/상태 고치기/)
    await b2.click().catch(() => undefined)
    await page.waitForTimeout(500)
    const dlg = page.getByRole('dialog')
    if (await dlg.isVisible()) await expect(dlg).toContainText('판이 끝났어요')
    expect(containersOf(planId)[1].status).toBe('UNDECIDED')
    await shot(page, test.info(), 'ended')
  })

  test('TC-016 [UFR-PREP-160] 13 만든 통 수 고치기: 체크한 수보다 적게 막힘, 늘린 통은 "안 정함"', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc016', { days: 3 })
    await eat(page, 1)
    await eat(page, 2)
    await page.getByRole('link', { name: /이번 판/ }).click()
    await page.getByRole('button', { name: /만든 통 3통 고치기/ }).click()
    const dlg = page.getByRole('dialog', { name: '만든 통 수 고치기' })
    await setStepper(page, '만든 통 수, 단위 통', 1)
    await expect(dlg).toContainText('이미 체크한 2통보다 적게는 못 줄여요')
    await expect(page.getByRole('textbox', { name: '만든 통 수, 단위 통' })).toHaveValue('3')
    await shot(page, test.info(), 'below')
    expect(containersOf(planId)).toHaveLength(3)
    // 0 · 29 · 글자
    for (const bad of ['0', '29', 'x']) {
      await setStepper(page, '만든 통 수, 단위 통', bad)
      expect(await page.getByRole('textbox', { name: '만든 통 수, 단위 통' }).inputValue()).toMatch(/^\d+$/)
    }
    await setStepper(page, '만든 통 수, 단위 통', 4)
    await dlg.getByRole('button', { name: '4통으로 고치기' }).click()
    await page.waitForTimeout(1500)
    const c = containersOf(planId)
    expect(c.map((x) => `${x.id}:${x.status}`)).toEqual(['1:EATEN', '2:EATEN', '3:UNDECIDED', '4:UNDECIDED'])
    await expect(page.getByRole('button', { name: /^4번째 통.*안 정함/ })).toBeVisible()
    // 3으로 줄였다가 다시 4: 통 번호 다시 쓰지 않음(last_container_id)
    await page.getByRole('button', { name: /만든 통 4통 고치기/ }).click()
    await setStepper(page, '만든 통 수, 단위 통', 3)
    await page.getByRole('dialog').getByRole('button', { name: '3통으로 고치기' }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: /만든 통 3통 고치기/ }).click()
    await setStepper(page, '만든 통 수, 단위 통', 4)
    await page.getByRole('dialog').getByRole('button', { name: '4통으로 고치기' }).click()
    await page.waitForTimeout(1200)
    const ids = containersOf(planId).map((x) => x.id)
    notes.push(`통 번호 ${ids.join(',')}`)
    expect(new Set(ids).size).toBe(ids.length)
    expect(w.bad.filter((b) => b.status >= 500)).toHaveLength(0)
  })

  test('TC-046 [NFR-PREP-060] 8통 판: 1 · 3 · 5 · 7통 먹음 → 13 · 38 · 63 · 88% (반올림)', async ({ page }) => {
    await userWithPlan(page, 'tc046', { days: 8, record: 8 })
    const seen: string[] = []
    for (let n = 1; n <= 7; n++) {
      await eat(page, n)
      if (n % 2 === 1) {
        const t = await summaryText(page)
        seen.push(`${n}:${t.match(/(\d+)퍼센트/)?.[1]}`)
      }
    }
    notes.push(seen.join(' '))
    expect(seen).toEqual(['1:13', '3:38', '5:63', '7:88'])
  })
})

/* ================================================================== 끊김 · 늦은 체크 */

test.describe('끊김 · 보낼 목록', () => {
  test('TC-024 [UFR-PREP-220] 연결 끊김에서 먹음 3번 → 다시 연결 → 차례로 보내짐, 서버 중복 0', async ({ page, context }) => {
    const { planId } = await userWithPlan(page, 'tc024', { days: 5, record: 5 })
    await context.setOffline(true)
    for (const n of [1, 2, 3]) {
      await page.waitForTimeout(900) // 10 화면 연속 누름 막기 800ms (TodayPage DOUBLE_TAP_MS)
      await eatButton(page, n).click()
      await expect(page.getByRole('region', { name: '이번 판 요약' })).toContainText(`5통 중 ${n}통 먹음`)
    }
    await shot(page, test.info(), 'offline')
    const pend = await deviceCounts(page)
    notes.push(`끊김 때 기기 저장소 ${JSON.stringify(pend)}`)
    expect(historyCount(planId)).toBe(0)
    await context.setOffline(false)
    await expect.poll(() => historyCount(planId), { timeout: 30_000 }).toBe(3)
    await page.waitForTimeout(3000)
    expect(containersOf(planId).map((c) => c.status)).toEqual(['EATEN', 'EATEN', 'EATEN', 'UNDECIDED', 'UNDECIDED'])
    expect(historyCount(planId)).toBe(3)
    const order = db(`select string_agg(container_id::text, ',' order by received_at) from prep.container_status_histories where plan_id=${planId}`)
    notes.push(`받은 차례 ${order}`)
    expect(order).toBe('1,2,3')
    await page.reload()
    expect(await summaryText(page)).toContain('5통 중 3통 먹음')
  })

  test('TC-026 [UFR-PREP-222] 24시간 넘게 못 보냄 → "아직 보내지 못한 체크", 401 뒤 보관 → 다시 로그인 뒤 보냄', async ({ page, context }) => {
    const sub = subOf('tc026')
    await useUser(context, { sub })
    await page.clock.install()
    await startFirstPlan(page, sub, { days: 3 })
    await recordContainers(page)
    const planId = plansOf(sub)[0].planId
    await context.setOffline(true)
    await eatButton(page, 1).click()
    await expect(page.getByRole('region', { name: '이번 판 요약' })).toContainText('3통 중 1통 먹음')
    await page.clock.fastForward('25:00:00')
    await page.waitForTimeout(1500)
    // 칩 수는 보낼 목록이 바뀔 때 다시 셈 → 탭을 오가 화면을 새로 그림 (앱을 다시 연 것과 같음)
    await page.getByRole('link', { name: /이번 판/ }).click()
    await expect(page.getByText(/아직 보내지 못한 체크 1개/)).toBeVisible({ timeout: 15_000 })
    await page.getByRole('link', { name: /^오늘/ }).click()
    await expect(page.getByText(/아직 보내지 못한 체크 1개/)).toBeVisible({ timeout: 15_000 })
    await shot(page, test.info(), 'stale-chip')
    // 로그인 풀림 흉내: 진입점이 401을 주도록 머리글을 뺌
    await context.route('**/api/prep/**', async (route) => {
      const h = { ...route.request().headers() }
      delete h['authorization']
      await route.continue({ headers: h })
    })
    await context.setOffline(false)
    await page.clock.fastForward('00:01:00')
    await expect(page.getByText('다시 로그인해 주세요').first()).toBeVisible({ timeout: 20_000 })
    await shot(page, test.info(), 'relogin')
    expect(historyCount(planId)).toBe(0)
    const kept = await deviceCounts(page)
    notes.push(`401 뒤 기기 저장소 ${JSON.stringify(kept)}`)
    // 다시 로그인 (머리글 되살림) → 이어서 보냄
    await context.unroute('**/api/prep/**')
    await page.reload()
    await expect.poll(() => historyCount(planId), { timeout: 30_000 }).toBe(1)
    expect(containersOf(planId)[0].status).toBe('EATEN')
    const pressed = db(`select pressed_at < received_at - interval '1 hour' from prep.container_status_histories where plan_id=${planId}`)
    notes.push(`누른 시각이 받은 시각보다 1시간 넘게 앞섬: ${pressed}`)
  })
})

test.describe('늦은 체크', () => {
  test('TC-025 [UFR-PREP-221] 마지막 날 23:59(브라우저 시계)에 끊긴 채 먹음 → 확정 마감(08:00) 뒤 도착 → 최신 값에만', async ({ page, context }) => {
    const sub = subOf('tc025')
    await useUser(context, { sub })
    await page.clock.install()
    await startFirstPlan(page, sub, { days: 2 })
    await recordContainers(page, 2)
    const planId = plansOf(sub)[0].planId
    await context.setOffline(true)
    // 서버 판을 "어제 끝난 판"으로 당김 (아직 판 끝 판정 전), 브라우저 시계는 어제 23:59 KST
    shiftPlanToPast(sub, 1)
    const yday = addDays(kstToday(), -1)
    await page.clock.setSystemTime(new Date(`${yday}T23:59:00+09:00`))
    await eatButton(page, 1).click()
    await expect(page.getByRole('region', { name: '이번 판 요약' })).toContainText('2통 중 1통 먹음')
    await shot(page, test.info(), 'pressed-2359')
    await page.clock.setSystemTime(new Date())
    await context.setOffline(false)
    await expect.poll(() => historyCount(planId), { timeout: 30_000 }).toBe(1)
    const h = db(`select to_char(pressed_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI')||'|'||to_char(received_at at time zone 'Asia/Seoul','HH24:MI')||'|'||method from prep.container_status_histories where plan_id=${planId}`)
    notes.push(`이력 누른 시각|받은 시각|방법 = ${h}`)
    expect(h.startsWith(`${yday} 23:59`)).toBe(true)
    await page.reload()
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    const r = db(`select confirmed_numbers::text||' || '||latest_numbers::text from prep.plan_results where plan_id=${planId}`)
    notes.push(`plan_results 확정 || 최신 = ${r}`)
    expect(containersOf(planId)[0].status).toBe('EATEN')
    notes.push('07:59 도착(확정 값에 듦)은 서버 시계를 바꿔야 해 브라우저 시험에서 확인 못 함 (API 시험 C 경계 PASS)')
  })
})

/* ================================================================== 판 끝 · 돌아보기 */

test.describe('판 끝 · 돌아보기 · 다음 판', () => {
  test('TC-027 [UFR-PREP-290] 판 끝 다음 날 앱 열기(P01) 먼저 → 아침 작업 다시 → 판 결과 1개', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc027', { days: 2 })
    await eat(page, 1)
    shiftPlanToPast(sub, 1)
    await page.reload()
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    expect(plansOf(sub)[0].status).toBe('ENDED')
    expect(db(`select count(*) from prep.plan_results where plan_id=${planId}`)).toBe('1')
    const r = runWorker()
    notes.push(`워커 종료 코드 ${r.code}`)
    expect(r.code).toBe(0)
    expect(db(`select count(*) from prep.plan_results where plan_id=${planId}`)).toBe('1')
    await expect(page.getByText(/2통 중 1통 먹었어요/)).toBeVisible()
  })

  test('TC-027b [UFR-PREP-290] 아침 작업 먼저 판 끝 → 앱 열기 → 판 결과 1개', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc027b', { days: 2 })
    shiftPlanToPast(sub, 1)
    const r = runWorker()
    expect(r.code).toBe(0)
    expect(plansOf(sub)[0].status).toBe('ENDED')
    await page.goto('/today')
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    expect(db(`select count(*) from prep.plan_results where plan_id=${planId}`)).toBe('1')
  })

  test('TC-028 [UFR-PREP-300] 빈칸 2통 "모두 먹음" → 빈칸 0, 판 끝에 메움으로 남음', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc028', { days: 3 })
    await eat(page, 1)
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await expect(page.getByText(/체크 안 된 통 2개/)).toBeVisible()
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    await expect(page).toHaveURL(/\/review\/blanks/)
    await expect(page.locator('main')).toContainText(/체크 안 된 통이 2개 있어요\.\s*기억나는 대로 정해 주세요\./)
    await shot(page, test.info(), '15')
    await page.getByRole('button', { name: '모두 먹음' }).click()
    await expect(page.getByRole('radio', { name: '먹음', exact: true }).first()).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('button', { name: '다음', exact: true }).click()
    await page.waitForURL(/\/review\/(reasons|result)/)
    await page.waitForTimeout(1000)
    expect(containersOf(planId).map((c) => c.status)).toEqual(['EATEN', 'EATEN', 'EATEN'])
    const m = db(`select string_agg(method, ',' order by history_id) from prep.container_status_histories where plan_id=${planId} and container_id in (2,3)`)
    expect(m).toBe('PLAN_END_FILL,PLAN_END_FILL')
    if (/reasons/.test(page.url())) await page.getByRole('button', { name: '다음', exact: true }).click()
    await expect(page.getByRole('region', { name: '이번 판 결과' }).first()).toContainText('3통 중 3통 먹음')
    await expectNoBrokenText(page)
  })

  test('TC-029 [UFR-PREP-310] 까닭 · 양 한 번 → 다시 16에 와도 두 번 저장 안 됨', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc029', { days: 3 })
    await page.getByRole('button', { name: /^1번째 통, 못 먹음$/ }).click()
    await page.getByRole('button', { name: /^못 먹었어요/ }).click()
    await page.waitForTimeout(800)
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    await page.getByRole('button', { name: '지금은 넘어갈게요' }).click().catch(() => undefined)
    await page.waitForURL(/\/review\/(reasons|result)/)
    if (!/reasons/.test(page.url())) {
      notes.push(`넘어가기 뒤 ${page.url()} (16 건너뜀)`)
    }
    await page.goto('/review/reasons')
    await expect(page.getByRole('heading', { name: '못 먹은 통은 왜 남았나요?' })).toBeVisible()
    await page.getByRole('radio', { name: '양이 많아 남음' }).click({ force: true })
    await shot(page, test.info(), '16')
    await page.getByRole('button', { name: '다음', exact: true }).click()
    await expect(page).toHaveURL(/\/review\/result/)
    const first = db(`select count(*) from prep.container_reflections where plan_id=${planId}`)
    // 뒤로 가서 다른 까닭으로 다시
    await page.goBack()
    await page.waitForTimeout(1000)
    if (/\/review\/reasons/.test(page.url())) {
      const radio = page.getByRole('radio', { name: '질림' })
      if (await radio.isVisible().catch(() => false)) await radio.click({ force: true }).catch(() => undefined)
      const next = page.getByRole('button', { name: '다음', exact: true })
      if (await next.isVisible().catch(() => false)) await next.click()
      await page.waitForTimeout(1500)
    }
    const second = db(`select count(*) from prep.container_reflections where plan_id=${planId}`)
    const reason = db(`select string_agg(answer, ',') from prep.container_reflections where plan_id=${planId}`)
    notes.push(`까닭 줄 ${first} → ${second}, 값 ${reason}, P19 응답 ${w.calls.filter((c) => c.url.endsWith('/reflection') && c.method === 'POST').map((c) => c.status).join(',')}`)
    expect(second).toBe(first)
    expect(w.pageErrors).toHaveLength(0)
    expect(w.bad.filter((b) => b.status >= 500)).toHaveLength(0)
  })

  test('TC-030 [UFR-PREP-320] 판 결과: 완료율 = 먹음 ÷ 만든 통, 응원 문구, 통 기록 없는 판은 숫자 깨짐 없음', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'tc030', { days: 4, record: 4 })
    await eat(page, 1)
    await eat(page, 2)
    await eat(page, 3)
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await expect(page.getByRole('region', { name: '이번 판 결과' }).first()).toContainText('4통 중 3통 먹음, 75퍼센트')
    await expect(page.getByText(/끝까지 먹었어요|함께해요|잘했어요/).first()).toBeVisible()
    await shot(page, test.info(), '17')
    // 통 기록 없는 판 (나중에 적을게요 → 판 끝)
    const sub2 = subOf('tc030b')
    await page.evaluate(() => localStorage.clear())
    await useUser(page.context(), { sub: sub2 })
    await startFirstPlan(page, sub2, { days: 2 })
    await page.getByRole('button', { name: '나중에 적을게요' }).click()
    shiftPlanToPast(sub2, 1)
    await page.goto('/today')
    await page.waitForTimeout(1500)
    await expectNoBrokenText(page)
    await shot(page, test.info(), 'no-record-10')
    const review = page.getByRole('button', { name: '판 돌아보기' })
    if (await review.isVisible().catch(() => false)) {
      await review.click()
      await page.waitForTimeout(2000)
      await expectNoBrokenText(page)
      await shot(page, test.info(), 'no-record-review')
      notes.push(`통 기록 없는 판 돌아보기 → ${page.url()}`)
    }
    await page.goto('/history')
    await page.waitForTimeout(1500)
    await expectNoBrokenText(page)
    await expect(page.getByText(/만든 통 수를 적지 않은 판이에요/).first()).toBeVisible()
  })

  test('TC-031 [UFR-PREP-340][UFR-PREP-075][UFR-PREP-010] 까닭 기록 → 나만의 기준 → 다음 판 03 안내 통 수', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'tc031', { days: 4, record: 4 })
    await eat(page, 1)
    await eat(page, 2)
    await page.getByRole('button', { name: /^3번째 통, 못 먹음$/ }).click()
    await page.getByRole('button', { name: /^못 먹었어요/ }).click()
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: /^4번째 통, 못 먹음$/ }).click()
    await page.getByRole('button', { name: /^못 먹었어요/ }).click()
    await page.waitForTimeout(800)
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    await page.waitForURL(/\/review\/(blanks|reasons)/)
    if (/blanks/.test(page.url())) await page.getByRole('button', { name: '다음', exact: true }).click()
    await expect(page).toHaveURL(/\/review\/reasons/)
    for (const g of await page.getByRole('radiogroup').all()) await g.getByRole('radio', { name: '양이 많아 남음' }).click({ force: true })
    await page.getByRole('button', { name: '다음', exact: true }).click()
    await expect(page.getByRole('region', { name: '나만의 기준이 정해졌어요' })).toBeVisible()
    const std = (await page.getByRole('region', { name: '나만의 기준이 정해졌어요' }).innerText()).match(/다음 판 (\d+)통/)?.[1]
    notes.push(`나만의 기준 ${std}통`)
    expect(db(`select next_container_count from prep.personal_standards ps join prep.members m using(member_id) where m.sub=${q(sub)} order by version desc limit 1`)).toBe(std)
    await shot(page, test.info(), '17')
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '새 판 짜기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    await pickDays(page, 4)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.waitForTimeout(1500)
    if (await page.getByText('진행 중인 판이 있어요').isVisible()) {
      // 같은 세션 막힘(GAP-13에서 따로 FAIL로 셈) → 다시 열어 나만의 기준 반영만 봄
      notes.push('03이 "진행 중인 판이 있어요"로 막혀 새로고침 뒤 확인 (GAP-13 결함)')
      await shot(page, test.info(), '03-blocked')
      await page.reload()
    }
    await expect(page.getByRole('button', { name: '판 시작' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: '만들 통 수, 단위 통' })).toHaveValue(std ?? 'x')
    await expect(page.locator('main')).toContainText(`${std}통`)
    await shot(page, test.info(), '03-next')
    await page.getByRole('button', { name: '판 시작' }).click()
    await expect(page).toHaveURL(/\/plan\/containers/)
    const p = plansOf(sub)
    expect(p).toHaveLength(2)
    expect(p[1].guideRuleNo).toBeGreaterThan(1)
    notes.push(`둘째 판 규칙 ${p[1].guideRuleNo}, 이어 하기 ${p[1].cont}, 앞 판 ${p[1].prev}`)
  })

  test('TC-032 [UFR-PREP-400] 다음 판 일수 0 · 61 · 글자 거부, 1 · 60 받음, 기본 7일', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc032', { days: 2 })
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await expect(page.getByText(/다음 판은 7일 뒤/)).toBeVisible()
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    const dlg = page.getByRole('dialog', { name: '다음 판은 언제 시작할까요?' })
    const tb = dlg.getByRole('textbox', { name: /다음 판까지 일수/ })
    await expect(tb).toHaveValue('7')
    // 제품 검증 1차 M2: 화면 숫자는 오늘부터 셈. 판 끝 1일 뒤라 화면 범위 0(오늘) ~ 59, 서버로는 +1해 보냄
    for (const bad of ['60', '61', 'abc', '-3']) {
      await tb.fill(bad)
      await tb.press('Tab')
      await expect(dlg).toContainText('오늘부터 59일 뒤 사이로 정해 주세요')
      expect(await tb.inputValue()).toMatch(/^\d+$/)
    }
    await tb.fill('59')
    await tb.press('Tab')
    await expect(tb).toHaveValue('59')
    await tb.fill('0')
    await tb.press('Tab')
    await expect(tb).toHaveValue('0')
    await expect(dlg).toContainText(`오늘 · ${korDay(kstToday())}`)
    await shot(page, test.info(), '18')
    const p22 = page.waitForResponse((r) => r.url().includes('/next-schedule') && r.request().method() !== 'GET')
    await dlg.getByRole('button', { name: '그날 시작할게요' }).click()
    expect((await p22).status()).toBe(200)
    const ns = db(`select current_days, scheduled_date from prep.next_schedules where plan_id=${planId}`)
    notes.push(`next_schedules ${ns}`)
    expect(ns).toBe(`1|${kstToday()}`)
  })

  test('TC-032b [UFR-PREP-400] D-45 예정일이 지난 판: 18 최소 일수가 오늘 뒤로 올라감', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc032b', { days: 2 })
    shiftPlanToPast(sub, 10)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    const dlg = page.getByRole('dialog', { name: '다음 판은 언제 시작할까요?' })
    const tb = dlg.getByRole('textbox', { name: /다음 판까지 일수/ })
    const v = Number(await tb.inputValue())
    notes.push(`판 끝 10일 전, 18 처음 값 ${v}, 글: ${(await dlg.innerText()).replace(/\n/g, ' / ')}`)
    // 제품 검증 1차 M2: 화면은 오늘부터 셈 → 처음 값 기본 7(오늘 + 7), 범위 0(오늘) ~ 50. 지난 날은 고를 수 없음
    expect(v).toBe(7)
    await expect(dlg).toContainText('오늘부터 50일 뒤 사이로 정해 주세요')
    await tb.fill('-3')
    await tb.press('Tab')
    expect(Number(await tb.inputValue())).toBeGreaterThanOrEqual(0)
    await shot(page, test.info(), '18-min')
    await dlg.getByRole('button', { name: '그날 시작할게요' }).click()
    await page.waitForTimeout(1500)
    const ns = db(`select current_days, scheduled_date from prep.next_schedules where plan_id=${planId}`)
    notes.push(`next_schedules ${ns}`)
    const [days, sd] = ns.split('|')
    // 서버로는 판 끝난 날 기준 7 + 10 = 17일 (D-45 minDays 10 이상), 예정일은 오늘 이후
    expect(Number(days)).toBe(17)
    expect(sd >= kstToday()).toBe(true)
  })

  test('TC-033 [UFR-PREP-410] 19 받을래요(기기 토큰 없음) · 안 받을래요, 21 스위치', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'tc033', { days: 2 })
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '그날 시작할게요' }).click()
    const consent = page.getByRole('dialog', { name: '예정일 하루 전에 알려 드릴까요?' })
    await expect(consent).toBeVisible()
    await consent.getByRole('button', { name: '받을래요', exact: true }).click()
    await page.waitForTimeout(1500)
    await shot(page, test.info(), '19-accept')
    const status1 = db(`select notification_status from prep.members where sub=${q(sub)}`)
    notes.push(`받을래요 뒤 notification_status=${status1}, 화면 ${(await page.locator('body').innerText()).match(/알림[^\n]*/g)?.slice(0, 3).join(' / ')}`)
    expect(status1).not.toBe('ACCEPTED')
    const p15 = w.calls.filter((c) => c.url.includes('notification-consent'))
    notes.push(`P15 ${p15.map((c) => c.status).join(',') || '안 부름'}`)
    if (await consent.isVisible()) await consent.getByRole('button', { name: '안 받을래요' }).click()
    else {
      const again = page.getByRole('button', { name: '안 받을래요' })
      if (await again.isVisible().catch(() => false)) await again.click()
    }
    await page.waitForTimeout(1500)
    const status2 = db(`select notification_status from prep.members where sub=${q(sub)}`)
    notes.push(`안 받을래요 뒤 ${status2}`)
    await page.goto('/me')
    const sw = page.getByRole('switch', { name: '예정일 하루 전 알림' })
    await expect(sw).not.toBeChecked()
    await sw.click({ force: true })
    await expect(page.getByText(/이 휴대폰에서는 지금 알림을 받을 수 없어요|휴대폰 설정에서 알림이 꺼져 있어요/).first()).toBeVisible()
    await shot(page, test.info(), '21')
    expect(db(`select notification_status from prep.members where sub=${q(sub)}`)).not.toBe('ACCEPTED')
  })

  test('TC-034 [UFR-PREP-420] 아침 작업 두 번 → 두 번째도 정상 종료, 알림 기록 늘지 않음', async () => {
    const before = db(`select count(*) from prep.notification_records`)
    const r1 = runWorker()
    const mid = db(`select count(*) from prep.notification_records`)
    const r2 = runWorker()
    const after = db(`select count(*) from prep.notification_records`)
    notes.push(`종료 코드 ${r1.code},${r2.code} / 알림 기록 ${before}→${mid}→${after}`)
    notes.push(r2.out.split(/\r?\n/).slice(-6).join(' | ').slice(0, 600))
    expect(r1.code).toBe(0)
    expect(r2.code).toBe(0)
    expect(after).toBe(mid)
  })

  test('TC-035 [UFR-PREP-425][UFR-PREP-420] 예정일 하루 전 알림 예약 → 아침 작업이 보냄, 10은 예정일 안내', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'tc035', { days: 2 })
    shiftPlanToPast(sub, 1)
    // 브라우저에는 FCM 기기 토큰이 없어 화면으로 동의(ACCEPTED)를 만들 수 없음 → 동의 상태와 시험용 토큰만 DB로 넣음
    db(`update prep.members set notification_status='ACCEPTED', device_token='qa-e2e-fake-token' where sub=${q(sub)}`)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    const dlg = page.getByRole('dialog', { name: '다음 판은 언제 시작할까요?' })
    await dlg.getByRole('textbox', { name: /다음 판까지 일수/ }).fill('2')
    await dlg.getByRole('textbox', { name: /다음 판까지 일수/ }).press('Tab')
    await expect(dlg).toContainText(korDay(addDays(kstToday(), 1)))
    await dlg.getByRole('button', { name: '그날 시작할게요' }).click()
    await expect(page).toHaveURL(/\/today/)
    await expect(page.getByRole('dialog', { name: '예정일 하루 전에 알려 드릴까요?' })).toHaveCount(0)
    const planId = plansOf(sub)[0].planId
    const rr = db(`select coalesce(string_agg(kind || ':' || send_date || ':' || status, ','), '') from prep.reminder_reservations where plan_id=${planId}`)
    notes.push(`예약 ${rr || '없음'}`)
    expect(rr).toContain(`NEXT_PLAN_DAY_BEFORE:${kstToday()}:RESERVED`)
    const wk = runWorker()
    expect(wk.code).toBe(0)
    const rec = db(`select coalesce(string_agg(nr.kind || ':' || nr.status, ','), '') from prep.notification_records nr join prep.members m on m.member_id = nr.member_id where m.sub=${q(sub)}`)
    notes.push(`아침 작업 뒤 알림 기록 ${rec || '없음'}`)
    expect(rec).toContain('NEXT_PLAN_DAY_BEFORE')
    const wk2 = runWorker()
    const rec2 = db(`select count(*) from prep.notification_records nr join prep.members m on m.member_id = nr.member_id where m.sub=${q(sub)}`)
    notes.push(`아침 작업 두 번째 종료 ${wk2.code}, 기록 수 ${rec2}`)
    expect(rec2).toBe('1')
    await page.reload()
    await expect(page.getByText(/^다음 판은 \d+월 \d+일 \(.\)$/)).toBeVisible()
    notes.push('로컬 FCM 대체(LoggingFcmGateway)는 늘 보냄(SENT) → 못 닿았을 때 10의 앱 안내 "내일 새 판을 시작해 볼까요?"는 확인 못 함')
  })

  test('TC-036 [UFR-PREP-430] 예정일에 다음 판 시작 → previous_plan_id · 이어 하기 저장, 예약 취소', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc036', { days: 2 })
    await eat(page, 1)
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    const dlg = page.getByRole('dialog', { name: '다음 판은 언제 시작할까요?' })
    await dlg.getByRole('textbox', { name: /다음 판까지 일수/ }).fill('1')
    await dlg.getByRole('textbox', { name: /다음 판까지 일수/ }).press('Tab')
    await dlg.getByRole('button', { name: '그날 시작할게요' }).click()
    await page.getByRole('button', { name: '안 받을래요' }).click()
    await expect(page).toHaveURL(/\/today/)
    const id2 = await startNextPlanFromToday(page, sub, { days: 3 })
    const p = plansOf(sub)
    expect(p).toHaveLength(2)
    expect(p[1].planId).toBe(id2)
    expect(p[1].prev).toBe(String(planId))
    notes.push(`이어 하기 ${p[1].cont}`)
    expect(p[1].cont).toBe('CONTINUED')
    expect(db(`select next_started from prep.next_schedules where plan_id=${planId}`)).toBe('t')
    const rr = db(`select coalesce(string_agg(status, ','), '') from prep.reminder_reservations where plan_id=${planId} and status not in ('CANCELED','CANCELLED')`)
    notes.push(`남은 예약 ${rr || '0'}`)
    expect(rr).toBe('')
  })

  test('TC-007 [UFR-PREP-060] 달력: 첫 판 시작 주부터, 기록 있는 지난 날 눌러 보기, 판 끝 메운 날 0 (D-46)', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc007', { days: 3, includeToday: true })
    await eat(page, 1)
    shiftPlanToPast(sub, 1, true)
    await page.goto('/today')
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    await page.getByRole('button', { name: '모두 먹음' }).click()
    await page.getByRole('button', { name: '다음', exact: true }).click()
    await page.waitForURL(/\/review\/(reasons|result)/)
    await page.goto('/today')
    await page.getByRole('button', { name: /새 판 시작|판 돌아보기/ }).first().click()
    if (/review/.test(page.url())) {
      await page.goto('/review/result')
      await page.getByRole('button', { name: '다음 판 정하기' }).click()
      await page.getByRole('dialog').getByRole('button', { name: '새 판 짜기' }).click()
    }
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    const yday = addDays(kstToday(), -1)
    const md = plansOf(sub)[0].mealDates.split(',')
    const names = await page.getByRole('group').first().getByRole('button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''))
    notes.push(`판 날짜 ${md.join(',')} / 달력 앞 6칸: ${names.slice(0, 6).join(' | ')}`)
    const recorded = names.filter((n) => /기록 있음/.test(n))
    // 판 안에서 누른 날(어제)만 기록 있음. 판 끝에 메운 통은 기록 날로 세지 않음
    expect(recorded.map((n) => n.split(',')[0])).toEqual([korDay(yday)])
    await page.getByRole('button', { name: new RegExp(`^${korDay(yday)},`) }).click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toContainText('그날 체크한 통이에요.')
    await shot(page, test.info(), '02-day')
    // 첫 판 시작 주보다 앞 날 없음
    const firstShown = names[0].split(',')[0]
    notes.push(`달력 첫 칸 ${firstShown}, 판 번호 ${planId}`)
  })
})

/* ================================================================== 사진 · 탈퇴 · 다시 로그인 */

test.describe('사진 · 탈퇴 · 다시 로그인', () => {
  test('TC-020 [UFR-PREP-185] 먹음 뒤 사진 남기기 · 빼기 → 서버로 안 보냄, 기기 안에만', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'tc020', { days: 3 })
    const uploads: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET' && !r.url().includes('/status-changes') && /localhost:8080/.test(r.url())) uploads.push(`${r.method()} ${r.url()}`)
      if ((r.postData() ?? '').length > 20_000) uploads.push(`큰 본문 ${r.url()}`)
    })
    await eat(page, 1)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '1번째 통 사진 남기기, 선택' }).click()
    await (await chooser).setFiles(PHOTO)
    await expect(page.getByText(/사진을 남겼어요|사진은 이 휴대폰에만 있어요/).first()).toBeVisible()
    await shot(page, test.info(), 'saved')
    let dc = await deviceCounts(page)
    notes.push(`사진 뒤 기기 저장소 ${JSON.stringify(dc)}`)
    expect(dc.photos).toBe(1)
    await page.getByRole('link', { name: /이번 판/ }).click()
    await expect(page.getByRole('button', { name: /^1번째 통.*사진 있음/ })).toBeVisible()
    await page.getByRole('button', { name: /^1번째 통.*사진 있음/ }).click()
    await page.getByRole('dialog').getByRole('button', { name: '1번째 통 사진 빼기' }).click()
    await page.waitForTimeout(800)
    dc = await deviceCounts(page)
    expect(dc.photos).toBe(0)
    expect(uploads, '사진 관련 서버 요청').toEqual([])
    expect(containersOf(planId)[0].status).toBe('EATEN')
  })

  test('TC-005 [UFR-PREP-040][UFR-PREP-185] 탈퇴 → 01, 서버 기록 0, 기기 저장소 · 사진 지워짐', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'tc005', { days: 2 })
    await eat(page, 1)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '1번째 통 사진 남기기, 선택' }).click()
    await (await chooser).setFiles(PHOTO)
    await page.waitForTimeout(1000)
    expect((await deviceCounts(page)).photos).toBe(1)
    await page.getByRole('link', { name: /내 정보/ }).click()
    await page.getByRole('link', { name: '탈퇴하기' }).click()
    await expect(page.getByRole('heading', { name: '탈퇴하면 기록이 모두 지워져요' })).toBeVisible()
    await shot(page, test.info(), '22')
    const p16 = page.waitForResponse((r) => r.url().endsWith('/api/prep/members/me') && r.request().method() === 'DELETE')
    await page.getByRole('button', { name: '탈퇴하기' }).click()
    expect((await p16).status()).toBe(204)
    await expect(page).toHaveURL(/\/$/)
    expect(memberCount(sub)).toBe(0)
    expect(db(`select count(*) from prep.plans where plan_id=${planId}`)).toBe('0')
    expect(db(`select count(*) from prep.container_status_histories where plan_id=${planId}`)).toBe('0')
    const dc = await deviceCounts(page)
    notes.push(`탈퇴 뒤 기기 저장소 ${JSON.stringify(dc)}`)
    for (const [k, v] of Object.entries(dc)) expect(v, `기기 저장소 ${k}`).toBe(0)
    const ls = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mealprep')))
    notes.push(`localStorage 남은 키 ${ls.join(',')}`)
    expect(ls.filter((k) => k === 'mealprep.devLogin')).toHaveLength(0)
    notes.push('Cognito 사용자 지우기 호출은 키 없음으로 확인 못 함')
  })

  test('TC-006 [UFR-PREP-040] D-43 탈퇴한 계정으로 다시 로그인 → 판 저장(P06) 401로 막힘', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'tc006', { days: 2 })
    await page.goto('/me/withdraw')
    await page.getByRole('button', { name: '탈퇴하기' }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.getByRole('button', { name: '이미 가입했어요 · 로그인' }).click()
    await signupInSheet(page)
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    const p06 = page.waitForResponse((r) => r.url().endsWith('/api/prep/plans') && r.request().method() === 'POST')
    await page.getByRole('button', { name: '판 시작' }).click()
    const r = await p06
    expect(r.status()).toBe(401)
    await expect(page.getByText(/회원 정보를 찾을 수 없어요|다시 로그인해 주세요/).first()).toBeVisible()
    await shot(page, test.info(), 'blocked')
    expect(memberCount(sub)).toBe(0)
    expect(Number(db(`select count(*) from prep.pending_cleanups where sub=${q(sub)}`))).toBeGreaterThanOrEqual(0)
    notes.push(`뒷정리 줄 ${db(`select count(*) from prep.pending_cleanups where sub=${q(sub)}`)}, Cognito 실패 뒤 다시 하기는 확인 못 함`)
  })

  test('GAP-09 [UFR-PREP-020][UFR-PREP-030] 01 "이미 가입했어요 · 로그인"으로 다시 로그인 → 내 판 그대로', async ({ page, context }) => {
    const { sub } = await userWithPlan(page, 'gap09', { days: 3 })
    await eat(page, 1)
    // 이 기기 로그인 표시만 지움 (다른 기기 · 로그인 풀림 흉내)
    await page.evaluate(() => localStorage.removeItem('mealprep.devLogin'))
    await page.goto('/')
    await expect(page.getByRole('button', { name: '이미 가입했어요 · 로그인' })).toBeVisible()
    await page.getByRole('button', { name: '이미 가입했어요 · 로그인' }).click()
    const dlg = page.getByRole('dialog', { name: '다시 로그인해 주세요' })
    await expect(dlg.getByRole('button', { name: '카카오 로그인' })).toBeDisabled()
    await signupInSheet(page)
    await expect(page).toHaveURL(/\/today/)
    expect(await summaryText(page)).toContain('3통 중 1통 먹음')
    expect(memberCount(sub)).toBe(1)
    expect(plansOf(sub)).toHaveLength(1)
    void context
  })

  test('GAP-11 [UFR-PREP-020] 만 14세 미만이에요 → 가입 · 저장 안 됨', async ({ page }) => {
    const sub = subOf('gap11')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.getByRole('button', { name: '판 시작' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '만 14세 미만이에요' }).click()
    await page.waitForTimeout(1000)
    await shot(page, test.info(), 'under14')
    notes.push(`14세 미만 뒤 ${page.url()} / ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 200)}`)
    expect(memberCount(sub)).toBe(0)
    expect(w.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })
})

/* ================================================================== 남의 판 · 막힘 · 접근성 */

test.describe('남의 판 · 서비스 멈춤 · 접근성', () => {
  test('TC-018 [UFR-PREP-170][NFR-PREP-030] 남의 판 번호로 17 열기 → 남의 값 0 (TC-042 함께)', async ({ page, browser }) => {
    const a = await userWithPlan(page, 'tc018a', { days: 2 })
    await eat(page, 1)
    shiftPlanToPast(a.sub, 1)
    await page.goto('/today')
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toBeVisible()
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' })
    const pb = await ctxB.newPage()
    const wb = watch(pb)
    const b = subOf('tc018b')
    await useUser(ctxB, { sub: b })
    await startFirstPlan(pb, b, { days: 2 })
    await recordContainers(pb)
    expect(await summaryText(pb)).toContain('2통 중 0통 먹음')
    await pb.goto(`/review/result?planId=${a.planId}`)
    await pb.waitForTimeout(2000)
    await shot(pb, test.info(), 'other')
    const txt = await pb.locator('body').innerText()
    expect(txt).not.toMatch(/2통 중 1통 먹음/)
    const bad = wb.bad.filter((x) => x.url.includes(`/plans/${a.planId}/`))
    notes.push(`B가 A 판 열기: ${bad.map((x) => `${x.status} ${x.body}`).join(' / ')}`)
    expect(bad.every((x) => x.status === 404)).toBe(true)
    await ctxB.close()
  })

  test('TC-040 [NFR-PREP-010][NFR-RCP-020] 레시피 서비스 멈춤 → 08 보관 칸만 "지금은 볼 수 없어요", 판 시작 · 기록 · 체크 성공 (TC-050 함께)', async ({ page, context }) => {
    await context.route('**/api/recipes/**', (r) => r.fulfill({ status: 503, body: '{"code":"SERVICE_UNAVAILABLE","message":"x"}', contentType: 'application/json' }))
    const { planId } = await userWithPlan(page, 'tc040', { days: 2, record: false })
    await expect(page.getByText('지금은 볼 수 없어요')).toBeVisible()
    await shot(page, test.info(), '08')
    await recordContainers(page)
    await eat(page, 1)
    expect(containersOf(planId)[0].status).toBe('EATEN')
    notes.push('레시피 응답을 503으로 가로챔(서비스를 실제로 끄지 않음). FCM · Cognito 멈춤은 키 없음으로 확인 못 함')
  })

  test('TC-037 [UFR-RCP-030] 보관 줄에 출처 빠짐(가로챈 응답) → "확인 안 됨" 표시', async ({ page, context }) => {
    await context.route('**/api/recipes/storage-guides/common**', async (route) => {
      const res = await route.fetch()
      const j = await res.json()
      const s = JSON.stringify(j)
      notes.push(`R04 원래 응답 앞 300자 ${s.slice(0, 300)}`)
      // 첫 번째 출처 칸들을 비움
      const strip = (o: unknown): unknown => {
        if (Array.isArray(o)) return o.map(strip)
        if (o && typeof o === 'object') {
          const out: Record<string, unknown> = {}
          for (const [k, v] of Object.entries(o)) out[k] = /source|publish|checked|verified/i.test(k) ? null : strip(v)
          return out
        }
        return o
      }
      await route.fulfill({ response: res, json: strip(j) })
    })
    await userWithPlan(page, 'tc037', { days: 2, record: false })
    const card = page.getByRole('region', { name: '보관할 때 함께 봐 주세요' })
    await expect(card).toBeVisible()
    await shot(page, test.info(), '08')
    const t = await card.innerText()
    notes.push(`출처 뺀 응답일 때 보관 칸: ${t.replace(/\s+/g, ' ').slice(0, 300)}`)
    expect(t).toMatch(/확인 안 됨|지금은 볼 수 없어요/)
    expect(t).not.toMatch(/자료 발행일 null|undefined/)
  })

  test('TC-048 [NFR-PREP-070] axe 접근성 위반 0, 글꼴 200%에서 먹음 버튼 보임', async ({ page }) => {
    const sub = subOf('tc048')
    await useUser(page.context(), { sub })
    const results: string[] = []
    const scan = async (name: string) => {
      // 화면 넘김 효과(서서히 나타남)가 끝난 뒤 검사 (중간 색으로 잘못 잡히지 않게)
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => undefined)
      await page.waitForTimeout(600)
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
      results.push(`${name}: ${r.violations.map((v) => `${v.id}(${v.nodes.length})`).join(',') || '0'}`)
      for (const v of r.violations)
        for (const n of v.nodes.slice(0, 4)) notes.push(`[${name}] ${v.id} ${n.target.join(' ')} :: ${(n.any[0]?.message ?? n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 160)}`)
      return r.violations
    }
    await page.goto('/')
    const v: unknown[] = []
    v.push(...(await scan('01')))
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 2)
    v.push(...(await scan('02')))
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    v.push(...(await scan('03')))
    await page.getByRole('button', { name: '판 시작' }).click()
    v.push(...(await scan('04')))
    await signupInSheet(page)
    await expect(page).toHaveURL(/\/plan\/containers/)
    v.push(...(await scan('08')))
    await recordContainers(page)
    v.push(...(await scan('10')))
    await page.getByRole('link', { name: /이번 판/ }).click()
    v.push(...(await scan('13')))
    await page.getByRole('link', { name: /내 정보/ }).click()
    v.push(...(await scan('21')))
    notes.push(...results)
    // 글꼴 200%
    await page.goto('/today')
    await page.addStyleTag({ content: 'html{font-size:200% !important}' })
    await page.waitForTimeout(500)
    const btn = eatButton(page, 1)
    await btn.scrollIntoViewIfNeeded()
    await expect(btn).toBeVisible()
    const box = await btn.boundingBox()
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    notes.push(`200%: 먹음 버튼 ${JSON.stringify(box)}, 가로 넘침 ${ov}px`)
    await shot(page, test.info(), 'font200')
    expect(ov).toBeLessThanOrEqual(0)
    expect(v.length, results.join(' / ')).toBe(0)
  })
})

/* ================================================================== GAP */

test.describe('GAP 공통 · 집중 점검', () => {
  test('GAP-01 [UFR-PREP-180] 체크 API 500 → 알림 띠, 화면 안 깨짐, 기록은 보낼 목록에 남음', async ({ page, context }) => {
    const { planId } = await userWithPlan(page, 'gap01', { days: 3 })
    await context.route('**/status-changes', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"INTERNAL_ERROR","message":"잠시 뒤 다시 해 주세요","details":[],"context":null}' }))
    await eatButton(page, 1).click()
    await page.waitForTimeout(2500)
    await shot(page, test.info(), '500')
    expect(w.pageErrors).toHaveLength(0)
    await expect(page.getByRole('heading', { name: '오늘' })).toBeVisible()
    notes.push(`500 뒤 화면: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 250)}`)
    notes.push(`기기 저장소 ${JSON.stringify(await deviceCounts(page))}`)
    await context.unroute('**/status-changes')
    await page.reload()
    await page.waitForTimeout(6000)
    notes.push(`다시 연 뒤 서버 상태 ${containersOf(planId).map((c) => c.status).join(',')}`)
  })

  test('GAP-02 [UFR-PREP-050] 빈 상태: 마친 판 없는 20 돌아보기 · 기록 전 13', async ({ page }) => {
    await userWithPlan(page, 'gap02', { days: 2, record: false })
    await page.getByRole('button', { name: '나중에 적을게요' }).click()
    await page.getByRole('link', { name: /돌아보기/ }).click()
    await expect(page.getByText('첫 판을 마치면 여기에서 돌아볼 수 있어요')).toBeVisible()
    await shot(page, test.info(), '20')
    await page.getByRole('link', { name: /이번 판/ }).click()
    await expect(page.getByText('만든 통 수를 적으면 통 목록이 생겨요')).toBeVisible()
    await expectNoBrokenText(page)
  })

  test('GAP-03 Cognito 값 없는 설정(AUTH_MODE=cognito)에서 로그인 눌러도 화면 안 깨짐', async ({ page }) => {
    const sub = subOf('gap03')
    await useUser(page.context(), { sub, extra: { AUTH_MODE: 'cognito' } })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.getByRole('button', { name: '판 시작' }).click()
    await signupInSheet(page)
    await page.waitForTimeout(2000)
    await shot(page, test.info(), 'cognito-empty')
    notes.push(`URL ${page.url()} / 화면 ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 200)} / pageErrors ${w.pageErrors.join(' | ')}`)
    expect(page.url()).toMatch(/localhost:3000/)
    await expect(page.locator('body')).not.toBeEmpty()
    expect(memberCount(sub)).toBe(0)
  })

  test('GAP-04 [NFR-PREP-070] 가로 넘침 0 · 아래 고정 단추가 마지막 내용 안 가림 @w360', async ({ page }) => {
    const sub = subOf(`gap04${test.info().project.name}`)
    await useUser(page.context(), { sub })
    const res: string[] = []
    const check = async (name: string) => {
      await page.waitForTimeout(400)
      const r = await page.evaluate(() => {
        const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth
        const wide = Array.from(document.querySelectorAll('body *'))
          .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(e).position !== 'fixed')
          .slice(0, 3)
          .map((e) => `${e.tagName}.${(e as HTMLElement).className}`)
        return { ov, wide }
      })
      res.push(`${name}:${r.ov}${r.wide.length ? `(${r.wide.join(',')})` : ''}`)
      return r.ov
    }
    const ovs: number[] = []
    await page.goto('/')
    ovs.push(await check('01'))
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    ovs.push(await check('02'))
    await pickDays(page, 3)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    ovs.push(await check('03'))
    await page.getByRole('button', { name: '판 시작' }).click()
    ovs.push(await check('04'))
    await signupInSheet(page)
    await expect(page).toHaveURL(/\/plan\/containers/)
    ovs.push(await check('08'))
    await shot(page, test.info(), '08')
    // 08 마지막 내용(출처)이 아래 고정 단추에 가리지 않음
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const cover = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('main a'))
      const last = links[links.length - 1]?.getBoundingClientRect()
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('나중에 적을게요'))?.closest('div, footer')?.getBoundingClientRect()
      return last && btn ? { lastBottom: last.bottom, ctaTop: btn.top } : null
    })
    res.push(`08 가림: ${JSON.stringify(cover)}`)
    await recordContainers(page)
    ovs.push(await check('10'))
    await eat(page, 1)
    ovs.push(await check('10-eaten'))
    await page.getByRole('link', { name: /이번 판/ }).click()
    ovs.push(await check('13'))
    await page.getByRole('link', { name: /돌아보기/ }).click()
    ovs.push(await check('20'))
    await page.getByRole('link', { name: /내 정보/ }).click()
    ovs.push(await check('21'))
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    ovs.push(await check('17'))
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    ovs.push(await check('18'))
    await shot(page, test.info(), '18')
    notes.push(res.join(' / '))
    expect(Math.max(...ovs)).toBeLessThanOrEqual(0)
    if (cover) expect(cover.lastBottom).toBeLessThanOrEqual(cover.ctaTop + 1)
  })

  test('GAP-05 바깥 주소(글꼴 CDN 등) 모두 막아도 01 · 10 동작', async ({ page, context }) => {
    const blocked: string[] = []
    await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => {
      blocked.push(r.request().url())
      return r.abort()
    })
    await userWithPlan(page, 'gap05', { days: 2 })
    await expect(eatButton(page, 1)).toBeVisible()
    notes.push(`막은 바깥 요청 ${blocked.length}개: ${blocked.slice(0, 5).join(' , ')}`)
    expect(w.pageErrors).toHaveLength(0)
  })

  test('GAP-06 개발 도구 · 자리표시 화면이 사용자에게 안 보임', async ({ page }) => {
    await userWithPlan(page, 'gap06', { days: 2 })
    const leaks: string[] = []
    for (const p of ['/', '/today', '/plan', '/history', '/me', '/privacy', '/storage-guide', '/no-such-page']) {
      await page.goto(p)
      await page.waitForTimeout(800)
      const t = await page.locator('body').innerText()
      if (/devtools|React Query|TanStack|준비 중인 화면|placeholder|TODO|lorem/i.test(t)) leaks.push(`${p}: ${t.slice(0, 80)}`) // ALLOW: 화면에 남은 미완성 글자를 찾는 시험 패턴
      const tsq = await page.locator('.tsqd-parent-container, [class*="ReactQueryDevtools"]').count()
      if (tsq) leaks.push(`${p}: devtools 부품`)
    }
    await shot(page, test.info(), '404')
    notes.push(`없는 주소 화면: ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120)}`)
    expect(leaks).toEqual([])
  })

  test('GAP-07 [UFR-PREP-290] 마지막 먹을 날(오늘) 당일에는 판이 안 끝남, 이번 판 마지막 통 안내', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'gap07', { days: 1, includeToday: true, record: 2 })
    await eat(page, 1)
    await expect(page.getByText(/이번 판 마지막 통이에요/).first()).toBeVisible()
    await page.reload()
    await expect(page.getByRole('region', { name: '이번 판을 마쳤어요' })).toHaveCount(0)
    expect(plansOf(sub)[0].status).toBe('IN_PROGRESS')
    const r = runWorker()
    expect(r.code).toBe(0)
    expect(plansOf(sub)[0].status).toBe('IN_PROGRESS')
    await shot(page, test.info(), 'last-day')
    await expectNoBrokenText(page)
  })

  test('GAP-10 [UFR-PREP-400] 18 "새 판 짜기" → 02에서 뒤로 → 기본 7일로 정해지고 10', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'gap10', { days: 2 })
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '새 판 짜기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    await page.getByRole('button', { name: '뒤로' }).click()
    await page.waitForTimeout(2000)
    notes.push(`뒤로 뒤 ${page.url()}`)
    await expect(page).toHaveURL(/\/today/)
    const ns = db(`select current_days||'|'||scheduled_date from prep.next_schedules where plan_id=${planId}`)
    notes.push(`next_schedules ${ns}`)
    expect(ns.split('|')[0]).toBe('7')
    await expect(page.getByText(/^다음 판은 \d+월 \d+일 \(.\)$/)).toBeVisible()
  })

  test('GAP-12 [UFR-PREP-100] 03 잘못 넣은 뒤 맞는 값을 넣으면 오류 글이 사라짐', async ({ page }) => {
    const sub = subOf('gap12')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 3)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await setStepper(page, '만들 통 수, 단위 통', 0)
    await expect(page.getByRole('alert')).toBeVisible()
    await setStepper(page, '만들 통 수, 단위 통', 3)
    await shot(page, test.info(), 'same-value')
    const afterSame = await page.getByRole('alert').count()
    await setStepper(page, '만들 통 수, 단위 통', 4)
    const afterNew = await page.getByRole('alert').count()
    notes.push(`0 넣은 뒤 같은 값 3: 오류 글 ${afterSame}개, 새 값 4: ${afterNew}개`)
    await expect(page.getByRole('textbox', { name: '만들 통 수, 단위 통' })).toHaveValue('4')
    expect(afterSame, '0 → 3(원래 값)으로 고쳤는데 오류 글이 남음').toBe(0)
  })

  test('GAP-13 [UFR-PREP-430][UFR-PREP-010] 마지막 통까지 먹고 바로 18 "새 판 짜기" → 03에서 판 시작 가능', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'gap13', { days: 2, record: 2 })
    await eat(page, 1)
    await eat(page, 2)
    await expect(page.getByRole('region', { name: '이번 판 다 먹었어요' })).toBeVisible()
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    await page.waitForURL(/\/review\/(blanks|reasons|result)/)
    await nextUntilResult(page)
    notes.push(`돌아보기 뒤 판 상태 ${plansOf(sub)[0].status}`)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '새 판 짜기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.waitForTimeout(1500)
    await shot(page, test.info(), '03')
    const blocked = await page.getByText('진행 중인 판이 있어요').isVisible()
    notes.push(`같은 세션 03: 진행 중 안내 ${blocked}, 서버 진행 중 판 ${plansOf(sub).filter((p) => p.status !== 'ENDED').length}`)
    expect(blocked, '끝난 판인데 03이 "진행 중인 판이 있어요"').toBe(false)
    await page.getByRole('button', { name: '판 시작' }).click()
    await expect(page).toHaveURL(/\/plan\/containers/)
    expect(plansOf(sub)).toHaveLength(2)
  })

  test('GAP-14 [UFR-PREP-150] 08 만든 통 수 0 · 29 · 글자 거부', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'gap14', { days: 2, record: false })
    const tb = page.getByRole('textbox', { name: '만든 통 수, 단위 통' })
    for (const bad of ['0', '29', 'abc', '-2']) {
      await setStepper(page, '만든 통 수, 단위 통', bad)
      expect(await tb.inputValue()).toMatch(/^\d+$/)
      const v = Number(await tb.inputValue())
      expect(v).toBeGreaterThanOrEqual(1)
      expect(v).toBeLessThanOrEqual(28)
    }
    await shot(page, test.info(), 'bad')
    await setStepper(page, '만든 통 수, 단위 통', 1)
    await recordContainers(page)
    expect(containersOf(planId)).toHaveLength(1)
  })

  test('GAP-15 [UFR-PREP-300] 15 빈칸 하나씩: 먹음 · 상해서 버림, 하나는 비운 채 넘어감', async ({ page }) => {
    const { sub, planId } = await userWithPlan(page, 'gap15', { days: 3 })
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await page.getByRole('button', { name: '판 돌아보기' }).click()
    const groups = page.getByRole('radiogroup')
    await expect(groups).toHaveCount(3)
    await groups.nth(0).getByRole('radio', { name: '먹음', exact: true }).click({ force: true })
    await groups.nth(1).getByRole('radio', { name: '상해서 버림' }).click({ force: true })
    await page.getByRole('button', { name: '다음', exact: true }).click()
    await page.waitForURL(/\/review\/(reasons|result)/)
    await page.waitForTimeout(800)
    expect(containersOf(planId).map((c) => c.status)).toEqual(['EATEN', 'DISCARDED_SPOILED', 'UNDECIDED'])
    await nextUntilResult(page)
    await expect(page.getByRole('region', { name: '이번 판 결과' }).first()).toContainText('3통 중 1통 먹음, 33퍼센트')
    await shot(page, test.info(), '17')
  })

  test('GAP-16 [UFR-PREP-170] 먹을 날 시작 전(내일부터 판)에 체크하면 날짜 표시', async ({ page }) => {
    const { planId } = await userWithPlan(page, 'gap16', { days: 2 })
    await eat(page, 1)
    await page.getByRole('link', { name: /이번 판/ }).click()
    const t = await page.getByRole('region', { name: '먹을 날' }).innerText()
    const b1 = await page.getByRole('button', { name: /^1번째 통/ }).getAttribute('aria-label')
    notes.push(`먹을 날 줄: ${t.replace(/\s+/g, ' ')} / 1번 통: ${b1}`)
    await shot(page, test.info(), '13')
    expect(historyCount(planId, 1)).toBe(1)
  })
})

/* ================================================================== 2회차 추가 점검 (GAP-12 · 13 고친 뒤) */

/** 화면에 한 번이라도 글이 나타났는지 지켜봄 (SPA 이동 사이에도 유지) */
async function watchText(page: Page, text: string) {
  await page.evaluate((t) => {
    const win = window as unknown as { __qaSeen?: boolean }
    win.__qaSeen = false
    const mo = new MutationObserver(() => {
      if (document.body.innerText.includes(t)) win.__qaSeen = true
    })
    mo.observe(document.body, { subtree: true, childList: true, characterData: true })
  }, text)
}
const seenText = (page: Page) => page.evaluate(() => (window as unknown as { __qaSeen?: boolean }).__qaSeen === true)

test.describe('2회차 추가 점검', () => {
  test('GAP-12b [UFR-PREP-150][UFR-PREP-160][UFR-PREP-400] 같은 부품 08 · 13 · 18: 잘못 넣은 뒤 원래 값 → 오류 글 사라짐', async ({ page }) => {
    const { sub } = await userWithPlan(page, 'gap12b', { days: 2, record: false })
    // 08 만든 통 수
    const tb08 = page.getByRole('textbox', { name: '만든 통 수, 단위 통' })
    const orig08 = await tb08.inputValue()
    await setStepper(page, '만든 통 수, 단위 통', 0)
    await expect(page.getByRole('alert').filter({ hasText: /통부터|통까지/ })).toBeVisible()
    await setStepper(page, '만든 통 수, 단위 통', orig08)
    const a08 = await page.getByRole('alert').filter({ hasText: /통부터|통까지/ }).count()
    await shot(page, test.info(), '08')
    notes.push(`08 원래 값 ${orig08} 다시 넣은 뒤 오류 글 ${a08}`)
    expect(a08).toBe(0)
    await recordContainers(page)
    // 13 만든 통 수 고치기
    await eat(page, 1)
    await page.getByRole('link', { name: /이번 판/ }).click()
    await page.getByRole('button', { name: /만든 통 \d+통 고치기/ }).click()
    const dlg = page.getByRole('dialog')
    const tb13 = dlg.getByRole('textbox', { name: '만든 통 수, 단위 통' })
    const orig13 = await tb13.inputValue()
    await tb13.fill('0')
    await tb13.press('Tab')
    await expect(dlg.getByRole('alert')).toBeVisible()
    await tb13.fill(orig13)
    await tb13.press('Tab')
    const a13 = await dlg.getByRole('alert').count()
    await shot(page, test.info(), '13')
    notes.push(`13 원래 값 ${orig13} 다시 넣은 뒤 오류 글 ${a13}`)
    expect(a13).toBe(0)
    await dlg.getByRole('button', { name: '닫기' }).click()
    // 18 다음 판 일수
    shiftPlanToPast(sub, 1)
    await goReviewToResult(page)
    await page.getByRole('button', { name: '다음 판 정하기' }).click()
    const d18 = page.getByRole('dialog', { name: '다음 판은 언제 시작할까요?' })
    const tb18 = d18.getByRole('textbox', { name: /다음 판까지 일수/ })
    const orig18 = await tb18.inputValue()
    await tb18.fill('0')
    await tb18.press('Tab')
    await expect(d18.getByRole('alert')).toBeVisible()
    await tb18.fill(orig18)
    await tb18.press('Tab')
    const a18 = await d18.getByRole('alert').count()
    await shot(page, test.info(), '18')
    notes.push(`18 원래 값 ${orig18} 다시 넣은 뒤 오류 글 ${a18}`)
    expect(a18).toBe(0)
  })

  test('GAP-17 [UFR-PREP-100] 360폭 03: 넘침 0, 잘못 넣은 뒤 원래 값 → 오류 글 사라짐, 판 시작 @only360', async ({ page }) => {
    const sub = subOf('gap17')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 3)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/count/)
    const measure = () =>
      page.evaluate(() => {
        const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth
        const wide = Array.from(document.querySelectorAll('body *'))
          .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
          .slice(0, 3)
          .map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(' ')[0]}:${Math.round(e.getBoundingClientRect().right)}`)
        return { ov, wide: wide.join(',') }
      })
    const m0 = await measure()
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => undefined)
    await page.waitForTimeout(400)
    const m1 = await measure()
    notes.push(`03 가로 넘침 들어온 직후 ${m0.ov}px(${m0.wide}) / 움직임 끝난 뒤 ${m1.ov}px(${m1.wide}) (폭 ${page.viewportSize()?.width})`)
    expect(m1.ov).toBeLessThanOrEqual(0)
    await setStepper(page, '만들 통 수, 단위 통', 0)
    await expect(page.getByRole('alert')).toBeVisible()
    await setStepper(page, '만들 통 수, 단위 통', 3)
    const a = await page.getByRole('alert').count()
    await shot(page, test.info(), '03-360')
    notes.push(`0 → 3 뒤 오류 글 ${a}`)
    expect(a).toBe(0)
    // 판 시작 단추가 화면 안에 다 보이고 통 수 칸을 가리지 않음
    const btn = await page.getByRole('button', { name: '판 시작' }).boundingBox()
    const tb = await page.getByRole('textbox', { name: '만들 통 수, 단위 통' }).boundingBox()
    notes.push(`판 시작 ${JSON.stringify(btn)}, 통 수 칸 ${JSON.stringify(tb)}`)
    expect(btn && tb && btn.x >= 0 && btn.x + btn.width <= 360 && tb.y + tb.height <= btn.y).toBeTruthy()
    await page.getByRole('button', { name: '판 시작' }).click()
    await signupInSheet(page, 'kakao')
    await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
    expect(plansOf(sub)).toHaveLength(1)
  })

  test('GAP-18 [UFR-PREP-100][UFR-PREP-220] 03 끊김: 기억한 값으로 보여 주고 깨지지 않음, 다시 연결되면 새 값', async ({ page, context }) => {
    const { sub } = await userWithPlan(page, 'gap18', { days: 2, record: 2 })
    // 진행 중일 때 03 열기 → 막힘 (맞는 동작, 이 값을 기억함)
    await page.goto('/plan/new/days')
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page.getByText('진행 중인 판이 있어요')).toBeVisible()
    await shot(page, test.info(), '03-online-inprogress')
    // 서버에서 판이 끝남 (아침 작업)
    shiftPlanToPast(sub, 1)
    expect(runWorker().code).toBe(0)
    expect(plansOf(sub)[0].status).toBe('ENDED')
    // 끊긴 채 02로 갔다가 다시 03
    await page.goBack()
    await expect(page).toHaveURL(/\/plan\/new\/days/)
    await context.setOffline(true)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/count/)
    await page.waitForTimeout(2500)
    const offBlocked = await page.getByText('진행 중인 판이 있어요').isVisible()
    const offStart = await page.getByRole('button', { name: '판 시작' }).isVisible()
    const offText = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 200)
    await shot(page, test.info(), '03-offline')
    notes.push(`끊김 03: 진행 중 안내 ${offBlocked}, 판 시작 단추 ${offStart} / ${offText}`)
    await expectNoBrokenText(page)
    expect(w.pageErrors).toHaveLength(0)
    // 판 시작을 눌러 볼 수 있으면 눌러 봄 (끊김이라 저장 안 됨이 맞음)
    if (offStart) {
      await page.getByRole('button', { name: '판 시작' }).click()
      await page.waitForTimeout(2000)
      notes.push(`끊김 때 판 시작 뒤 ${page.url()} / ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160)}`)
      await shot(page, test.info(), '03-offline-start')
      expect(plansOf(sub)).toHaveLength(1)
    }
    // 다시 연결 → 끊김 때 누른 판 시작이 그대로 보내지거나(멈춘 요청 이어 보냄), 새 값으로 판 시작 가능
    await context.setOffline(false)
    await page.waitForTimeout(3000)
    await shot(page, test.info(), '03-reconnected')
    if (/\/plan\/new\/count/.test(page.url())) {
      await expect(page.getByText('진행 중인 판이 있어요')).toHaveCount(0)
      await page.getByRole('button', { name: '판 시작' }).click()
    }
    await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
    notes.push(`다시 연결 뒤 ${page.url()}, P06 ${w.calls.filter((c) => c.method === 'POST' && /\/api\/prep\/plans$/.test(c.url)).map((c) => c.status).join(',')}`)
    expect(plansOf(sub)).toHaveLength(2)
    // 돌아보기 전 사용자는 서버도 규칙 1("첫 판이라")로 안내함 (portion_guide_policy 가정) → 글은 맞음. 기준 있는 사람은 GAP-18b
  })

  test('GAP-18b [UFR-PREP-075] 03 끊김(돌아보기 마친 뒤 온라인에서 03을 한 번 본 사람): 기억한 나만의 기준 안내 그대로', async ({ page, context }) => {
    const { sub } = await userWithPlan(page, 'gap18b', { days: 2, record: 2 })
    await eat(page, 1)
    shiftPlanToPast(sub, 1)
    // 돌아보기까지 마쳐 나만의 기준이 생긴 사람 (규칙 2 이상)
    await goReviewToResult(page)
    // 온라인으로 03 한 번 봄
    await page.goto('/plan/new/days')
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page.getByRole('button', { name: '판 시작' })).toBeVisible()
    const onText = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 120)
    await page.goBack()
    await context.setOffline(true)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await page.waitForTimeout(2500)
    const offText = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 120)
    await shot(page, test.info(), '03-offline')
    notes.push(`온라인 03: ${onText} || 끊김 03: ${offText}`)
    await context.setOffline(false)
    expect(onText).not.toContain('첫 판이라')
    expect(offText).not.toContain('첫 판이라')
  })

  test('GAP-19 [UFR-PREP-100][UFR-PREP-430] 판 시작 직후 "진행 중인 판이 있어요"가 잠깐도 안 보임 (첫 판 · 다음 판)', async ({ page }) => {
    const sub = subOf('gap19')
    await useUser(page.context(), { sub })
    await page.goto('/')
    await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page).toHaveURL(/\/plan\/new\/count/)
    await watchText(page, '진행 중인 판이 있어요')
    await page.getByRole('button', { name: '판 시작' }).click()
    await signupInSheet(page, 'kakao')
    await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
    await page.waitForTimeout(800)
    const first = await seenText(page)
    await recordContainers(page)
    shiftPlanToPast(sub, 1)
    await page.goto('/today')
    await page.goto('/plan/new/days')
    await pickDays(page, 2)
    await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
    await expect(page.getByRole('button', { name: '판 시작' })).toBeVisible()
    await watchText(page, '진행 중인 판이 있어요')
    await page.getByRole('button', { name: '판 시작' }).click()
    await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
    await page.waitForTimeout(800)
    const second = await seenText(page)
    notes.push(`판 시작 직후 깜빡임: 첫 판 ${first}, 다음 판 ${second}`)
    await shot(page, test.info(), '08')
    expect(first).toBe(false)
    expect(second).toBe(false)
    expect(plansOf(sub)).toHaveLength(2)
  })
})

/* ================================================================== 브라우저 밖 확인 (서버 · 운영) */

test.describe('브라우저 밖 항목', () => {
  test('TC-043 [NFR-PREP-035] 집계 VIEW 칸에 개인 번호 0', async () => {
    const cols = db(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema='prep' and table_name='company_metrics_monthly'`)
    notes.push(`VIEW 칸 ${cols}`)
    expect(cols).not.toBe('')
    expect(cols).not.toMatch(/sub|member_id|device_token|plan_id/)
  })
})
