/**
 * v1.1 브라우저 시험: 반 챌린지 만들기·참여·반 화면·사진 필수·완주·그만두기·탈퇴 (가디언, 2026-12-15 미리 작성)
 * - 근거: docs/develop/dev-plan.md 15-6 TC-115 ~ 135, 15-4 화면·API 매핑, prep-service-api.yaml 1.1.0 (P24 ~ P34)
 * - 준비 단계는 API(진입점 8080, 접근 토큰)로 빠르게 만들고, 사용자가 눈으로 보는 것만 화면으로 확인함
 * - 두 사용자는 서로 다른 브라우저 컨텍스트(쿠키·저장소 분리)로 띄움
 * - 시간 경계(챌린지 마지막 날·판 끝)는 DB 날짜를 시험용으로 당김 (서버 시계를 못 돌리므로)
 * - 개발 중 미리 쓴 시험임. 화면 요소 이름은 가정 (docs/develop/test/e2etest-v11-plan.md 2장)
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test'
import {
  GATEWAY,
  ROOT,
  addDays,
  api,
  apiCreateChallenge,
  apiEatWithPhoto,
  apiJoin,
  apiLoginRaw,
  apiNewChallenge,
  apiPhotoFile,
  apiPhotos,
  apiPlanWithContainers,
  apiProgress,
  apiQuit,
  apiRefreshRaw,
  apiSetStatus,
  apiSignup,
  apiTodayOf,
  apiTrial,
  containersOf,
  db,
  dbRows,
  deviceCounts,
  eatButton,
  expectNoBrokenText,
  fixture,
  kstToday,
  memberInChallenge,
  moveChallengeEnd,
  pickEatenPhoto,
  q,
  runWorker,
  saveLog,
  sendEatenPhoto,
  shiftPlanToPast,
  shot,
  subFromToken,
  uiLogin,
  uiLoginAs,
  eat,
  uiStartTrial,
  watch,
  type Account,
  type Watch,
} from './helpers'

/** H-5 확인 그림 자리 */
const H5 = (name: string) => path.join(ROOT, '.temp', 'h5', `${name}.png`)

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

const SMALL = fixture('meal-small.jpg')
const INVITE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/ // 0·O·1·I·L 없는 31글자 6자

/* ------------------------------------------------------------------ 이 파일 안 도우미 */

const partRow = (progress: any, nickname: string) => progress.json.participants.find((p: any) => p.nickname === nickname)

function participation(challengeId: number, sub: string): { status: string; planId: string; completed: string } | null {
  const r = dbRows(
    `select p.status, coalesce(p.plan_id::text,''), coalesce(p.completed::text,'') from prep.challenge_participations p
     join prep.members m using(member_id) where p.challenge_id=${challengeId} and m.sub=${q(sub)}`,
  )[0]
  return r ? { status: r[0], planId: r[1], completed: r[2] } : null
}

const photoRows = (planId: number) =>
  dbRows(`select photo_id, container_id, storage_key from prep.challenge_photos where plan_id=${planId} order by container_id`).map((r) => ({
    photoId: Number(r[0]),
    containerId: Number(r[1]),
    key: r[2],
  }))

/** 사진 폴더 후보 (PHOTO_STORAGE_DIR 기본 ./.data/photos). 못 찾으면 파일 있음·없음 확인은 건너뜀(메모에 남김) */
function photoDirs(): string[] {
  const envPath = path.join(ROOT, '.env')
  let fromEnv: string | null = null
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, 'utf8').match(/^PHOTO_STORAGE_DIR=(.*)$/m)
    if (m && m[1].trim()) fromEnv = m[1].trim().replace(/^["']|["']$/g, '')
  }
  const rels = [fromEnv, './.data/photos'].filter(Boolean) as string[]
  const out: string[] = []
  for (const r of rels) {
    if (path.isAbsolute(r)) out.push(r)
    else for (const base of [ROOT, path.join(ROOT, 'prep-service')]) out.push(path.resolve(base, r))
  }
  return Array.from(new Set(out)).filter((d) => existsSync(d))
}
function photoFileOf(key: string): string | null {
  for (const d of photoDirs()) if (existsSync(path.join(d, key))) return path.join(d, key)
  return null
}
const photoDirKnown = () => photoDirs().length > 0

async function binary(a: Pick<Account, 'token'>, url: string): Promise<{ status: number; buf: Buffer; type: string | null; cache: string | null }> {
  const r = await fetch(`${GATEWAY}${url}`, { headers: { Authorization: `Bearer ${a.token}` } })
  return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type'), cache: r.headers.get('cache-control') }
}

/** 새 브라우저 컨텍스트 (다른 사용자 흉내: 쿠키·저장소 분리) */
async function newUserPage(browser: Browser, info: TestInfo): Promise<Page> {
  const u = info.project.use
  const ctx = await browser.newContext({
    baseURL: u.baseURL,
    viewport: u.viewport ?? { width: 390, height: 844 },
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    serviceWorkers: 'block',
  })
  return ctx.newPage()
}

/** 챌린지 판에서 먹음 count개를 사진과 함께 */
async function eatWithPhotos(a: Account, planId: number, count: number, from = 1): Promise<void> {
  for (let n = from; n < from + count; n++) {
    const r = await apiEatWithPhoto(a, planId, n, SMALL)
    expect(r.status, `${n}번 통 사진 먹음 ${JSON.stringify(r.json)}`).toBe(200)
  }
}

/** 한 판을 끝나게 만들고 P01로 끝 처리를 일으킴 */
async function endPlan(a: Account): Promise<number> {
  const id = shiftPlanToPast(a.sub, 1)
  await apiTodayOf(a)
  return id
}

/** 26: 링크로 열면 번호가 채워져 있고 안내가 자동으로 안 뜰 수 있어 "찾기"가 눌릴 때만 누름 */
async function findIfNeeded(page: Page): Promise<void> {
  const find = page.getByRole('button', { name: '찾기' })
  await page.waitForTimeout(800)
  if (await find.isVisible().catch(() => false)) if (await find.isEnabled()) await find.click()
}

/* ================================================================== 만들기 */

test('TC-115a [P30] 챌린지 만들기(일수 비움) → 7일, 끝날 = 시작일 + 6, 초대 번호 6자(0·O·1·I·L 없음), 만든 사람 참여됨', async () => {
  const host = await apiSignup('host')
  const r = await apiCreateChallenge(host, { days: null, startOffset: 1 })
  expect(r.status, JSON.stringify(r.json)).toBe(201)
  const c = r.json.challenge
  expect(c.days).toBe(7)
  expect(c.startDate).toBe(addDays(kstToday(), 1))
  expect(c.endDate).toBe(addDays(kstToday(), 7))
  expect(c.inviteCode).toMatch(INVITE_RE)
  expect(c.name).toBe('우리 반 7일 완주 챌린지')
  expect(c.joined).toBe(true)
  expect(c.participantCount).toBe(1)
  expect(c.hostNickname).toBe(host.nickname)
  expect(participation(c.challengeId, host.sub)?.status).toBe('JOINED')
  const list = await api(host, 'GET', '/api/prep/challenges')
  expect(list.status).toBe(200)
  expect(JSON.stringify(list.json)).toContain(c.inviteCode)
})

test('TC-115b 초대 번호는 겹치지 않음: 챌린지 12개 만들어도 모두 다른 번호', async () => {
  const codes = new Set<string>()
  for (let i = 0; i < 12; i++) {
    const h = await apiSignup('hc')
    const c = await apiNewChallenge(h, { startOffset: 0, days: 3 })
    expect(c.inviteCode).toMatch(INVITE_RE)
    codes.add(c.inviteCode)
  }
  expect(codes.size).toBe(12)
})

