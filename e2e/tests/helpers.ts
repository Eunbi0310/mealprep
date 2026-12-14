/**
 * 브라우저 시험 도우미 (가디언, Phase 4 / Step 1-2a)
 * - 사용자: runtime-env.js를 가로채 DEV_USER_SUB만 시험 사용자로 바꿈 (.env·화면 코드는 그대로)
 * - DB: docker exec로 psql (시험 데이터 확인 · 시험용 날짜 당기기만)
 * - 기록: 시험마다 콘솔 오류 · 4xx/5xx 응답을 .temp/iter-{N}/logs/{TC}.json에 남김
 */
import { execFileSync, execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test'

export const ROOT = path.resolve(__dirname, '..', '..')
export const ITER = process.env.QA_ITER || '1'
export const SHOT_DIR = path.join(ROOT, '.temp', `iter-${ITER}`)
export const LOG_DIR = path.join(SHOT_DIR, 'logs')
export const GATEWAY = 'http://localhost:8080'
export const RUN = Date.now().toString(36)
mkdirSync(LOG_DIR, { recursive: true })

/* ------------------------------------------------------------------ 사용자 */

export function subOf(tag: string): string {
  return `qa-e2e-${tag.toLowerCase()}-${RUN}`
}

export interface RuntimeOverride {
  sub: string
  provider?: 'kakao' | 'google'
  extra?: Record<string, string>
}

/** 화면 설정 파일을 가로채 시험 사용자로 바꿈 (컨텍스트 단위) */
export async function useUser(context: BrowserContext, o: RuntimeOverride): Promise<void> {
  await context.unroute('**/runtime-env.js').catch(() => undefined)
  await context.route('**/runtime-env.js', async (route) => {
    const res = await route.fetch()
    let body = await res.text()
    body = body.replace(/DEV_USER_SUB: "[^"]*"/, `DEV_USER_SUB: "${o.sub}"`)
    body = body.replace(/DEV_LOGIN_PROVIDER: "[^"]*"/, `DEV_LOGIN_PROVIDER: "${o.provider ?? 'kakao'}"`)
    for (const [k, v] of Object.entries(o.extra ?? {})) body = body.replace(new RegExp(`${k}: "[^"]*"`), `${k}: "${v}"`)
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'cache-control': 'no-store' } })
  })
}

/* ------------------------------------------------------------------ 기록 (콘솔 · 네트워크) */

export interface NetLine {
  method: string
  url: string
  status: number
  body?: string
}
export interface Watch {
  consoleErrors: string[]
  bad: NetLine[]
  calls: NetLine[]
  pageErrors: string[]
}

export function watch(page: Page): Watch {
  const w: Watch = { consoleErrors: [], bad: [], calls: [], pageErrors: [] }
  page.on('console', (m) => {
    if (m.type() === 'error') w.consoleErrors.push(m.text().slice(0, 300))
  })
  page.on('pageerror', (e) => w.pageErrors.push(String(e).slice(0, 300)))
  page.on('response', async (r) => {
    const u = r.url()
    if (!u.includes('/api/')) return
    const line: NetLine = { method: r.request().method(), url: u.replace(/^https?:\/\/[^/]+/, ''), status: r.status() }
    w.calls.push(line)
    if (r.status() >= 400) {
      try {
        line.body = (await r.text()).slice(0, 200)
      } catch {
        /* 본문 없음 */
      }
      w.bad.push(line)
    }
  })
  page.on('requestfailed', (req) => {
    if (req.url().includes('/api/'))
      w.calls.push({ method: req.method(), url: req.url().replace(/^https?:\/\/[^/]+/, ''), status: -1, body: req.failure()?.errorText })
  })
  return w
}

export function tcIdOf(info: TestInfo): string {
  const m = info.title.match(/^(TC-\d+[a-z]?|GAP-\d+[a-z]?)/)
  return (m ? m[1] : info.title.slice(0, 20)).toLowerCase() + (info.project.name === 'w360' ? '-360' : '')
}

