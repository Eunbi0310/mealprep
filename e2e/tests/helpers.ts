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

/* ================================================================== v1.1 (가디언, 2026-12-15)
 * 새 기능 시험용 도우미. 기존 dev- 토큰 도우미(useUser·withdrawViaApi)는 v1.1에서 쓰지 않음.
 * - API 도우미: 진입점(8080)에 fetch. 접근 토큰은 응답 본문, 갱신 쿠키는 Set-Cookie 머리글에서 직접 꺼냄
 * - 화면 도우미: 화면 요소 이름은 dev-plan 15-4 가정 (docs/develop/test/e2etest-v11-plan.md 2장에 목록)
 */
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const FIXTURE_DIR = path.join(ROOT, 'e2e', 'fixtures')
export const fixture = (name: string) => path.join(FIXTURE_DIR, name)
export const PRIVACY_VERSION = '2026-12-15'
export const PASSWORD = 'dosirak-2027'

/** 같은 실행 안에서 겹치지 않는 아이디 (4~20자, 영문·숫자·밑줄). 대문자 섞어 대소문자 시험에도 씀 */
let idSeq = 0
export function loginIdOf(tag: string): string {
  idSeq += 1
  return `qa${RUN}_${tag.replace(/[^A-Za-z0-9]/g, 'x')}${idSeq}`.slice(0, 20)
}
export function nickOf(tag: string): string {
  return (tag.replace(/[^가-힣A-Za-z0-9]/g, '') + String(idSeq)).slice(0, 10).padEnd(2, 'x')
}

export interface ApiResult<T = any> {
  status: number
  json: T
  headers: Headers
  setCookie: string[]
  /** "이름=값" 한 덩어리 (다음 요청의 Cookie에 그대로 씀) */
  cookie: string | null
}

/** 진입점은 /api/auth/ 를 IP당 분당 30회(버스트 20)로 막음 → 시험 쪽에서 분당 18회 안으로 늦춤 (화면 쪽 호출 몫 여유) */
const authStamps: number[] = []
async function authThrottle(): Promise<void> {
  for (;;) {
    const now = Date.now()
    while (authStamps.length && now - authStamps[0] > 60_000) authStamps.shift()
    if (authStamps.length < 18) break
    await new Promise((res) => setTimeout(res, 60_000 - (now - authStamps[0]) + 50))
  }
  authStamps.push(Date.now())
}

async function call<T = any>(method: string, url: string, init: { token?: string; cookie?: string; body?: unknown; headers?: Record<string, string>; raw?: BodyInit }): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { ...(init.headers ?? {}) }
  if (init.token) headers.Authorization = `Bearer ${init.token}`
  if (init.cookie) headers.Cookie = init.cookie
  let body: BodyInit | undefined = init.raw
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(init.body)
  }
  if (url.startsWith('/api/auth/')) await authThrottle()
  let r = await fetch(`${GATEWAY}${url}`, { method, headers, body })
  for (let i = 0; i < 3 && r.status === 429 && url.startsWith('/api/auth/') && (r.headers.get('content-type') ?? '').includes('text/html'); i++) {
    await new Promise((res) => setTimeout(res, 6000)) // 진입점 요청 제한(nginx) 429는 잠깐 쉬고 다시
    r = await fetch(`${GATEWAY}${url}`, { method, headers, body })
  }
  const text = await r.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = text
  }
  const setCookie = (r.headers as any).getSetCookie?.() ?? []
  const refresh = setCookie.find((c: string) => /^mr_refresh=/.test(c))
  return { status: r.status, json, headers: r.headers, setCookie, cookie: refresh ? refresh.split(';')[0] : null }
}

/** 로그인한 사람 (API 쪽) */
export interface Account {
  loginId: string | null
  password: string | null
  nickname: string | null
  token: string
  cookie: string
  sub: string
}

/** 접근 토큰 몸통의 sub (서명 확인은 진입점 몫, 여기서는 읽기만) */
export function subFromToken(token: string): string {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub
}

export const apiSignupRaw = (b: Record<string, unknown>) => call('POST', '/api/auth/signup', { body: { privacyPolicyVersion: PRIVACY_VERSION, ...b } })
export const apiLoginRaw = (loginId: string, password: string) => call('POST', '/api/auth/login', { body: { loginId, password } })
export const apiTrialRaw = () => call('POST', '/api/auth/trial', { body: { privacyPolicyVersion: PRIVACY_VERSION } })
export const apiRefreshRaw = (cookie: string | null) => call('POST', '/api/auth/token/refresh', { cookie: cookie ?? undefined })
export const apiLogoutRaw = (token: string, cookie: string) => call('POST', '/api/auth/logout', { token, cookie })