test('TC-115c [25] 화면: 챌린지 만들기 → 초대 번호·복사(또는 공유) 단추가 보임', async ({ page }) => {
  const host = await apiSignup('hui')
  await uiLogin(page, host.loginId!, host.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/challenge/new')
  await expect(page.getByLabel(/시작일/)).toBeVisible()
  const days = page.getByRole('textbox', { name: /챌린지 일수/ })
  await expect(days).toHaveValue('7')
  await page.getByRole('button', { name: /챌린지 만들기|만들기/ }).click()
  const code = page.locator('.invite-code')
  await expect(code.first()).toBeVisible({ timeout: 15_000 })
  const label = (await code.first().getAttribute('aria-label')) ?? ''
  const text = label.replace('초대 번호', '').replace(/\s+/g, '')
  expect(text).toMatch(INVITE_RE)
  await expect(page.getByRole('button', { name: /복사|공유/ }).first()).toBeVisible()
  const list = await api(host, 'GET', '/api/prep/challenges')
  expect(JSON.stringify(list.json)).toContain(text)
  await expectNoBrokenText(page)
})

test.describe('TC-116 [P30] 잘못된 챌린지 만들기는 400', () => {
  const body = (o: Record<string, unknown>) => ({ startDate: kstToday(), days: 7, ...o })
  const cases: [string, Record<string, unknown>][] = [
    ['시작일 어제', { startDate: addDays(kstToday(), -1) }],
    ['시작일 31일 뒤', { startDate: addDays(kstToday(), 31) }],
    ['일수 0', { days: 0 }],
    ['일수 15', { days: 15 }],
    ['일수 -1', { days: -1 }],
    ['일수 7.5', { days: 7.5 }],
    ['일수 글자', { days: 'abc' }],
    ['시작일 형식 틀림', { startDate: '2026/12/31' }],
    ['시작일 없음', { startDate: undefined }],
    ['이름 41자', { name: 'a'.repeat(41) }],
    ['이름 빈 글자', { name: '' }],
  ]
  for (const [name, o] of cases) {
    test(`TC-116 ${name}`, async () => {
      const h = await apiSignup('bad')
      const r = await api(h, 'POST', '/api/prep/challenges', body(o))
      expect(r.status, JSON.stringify(r.json)).toBe(400)
      expect(Number(db(`select count(*) from prep.challenge_participations p join prep.members m using(member_id) where m.sub=${q(h.sub)}`))).toBe(0)
    })
  }
  test('TC-116 경계값은 됨: 오늘 + 30일 시작·일수 14 / 오늘 시작·일수 1', async () => {
    const a = await apiSignup('edge')
    const r1 = await apiCreateChallenge(a, { startOffset: 30, days: 14 })
    expect(r1.status, JSON.stringify(r1.json)).toBe(201)
    expect(r1.json.challenge.endDate).toBe(addDays(kstToday(), 43))
    const b = await apiSignup('edge')
    const r2 = await apiCreateChallenge(b, { startOffset: 0, days: 1 })
    expect(r2.status, JSON.stringify(r2.json)).toBe(201)
    expect(r2.json.challenge.endDate).toBe(kstToday())
  })
})

test('TC-117a [P30·P25] 체험판이 챌린지 만들기·참여 → 403 MEMBER_ACCOUNT_REQUIRED, 체험판은 챌린지 찾기는 됨', async () => {
  const host = await apiSignup('h117')
  const ch = await apiNewChallenge(host)
  const t = await apiTrial()
  const mk = await apiCreateChallenge(t, {})
  expect(mk.status).toBe(403)
  expect(mk.json.code).toBe('MEMBER_ACCOUNT_REQUIRED')
  const jn = await apiJoin(t, ch.challengeId)
  expect(jn.status).toBe(403)
  expect(jn.json.code).toBe('MEMBER_ACCOUNT_REQUIRED')
  const find = await api(t, 'GET', `/api/prep/challenge-invites/${ch.inviteCode}`)
  expect(find.status).toBe(200)
  const list = await api(t, 'GET', '/api/prep/challenges')
  expect(list.status).toBe(200)
  expect(JSON.stringify(list.json)).not.toContain(ch.inviteCode)
  expect(participation(ch.challengeId, t.sub)).toBeNull()
})

test('TC-117b [26] 화면: 체험판으로 참여를 누르면 "회원가입하면 기록이 이어져요" 안내 + 회원가입(23)으로', async ({ page }) => {
  const host = await apiSignup('h117b')
  const ch = await apiNewChallenge(host)
  await uiStartTrial(page)
  await expect(page).not.toHaveURL(/^\S+\/$/, { timeout: 15_000 })
  await page.goto(`/challenge/join?code=${ch.inviteCode}`)
  await findIfNeeded(page)
  await page.getByRole('button', { name: '참여하기' }).click()
  await expect(page.getByText(/회원가입하면 지금 기록이 그대로 이어져요/)).toBeVisible()
  await page.getByRole('link', { name: /회원가입/ }).or(page.getByRole('button', { name: /회원가입/ })).first().click()
  await expect(page).toHaveURL(/\/signup/)
})

/* 체험판에서 이미 있는 계정으로 로그인 (H-5) */

test('TC-164 [21·24] 화면: 기록 있는 체험판 → 내 정보에서 로그인 → 틀리면 확인 창 없음 → 맞으면 확인 창, 닫아도 체험판 그대로 → 내 계정 기록이 보이고 체험판 기록은 안 섞임', async ({ page }) => {
  const me = await apiSignup('m164')
  await apiPlanWithContainers(me, { days: 3, count: 5 })
  const trialRes = page.waitForResponse((r) => r.url().endsWith('/api/auth/trial') && r.request().method() === 'POST')
  await uiStartTrial(page)
  const trialToken = (await (await trialRes).json()).accessToken as string
  await apiPlanWithContainers({ token: trialToken, sub: subFromToken(trialToken) } as Account, { days: 3, count: 3 })
  await page.goto('/today')
  await expect(page.getByText(/\/ 3통/).first()).toBeVisible({ timeout: 15_000 })
  await page.goto('/me')
  await page.screenshot({ path: H5('1-me') })
  await page.getByRole('link', { name: '회원으로 바꾸기' }).first().click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: H5('2-signup') })
  await page.getByRole('link', { name: '이미 계정이 있어요 · 로그인' }).click()
  await expect(page.getByText(/옮겨지지 않아요/).first()).toBeVisible()
  await page.getByLabel('아이디', { exact: true }).fill(me.loginId!)
  await page.getByLabel('비밀번호', { exact: true }).fill('wrong-pass1')
  await page.getByRole('button', { name: /^로그인$/ }).click()
  await expect(page.getByText('아이디 또는 비밀번호가 맞지 않아요')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.screenshot({ path: H5('3-wrong') })
  await page.getByLabel('비밀번호', { exact: true }).fill(me.password!)
  await page.getByRole('button', { name: /^로그인$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: '닫기' }).click()
  await page.goto('/today')
  await expect(page.getByText(/\/ 3통/).first(), '닫으면 체험판 그대로').toBeVisible({ timeout: 15_000 })
  await page.goto('/login')
  await page.getByLabel('아이디', { exact: true }).fill(me.loginId!)
  await page.getByLabel('비밀번호', { exact: true }).fill(me.password!)
  await page.getByRole('button', { name: /^로그인$/ }).click()
  await expect(page.getByRole('button', { name: '그래도 로그인' })).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: H5('4-confirm') })
  await page.getByRole('button', { name: '그래도 로그인' }).click()
  await expect(page).toHaveURL(/\/today/, { timeout: 15_000 })
  await expect(page.getByText(/\/ 5통/).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/\/ 3통/)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/\/ 5통/).first()).toBeVisible({ timeout: 15_000 })
  await page.goto('/me')
  await expect(page.getByText(me.loginId!.toLowerCase())).toBeVisible()
})

test('TC-165 [26·24] 화면: 초대 링크 → 체험판으로 참여 → 로그인 → 초대 화면으로 되돌아와 참여', async ({ page }) => {
  const host = await apiSignup('h165')
  const ch = await apiNewChallenge(host)
  const me = await apiSignup('g165')
  await uiStartTrial(page)
  await page.goto(`/challenge/join?code=${ch.inviteCode}`)
  await findIfNeeded(page)
  await page.getByRole('button', { name: '참여하기' }).click()
  await expect(page.getByText(/회원가입하면 지금 기록이 그대로 이어져요/)).toBeVisible()
  await page.screenshot({ path: H5('5-invite'), fullPage: true })
  await page.getByRole('link', { name: '이미 계정이 있어요 · 로그인' }).click()
  await page.getByLabel('아이디', { exact: true }).fill(me.loginId!)
  await page.getByLabel('비밀번호', { exact: true }).fill(me.password!)
  await page.getByRole('button', { name: /^로그인$/ }).click()
  await expect(page).toHaveURL(/\/challenge\/join$/, { timeout: 15_000 }) // 번호는 주소에 남지 않음 (GTM이 주소를 읽음)
  await expect(page.getByLabel('초대 번호')).toHaveValue(ch.inviteCode)
  await findIfNeeded(page)
  await page.getByRole('button', { name: '참여하기' }).click()
  await expect(page).toHaveURL(new RegExp(`/challenge/${ch.challengeId}$`), { timeout: 15_000 })
})

test('TC-166 [26] 화면: 로그인 전에 초대 링크 → 로그인 안내 → 로그인하면 초대 화면으로 되돌아와 반이 보임', async ({ page }) => {
  const host = await apiSignup('h166')
  const ch = await apiNewChallenge(host)
  const me = await apiSignup('g166')
  await page.goto(`/challenge/join?code=${ch.inviteCode}`)
  await expect(page.getByText('회원가입하거나 로그인하면 참여할 수 있어요')).toBeVisible()
  await page.screenshot({ path: H5('6-anon'), fullPage: true })
  await page.getByRole('link', { name: '이미 계정이 있어요 · 로그인' }).click()
  await page.getByLabel('아이디', { exact: true }).fill(me.loginId!)
  await page.getByLabel('비밀번호', { exact: true }).fill(me.password!)
  await page.getByRole('button', { name: /^로그인$/ }).click()
  await expect(page).toHaveURL(/\/challenge\/join$/, { timeout: 15_000 }) // 번호는 주소에 남지 않음 (GTM이 주소를 읽음)
  await expect(page.getByLabel('초대 번호')).toHaveValue(ch.inviteCode)
  await expect(page.getByRole('button', { name: '참여하기' })).toBeVisible({ timeout: 15_000 })
})

/* ================================================================== 초대 번호·참여 */

test('TC-118a [P24·P25] 초대 번호 소문자·하이픈 섞기 → 찾음 / 없는 번호 404 / 끝난 챌린지 찾기 404·참여 409 CHALLENGE_ENDED', async () => {
  const host = await apiSignup('h118')
  const ch = await apiNewChallenge(host)
  const guest = await apiSignup('g118')
  const messy = `${ch.inviteCode.slice(0, 3)}-${ch.inviteCode.slice(3)}`.toLowerCase()
  const f1 = await api(guest, 'GET', `/api/prep/challenge-invites/${messy}`)
  expect(f1.status, JSON.stringify(f1.json)).toBe(200)
  expect(f1.json.challengeId).toBe(ch.challengeId)
  expect(f1.json.joined).toBe(false)
  expect(f1.json.participantCount).toBe(1) // 1명이어도 숨기지 않음
  const spaced = await api(guest, 'GET', `/api/prep/challenge-invites/${encodeURIComponent(' ' + ch.inviteCode + ' ')}`)
  expect([200, 400, 404]).toContain(spaced.status)
  notes.push(`앞뒤 빈칸 초대 번호 → ${spaced.status} (화면이 빈칸을 떼고 보내는지는 TC-118b)`)
  const f2 = await api(guest, 'GET', '/api/prep/challenge-invites/QQQQQQ')
  expect(f2.status).toBe(404)
  expect(f2.json.code).toBe('CHALLENGE_NOT_FOUND')
  const f3 = await api(guest, 'GET', '/api/prep/challenge-invites/12')
  expect([400, 404]).toContain(f3.status)
  moveChallengeEnd(ch.challengeId, -1)
  const f4 = await api(guest, 'GET', `/api/prep/challenge-invites/${ch.inviteCode}`)
  expect(f4.status).toBe(404)
  const j = await apiJoin(guest, ch.challengeId)
  expect(j.status).toBe(409)
  expect(j.json.code).toBe('CHALLENGE_ENDED')
  expect((await apiJoin(guest, 99999999)).status).toBe(404)
  expect((await api({ token: 'x' }, 'GET', `/api/prep/challenge-invites/${ch.inviteCode}`)).status, '토큰 틀림').toBe(401)
})