export function saveLog(info: TestInfo, w: Watch, notes: string[] = []): void {
  const id = tcIdOf(info)
  writeFileSync(
    path.join(LOG_DIR, `${id}.json`),
    JSON.stringify(
      { title: info.title, status: info.status, consoleErrors: w.consoleErrors, pageErrors: w.pageErrors, bad: w.bad, calls: w.calls, notes },
      null,
      2,
    ),
  )
}

/** 중간 캡처: .temp/iter-N/tc-{id}-{step}.png */
export async function shot(page: Page, info: TestInfo, step?: string): Promise<void> {
  const id = tcIdOf(info)
  const name = step ? `tc-${id}-${step}.png` : `tc-${id}.png`
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: true }).catch(() => undefined)
}

/* ------------------------------------------------------------------ DB · 워커 */

export function db(sql: string): string {
  return execFileSync(
    'docker',
    ['exec', 'mealprep-postgres', 'sh', '-c', 'psql -U "$POSTGRES_USER" -d prep -At -F "|" -v ON_ERROR_STOP=1 -c "$1"', '_', sql],
    { encoding: 'utf8' },
  ).trim()
}

export function dbRows(sql: string): string[][] {
  const out = db(sql)
  return out === '' ? [] : out.split(/\r?\n/).map((l) => l.split('|'))
}

export const q = (s: string) => `'${s.replace(/'/g, "''")}'`

export function memberCount(sub: string): number {
  return Number(db(`select count(*) from prep.members where sub=${q(sub)}`))
}

export function plansOf(sub: string): { planId: number; status: string; mealDates: string; count: number; guideRuleNo: number; kept: string; release: string; prev: string; cont: string }[] {
  return dbRows(
    `select p.plan_id, p.status, array_to_string(p.meal_dates, ','), p.confirmed_container_count, p.guide_rule_no, p.kept_suggestion, p.release_no, coalesce(p.previous_plan_id::text,''), p.continuation
     from prep.plans p join prep.members m using(member_id) where m.sub=${q(sub)} order by p.plan_id`,
  ).map((r) => ({
    planId: Number(r[0]),
    status: r[1],
    mealDates: r[2],
    count: Number(r[3]),
    guideRuleNo: Number(r[4]),
    kept: r[5],
    release: r[6],
    prev: r[7],
    cont: r[8],
  }))
}

export function containersOf(planId: number): { id: number; status: string }[] {
  return dbRows(`select container_id, status from prep.containers where plan_id=${planId} order by container_id`).map((r) => ({
    id: Number(r[0]),
    status: r[1],
  }))
}

export function historyCount(planId: number, containerId?: number): number {
  return Number(
    db(`select count(*) from prep.container_status_histories where plan_id=${planId}${containerId ? ` and container_id=${containerId}` : ''}`),
  )
}

/**
 * 시험용 판 끝 만들기: 진행 중(또는 기록 전) 판의 먹을 날을 "endedDaysAgo일 전"에 끝나도록 당김.
 * 시작 시각은 같은 사람의 다른 판보다 늦게 둠 (P01은 가장 늦게 시작한 판을 봄, frontend-integration 8장)
 * moveChecks: 이미 누른 체크 시각도 같은 날 수만큼 당김 (판 안 체크로 만들기, D-46 달력 시험)
 */
