/**
 * Phase 4 / Step 1-2a 브라우저 시험 설정 (가디언)
 * - 실제 서버: 화면 3000 → 진입점 흉내 8080 → prep 8001 · recipe 8000 (MOCK_MODE=false)
 * - 기본 390×844 (휴대폰), 360 폭은 @w360 붙은 시험만 한 번 더
 * - 결과: ../.temp/test-results.json, 캡처 ../.temp/iter-{N}/ (QA_ITER, 기본 1)
 */
import { defineConfig } from '@playwright/test'

const port = process.env.FRONTEND_PORT || '3000'

export default defineConfig({
  testDir: './tests',
  outputDir: '../.temp/playwright-output',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  fullyParallel: false,
  globalSetup: './tests/global-setup.ts',
  globalTeardown: './tests/global-teardown.ts',
  reporter: [['json', { outputFile: '../.temp/test-results.json' }], ['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
    actionTimeout: 15_000,
    // 처음 쓰는 사람에게 뜨는 따라하기 말풍선(G-6)은 끈 채로 시작. 말풍선 자체를 보는 시험은 따로 켬
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${port}`,
          localStorage: [{ name: 'mealroutine.guide.v1', value: JSON.stringify({ done: [], skipped: true }) }],
        },
      ],
    },
  },
  projects: [
    {
      name: 'm390',
      use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, isMobile: false, hasTouch: false },
      grepInvert: /@only360/,
    },
    {
      name: 'w360',
      use: { browserName: 'chromium', viewport: { width: 360, height: 780 } },
      grep: /@w360|@only360/,
    },
  ],
})
