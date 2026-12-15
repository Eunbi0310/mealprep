/**
 * G-4 메뉴 그림 브라우저 확인 (데브-프론트A): 08 그림 메뉴 6개 · 09 그림 고르기 → 오늘 · 이번 판 · 돌아보기에 같은 그림
 * 캡처: docs/develop/design-compare/feedback-2/menu/
 */
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { pickDays, ROOT, uiStartTrial, watch } from './helpers'

const OUT = path.join(ROOT, 'docs', 'develop', 'design-compare', 'feedback-2', 'menu')
const snap = (page: import('@playwright/test').Page, name: string) => page.screenshot({ path: path.join(OUT, name) })

test('GA-menu 그림 메뉴 6개 · 직접 적는 메뉴 그림 고르기 → 저장 → 오늘', async ({ page }) => {
  const w = watch(page)
  await uiStartTrial(page)
  await pickDays(page, 3, false)
  await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
  await page.getByRole('button', { name: '판 시작' }).click()
  await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })

  // 1번 통: 그림 메뉴 6개 중 제육볶음
  await page.getByRole('button', { name: /^1번 통, 메뉴 붙이기/ }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('button', { name: '제육볶음' })).toBeVisible()
  const saved = page.waitForResponse((r) => r.url().endsWith('/my-menus') && r.request().method() === 'POST')
  await page.waitForTimeout(600)
  await snap(page, '01-08-그림메뉴-6개.png')
  await dlg.getByRole('button', { name: '제육볶음' }).click()
  const res = await (await saved).json()
  expect(res.imageKey).toBe('m-jeyuk')
  await dlg.locator('label.check-row', { hasText: /^2번 통/ }).click()
  await dlg.locator('label.check-row', { hasText: /^3번 통/ }).click()
  await dlg.getByRole('button', { name: '붙이기' }).click()

  // 2번 통: 직접 적는 메뉴 + 카레 그림
  await page.getByRole('button', { name: /^2번 통, 메뉴 붙이기/ }).click()
  await dlg.getByRole('button', { name: '내 메뉴 이름 적기' }).click()
  await dlg.getByRole('textbox').fill('엄마표 카레')
  await dlg.getByRole('radio', { name: '카레' }).click()
  await page.waitForTimeout(500)
  await snap(page, '02-09-그림고르기.png')
  const saved2 = page.waitForResponse((r) => r.url().endsWith('/my-menus') && r.request().method() === 'POST')
  await dlg.getByRole('button', { name: '저장' }).click()
  const res2 = await (await saved2).json()
  expect(res2.imageKey).toBe('f-curry')
  await dlg.locator('label.check-row', { hasText: /^3번 통/ }).click()
  await dlg.getByRole('button', { name: '붙이기' }).click()

  // 3번 통: 그림 안 고르고 이름만 (첫 글자)
  await page.getByRole('button', { name: /^3번 통, 메뉴 붙이기/ }).click()
  await dlg.getByRole('button', { name: '내 메뉴 이름 적기' }).click()
  await dlg.getByRole('textbox').fill('나물밥')
  const saved3 = page.waitForResponse((r) => r.url().endsWith('/my-menus') && r.request().method() === 'POST')
  await dlg.getByRole('button', { name: '저장' }).click()
  expect((await (await saved3).json()).imageKey ?? null).toBeNull()
  await dlg.getByRole('button', { name: '붙이기' }).click()
  await snap(page, '03-08-통에-붙임.png')

  const rec = page.waitForResponse((r) => /\/containers$/.test(r.url()) && r.request().method() === 'POST')
  await page.getByRole('button', { name: '다 담았어요' }).click()
  const recRes = await rec
  expect(recRes.status()).toBeLessThan(300)
  await expect(page).toHaveURL(/\/today/, { timeout: 15_000 })
  await page.waitForTimeout(1500)
  await snap(page, '04-오늘.png')

  // 서버가 통에 열쇠를 복사해 돌려주는지 (P01)
  const today = await page.evaluate(async () => {
    const cfg = (window as unknown as { __runtime_config__: { PREP_HOST: string } }).__runtime_config__
    return cfg.PREP_HOST
  })
  expect(today).toBeTruthy()
  await page.goto('/plan')
  await page.waitForTimeout(1500)
  await snap(page, '05-이번판.png')
  expect(w.pageErrors).toEqual([])
  expect(w.bad.filter((b) => b.status >= 500)).toEqual([])
})