export function shiftPlanToPast(sub: string, endedDaysAgo = 1, moveChecks = false): number {
  const k = endedDaysAgo
  const planId = Number(
    db(`with t as (select (now() at time zone 'Asia/Seoul')::date as today),
      p as (select p.plan_id, p.member_id, cardinality(p.meal_dates) n from prep.plans p join prep.members m using(member_id)
            where m.sub=${q(sub)} and p.status in ('BEFORE_RECORD','IN_PROGRESS'))
      update prep.plans x set
        meal_dates = (select array_agg(g::date order by g) from generate_series((select today from t) - ${k} - p.n + 1, (select today from t) - ${k}, interval '1 day') g),
        started_at = greatest((((select today from t) - ${k} - p.n)::timestamp at time zone 'Asia/Seoul') + interval '9 hours',
                              coalesce((select max(y.started_at) from prep.plans y where y.member_id = p.member_id and y.plan_id <> p.plan_id), 'epoch'::timestamptz) + interval '1 second')
      from p where x.plan_id = p.plan_id returning x.plan_id`).split(/\r?\n/)[0],
  )
  if (moveChecks && planId) {
    db(`update prep.container_status_histories set pressed_at = pressed_at - interval '${k} days', received_at = received_at - interval '${k} days' where plan_id=${planId}`)
  }
  return planId
}