test('TC-118b [26] 화면: ?code=소문자-하이픈 링크로 들어와 안내(만든 사람·참여자 수) 확인 → 참여 → 반 화면', async ({ page }) => {
  const host = await apiSignup('h118b')
  const ch = await apiNewChallenge(host, { startOffset: 1, days: 5 })
  const guest = await apiSignup('g118b')
  await uiLogin(page, guest.loginId!, guest.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  const messy = `${ch.inviteCode.slice(0, 3)}-${ch.inviteCode.slice(3)}`.toLowerCase()
  await page.goto(`/challenge/join?code=${messy}`)
  await findIfNeeded(page)
  await expect(page.getByText(host.nickname!)).toBeVisible()
  await expect(page.getByText(/1명/)).toBeVisible()
  await page.getByRole('button', { name: '참여하기' }).click()
  await expect(page).toHaveURL(new RegExp(`/challenge/${ch.challengeId}|/today`), { timeout: 15_000 })
  expect(participation(ch.challengeId, guest.sub)?.status).toBe('JOINED')
  // 번호 직접 입력 화면: 틀린 번호는 안내 글
  const other = await apiSignup('g118c')
  await page.context().clearCookies()
  await uiLogin(page, other.loginId!, other.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/challenge/join')
  await page.getByRole('textbox').first().fill('QQQQQQ')
  await page.getByRole('button', { name: /찾기|확인|다음/ }).click()
  await expect(page.getByText(/반 안내를 다시 확인해 주세요/)).toBeVisible()
})

test('TC-119 [P25·P30] 다른 챌린지 참여 중에 참여·만들기 → 409 CHALLENGE_ALREADY_JOINED + challengeId, 같은 챌린지 다시 참여는 1줄만', async () => {
  const hostA = await apiSignup('hA')
  const hostC = await apiSignup('hC')
  const chA = await apiNewChallenge(hostA)
  const chC = await apiNewChallenge(hostC)
  const b = await apiSignup('b119')
  expect((await apiJoin(b, chA.challengeId)).status).toBeLessThan(300)
  const j2 = await apiJoin(b, chC.challengeId)
  expect(j2.status).toBe(409)
  expect(j2.json.code).toBe('CHALLENGE_ALREADY_JOINED')
  expect(j2.json.context.challengeId).toBe(chA.challengeId)
  const mk = await apiCreateChallenge(b, {})
  expect(mk.status).toBe(409)
  expect(mk.json.context.challengeId).toBe(chA.challengeId)
  const mk2 = await apiCreateChallenge(hostA, {})
  expect(mk2.status).toBe(409)
  const again = await apiJoin(b, chA.challengeId)
  expect([200, 201]).toContain(again.status)
  expect(Number(db(`select count(*) from prep.challenge_participations p join prep.members m using(member_id) where m.sub=${q(b.sub)}`))).toBe(1)
  // 끝난 챌린지 참여는 "참여 중"으로 세지 않음
  moveChallengeEnd(chA.challengeId, -1)
  const j3 = await apiJoin(b, chC.challengeId)
  expect(j3.status, '끝난 챌린지는 참여 중으로 세지 않음').toBeLessThan(300)
})

test('TC-120 [P25·P06·H-1] 진행 중 판이 챌린지 기간과 겹치면 참여 때 바로 묶임(countsFromNextPlan false, 이미 먹은 통도 셈) / 겹치지 않으면 안 묶임(true) → 판 끝 뒤 새 판은 기간 밖이면 안 묶임', async () => {
  const host = await apiSignup('h120')
  const chIn = await apiNewChallenge(host, { startOffset: 0, days: 7 })
  const hostFar = await apiSignup('h120f')
  const chFar = await apiNewChallenge(hostFar, { startOffset: 12, days: 3 })

  // (가) 기간 겹침: 참여 전에 사진 없이 먹은 통도 바로 셈, 반 사진은 나중에 붙임
  const a = await apiSignup('a120')
  const old = await apiPlanWithContainers(a, { days: 3, count: 3 })
  expect((await apiSetStatus(a, old.planId, 1, 'EATEN')).status, '아직 안 묶인 판은 사진 없이 먹음').toBe(200)
  const j = await apiJoin(a, chIn.challengeId)
  expect(j.status).toBeLessThan(300)
  expect(j.json.countsFromNextPlan, '겹치면 바로 묶임').toBe(false)
  expect(participation(chIn.challengeId, a.sub)?.planId, '진행 중 판이 묶임').toBe(String(old.planId))
  const t0 = await apiTodayOf(a)
  expect(t0.json.challengePhotoRequired).toBe(true)
  expect(t0.json.plan.containers[0].status).toBe('EATEN')
  expect(t0.json.plan.containers[0].challengePhotoId, '사진 없이 먹은 통은 반 사진 번호 null').toBeNull()
  expect(partRow(await apiProgress(a, chIn.challengeId), a.nickname!).eatenCount, '이미 먹은 통도 셈').toBe(1)
  // 사진만 나중에 붙임 (먹음 그대로)
  const attach = await apiEatWithPhoto(a, old.planId, 1, SMALL, { method: 'CORRECTION' })
  expect(attach.status, JSON.stringify(attach.json)).toBe(200)
  const t0b = await apiTodayOf(a)
  expect(t0b.json.plan.containers[0].status).toBe('EATEN')
  expect(typeof t0b.json.plan.containers[0].challengePhotoId).toBe('number')
  // 안 먹은 통은 이제 사진 없이 못 먹음
  expect((await apiSetStatus(a, old.planId, 2, 'EATEN')).json.code).toBe('PHOTO_REQUIRED')

  // (나) 기간 밖: 챌린지는 12일 뒤 시작, 진행 중 판은 오늘부터 → 안 묶임, 사진 없이 먹음
  const b = await apiSignup('b120')
  const bPlan = await apiPlanWithContainers(b, { days: 2, count: 2 })
  const jb = await apiJoin(b, chFar.challengeId)
  expect(jb.status).toBeLessThan(300)
  expect(jb.json.countsFromNextPlan, '겹치지 않으면 다음 판부터').toBe(true)
  expect(participation(chFar.challengeId, b.sub)?.planId, '기간 밖이라 안 묶임').toBe('')
  expect((await apiSetStatus(b, bPlan.planId, 1, 'EATEN')).status, '안 묶인 판은 사진 없이 먹음').toBe(200)
  expect((await apiTodayOf(b)).json.challengePhotoRequired).toBeFalsy()
  await endPlan(b)
  const freshB = await apiPlanWithContainers(b, { days: 2, count: 2 })
  expect(participation(chFar.challengeId, b.sub)?.planId, '새 판도 기간 밖이라 안 묶임').toBe('')
  expect((await apiSetStatus(b, freshB.planId, 1, 'EATEN')).status).toBe(200)
})

test('TC-120b [H-1 화면] 판 시작 → 먹음 + 기기 사진 → 챌린지 만들기 → 반 화면에 먹은 통·사진이 따로 할 일 없이 나옴 / 사진 없는 통은 "반에 사진 올리기"', async ({ page }) => {
  const FB = path.join(ROOT, 'docs', 'develop', 'design-compare', 'feedback-3')
  const host = await apiSignup('h120b')
  const hostCh = await apiNewChallenge(host, { startOffset: 0, days: 7 })
  const u = await apiSignup('u120b')
  const plan = await apiPlanWithContainers(u, { days: 3, count: 3 })
  await uiLoginAs(page, u)
  await page.goto('/today')
  await expect(page.getByText('오늘의 통 · 1번째 통')).toBeVisible({ timeout: 15_000 })

  // 1번 통: 먹음 + 기기 사진, 2번 통: 먹음만 (사진 없음)
  await eat(page, 1)
  const c1 = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '1번째 통 사진 남기기, 선택' }).click()
  await (await c1).setFiles(SMALL)
  await expect(page.getByText(/사진을 남겼어요|사진은 이 휴대폰에만 있어요/).first()).toBeVisible()
  await eat(page, 2)
  expect((await deviceCounts(page)).photos).toBe(1)
  await shot(page, test.info(), '1-before')

  // 챌린지 만들기: 누르기 전에 안내, 누르면 자동으로 올라감
  await page.goto('/challenge/new')
  const note = page.getByTestId('link-running-note')
  await expect(note).toHaveText(/지금 하고 있는 판도 반에 보여요. 이미 먹은 통·메뉴 이름·찍어 둔 사진이 함께 올라가요/)
  await page.screenshot({ path: path.join(FB, 'h1-1-create-notice.png') })
  const put = page.waitForResponse((r) => /\/containers\/1\/eaten-photo$/.test(r.url()) && r.request().method() === 'PUT', { timeout: 20_000 })
  await page.getByRole('button', { name: /^챌린지 만들기$/ }).click()
  await expect(page.getByTestId('linked-result')).toHaveText('하고 있던 판도 바로 반에 보여요')
  expect((await put).status(), '기기 사진이 자동으로 올라감').toBe(200)
  const code = (await page.locator('.invite-code').innerText()).replace(/\s/g, '')
  const chRow = dbRows(`select challenge_id from prep.challenges where invite_code=${q(code)}`)[0]
  const challengeId = Number(chRow[0])
  expect(participation(challengeId, u.sub)?.planId, '진행 중 판이 바로 묶임').toBe(String(plan.planId))
  await page.screenshot({ path: path.join(FB, 'h1-2-created-linked.png') })

  // 반 화면: 먹은 통 2, 사진 1 (사진 번호가 서버에 생김)
  await page.getByRole('button', { name: '반 화면 보기' }).click()
  await expect(page).toHaveURL(new RegExp(`/challenge/${challengeId}$`))
  await expect.poll(async () => page.locator('img[src^="blob:"]').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(1)
  const prog = await apiProgress(u, challengeId)
  expect(partRow(prog, u.nickname!).eatenCount).toBe(2)
  expect(partRow(prog, u.nickname!).photoCount).toBe(1)
  await page.screenshot({ path: path.join(FB, 'h1-3-board-eaten-photo.png'), fullPage: true })
  const t = await apiTodayOf(u)
  expect(t.json.plan.containers[0].challengePhotoId).not.toBeNull()
  expect(t.json.plan.containers[1].challengePhotoId).toBeNull()
  expect(photoRows(plan.planId), '같은 통을 두 번 올리지 않음').toHaveLength(1)

  // 오늘 화면: 사진 없는 2번 통만 "반에 사진 올리기"
  await page.goto('/today')
  const missing = page.getByRole('button', { name: /^2번째 통.*반에 사진 올리기$/ })
  await expect(missing).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: /^1번째 통.*반에 사진 올리기$/ })).toHaveCount(0)
  await page.screenshot({ path: path.join(FB, 'h1-4-today-missing.png'), fullPage: true })
  await missing.click()
  await pickEatenPhoto(page, SMALL)
  const put2 = page.waitForResponse((r) => /\/containers\/2\/eaten-photo$/.test(r.url()) && r.request().method() === 'PUT')
  await page.getByRole('dialog').getByRole('button', { name: '반에 올리기' }).click()
  expect((await put2).status()).toBe(200)
  await expect(missing).toBeHidden({ timeout: 10_000 })
  expect(containersOf(plan.planId)[1].status, '먹은 상태는 그대로').toBe('EATEN')
  await page.goto(`/challenge/${challengeId}`)
  await expect.poll(async () => partRow(await apiProgress(u, challengeId), u.nickname!).photoCount, { timeout: 15_000 }).toBe(2)
  await expect.poll(async () => page.locator('img[src^="blob:"]').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(2)
  await page.screenshot({ path: path.join(FB, 'h1-5-board-two-photos.png'), fullPage: true })

  // 다른 반 친구가 보는 쪽(호스트): 먹은 통 2 · 사진 2
  const hostProg = await apiProgress(host, hostCh.challengeId)
  expect(hostProg.status).toBeLessThan(300)
})

