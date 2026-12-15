/**
 * G-2 프로필 · G-3 챌린지 달력 브라우저 확인 (데브-프론트B): 회원 2명 참여 → 프로필 → 먹음(사진) → 반 화면 달력, 폭 390
 * 캡처: docs/develop/design-compare/feedback-2/profile-calendar/
 */
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { addDays, api, apiEatWithPhoto, apiJoin, apiNewChallenge, apiSignup, fixture, kstToday, ROOT, uiLogin, watch, type Account } from './helpers'

const OUT = path.join(ROOT, 'docs', 'develop', 'design-compare', 'feedback-2', 'profile-calendar')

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

test('GB 프로필 올리기·고르기 → 반 순위·사진·달력에 얼굴', async ({ page }) => {
  const w = watch(page)
  await page.addInitScript(() => localStorage.setItem('mealroutine.guide.v1', JSON.stringify({ done: [], skipped: true })))
  const A = await apiSignup('pa')
  const B = await apiSignup('pb')
  const ch = await apiNewChallenge(A, { startOffset: 0, days: 7 })
  expect((await apiJoin(B, ch.challengeId)).status).toBeLessThan(300)
  const planA = await planWithMenus(A, [{ name: '제육볶음', imageKey: 'm-jeyuk' }, { name: '엄마표 카레', imageKey: null }, null])
  const planB = await planWithMenus(B, [{ name: '두부조림', imageKey: 'm-dubu' }, null, { name: '감자조림', imageKey: 'm-gamja' }])
  for (const [a, p, n] of [[A, planA, 1], [A, planA, 2], [B, planB, 1], [B, planB, 3]] as const) {
    const r = await apiEatWithPhoto(a, p, n, fixture('meal-small.jpg'))
    expect(r.status, `먹음 ${JSON.stringify(r.json)}`).toBeLessThan(300)
  }
  const pick = await api(B, 'PUT', '/api/prep/members/me/profile-avatar', { avatarKey: 'p-face4' })
  expect(pick.status).toBe(200)

  // 화면: A로 로그인 → 내 정보
  await uiLogin(page, A.loginId!, A.password!)
  await expect(page).toHaveURL(/\/today|\/plan/, { timeout: 15_000 })
  await page.goto('/me')
  await expect(page.getByRole('button', { name: /프로필 그림 바꾸기/ })).toBeVisible()
  await page.screenshot({ path: path.join(OUT, '02-me-profile-entry.png') })
  await page.getByRole('button', { name: /프로필 그림 바꾸기/ }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('button', { name: '그림 1' })).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, '03-profile-sheet-initial.png') })
  await dlg.getByRole('button', { name: '그림 1' }).click()
  await expect(page.getByText('프로필 그림을 골랐어요').first()).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await dlg.getByRole('button', { name: '사진 올리기' }).click()
  await (await chooser).setFiles(fixture('meal-small.jpg'))
  await expect(page.getByText('프로필 사진을 바꿨어요').first()).toBeVisible({ timeout: 15_000 })
  await expect(dlg.getByRole('button', { name: '사진 지우기' })).toBeVisible()
  await page.waitForTimeout(600)
  await page.screenshot({ path: path.join(OUT, '04-profile-sheet-photo.png') })
  const mine = await api(A, 'GET', '/api/prep/members/me/profile')
  expect(mine.json.profile.photoId).toBeTruthy()
  // 그림을 다시 고르면 사진은 지워짐 → 다시 사진 올려 반 화면에서 사진 얼굴 확인
  await dlg.getByRole('button', { name: '그림 2' }).click()
  await expect(dlg.getByRole('button', { name: '사진 지우기' })).toHaveCount(0, { timeout: 10_000 })
  const chooser2 = page.waitForEvent('filechooser')
  await dlg.getByRole('button', { name: '사진 올리기' }).click()
  await (await chooser2).setFiles(fixture('meal-small.jpg'))
  await expect(dlg.getByRole('button', { name: '사진 지우기' })).toBeVisible({ timeout: 15_000 })
  await dlg.getByRole('button', { name: '닫기' }).click()

  // 반 화면: 순위 줄(사진 얼굴·그림 얼굴) · 달력 · 사진 모음
  await page.goto(`/challenge/${ch.challengeId}`)
  await expect(page.getByTestId('challenge-calendar')).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: path.join(OUT, '05-board-top.png') })
  await page.getByTestId('challenge-calendar').scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, '06-board-calendar.png') })
  const today = page.getByRole('button', { name: /눌러서 보기/ })
  await expect(today).toHaveCount(1)
  await today.click()
  await expect(page.getByRole('dialog').getByText('엄마표 카레')).toBeVisible()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: path.join(OUT, '07-calendar-day-sheet.png') })
  await page.getByRole('dialog').getByRole('button', { name: '닫기' }).click()
  await page.getByRole('heading', { name: '먹음 사진' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(OUT, '08-board-photos.png') })
  test.info().annotations.push({ type: "bad-responses", description: JSON.stringify(w.bad) }, { type: "console-errors", description: JSON.stringify(w.consoleErrors.concat(w.pageErrors)) })
})