export function runWorker(): { code: number; out: string } {
  try {
    const out = execSync('python tools/run-local.py worker morning', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { code: 0, out }
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string }
    return { code: err.status ?? 1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` }
  }
}

/* ------------------------------------------------------------------ 날짜 */

export function kstToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** 화면 이름 꼴 "12월 15일" */
export function korDay(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number)
  return `${m}월 ${d}일`
}

/* ------------------------------------------------------------------ 화면 흐름 */

/** 02: 오늘(또는 내일)부터 n일을 고름. 고른 날 목록(YYYY-MM-DD) 돌려줌 */
export async function pickDays(page: Page, n: number, includeToday = false): Promise<string[]> {
  await expect(page).toHaveURL(/\/plan\/new\/days/)
  const group = page.getByRole('group').first()
  await expect(group.getByRole('button').first()).toBeVisible()
  const today = kstToday()
  const start = includeToday ? today : addDays(today, 1)
  const want = Array.from({ length: n }, (_, i) => addDays(start, i))
  const wantNames = new Set(want.map(korDay))
  const buttons = group.getByRole('button')
  const total = await buttons.count()
  const info: { idx: number; day: string; pressed: boolean; pickable: boolean }[] = []
  for (let i = 0; i < total; i++) {
    const b = buttons.nth(i)
    const name = ((await b.getAttribute('aria-label')) ?? (await b.textContent()) ?? '').trim()
    const day = name.split(',')[0].trim()
    const pressed = (await b.getAttribute('aria-pressed')) === 'true'
    const pickable = /(빠짐|고름)/.test(name) && !(await b.isDisabled())
    info.push({ idx: i, day, pressed, pickable })
  }
  // 먼저 더 고르고(0일 막힘 피함) 그다음 뺌
  for (const it of info) if (it.pickable && wantNames.has(it.day) && !it.pressed) await buttons.nth(it.idx).click()
  for (const it of info) if (it.pickable && !wantNames.has(it.day) && it.pressed) await buttons.nth(it.idx).click()
  return want
}

export async function setStepper(page: Page, label: RegExp | string, value: number | string): Promise<void> {
  const tb = page.getByRole('textbox', { name: label })
  await tb.fill(String(value))
  await tb.press('Tab')
}

export async function signupInSheet(page: Page, provider: 'kakao' | 'google' = 'kakao'): Promise<void> {
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await dlg.getByText('만 14세 이상이에요 (필수)', { exact: true }).click()
  await dlg.getByRole('button', { name: provider === 'kakao' ? '카카오 로그인' : 'Google 계정으로 계속하기' }).click()
}

/** 01 → 02 → 03 → 04 가입 → 08. 판 번호 돌려줌 */
export async function startFirstPlan(
  page: Page,
  sub: string,
  opts: { days?: number; count?: number; includeToday?: boolean; provider?: 'kakao' | 'google' } = {},
): Promise<number> {
  await page.goto('/')
  await page.getByRole('button', { name: '첫 판 둘러보기' }).click()
  await pickDays(page, opts.days ?? 3, opts.includeToday ?? false)
  await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
  await expect(page).toHaveURL(/\/plan\/new\/count/)
  if (opts.count !== undefined) await setStepper(page, '만들 통 수, 단위 통', opts.count)
  await page.getByRole('button', { name: '판 시작' }).click()
  await signupInSheet(page, opts.provider ?? 'kakao')
  await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
  const plans = plansOf(sub)
  return plans[plans.length - 1].planId
}

/** 판이 끝난 뒤(로그인한 채) 10 새 판 시작 → 02 → 03 → 판 시작 → 08 */
export async function startNextPlanFromToday(page: Page, sub: string, opts: { days?: number; count?: number; includeToday?: boolean } = {}): Promise<number> {
  await page.goto('/today')
  await page.getByRole('button', { name: '새 판 시작' }).click()
  await pickDays(page, opts.days ?? 3, opts.includeToday ?? false)
  await page.getByRole('button', { name: '다음: 통 수 정하기' }).click()
  await expect(page).toHaveURL(/\/plan\/new\/count/)
  if (opts.count !== undefined) await setStepper(page, '만들 통 수, 단위 통', opts.count)
  await page.getByRole('button', { name: '판 시작' }).click()
  await expect(page).toHaveURL(/\/plan\/containers/, { timeout: 15_000 })
  const plans = plansOf(sub)
  return plans[plans.length - 1].planId
}

export async function recordContainers(page: Page, count?: number): Promise<void> {
  await expect(page).toHaveURL(/\/plan\/containers/)
  if (count !== undefined) await setStepper(page, '만든 통 수, 단위 통', count)
  const p09 = page.waitForResponse((r) => /\/containers$/.test(r.url()) && r.request().method() !== 'GET')
  await page.getByRole('button', { name: '다 담았어요' }).click()
  await p09
  await expect(page).toHaveURL(/\/today/, { timeout: 15_000 })
}

export function eatButton(page: Page, n: number) {
  return page.getByRole('button', { name: new RegExp(`^${n}번째 통.*먹음으로 남기기$`) })
}

export async function eat(page: Page, n: number, waitServer = true): Promise<void> {
  // 10 화면은 먹음 연속 누름을 800ms 막음 (TodayPage DOUBLE_TAP_MS, 프로토타입 시험 "먹음 연속 두 번" 고침) → 사람처럼 잠깐 쉼
  await page.waitForTimeout(900)
  const resp = waitServer ? page.waitForResponse((r) => r.url().includes(`/containers/${n}/status-changes`)) : null
  await eatButton(page, n).click()
  if (resp) await resp
}

export async function summaryText(page: Page): Promise<string> {
  return (await page.getByRole('region', { name: '이번 판 요약' }).innerText()).replace(/\s+/g, ' ')
}

/** 본문에 비정상 글자(NaN · undefined · null · Infinity · [object) 없음 */
export async function expectNoBrokenText(page: Page): Promise<void> {
  const t = await page.locator('body').innerText()
  expect(t, '비정상 글자').not.toMatch(/NaN|undefined|\bnull\b|Infinity|\[object/)
}

/** 시험 사용자 탈퇴 (정리용, 진입점 거쳐 P16) */
export async function withdrawViaApi(sub: string): Promise<number> {
  const r = await fetch(`${GATEWAY}/api/prep/members/me`, { method: 'DELETE', headers: { Authorization: `Bearer dev-${sub}` } })
  return r.status
}

/** 기기 저장소 (IndexedDB mealprep-device) 가게별 줄 수 */
export async function deviceCounts(page: Page): Promise<Record<string, number>> {
  return page.evaluate(async () => {
    const out: Record<string, number> = {}
    const dbs = (await indexedDB.databases?.()) ?? []
    if (!dbs.some((d) => d.name === 'mealprep-device')) return out
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open('mealprep-device')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    for (const name of Array.from(db.objectStoreNames)) {
      out[name] = await new Promise<number>((res) => {
        const tx = db.transaction(name, 'readonly')
        const c = tx.objectStore(name).count()
        c.onsuccess = () => res(c.result)
        c.onerror = () => res(-1)
      })
    }
    db.close()
    return out
  })
}