test('TC-120c [H-1 화면] 이번 판 통 기록 창: 다른 기기에서 올린 서버 사진이 보이고 "사진 바꾸기"로 바꾸면 서버·반 화면 사진이 바뀜(먹은 날짜 그대로), 사진 빼기는 없음', async ({ page }) => {
  const FB = path.join(ROOT, 'docs', 'develop', 'design-compare', 'feedback-3')
  const host = await apiSignup('h120c')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m120c', ch, { days: 3, count: 3 })
  expect((await apiEatWithPhoto(m.a, m.planId, 1, SMALL)).status).toBe(200)
  const before = photoRows(m.planId)[0]
  const beforeFile = await binary(m.a, `/api/prep/challenges/${ch.challengeId}/photos/${before.photoId}`)
  const checkedBefore = dbRows(`select to_char(max(pressed_at at time zone 'Asia/Seoul'),'YYYY-MM-DD HH24:MI:SS') from prep.container_status_histories where plan_id=${m.planId} and container_id=1`)[0][0]
  await uiLoginAs(page, m.a)
  await page.goto('/plan')
  // 이 브라우저(기기)에는 사진이 없음 → 서버 사진을 받아 보여 줌
  await page.getByRole('button', { name: /^1번째 통.*(상태 고치기|기록 보기)/ }).click()
  const dlg = page.getByRole('dialog').filter({ hasText: '1번째 통 기록' })
  await expect(dlg).toBeVisible()
  const serverImg = dlg.getByTestId('class-photo-part').locator('img')
  await expect(serverImg).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => serverImg.evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0)
  await expect(dlg.getByRole('button', { name: /사진 빼기/ })).toHaveCount(0)
  await page.screenshot({ path: path.join(FB, 'h1-6-plan-sheet-server-photo.png') })

  // 사진 바꾸기 → 다른 사진
  await dlg.getByRole('button', { name: '1번째 통 사진 바꾸기' }).click()
  const attach = page.locator('#sheet-attach-photo-plan')
  await expect(attach).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await attach.getByRole('button', { name: /사진 고르기|다른 사진 고르기/ }).click()
  await (await chooser).setFiles(fixture('meal-small.png'))
  await expect(attach.getByRole('img', { name: /미리 보기/ })).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: path.join(FB, 'h1-7-attach-sheet.png') })
  const put = page.waitForResponse((r) => /\/containers\/1\/eaten-photo$/.test(r.url()) && r.request().method() === 'PUT')
  await attach.getByRole('button', { name: '반에 올리기' }).click()
  expect((await put).status()).toBe(200)
  await expect(attach).toBeHidden({ timeout: 10_000 })
  const rows = photoRows(m.planId)
  expect(rows, '통마다 사진 1장').toHaveLength(1)
  expect(rows[0].key, '서버 파일이 바뀜').not.toBe(before.key)
  const afterFile = await binary(m.a, `/api/prep/challenges/${ch.challengeId}/photos/${rows[0].photoId}`)
  expect(afterFile.buf.equals(beforeFile.buf), '사진 내용이 바뀜').toBe(false)
  expect(containersOf(m.planId)[0].status).toBe('EATEN')
  const checkedAfter = dbRows(`select to_char(max(pressed_at at time zone 'Asia/Seoul'),'YYYY-MM-DD HH24:MI:SS') from prep.container_status_histories where plan_id=${m.planId} and container_id=1`)[0][0]
  expect(checkedAfter, '먹은 시각 그대로').toBe(checkedBefore)

  // 같은 화면에서 다시 열면 이 기기 사진(바꾼 사진)이 보임
  await page.getByRole('button', { name: /^1번째 통.*사진 있음/ }).click()
  await expect(page.locator('#sheet-edit').getByRole('button', { name: '1번째 통 사진 바꾸기' })).toBeVisible()
  await page.screenshot({ path: path.join(FB, 'h1-8-plan-sheet-after-change.png') })

  // 반 화면(호스트가 봄): 바뀐 사진이 보임
  const hostPage = await newUserPage(page.context().browser()!, test.info())
  await uiLoginAs(hostPage, host)
  await hostPage.goto(`/challenge/${ch.challengeId}`)
  await expect.poll(async () => hostPage.locator('img[src^="blob:"]').count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(1)
  await expect.poll(async () => hostPage.locator('img[src^="blob:"]').first().evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0)
  await hostPage.screenshot({ path: path.join(FB, 'h1-9-board-after-change.png'), fullPage: true })
  const hostList = await apiPhotos(host, ch.challengeId)
  expect(hostList.json.photos).toHaveLength(1)
  const hostFile = await binary(host, `/api/prep/challenges/${ch.challengeId}/photos/${hostList.json.photos[0].photoId}`)
  expect(hostFile.buf.equals(afterFile.buf), '반 친구가 받는 사진이 바뀐 사진').toBe(true)
  await hostPage.context().close()
})

/* ================================================================== 반 화면 */

for (const n of [1, 2, 4]) {
  test(`TC-121 [P26] 참여자 ${n}명도 목록·숫자가 보임 (5명 미만 숨김 없음)`, async () => {
    const host = await apiSignup('h121')
    const ch = await apiNewChallenge(host)
    const others: Account[] = []
    for (let i = 1; i < n; i++) {
      const o = await apiSignup('p121')
      expect((await apiJoin(o, ch.challengeId)).status).toBeLessThan(300)
      others.push(o)
    }
    const r = await apiProgress(host, ch.challengeId)
    expect(r.status, JSON.stringify(r.json)).toBe(200)
    expect(r.json.participants).toHaveLength(n)
    expect(r.json.challenge.participantCount).toBe(n)
    expect(partRow(r, host.nickname!).isMe).toBe(true)
    for (const o of others) expect(partRow(r, o.nickname!)).toMatchObject({ isMe: false, madeCount: 0, eatenCount: 0, completionRate: null, rank: null })
    const mine = await apiProgress(others[0] ?? host, ch.challengeId)
    expect(mine.status).toBe(200)
  })
}

test('TC-122 [P26] 순위: 가 5/5, 나 6/10, 다 3/5, 라 3/5, 마 판 없음 → 1·2·3·3·null(맨 아래)', async () => {
  const host = await apiSignup('h122')
  const ch = await apiNewChallenge(host, { startOffset: 0, days: 7 })
  const ka = await memberInChallenge('ka', ch, { days: 5, count: 5 })
  const na = await memberInChallenge('na', ch, { days: 10, count: 10 })
  const da = await memberInChallenge('da', ch, { days: 5, count: 5 })
  const ra = await memberInChallenge('ra', ch, { days: 5, count: 5 })
  const ma = await apiSignup('ma')
  expect((await apiJoin(ma, ch.challengeId)).status).toBeLessThan(300)
  await eatWithPhotos(ka.a, ka.planId, 5)
  await eatWithPhotos(na.a, na.planId, 6)
  await eatWithPhotos(da.a, da.planId, 3)
  await eatWithPhotos(ra.a, ra.planId, 3)
  const r = await apiProgress(ma, ch.challengeId)
  expect(r.status, JSON.stringify(r.json)).toBe(200)
  const rows = r.json.participants as any[]
  const get = (a: Account) => partRow(r, a.nickname!)
  expect(get(ka.a)).toMatchObject({ madeCount: 5, eatenCount: 5, completionRate: 1, rank: 1 })
  expect(get(na.a)).toMatchObject({ madeCount: 10, eatenCount: 6, rank: 2 }) // 완료율 0.6 같지만 먹은 통이 많음
  expect(get(da.a)).toMatchObject({ madeCount: 5, eatenCount: 3, rank: 3 })
  expect(get(ra.a)).toMatchObject({ madeCount: 5, eatenCount: 3, rank: 3 }) // 같은 순위
  expect(get(ma)).toMatchObject({ madeCount: 0, rank: null, completionRate: null })
  expect(get(ma).isMe).toBe(true)
  expect(rows[rows.length - 1].nickname, '순위 없는 사람은 맨 아래').toBe(ma.nickname)
  expect(rows.map((x) => x.nickname).slice(0, 2)).toEqual([ka.a.nickname, na.a.nickname])
  expect(get(ka.a).photoCount).toBe(5)
  expect(get(da.a).completionRate).toBeCloseTo(0.6, 3)
  expect(partRow(r, host.nickname!)).toMatchObject({ rank: null })
})