export async function apiSignup(tag: string): Promise<Account> {
  const loginId = loginIdOf(tag)
  const nickname = nickOf(tag)
  const r = await apiSignupRaw({ loginId, password: PASSWORD, nickname })
  expect(r.status, `가입 ${JSON.stringify(r.json)}`).toBe(201)
  return { loginId, password: PASSWORD, nickname, token: r.json.accessToken, cookie: r.cookie!, sub: subFromToken(r.json.accessToken) }
}

export async function apiTrial(): Promise<Account> {
  const r = await apiTrialRaw()
  expect(r.status, `체험판 ${JSON.stringify(r.json)}`).toBe(201)
  return { loginId: null, password: null, nickname: null, token: r.json.accessToken, cookie: r.cookie!, sub: subFromToken(r.json.accessToken) }
}

/** 접근 토큰으로 부르는 API (멱등 키는 POST·PATCH에 자동으로 붙임) */
export function api<T = any>(a: Pick<Account, 'token'>, method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<ApiResult<T>> {
  const h = { ...headers }
  if ((method === 'POST' || method === 'PATCH') && !h['Idempotency-Key']) h['Idempotency-Key'] = randomUUID()
  return call<T>(method, url, { token: a.token, body, headers: h })
}

/** 오늘부터(또는 내일부터) days일 판 시작 → 통 기록. planId · containerCount 돌려줌 */
export async function apiPlanWithContainers(a: Account, o: { days?: number; count?: number; startOffset?: number } = {}): Promise<{ planId: number; count: number; mealDates: string[] }> {
  const days = o.days ?? 3
  const count = o.count ?? days
  const start = addDays(kstToday(), o.startOffset ?? 0)
  const mealDates = Array.from({ length: days }, (_, i) => addDays(start, i))
  const s = await api(a, 'POST', '/api/prep/plans', { mealDates, confirmedContainerCount: count, suggestedContainerCount: count, guideRuleNo: 1 })
  expect(s.status, `판 시작 ${JSON.stringify(s.json)}`).toBeLessThan(300)
  const plans = plansOf(a.sub)
  const planId: number = s.json?.planId ?? s.json?.plan?.planId ?? plans[plans.length - 1]?.planId
  const containers = Array.from({ length: count }, (_, i) => ({ containerId: i + 1, mealDayOrder: (i % days) + 1, menu: null }))
  const c = await api(a, 'POST', `/api/prep/plans/${planId}/containers`, { containerCount: count, containers })
  expect(c.status, `통 기록 ${JSON.stringify(c.json)}`).toBeLessThan(300)
  return { planId, count, mealDates }
}

export const nowIso = () => new Date().toISOString().replace('Z', '+00:00')

export function apiSetStatus(a: Account, planId: number, n: number, newStatus: string, method = 'AT_THE_TIME') {
  return api(a, 'POST', `/api/prep/plans/${planId}/containers/${n}/status-changes`, { newStatus, method, pressedAt: nowIso() })
}

/** P32 먹음 + 사진 (multipart) */
export function apiEatWithPhoto(a: Account, planId: number, n: number, file: string | Buffer, o: { mime?: string; filename?: string; method?: string } = {}) {
  const buf = typeof file === 'string' ? readFileSync(file) : file
  const form = new FormData()
  form.append('photo', new Blob([new Uint8Array(buf)], { type: o.mime ?? 'image/jpeg' }), o.filename ?? 'meal.jpg')
  form.append('method', o.method ?? 'AT_THE_TIME')
  form.append('pressedAt', nowIso())
  return call('PUT', `/api/prep/plans/${planId}/containers/${n}/eaten-photo`, { token: a.token, raw: form })
}

export interface ChallengeInfo { challengeId: number; inviteCode: string; startDate: string; endDate: string; days: number }
export async function apiCreateChallenge(a: Account, o: { startOffset?: number; days?: number | null; name?: string | null } = {}): Promise<ApiResult> {
  const body: Record<string, unknown> = { startDate: addDays(kstToday(), o.startOffset ?? 0) }
  if (o.days !== null) body.days = o.days ?? 7
  if (o.name !== undefined) body.name = o.name
  return api(a, 'POST', '/api/prep/challenges', body)
}
export async function apiNewChallenge(a: Account, o: { startOffset?: number; days?: number } = {}): Promise<ChallengeInfo> {
  const r = await apiCreateChallenge(a, o)
  expect(r.status, `챌린지 만들기 ${JSON.stringify(r.json)}`).toBe(201)
  return r.json.challenge
}
export const apiJoin = (a: Account, challengeId: number) => api(a, 'POST', `/api/prep/challenges/${challengeId}/participants`)
export const apiQuit = (a: Account, challengeId: number) => api(a, 'DELETE', `/api/prep/challenges/${challengeId}/participants/me`)
export const apiProgress = (a: Account, challengeId: number) => api(a, 'GET', `/api/prep/challenges/${challengeId}/progress`)
export const apiPhotos = (a: Account, challengeId: number) => api(a, 'GET', `/api/prep/challenges/${challengeId}/photos`)
export const apiPhotoFile = (a: Account, challengeId: number, photoId: number) => api(a, 'GET', `/api/prep/challenges/${challengeId}/photos/${photoId}`)
export const apiTodayOf = (a: Account) => api(a, 'GET', '/api/prep/today')

/** 가입 → 반 챌린지 참여 → 판 시작·통 기록까지 (챌린지 판 만들기). 시작일은 오늘 */
export async function memberInChallenge(tag: string, ch: ChallengeInfo | null, o: { days?: number; count?: number } = {}) {
  const a = await apiSignup(tag)
  if (ch) expect((await apiJoin(a, ch.challengeId)).status).toBeLessThan(300)
  const plan = await apiPlanWithContainers(a, o)
  return { a, ...plan }
}

/** 챌린지 날짜를 DB에서 옮김 (days 그대로, 끝날 = 시작일 + days - 1 검사 유지). endDateOffset: 끝날이 오늘 기준 며칠 뒤인지 */
export function moveChallengeEnd(challengeId: number, endDateOffset: number): void {
  const end = addDays(kstToday(), endDateOffset)
  db(`update prep.challenges set start_date = ${q(end)}::date - (days - 1), end_date = ${q(end)}::date where challenge_id=${challengeId}`)
}

export function memberRow(sub: string): string[] | null {
  const r = dbRows(`select account_type, coalesce(login_id,''), coalesce(nickname,''), failed_login_count, coalesce(locked_until::text,'') from prep.members where sub=${q(sub)}`)
  return r[0] ?? null
}
export function memberByLoginId(loginId: string): string[] | null {
  const r = dbRows(`select sub, account_type, login_id from prep.members where login_id=${q(loginId.toLowerCase())}`)
  return r[0] ?? null
}
export const loginIdCount = (loginIdLower: string) => Number(db(`select count(*) from prep.members where login_id=${q(loginIdLower)}`))

/* ------------------------------------------------------------------ 화면 흐름 (v1.1) */

/** 가입 화면에서 처리방침 동의 체크 (글 가정: "개인정보 처리방침에 동의해요") */
export async function uiSignup(page: Page, loginId: string, password: string, nickname: string, o: { confirmPassword?: string; agree?: boolean } = {}): Promise<void> {
  await page.goto('/signup')
  await page.getByLabel('아이디', { exact: true }).fill(loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByLabel('비밀번호 다시').fill(o.confirmPassword ?? password)
  await page.getByLabel('닉네임').fill(nickname)
  if (o.agree !== false) await page.getByRole('checkbox', { name: /처리방침/ }).check({ force: true })
  await page.getByRole('button', { name: /^가입하기$|^회원으로 바꾸기$/ }).click()
}

export async function uiLogin(page: Page, loginId: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('아이디', { exact: true }).fill(loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByRole('button', { name: /^로그인$/ }).click()
}

/** 01에서 "체험판으로 진행" → 04 아래 창에서 처리방침 동의 → 시작 → 10 */
export async function uiStartTrial(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: '체험판으로 진행' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await dlg.getByText('개인정보 처리방침에 동의해요 (필수)').click()
  await dlg.getByRole('button', { name: /체험판 시작하기/ }).click()
  await expect(page).toHaveURL(/\/plan\/new/, { timeout: 15_000 })
}

/** 사용자 하나를 API로 가입시킨 뒤 같은 컨텍스트에서 화면 로그인 (갱신 쿠키는 로그인 화면이 심음) */
export async function uiLoginAs(page: Page, a: Account): Promise<void> {
  await uiLogin(page, a.loginId!, a.password!)
  await expect(page).toHaveURL(/\/today|\/plan|\/$/, { timeout: 15_000 })
}

/** 28 먹음 사진 아래 창에서 사진 고르고 보내기. 파일 입력은 숨겨져 있을 수 있어 setInputFiles 사용 */
export async function pickEatenPhoto(page: Page, file: string): Promise<void> {
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  // 화면이 숨은 input[type=file]을 만들어 click() 함 → 파일 선택 창 이벤트로 받음
  const chooser = page.waitForEvent('filechooser')
  await dlg.getByRole('button', { name: /사진 고르기|다른 사진 고르기/ }).click()
  await (await chooser).setFiles(file)
  await expect(dlg.getByRole('img', { name: /미리 보기/ })).toBeVisible({ timeout: 10_000 })
}
export async function sendEatenPhoto(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: /^먹음으로 남기기$/ }).click()
}

/** 챌린지 탈퇴 정리 (시험 끝 뒤 지우기용, 실패해도 무시) */
export async function apiWithdraw(a: Account): Promise<number> {
  const r = await api(a, 'DELETE', '/api/prep/members/me')
  return r.status
}