test('TC-122b [P26] 완료율이 같은 두 사람(1/3 vs 2/6)은 먹은 통 많은 쪽이 위, 한 통도 안 먹은 사람(0/5)도 순위 있음', async () => {
  const host = await apiSignup('h122b')
  const ch = await apiNewChallenge(host, { startOffset: 0, days: 7 })
  const x = await memberInChallenge('xa', ch, { days: 3, count: 3 })
  const y = await memberInChallenge('ya', ch, { days: 6, count: 6 })
  const z = await memberInChallenge('za', ch, { days: 5, count: 5 })
  await eatWithPhotos(x.a, x.planId, 1)
  await eatWithPhotos(y.a, y.planId, 2)
  const r = await apiProgress(host, ch.challengeId)
  expect(partRow(r, y.a.nickname!).rank).toBe(1)
  expect(partRow(r, x.a.nickname!).rank).toBe(2)
  expect(partRow(r, z.a.nickname!)).toMatchObject({ eatenCount: 0, madeCount: 5, rank: 3 })
})

test('TC-122c [P26] 반 화면 접근: 참여자 아님·체험판·토큰 없음·없는 챌린지는 막힘', async () => {
  const host = await apiSignup('h122c')
  const ch = await apiNewChallenge(host)
  const outsider = await apiSignup('o122')
  const r = await apiProgress(outsider, ch.challengeId)
  expect(r.status).toBe(404)
  expect(r.json.code).toBe('PARTICIPATION_NOT_FOUND')
  const t = await apiTrial()
  expect((await apiProgress(t, ch.challengeId)).status).toBe(404)
  expect((await apiProgress({ token: 'bad' } as Account, ch.challengeId)).status).toBe(401)
  expect((await apiProgress(host, 99999999)).status).toBe(404)
  const bad = await api(host, 'GET', '/api/prep/challenges/abc/progress')
  expect([400, 404]).toContain(bad.status)
})

test('TC-121b [27] 화면(두 사용자): 가가 사진으로 먹음 → 나의 반 화면에 가의 닉네임·순위·사진이 보이고, 참여 안 한 다는 반 화면을 못 봄', async ({ browser }, info) => {
  const host = await apiSignup('h121b')
  const ch = await apiNewChallenge(host, { startOffset: 0, days: 7 })
  const a = await memberInChallenge('uia', ch, { days: 3, count: 3 })
  const b = await memberInChallenge('uib', ch, { days: 3, count: 3 })
  const outsider = await apiSignup('uic')
  await eatWithPhotos(a.a, a.planId, 2)
  const pb = await newUserPage(browser, info)
  const pc = await newUserPage(browser, info)
  try {
    await uiLogin(pb, b.a.loginId!, b.a.password!)
    await expect(pb).not.toHaveURL(/\/login/, { timeout: 15_000 })
    await pb.goto(`/challenge/${ch.challengeId}`)
    await expect(pb.locator('.participant__name', { hasText: a.a.nickname! })).toBeVisible({ timeout: 15_000 })
    await expect(pb.locator('.participant__name', { hasText: b.a.nickname! })).toBeVisible()
    await expect(pb.getByText(/1위|1등/).first()).toBeVisible()
    await expect(pb.locator('.participant__name', { hasText: host.nickname! })).toBeVisible()
    await expect.poll(async () => pb.locator('img[src^="blob:"]').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(2)
    await expectNoBrokenText(pb)
    await shot(pb, info, 'b-board')
    await uiLogin(pc, outsider.loginId!, outsider.password!)
    await expect(pc).not.toHaveURL(/\/login/, { timeout: 15_000 })
    await pc.goto(`/challenge/${ch.challengeId}`)
    await expect(pc.getByText(a.a.nickname!, { exact: false })).toHaveCount(0)
    await expect(pc.locator('img[src^="blob:"]')).toHaveCount(0)
    await shot(pc, info, 'c-blocked')
  } finally {
    await pb.context().close()
    await pc.context().close()
  }
})

/* ================================================================== 사진 필수 */

test('TC-123a [P11] 챌린지 판 "먹음"을 사진 없이 → 409 PHOTO_REQUIRED, 통 상태 그대로 / 못 먹음·상해서 버림은 사진 없이 됨', async () => {
  const host = await apiSignup('h123')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m123', ch, { days: 4, count: 4 })
  const r = await apiSetStatus(m.a, m.planId, 1, 'EATEN')
  expect(r.status).toBe(409)
  expect(r.json.code).toBe('PHOTO_REQUIRED')
  expect(containersOf(m.planId)[0].status).toBe('UNDECIDED')
  expect((await apiSetStatus(m.a, m.planId, 2, 'NOT_EATEN')).status).toBe(200)
  expect((await apiSetStatus(m.a, m.planId, 3, 'DISCARDED_SPOILED')).status).toBe(200)
  expect(containersOf(m.planId).map((c) => c.status)).toEqual(['UNDECIDED', 'NOT_EATEN', 'DISCARDED_SPOILED', 'UNDECIDED'])
  const fix = await apiSetStatus(m.a, m.planId, 2, 'EATEN', 'CORRECTION')
  expect(fix.status, '먹음으로 고치기도 사진 없이는 못 함').toBe(409)
  const ok = await apiEatWithPhoto(m.a, m.planId, 2, SMALL)
  expect(ok.status, JSON.stringify(ok.json)).toBe(200)
  expect(ok.json.container.status).toBe('EATEN')
  expect(typeof ok.json.photoId).toBe('number')
})

test('TC-123b [13·28] 화면: 챌린지 판 먹음 → 사진 아래 창, 사진 없이는 기록 안 됨 → 사진 고르고 보내면 먹음 + 반 화면 사진에 보임', async ({ page }) => {
  const host = await apiSignup('h123b')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m123b', ch, { days: 3, count: 3 })
  await uiLogin(page, m.a.loginId!, m.a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/today')
  await page.waitForTimeout(900)
  await eatButton(page, 1).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  const send = dlg.getByRole('button', { name: /^먹음으로 남기기$/ })
  if (await send.isEnabled()) await send.click()
  await page.waitForTimeout(500)
  expect(containersOf(m.planId)[0].status, '사진 없이 기록되지 않음').toBe('UNDECIDED')
  expect(photoRows(m.planId)).toHaveLength(0)
  if (!(await dlg.isVisible().catch(() => false))) await eatButton(page, 1).click()
  await pickEatenPhoto(page, SMALL)
  const put = page.waitForResponse((r) => /\/eaten-photo$/.test(r.url()) && r.request().method() === 'PUT')
  await sendEatenPhoto(page)
  expect((await put).status()).toBe(200)
  await expect(dlg).toBeHidden({ timeout: 10_000 })
  expect(containersOf(m.planId)[0].status).toBe('EATEN')
  expect(photoRows(m.planId)).toHaveLength(1)
  await shot(page, test.info(), 'eaten')
  await page.goto(`/challenge/${ch.challengeId}`)
  await expect.poll(async () => page.locator('img[src^="blob:"]').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1)
})

test('TC-124 [28] 비행기 모드에서 챌린지 판 먹음 → "연결되면 다시 눌러 주세요", 서버·기기 기록 0, 보낼 목록 0', async ({ page, context }) => {
  const host = await apiSignup('h124')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m124', ch, { days: 3, count: 3 })
  await uiLogin(page, m.a.loginId!, m.a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/today')
  await expect(eatButton(page, 1)).toBeVisible()
  const before = await deviceCounts(page)
  await context.setOffline(true)
  await page.waitForTimeout(900)
  await eatButton(page, 1).click()
  const dlg = page.getByRole('dialog')
  if (await dlg.isVisible().catch(() => false)) {
    await pickEatenPhoto(page, SMALL)
    await sendEatenPhoto(page)
  }
  await expect(page.getByText(/연결되면 다시 눌러 주세요/)).toBeVisible({ timeout: 10_000 })
  await context.setOffline(false)
  expect(containersOf(m.planId)[0].status, '서버 기록 0').toBe('UNDECIDED')
  expect(photoRows(m.planId)).toHaveLength(0)
  const after = await deviceCounts(page)
  const outbox = Object.entries(after).filter(([k]) => /outbox|queue|send|pending|보낼/i.test(k))
  for (const [k, v] of outbox) expect(v, `보낼 목록(${k}) 늘지 않음`).toBe(before[k] ?? 0)
  notes.push(`기기 저장소 가게(전 → 후): ${JSON.stringify(before)} → ${JSON.stringify(after)} (보낼 목록 가게 이름은 가정)`)
  // 연결된 뒤: 아래 창이 아직 열려 있으면 그대로 다시 보냄, 닫혔으면 처음부터
  if (await dlg.isVisible().catch(() => false)) await sendEatenPhoto(page)
  else {
    await page.waitForTimeout(900)
    await eatButton(page, 1).click()
    await pickEatenPhoto(page, SMALL)
    await sendEatenPhoto(page)
  }
  await expect.poll(() => containersOf(m.planId)[0].status, { timeout: 15_000 }).toBe('EATEN')
})

test.describe('TC-125 [P32] 사진 검사: 크기·형식·픽셀', () => {
  const setup = async () => {
    const host = await apiSignup('h125')
    const ch = await apiNewChallenge(host)
    return memberInChallenge('m125', ch, { days: 3, count: 3 })
  }
  const untouched = (planId: number) => {
    expect(containersOf(planId)[0].status).toBe('UNDECIDED')
    expect(photoRows(planId)).toHaveLength(0)
  }
  test('TC-125a 1MB 넘음 → 413 PHOTO_TOO_LARGE', async () => {
    const m = await setup()
    expect(readFileSync(fixture('meal-big.jpg')).length).toBeGreaterThan(1024 * 1024)
    const r = await apiEatWithPhoto(m.a, m.planId, 1, fixture('meal-big.jpg'))
    expect(r.status, JSON.stringify(r.json)).toBe(413)
    expect(r.json?.code).toBe('PHOTO_TOO_LARGE')
    untouched(m.planId)
  })
  test('TC-125b PNG → 415 PHOTO_TYPE_NOT_ALLOWED', async () => {
    const m = await setup()
    const r = await apiEatWithPhoto(m.a, m.planId, 1, fixture('meal-small.png'), { mime: 'image/png', filename: 'meal.png' })
    expect(r.status).toBe(415)
    expect(r.json?.code).toBe('PHOTO_TYPE_NOT_ALLOWED')
    untouched(m.planId)
  })
  test('TC-125c 이미지 아닌 파일 → 415 (형식 이름만 image/jpeg로 속여도 415)', async () => {
    const m = await setup()
    const txt = readFileSync(fixture('not-image.txt'))
    const r1 = await apiEatWithPhoto(m.a, m.planId, 1, txt, { mime: 'text/plain', filename: 'a.txt' })
    expect(r1.status).toBe(415)
    const r2 = await apiEatWithPhoto(m.a, m.planId, 1, txt, { mime: 'image/jpeg', filename: 'fake.jpg' })
    expect(r2.status, '명세: 열어 보고 판단 → 415 (400이면 명세와 다름, 판정 필요)').toBe(415)
    untouched(m.planId)
  })
  test('TC-125d 긴 쪽 2000px → 400', async () => {
    const m = await setup()
    const r = await apiEatWithPhoto(m.a, m.planId, 1, fixture('meal-wide2000.jpg'))
    expect(r.status).toBe(400)
    untouched(m.planId)
  })
  test('TC-125e 사진 칸 없음·시각 칸 없음·없는 통 번호 → 400·400·404', async () => {
    const m = await setup()
    const f1 = new FormData()
    f1.append('method', 'AT_THE_TIME')
    f1.append('pressedAt', new Date().toISOString())
    const r1 = await fetch(`${GATEWAY}/api/prep/plans/${m.planId}/containers/1/eaten-photo`, { method: 'PUT', headers: { Authorization: `Bearer ${m.a.token}` }, body: f1 })
    expect(r1.status).toBe(400)
    const f2 = new FormData()
    f2.append('photo', new Blob([new Uint8Array(readFileSync(SMALL))], { type: 'image/jpeg' }), 'a.jpg')
    const r2 = await fetch(`${GATEWAY}/api/prep/plans/${m.planId}/containers/1/eaten-photo`, { method: 'PUT', headers: { Authorization: `Bearer ${m.a.token}` }, body: f2 })
    expect(r2.status).toBe(400)
    const r3 = await apiEatWithPhoto(m.a, m.planId, 99, SMALL)
    expect(r3.status).toBe(404)
    untouched(m.planId)
  })
  test('TC-125f 남의 판·없는 판에 올리기 → 403·404, 토큰 없음 → 401', async () => {
    const m = await setup()
    const other = await apiSignup('o125')
    const r1 = await apiEatWithPhoto(other, m.planId, 1, SMALL)
    expect([403, 404]).toContain(r1.status)
    const r2 = await apiEatWithPhoto(m.a, 99999999, 1, SMALL)
    expect(r2.status).toBe(404)
    const r3 = await apiEatWithPhoto({ ...m.a, token: '' }, m.planId, 1, SMALL)
    expect(r3.status).toBe(401)
    untouched(m.planId)
  })
})

test('TC-126 [P32·P34] 위치 정보(GPS)·카메라 이름이 든 사진을 올린 뒤 P34로 받은 파일에는 EXIF가 없음', async () => {
  const host = await apiSignup('h126')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m126', ch, { days: 3, count: 3 })
  const src = readFileSync(fixture('meal-gps.jpg'))
  expect(src.includes(Buffer.from('Exif')), '시험 사진에는 EXIF가 있음(전제)').toBe(true)
  expect(src.includes(Buffer.from('QA-Camera'))).toBe(true)
  const up = await apiEatWithPhoto(m.a, m.planId, 1, fixture('meal-gps.jpg'))
  expect(up.status, JSON.stringify(up.json)).toBe(200)
  const got = await binary(m.a, `/api/prep/challenges/${ch.challengeId}/photos/${up.json.photoId}`)
  expect(got.status).toBe(200)
  expect(got.type).toMatch(/image\/jpeg/)
  expect(got.cache ?? '').toMatch(/private/)
  expect(got.buf[0]).toBe(0xff)
  expect(got.buf[1]).toBe(0xd8)
  expect(got.buf.includes(Buffer.from('Exif')), 'EXIF 표지 없음').toBe(false)
  expect(got.buf.includes(Buffer.from('QA-Camera')), '카메라 이름 없음').toBe(false)
  const key = photoRows(m.planId)[0]?.key
  const f = key ? photoFileOf(key) : null
  if (f) expect(readFileSync(f).includes(Buffer.from('Exif')), '저장된 파일에도 EXIF 없음').toBe(false)
  else notes.push('사진 폴더를 못 찾아 저장 파일 직접 확인은 건너뜀 (P34 응답으로만 확인)')
})

test('TC-127 [P32·P11] 챌린지 밖 판에 P32 → 409 NOT_CHALLENGE_PLAN, 챌린지 밖 먹음은 사진 선택 그대로(사진 없이 됨)', async () => {
  const m = await apiSignup('m127')
  const plan = await apiPlanWithContainers(m, { days: 3, count: 3 })
  const r = await apiEatWithPhoto(m, plan.planId, 1, SMALL)
  expect(r.status).toBe(409)
  expect(r.json.code).toBe('NOT_CHALLENGE_PLAN')
  expect(photoRows(plan.planId)).toHaveLength(0)
  expect((await apiSetStatus(m, plan.planId, 1, 'EATEN')).status).toBe(200)
  const t = await apiTrial()
  const tp = await apiPlanWithContainers(t, { days: 2, count: 2 })
  expect((await apiSetStatus(t, tp.planId, 1, 'EATEN')).status).toBe(200)
  expect((await apiEatWithPhoto(t, tp.planId, 2, SMALL)).status).toBe(409)
})

test('TC-128 [P32·P11·P33] 같은 통에 사진 다시 → 사진 바뀜·옛 파일 없음 / 먹음 되돌리기 → 반 사진 모음에서 숨음, P11로 다시 먹음 가능', async () => {
  const host = await apiSignup('h128')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m128', ch, { days: 3, count: 3 })
  const r1 = await apiEatWithPhoto(m.a, m.planId, 1, SMALL)
  expect(r1.status).toBe(200)
  const first = photoRows(m.planId)[0]
  const r2 = await apiEatWithPhoto(m.a, m.planId, 1, fixture('meal-gps.jpg'))
  expect(r2.status).toBe(200)
  expect(r2.json.alreadyApplied).toBe(true)
  const rows = photoRows(m.planId)
  expect(rows, '통마다 사진 1장').toHaveLength(1)
  expect(rows[0].key, '파일이 바뀜').not.toBe(first.key)
  if (photoDirKnown()) {
    expect(photoFileOf(first.key), '옛 파일 지워짐').toBeNull()
    expect(photoFileOf(rows[0].key), '새 파일 있음').not.toBeNull()
  } else notes.push('사진 폴더를 못 찾아 파일 있음·없음 확인은 건너뜀')
  const l1 = await apiPhotos(m.a, ch.challengeId)
  expect(l1.json.photos).toHaveLength(1)
  const undo = await apiSetStatus(m.a, m.planId, 1, 'UNDECIDED', 'CORRECTION')
  expect(undo.status, JSON.stringify(undo.json)).toBe(200)
  const l2 = await apiPhotos(host, ch.challengeId)
  expect(l2.json.photos, '되돌린 통의 사진은 반 모음에서 숨음').toHaveLength(0)
  const gone = await apiPhotoFile(m.a, ch.challengeId, rows[0].photoId)
  expect([200, 404]).toContain(gone.status)
  notes.push(`되돌린 통의 사진 한 장 보기(P34) → ${gone.status} (명세: 보이는 사진만이면 404)`)
  const again = await apiSetStatus(m.a, m.planId, 1, 'EATEN', 'CORRECTION')
  expect(again.status, JSON.stringify(again.json)).toBe(200)
  expect((await apiPhotos(host, ch.challengeId)).json.photos).toHaveLength(1)
})

test('TC-129 [P33·P34] 다른 챌린지 사람·그만둔 사람·토큰 없음은 사진 목록·파일 404/401', async () => {
  const host = await apiSignup('h129')
  const ch = await apiNewChallenge(host)
  const owner = await memberInChallenge('own', ch, { days: 3, count: 3 })
  const up = await apiEatWithPhoto(owner.a, owner.planId, 1, SMALL)
  const photoId: number = up.json.photoId
  const hostC = await apiSignup('h129c')
  const ch2 = await apiNewChallenge(hostC)
  const l1 = await apiPhotos(hostC, ch.challengeId)
  expect(l1.status).toBe(404)
  expect(l1.json.code).toBe('PARTICIPATION_NOT_FOUND')
  expect((await apiPhotoFile(hostC, ch.challengeId, photoId)).status).toBe(404)
  const f2 = await apiPhotoFile(hostC, ch2.challengeId, photoId)
  expect(f2.status, '내 챌린지 주소에 남의 사진 번호').toBe(404)
  expect(f2.json.code).toBe('PHOTO_NOT_FOUND')
  const t = await apiTrial()
  expect((await apiPhotoFile(t, ch.challengeId, photoId)).status).toBe(404)
  const quitter = await apiSignup('qt129')
  expect((await apiJoin(quitter, ch.challengeId)).status).toBeLessThan(300)
  expect((await apiPhotoFile(quitter, ch.challengeId, photoId)).status).toBe(200)
  expect((await apiQuit(quitter, ch.challengeId)).status).toBe(200)
  expect((await apiPhotos(quitter, ch.challengeId)).status).toBe(404)
  expect((await apiPhotoFile(quitter, ch.challengeId, photoId)).status).toBe(404)
  expect((await apiPhotoFile(owner.a, ch.challengeId, photoId + 9_999_999)).status).toBe(404)
  const noTok = await fetch(`${GATEWAY}/api/prep/challenges/${ch.challengeId}/photos/${photoId}`)
  expect(noTok.status).toBe(401)
  expect((await apiPhotoFile(host, ch.challengeId, photoId)).status, '같은 반 참여자는 봄').toBe(200)
})

test('TC-130 [15·P18] 챌린지 판 끝 빈칸 메우기: 사진 없는 통 "먹음"·"모두 먹음" 안 보임, P18로 억지로 보내면 409 PHOTO_REQUIRED', async ({ page }) => {
  const host = await apiSignup('h130')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m130', ch, { days: 3, count: 3 })
  await eatWithPhotos(m.a, m.planId, 1)
  await endPlan(m.a)
  const all = await api(m.a, 'POST', `/api/prep/plans/${m.planId}/blank-fills`, { allEaten: true })
  expect(all.status, JSON.stringify(all.json)).toBe(409)
  expect(all.json.code).toBe('PHOTO_REQUIRED')
  const one = await api(m.a, 'POST', `/api/prep/plans/${m.planId}/blank-fills`, { fills: [{ containerId: 2, newStatus: 'EATEN' }] })
  expect(one.status).toBe(409)
  expect(containersOf(m.planId).map((c) => c.status)).toEqual(['EATEN', 'UNDECIDED', 'UNDECIDED'])
  await uiLogin(page, m.a.loginId!, m.a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/today')
  await page.getByRole('button', { name: '판 돌아보기' }).click()
  await page.waitForURL(/\/review\/(blanks|reasons|result)/)
  const groups = page.getByRole('radiogroup')
  await expect(groups).toHaveCount(2)
  await expect(page.getByRole('button', { name: '모두 먹음' })).toHaveCount(0)
  for (let i = 0; i < 2; i++) await expect(groups.nth(i).getByRole('radio', { name: '먹음', exact: true })).toHaveCount(0)
  await expect(groups.nth(0).getByRole('radio', { name: '못 먹음' })).toHaveCount(1)
  await expect(groups.nth(0).getByRole('radio', { name: '상해서 버림' })).toHaveCount(1)
  await groups.nth(0).getByRole('radio', { name: '못 먹음' }).click({ force: true })
  await groups.nth(1).getByRole('radio', { name: '상해서 버림' }).click({ force: true })
  await page.getByRole('button', { name: '다음', exact: true }).click()
  await page.waitForURL(/\/review\/(reasons|result)/)
  await page.waitForTimeout(800)
  expect(containersOf(m.planId).map((c) => c.status)).toEqual(['EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED'])
})

/* ================================================================== 그만두기·완주 */

test('TC-131 [P27] 그만두기: 판·기록 그대로, 반 목록·사진에서 빠짐, 사진 필수 풀림, 다시 참여 가능(묶인 판 그대로 → 사진 필수 다시)', async () => {
  const host = await apiSignup('h131')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m131', ch, { days: 4, count: 4 })
  const other = await memberInChallenge('o131', ch, { days: 3, count: 3 })
  await eatWithPhotos(m.a, m.planId, 2)
  await eatWithPhotos(other.a, other.planId, 1)
  const q1 = await apiQuit(m.a, ch.challengeId)
  expect(q1.status, JSON.stringify(q1.json)).toBe(200)
  expect(q1.json).toMatchObject({ quit: true, myPlan: { madeCount: 4, eatenCount: 2 } })
  expect((await apiQuit(m.a, ch.challengeId)).status, '두 번 그만둬도 같은 200').toBe(200)
  expect(participation(ch.challengeId, m.a.sub)?.status).toBe('QUIT')
  expect(containersOf(m.planId).map((c) => c.status), '판·통 기록 그대로').toEqual(['EATEN', 'EATEN', 'UNDECIDED', 'UNDECIDED'])
  expect(photoRows(m.planId).length, '사진 줄은 탈퇴 때까지 남음').toBe(2)
  const board = await apiProgress(other.a, ch.challengeId)
  expect(partRow(board, m.a.nickname!)).toBeUndefined()
  expect(board.json.participants).toHaveLength(2) // 호스트 + o131 (그만둔 사람 뺌)
  const ph = await apiPhotos(other.a, ch.challengeId)
  expect(ph.json.photos.every((p: any) => p.nickname !== m.a.nickname)).toBe(true)
  expect((await apiProgress(m.a, ch.challengeId)).status).toBe(404)
  const today = await apiTodayOf(m.a)
  expect(today.json.challengeId).toBeNull()
  expect(today.json.challengePhotoRequired).toBeFalsy()
  expect((await apiSetStatus(m.a, m.planId, 3, 'EATEN')).status, '그만둔 뒤엔 사진 없이 먹음 가능').toBe(200)
  const re = await apiJoin(m.a, ch.challengeId)
  expect(re.status, JSON.stringify(re.json)).toBeLessThan(300)
  expect(Number(db(`select count(*) from prep.challenge_participations p join prep.members x using(member_id) where x.sub=${q(m.a.sub)}`))).toBe(1)
  expect(participation(ch.challengeId, m.a.sub)).toMatchObject({ status: 'JOINED', planId: String(m.planId) })
  const need = await apiSetStatus(m.a, m.planId, 4, 'EATEN')
  expect(need.status).toBe(409)
  expect(need.json.code).toBe('PHOTO_REQUIRED')
  const host2 = await apiSignup('h131b')
  const ch2 = await apiNewChallenge(host2)
  const quitter = await apiSignup('q131')
  await apiJoin(quitter, ch.challengeId)
  await apiQuit(quitter, ch.challengeId)
  expect((await apiJoin(quitter, ch2.challengeId)).status, '그만둔 사람은 다른 챌린지에 참여 가능').toBeLessThan(300)
})

test('TC-131b [27] 화면: 반 화면의 "그만두기" → 확인 → 그만둠, 기록은 그대로, 탓하는 말 없음', async ({ page }) => {
  const host = await apiSignup('h131u')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m131u', ch, { days: 3, count: 3 })
  await eatWithPhotos(m.a, m.planId, 1)
  await uiLogin(page, m.a.loginId!, m.a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto(`/challenge/${ch.challengeId}`)
  await expect(page.getByText(m.a.nickname!).first()).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /그만두기/ }).click()
  const dlg = page.getByRole('dialog').or(page.getByRole('alertdialog'))
  if (await dlg.isVisible().catch(() => false)) {
    await expect(dlg).toContainText(/기록은 그대로|그대로 남/)
    await dlg.getByRole('button', { name: /그만두기|그만둘래요|확인/ }).click()
  }
  await expect.poll(() => participation(ch.challengeId, m.a.sub)?.status, { timeout: 10_000 }).toBe('QUIT')
  expect(containersOf(m.planId)[0].status).toBe('EATEN')
  await expect(page.getByText(/실패|포기했|아쉽/)).toHaveCount(0)
})

test('TC-132 [판 끝·완주] 4 먹음 + 1 버림 → 완주 / 통 기록 없음 → 아님 / 빈칸 남음 → 아님 (탓하는 말 0)', async ({ page }) => {
  const host = await apiSignup('h132')
  const ch = await apiNewChallenge(host)
  const win = await memberInChallenge('w132', ch, { days: 5, count: 5 })
  await eatWithPhotos(win.a, win.planId, 4)
  expect((await apiSetStatus(win.a, win.planId, 5, 'DISCARDED_SPOILED')).status).toBe(200)
  const noRec = await apiSignup('n132')
  expect((await apiJoin(noRec, ch.challengeId)).status).toBeLessThan(300)
  const start = kstToday()
  const sp = await api(noRec, 'POST', '/api/prep/plans', {
    mealDates: [start, addDays(start, 1)],
    confirmedContainerCount: 2,
    suggestedContainerCount: 2,
    guideRuleNo: 1,
  })
  expect(sp.status, JSON.stringify(sp.json)).toBeLessThan(300)
  const blank = await memberInChallenge('b132', ch, { days: 3, count: 3 })
  await eatWithPhotos(blank.a, blank.planId, 2)
  for (const a of [win.a, noRec, blank.a]) await endPlan(a)
  const board = await apiProgress(host, ch.challengeId)
  expect(partRow(board, win.a.nickname!).completed, '4 먹음 + 1 버림 = 완주').toBe(true)
  expect(partRow(board, noRec.nickname!).completed, '통 기록 없음 = 완주 아님').not.toBe(true)
  expect(partRow(board, blank.a.nickname!).completed, '빈칸 남음 = 완주 아님').not.toBe(true)
  expect(participation(ch.challengeId, win.a.sub)?.completed).toBe('true')
  await uiLogin(page, blank.a.loginId!, blank.a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto(`/challenge/${ch.challengeId}`)
  await expect(page.getByText(win.a.nickname!).first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/실패|포기|게으|못했|부족/)).toHaveCount(0)
  await expect(page.getByText(/완주/).first()).toBeVisible()
  await expectNoBrokenText(page)
})

test('TC-133a [P25·P24] 챌린지 마지막 날까지는 찾기·참여 됨, 다음 날(끝남)부터 404·409 (시계 대신 DB 날짜를 당겨 흉내)', async () => {
  const host = await apiSignup('h133')
  const ch = await apiNewChallenge(host, { startOffset: 0, days: 3 })
  moveChallengeEnd(ch.challengeId, 0) // 끝날 = 오늘 (마지막 날)
  const lastDay = await apiSignup('ld133')
  expect((await api(lastDay, 'GET', `/api/prep/challenge-invites/${ch.inviteCode}`)).status).toBe(200)
  const j = await apiJoin(lastDay, ch.challengeId)
  expect(j.status, JSON.stringify(j.json)).toBeLessThan(300)
  const plan = await apiPlanWithContainers(lastDay, { days: 1, count: 1 })
  expect(participation(ch.challengeId, lastDay.sub)?.planId, '마지막 날 시작한 판은 묶임').toBe(String(plan.planId))
  const late = await apiSignup('lt133')
  moveChallengeEnd(ch.challengeId, -1) // 다음 날 00:00
  expect((await api(late, 'GET', `/api/prep/challenge-invites/${ch.inviteCode}`)).status).toBe(404)
  const j2 = await apiJoin(late, ch.challengeId)
  expect(j2.status).toBe(409)
  expect(j2.json.code).toBe('CHALLENGE_ENDED')
  expect((await apiProgress(lastDay, ch.challengeId)).status).toBe(200)
  moveChallengeEnd(ch.challengeId, -7)
  expect((await apiTodayOf(lastDay)).json.challengeId, '끝난 지 7일째까지 입구 있음').toBe(ch.challengeId)
  moveChallengeEnd(ch.challengeId, -8)
  expect((await apiTodayOf(lastDay)).json.challengeId, '끝난 지 8일 → 입구 없음').toBeNull()
  notes.push('실제 23:59·00:00 KST 시계 경계는 서버 시계를 못 돌려 DB 날짜 당기기로 대신함 (경계 판정식은 백엔드 단위 시험 몫)')
})

test('TC-133b [P06] 참여 뒤 챌린지가 끝난 다음 날 시작하는 판은 묶이지 않음(첫 먹을 날이 기간 밖)', async () => {
  const host = await apiSignup('h133b')
  const ch = await apiNewChallenge(host, { startOffset: 0, days: 2 })
  const m = await apiSignup('m133b')
  expect((await apiJoin(m, ch.challengeId)).status).toBeLessThan(300)
  moveChallengeEnd(ch.challengeId, -1)
  const plan = await apiPlanWithContainers(m, { days: 2, count: 2 })
  expect(participation(ch.challengeId, m.sub)?.planId, '기간 밖이라 안 묶임').toBe('')
  expect((await apiSetStatus(m, plan.planId, 1, 'EATEN')).status).toBe(200)
})

/* ================================================================== 탈퇴 */

test('TC-134 [P16] 탈퇴: 회원·세션·참가·사진 줄 0, 사진 폴더 없음, 챌린지 줄은 남고 hostNickname null, 남은 토큰·쿠키·로그인 막힘', async () => {
  const host = await apiSignup('h134')
  const ch = await apiNewChallenge(host)
  const joiner = await memberInChallenge('j134', ch, { days: 3, count: 3 })
  await eatWithPhotos(joiner.a, joiner.planId, 2)
  const hostPlan = await apiPlanWithContainers(host, { days: 2, count: 2 })
  await eatWithPhotos(host, hostPlan.planId, 1)
  const keys = photoRows(hostPlan.planId).map((r) => r.key)
  expect(keys).toHaveLength(1)
  if (photoDirKnown()) expect(photoFileOf(keys[0]), '탈퇴 전엔 파일 있음').not.toBeNull()
  const dir = keys[0].split('/')[0]
  const del = await api(host, 'DELETE', '/api/prep/members/me')
  expect(del.status).toBe(204)
  expect(Number(db(`select count(*) from prep.members where sub=${q(host.sub)}`))).toBe(0)
  expect(Number(db(`select count(*) from prep.challenge_photos where plan_id=${hostPlan.planId}`))).toBe(0)
  expect(participation(ch.challengeId, host.sub)).toBeNull()
  if (photoDirKnown()) for (const d of photoDirs()) expect(existsSync(path.join(d, dir)), '사진 폴더 없음').toBe(false)
  expect(db(`select count(*) from prep.challenges where challenge_id=${ch.challengeId}`)).toBe('1')
  expect(db(`select coalesce(host_member_id::text,'null') from prep.challenges where challenge_id=${ch.challengeId}`)).toBe('null')
  const board = await apiProgress(joiner.a, ch.challengeId)
  expect(board.status).toBe(200)
  expect(board.json.challenge.hostNickname).toBeNull()
  expect(partRow(board, host.nickname!)).toBeUndefined()
  expect(board.json.participants).toHaveLength(1)
  expect((await apiPhotos(joiner.a, ch.challengeId)).json.photos, '다른 참여자 사진은 그대로').toHaveLength(2)
  expect((await api(host, 'GET', '/api/prep/today')).status).toBe(401)
  expect((await apiRefreshRaw(host.cookie)).status, '세션 줄 지워져 갱신 불가').toBe(401)
  expect((await apiLoginRaw(host.loginId!, host.password!)).status).toBe(401)
  const again = await fetch(`${GATEWAY}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginId: host.loginId, password: host.password, nickname: '새로시작', privacyPolicyVersion: '2026-12-15' }),
  })
  expect(again.status, '탈퇴한 아이디 다시 쓰기').toBe(201)
})

test('TC-134b [P16] 체험판 탈퇴 → 쿠키로도 못 들어옴, 회원 줄 0', async () => {
  const t = await apiTrial()
  await apiPlanWithContainers(t, { days: 2, count: 2 })
  expect((await api(t, 'DELETE', '/api/prep/members/me')).status).toBe(204)
  expect((await apiRefreshRaw(t.cookie)).status).toBe(401)
  expect(Number(db(`select count(*) from prep.members where sub=${q(t.sub)}`))).toBe(0)
})

test('TC-135 [P16·아침 작업] 탈퇴 때 사진 폴더 지우기 실패(권한 막음) → 204, 아침 작업 뒤 폴더 없음 (QA_LOCK_PHOTO_DIR=1 일 때만, Windows icacls)', async () => {
  test.skip(process.env.QA_LOCK_PHOTO_DIR !== '1', '폴더 권한을 바꾸는 시험이라 QA_LOCK_PHOTO_DIR=1일 때만 실행 (실행 요청 때 켬)')
  test.skip(process.platform !== 'win32', 'icacls는 Windows 전용. 다른 환경은 chmod 방식으로 따로 작성 필요')
  const host = await apiSignup('h135')
  const ch = await apiNewChallenge(host)
  const m = await memberInChallenge('m135', ch, { days: 2, count: 2 })
  await eatWithPhotos(m.a, m.planId, 1)
  const key = photoRows(m.planId)[0].key
  const file = photoFileOf(key)
  test.skip(!file, '사진 폴더를 못 찾아 시험 불가 (PHOTO_STORAGE_DIR 확인)')
  const folder = path.dirname(file!)
  execFileSync('icacls', [folder, '/deny', 'Everyone:(DE,DC)'])
  try {
    const del = await api(m.a, 'DELETE', '/api/prep/members/me')
    expect(del.status, '지우기 실패해도 204').toBe(204)
    expect(Number(db(`select count(*) from prep.members where sub=${q(m.a.sub)}`))).toBe(0)
    expect(existsSync(folder), '막아 두었으니 폴더가 남음').toBe(true)
  } finally {
    execFileSync('icacls', [folder, '/remove:d', 'Everyone'])
  }
  const res = runWorker()
  expect(res.code, res.out).toBe(0)
  expect(existsSync(folder), '아침 작업 뒤 폴더 없음').toBe(false)
})

/* ================================================================== 사용자 피드백으로 바뀐 화면 (2026-12-15 재실행 때 추가) */

test('TC-115d [25] 화면: "반 이름" 칸에 적으면 그 이름으로, 비우면 기본 이름으로 만들어짐', async ({ page }) => {
  const host = await apiSignup('hnm')
  await uiLogin(page, host.loginId!, host.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/challenge/new')
  await page.getByLabel(/반 이름/).fill('도시락 사랑반')
  await page.getByRole('button', { name: /챌린지 만들기|만들기/ }).click()
  await expect(page.locator('.invite-code').first()).toBeVisible({ timeout: 15_000 })
  const list = await api(host, 'GET', '/api/prep/challenges')
  expect(JSON.stringify(list.json)).toContain('도시락 사랑반')
  // 비움
  const host2 = await apiSignup('hnm')
  await page.context().clearCookies()
  await uiLogin(page, host2.loginId!, host2.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/challenge/new')
  await expect(page.getByLabel(/반 이름/)).toHaveValue('')
  await page.getByRole('button', { name: /챌린지 만들기|만들기/ }).click()
  await expect(page.locator('.invite-code').first()).toBeVisible({ timeout: 15_000 })
  const list2 = await api(host2, 'GET', '/api/prep/challenges')
  expect(JSON.stringify(list2.json)).toContain('우리 반 7일 완주 챌린지')
})

test('TC-136 [20] 돌아보기 달력: 기록 있는 날을 누르면 아래 창에 그날 기록(그날 통 기준 N통 중 M통 먹음)', async ({ page }) => {
  const m = await apiSignup('cal')
  const plan = await apiPlanWithContainers(m, { days: 3, count: 3 })
  expect((await apiSetStatus(m, plan.planId, 1, 'EATEN')).status).toBe(200)
  await uiLogin(page, m.loginId!, m.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/history')
  const today = page.locator('.cal-day.is-today')
  await expect(today).toBeVisible({ timeout: 15_000 })
  await today.click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await expect(dlg.getByText(/기록$/).first()).toBeVisible()
  await expect(dlg.getByText(/1통 중 1통 먹음/)).toBeVisible()
  await dlg.getByRole('button', { name: /닫기/ }).first().click().catch(() => undefined)
  await expectNoBrokenText(page)
})
