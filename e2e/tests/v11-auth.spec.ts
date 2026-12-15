/**
 * v1.1 브라우저 시험: 회원가입·로그인·체험판·14세 없음 (가디언, 2026-12-15 미리 작성)
 * - 근거: docs/develop/dev-plan.md 15-6 TC-101 ~ 114, docs/design/api/prep-service-api.yaml 1.1.0 (A01 ~ A06, P28, P29)
 * - 개발 중 미리 쓴 시험임: 화면 요소 이름은 15-4 + 기존 관례 가정 (docs/develop/test/e2etest-v11-plan.md 2장)
 * - 제목 앞 번호(TC-1xx)가 캡처·기록 파일 이름. API만 보는 시험은 화면 없이 진입점(8080)을 직접 부름
 */
import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import {
  GATEWAY,
  PASSWORD,
  ROOT,
  RUN,
  api,
  apiLoginRaw,
  apiLogoutRaw,
  apiPlanWithContainers,
  apiRefreshRaw,
  apiSetStatus,
  apiSignup,
  apiSignupRaw,
  apiTrial,
  apiTrialRaw,
  containersOf,
  db,
  dbRows,
  expectNoBrokenText,
  loginIdCount,
  loginIdOf,
  memberRow,
  nickOf,
  PRIVACY_VERSION,
  q,
  saveLog,
  shot,
  subFromToken,
  uiLogin,
  uiSignup,
  uiStartTrial,
  watch,
  type Watch,
} from './helpers'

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

/* ------------------------------------------------------------------ 가입 */

test('TC-101a [A01] 가입: 대문자 섞은 아이디 → 201, 소문자로 저장, 쿠키 HttpOnly·SameSite=Strict', async () => {
  const loginId = `Bab_${RUN}`.slice(0, 20)
  const r = await apiSignupRaw({ loginId, password: PASSWORD, nickname: '밥심이' })
  expect(r.status, JSON.stringify(r.json)).toBe(201)
  expect(r.json.account).toMatchObject({ accountType: 'MEMBER', nickname: '밥심이' })
  expect(typeof r.json.accessToken).toBe('string')
  const cookie = r.setCookie.find((c) => c.startsWith('mr_refresh='))
  expect(cookie, '갱신 쿠키 있음').toBeTruthy()
  expect(cookie).toMatch(/HttpOnly/i)
  expect(cookie).toMatch(/SameSite=Strict/i)
  expect(cookie).toMatch(/Path=\/api\/auth/i)
  expect(r.json.refreshToken, '갱신 토큰은 본문에 없음').toBeUndefined()
  const row = memberRow(subFromToken(r.json.accessToken))
  expect(row).not.toBeNull()
  expect(row![0]).toBe('MEMBER')
  expect(row![1]).toBe(loginId.toLowerCase())
  // 비밀번호 원문이 DB 어디에도 없음
  expect(Number(db(`select count(*) from prep.members where password_hash like '%${PASSWORD}%'`))).toBe(0)
})

test('TC-101b [23] 가입 화면: 입력 → 가입 → 바로 로그인 상태(10 또는 판 시작 화면)', async ({ page }) => {
  const loginId = loginIdOf('ui')
  await uiSignup(page, loginId, PASSWORD, nickOf('ui'))
  await expect(page).not.toHaveURL(/\/signup/, { timeout: 15_000 })
  await expect(page).toHaveURL(/\/today|\/plan|\/$/)
  expect(loginIdCount(loginId.toLowerCase())).toBe(1)
  await page.goto('/me')
  await expect(page.getByText(loginId.toLowerCase(), { exact: false })).toBeVisible()
  await expectNoBrokenText(page)
})

test('TC-102 [A01] 대소문자만 다른 같은 아이디 → 409 LOGIN_ID_TAKEN, 화면에도 안내', async ({ page }) => {
  const a = await apiSignup('dup')
  const upper = a.loginId!.toUpperCase()
  const r = await apiSignupRaw({ loginId: upper, password: PASSWORD, nickname: '다른사람' })
  expect(r.status).toBe(409)
  expect(r.json.code).toBe('LOGIN_ID_TAKEN')
  expect(loginIdCount(a.loginId!.toLowerCase())).toBe(1)
  // 화면: 같은 아이디로 가입 시도 → 가입 화면에 남고 안내 글
  await uiSignup(page, upper, PASSWORD, '다른사람')
  await expect(page).toHaveURL(/\/signup/)
  await expect(page.getByText(/이미 쓰는 아이디/)).toBeVisible()
})

test.describe('TC-103 [A01] 잘못된 입력은 모두 400, 회원 0줄', () => {
  const base = () => ({ loginId: loginIdOf('bad'), password: PASSWORD, nickname: '정상닉' })
  const cases: { name: string; make: () => Record<string, unknown> }[] = [
    { name: '아이디 3자', make: () => ({ ...base(), loginId: 'abc' }) },
    { name: '아이디 21자', make: () => ({ ...base(), loginId: 'a'.repeat(21) }) },
    { name: '아이디 한글', make: () => ({ ...base(), loginId: '한글아이디' }) },
    { name: '아이디 공백·특수문자', make: () => ({ ...base(), loginId: 'ab cd!' }) },
    { name: '비밀번호 7자', make: () => ({ ...base(), password: 'abc1234' }) },
    { name: '비밀번호 숫자만', make: () => ({ ...base(), password: '12345678' }) },
    { name: '비밀번호 영문만', make: () => ({ ...base(), password: 'abcdefgh' }) },
    { name: '비밀번호 65자', make: () => ({ ...base(), password: 'a1'.repeat(32) + 'x' }) },
    { name: '비밀번호 = 아이디', make: () => ({ ...base(), loginId: 'abcd1234', password: 'abcd1234' }) },
    { name: '닉네임 1자', make: () => ({ ...base(), nickname: '가' }) },
    { name: '닉네임 11자', make: () => ({ ...base(), nickname: '가나다라마바사아자차카' }) },
    { name: '닉네임 특수문자', make: () => ({ ...base(), nickname: '밥심!' }) },
    { name: '닉네임 공백만', make: () => ({ ...base(), nickname: '  ' }) },
    { name: '필수 칸 빠짐(닉네임)', make: () => ({ loginId: loginIdOf('bad'), password: PASSWORD, privacyPolicyVersion: PRIVACY_VERSION }) },
  ]
  for (const c of cases) {
    test(`TC-103 ${c.name}`, async () => {
      const body = c.make()
      const before = Number(db('select count(*) from prep.members'))
      const r = await apiSignupRaw(body)
      expect(r.status, JSON.stringify(r.json)).toBe(400)
      expect(Number(db('select count(*) from prep.members')), '회원 줄 늘지 않음').toBe(before)
      if (typeof body.loginId === 'string') expect(loginIdCount(body.loginId.toLowerCase())).toBe(0)
    })
  }
  test('TC-103 화면: 짧은 비밀번호·비밀번호 다시 불일치 → 가입 화면에 남고 안내 글', async ({ page }) => {
    await uiSignup(page, loginIdOf('ui'), 'abc1234', nickOf('ui'))
    await expect(page).toHaveURL(/\/signup/)
    await expect(page.getByRole('alert').or(page.getByText(/8자|영문과 숫자|비밀번호/)).first()).toBeVisible()
    await uiSignup(page, loginIdOf('ui'), PASSWORD, nickOf('ui'), { confirmPassword: PASSWORD + 'x' })
    await expect(page).toHaveURL(/\/signup/)
    await expect(page.getByText(/일치|같지|다시 확인/).first()).toBeVisible()
  })
  test('TC-103 화면: 처리방침 동의 없이 가입 단추 → 가입 안 됨', async ({ page }) => {
    const loginId = loginIdOf('ui')
    await uiSignup(page, loginId, PASSWORD, nickOf('ui'), { agree: false })
    await expect(page).toHaveURL(/\/signup/)
    expect(loginIdCount(loginId.toLowerCase())).toBe(0)
  })
})

/* ------------------------------------------------------------------ 로그인 */

test('TC-104 [A02] 없는 아이디 / 틀린 비밀번호 → 둘 다 401, 같은 문구(어느 쪽인지 안 알림)', async ({ page }) => {
  const a = await apiSignup('lg')
  const none = await apiLoginRaw(`nobody_${RUN}`.slice(0, 20), PASSWORD)
  const wrong = await apiLoginRaw(a.loginId!, 'wrong-pass-9')
  expect(none.status).toBe(401)
  expect(wrong.status).toBe(401)
  expect(none.json.code).toBe('INVALID_CREDENTIALS')
  expect(none.json.message).toBe(wrong.json.message)
  expect(none.setCookie.length + wrong.setCookie.length, '쿠키 안 줌').toBe(0)
  // 화면
  await uiLogin(page, a.loginId!, 'wrong-pass-9')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText(/아이디 또는 비밀번호가 맞지 않아요/)).toBeVisible()
  // 대소문자 다른 아이디로는 로그인됨 (소문자로 비교)
  const ok = await apiLoginRaw(a.loginId!.toUpperCase(), PASSWORD)
  expect(ok.status).toBe(200)
})

test('TC-105 [A02] 5번 틀리면 잠금 429 LOGIN_LOCKED(retryAfterSeconds) → 맞는 비밀번호도 429 → 잠금 풀린 뒤 200, 실패 횟수 0', async () => {
  const a = await apiSignup('lock')
  for (let i = 1; i <= 5; i++) {
    const r = await apiLoginRaw(a.loginId!, `wrong-pass-${i}`)
    expect([401, 429], `${i}번째 ${r.status}`).toContain(r.status)
  }
  const locked = await apiLoginRaw(a.loginId!, PASSWORD)
  expect(locked.status).toBe(429)
  expect(locked.json.code).toBe('LOGIN_LOCKED')
  expect(locked.json.context.retryAfterSeconds).toBeGreaterThan(0)
  expect(locked.json.context.retryAfterSeconds).toBeLessThanOrEqual(600)
  expect(Number(memberRow(a.sub)![3])).toBeGreaterThanOrEqual(5)
  // 10분을 기다릴 수 없어 DB에서 잠금 끝 시각을 과거로 당김 (시험용)
  db(`update prep.members set locked_until = now() - interval '1 minute' where sub=${q(a.sub)}`)
  const ok = await apiLoginRaw(a.loginId!, PASSWORD)
  expect(ok.status).toBe(200)
  expect(Number(memberRow(a.sub)![3]), '실패 횟수 0').toBe(0)
})

test('TC-105b [A02] 4번 틀리고 맞으면 실패 횟수가 0으로 (잠금 안 걸림)', async () => {
  const a = await apiSignup('lk4')
  for (let i = 1; i <= 4; i++) expect((await apiLoginRaw(a.loginId!, `wrong-pass-${i}`)).status).toBe(401)
  expect((await apiLoginRaw(a.loginId!, PASSWORD)).status).toBe(200)
  expect(Number(memberRow(a.sub)![3])).toBe(0)
  expect((await apiLoginRaw(a.loginId!, 'wrong-pass-x')).status).toBe(401) // 다시 1번째
})

test('TC-104b 로그인 화면: 맞는 아이디·비밀번호 → 로그인되어 10으로, 새로고침해도 로그인 유지', async ({ page }) => {
  const a = await apiSignup('lgui')
  await uiLogin(page, a.loginId!, a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.reload()
  await expect(page).not.toHaveURL(/\/login|^\S+\/$/)
  await expectNoBrokenText(page)
})

/* ------------------------------------------------------------------ 체험판 → 회원 */

test('TC-106a [A03·P28] 체험판 → 판 시작·체크 2개 → 회원 전환: 같은 sub, 판·체크 그대로, 닉네임 보임', async () => {
  const t = await apiTrial()
  expect(memberRow(t.sub)![0]).toBe('TRIAL')
  const plan = await apiPlanWithContainers(t, { days: 3, count: 3 })
  expect((await apiSetStatus(t, plan.planId, 1, 'EATEN')).status).toBe(200)
  expect((await apiSetStatus(t, plan.planId, 2, 'EATEN')).status).toBe(200)
  const loginId = loginIdOf('cv')
  const c = await api(t, 'POST', '/api/prep/members/me/account', { loginId, password: PASSWORD, nickname: '전환닉', privacyPolicyVersion: PRIVACY_VERSION })
  expect(c.status, JSON.stringify(c.json)).toBe(200)
  const row = memberRow(t.sub)
  expect(row![0]).toBe('MEMBER')
  expect(row![1]).toBe(loginId.toLowerCase())
  expect(containersOf(plan.planId).map((x) => x.status)).toEqual(['EATEN', 'EATEN', 'UNDECIDED'])
  const prof = await api(t, 'GET', '/api/prep/members/me/profile')
  expect(prof.json).toMatchObject({ accountType: 'MEMBER', nickname: '전환닉' })
  // 같은 아이디·비밀번호로 새로 로그인해도 같은 sub
  const lg = await apiLoginRaw(loginId, PASSWORD)
  expect(lg.status).toBe(200)
  expect(subFromToken(lg.json.accessToken)).toBe(t.sub)
})

test('TC-106b [01·23] 화면: 체험판으로 진행 → 회원가입 화면에서 가입 → 내 정보에 닉네임·아이디', async ({ page }) => {
  await uiStartTrial(page)
  await expect(page).not.toHaveURL(/^\S+\/$/, { timeout: 15_000 })
  await page.goto('/me')
  await expect(page.getByText('체험판').first()).toBeVisible()
  const loginId = loginIdOf('cvu')
  await uiSignup(page, loginId, PASSWORD, nickOf('cvu'))
  await expect(page).not.toHaveURL(/\/signup/, { timeout: 15_000 })
  expect(loginIdCount(loginId.toLowerCase())).toBe(1)
  await page.goto('/me')
  await expect(page.getByText(loginId.toLowerCase())).toBeVisible()
  await expect(page.getByRole('link', { name: '회원으로 바꾸기' })).toHaveCount(0)
})

test('TC-107 [P28] 회원이 P28 → 409 ALREADY_MEMBER / 체험판이 이미 있는 아이디로 P28 → 409 LOGIN_ID_TAKEN', async () => {
  const m = await apiSignup('am')
  const r1 = await api(m, 'POST', '/api/prep/members/me/account', { loginId: loginIdOf('x'), password: PASSWORD, nickname: '또가입', privacyPolicyVersion: PRIVACY_VERSION })
  expect(r1.status).toBe(409)
  expect(r1.json.code).toBe('ALREADY_MEMBER')
  const t = await apiTrial()
  const r2 = await api(t, 'POST', '/api/prep/members/me/account', { loginId: m.loginId!.toUpperCase(), password: PASSWORD, nickname: '겹침', privacyPolicyVersion: PRIVACY_VERSION })
  expect(r2.status).toBe(409)
  expect(r2.json.code).toBe('LOGIN_ID_TAKEN')
  expect(memberRow(t.sub)![0], '체험판 그대로').toBe('TRIAL')
})

/* ------------------------------------------------------------------ 토큰 갱신·로그아웃 */

test('TC-108 [A04] 갱신 두 번(첫 응답 쿠키로 두 번째) 200·200, 옛 쿠키로 다시 → 401 REFRESH_TOKEN_INVALID', async () => {
  const a = await apiSignup('rf')
  const r1 = await apiRefreshRaw(a.cookie)
  expect(r1.status).toBe(200)
  expect(r1.cookie, '쓸 때마다 돌려 바꿈').toBeTruthy()
  expect(r1.cookie).not.toBe(a.cookie)
  const r2 = await apiRefreshRaw(r1.cookie)
  expect(r2.status).toBe(200)
  const old = await apiRefreshRaw(a.cookie)
  expect(old.status).toBe(401)
  expect(old.json.code).toBe('REFRESH_TOKEN_INVALID')
  // 쿠키 없이도 401
  expect((await apiRefreshRaw(null)).status).toBe(401)
})

test('TC-109a [A05·A04] 로그아웃 뒤 같은 쿠키로 A04 → 401', async () => {
  const a = await apiSignup('lo')
  const out = await apiLogoutRaw(a.token, a.cookie)
  expect(out.status).toBeLessThan(300)
  expect(out.setCookie.join(';')).toMatch(/mr_refresh=;|Max-Age=0|expires=/i)
  expect((await apiRefreshRaw(a.cookie)).status).toBe(401)
})

test('TC-109b [21] 체험판 로그아웃 단추 → 되돌릴 수 없다는 확인 창이 먼저, 취소하면 그대로', async ({ page }) => {
  await uiStartTrial(page)
  await page.goto('/me')
  await page.getByRole('button', { name: /로그아웃/ }).click()
  const dlg = page.getByRole('dialog').or(page.getByRole('alertdialog'))
  await expect(dlg).toBeVisible()
  await expect(dlg).toContainText(/다시 (들어올|돌아올) 수 없|되돌릴 수 없/)
  await dlg.getByRole('button', { name: /취소|아니요|닫기/ }).click()
  await expect(page).toHaveURL(/\/me/)
  // 취소했으니 아직 로그인 상태 (새로고침해도 01로 안 감)
  await page.reload()
  await expect(page).toHaveURL(/\/me/)
})

test('TC-109c [21] 회원 로그아웃 → 01로, 뒤로 가기·새로고침해도 로그인 안 된 상태', async ({ page }) => {
  const a = await apiSignup('lo2')
  await uiLogin(page, a.loginId!, a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  await page.goto('/me')
  await page.getByRole('button', { name: /로그아웃/ }).click()
  const dlg = page.getByRole('dialog')
  if (await dlg.isVisible().catch(() => false)) await dlg.getByRole('button', { name: /로그아웃/ }).click()
  await expect(page).toHaveURL(/\/$|\/login/, { timeout: 15_000 })
  await page.goto('/today')
  await expect(page).not.toHaveURL(/\/today/)
})

/* ------------------------------------------------------------------ v1.0 체험 번호 옮김 (A06) */

test('TC-110a [A06] v1.0 trial-UUID 번호 → 한 번만 옮겨짐, 두 번째 401, local-tester 같은 번호 401', async () => {
  const legacy = `trial-${randomUUID()}`
  db(`insert into prep.members(sub, privacy_policy_version, agreed_at, account_type, legacy_claimable) values (${q(legacy)}, '2026-12-01', now(), 'TRIAL', true)`)
  const r1 = await api({ token: '' }, 'POST', '/api/auth/trial/claim', { legacySub: legacy })
  expect(r1.status, JSON.stringify(r1.json)).toBe(200)
  expect(subFromToken(r1.json.accessToken)).toBe(legacy)
  const r2 = await api({ token: '' }, 'POST', '/api/auth/trial/claim', { legacySub: legacy })
  expect(r2.status).toBe(401)
  const r3 = await api({ token: '' }, 'POST', '/api/auth/trial/claim', { legacySub: 'local-tester' })
  expect(r3.status).toBe(401)
  const r4 = await api({ token: '' }, 'POST', '/api/auth/trial/claim', { legacySub: `trial-${randomUUID()}` })
  expect(r4.status, '없는 번호').toBe(401)
  expect(r4.json.code).toBe('INVALID_CREDENTIALS')
  db(`delete from prep.members where sub=${q(legacy)}`)
})

test('TC-110b [01] v1.0 기기(localStorage mealprep.deviceSub)로 v1.1 앱 열기 → 01에 안 멈추고 들어가고 옛 열쇠는 지워짐', async ({ page }) => {
  const legacy = `trial-${randomUUID()}`
  db(`insert into prep.members(sub, privacy_policy_version, agreed_at, account_type, legacy_claimable) values (${q(legacy)}, '2026-12-01', now(), 'TRIAL', true)`)
  await page.addInitScript((s) => {
    if (!localStorage.getItem('mealprep.__qa_seeded')) {
      localStorage.setItem('mealprep.deviceSub', s)
      localStorage.setItem('mealprep.__qa_seeded', '1')
    }
  }, legacy)
  await page.goto('/')
  await expect(page.getByRole('button', { name: '체험판으로 진행' })).toBeHidden({ timeout: 15_000 })
  expect(await page.evaluate(() => localStorage.getItem('mealprep.deviceSub')), '성공이면 열쇠 지움').toBeNull()
  expect(w.calls.filter((c) => c.url.includes('/api/auth/trial/claim')).length, 'A06은 한 번').toBe(1)
  expect(db(`select legacy_claimable from prep.members where sub=${q(legacy)}`)).toBe('f')
  db(`delete from prep.members where sub=${q(legacy)}`)
})

/* ------------------------------------------------------------------ 진입점 토큰 검사 */

function b64url(o: unknown): string {
  return Buffer.from(JSON.stringify(o)).toString('base64url')
}
function jwt(secret: string, claims: Record<string, unknown>, alg = 'HS256'): string {
  const head = b64url({ alg, typ: 'JWT' })
  const body = b64url(claims)
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}
function envValue(key: string): string | null {
  for (const f of ['.env', 'prep-service/.env']) {
    const p = path.join(ROOT, f)
    if (!existsSync(p)) continue
    const m = readFileSync(p, 'utf8').match(new RegExp(`^${key}=(.*)$`, 'm'))
    if (m && m[1].trim()) return m[1].trim().replace(/^["']|["']$/g, '')
  }
  return null
}

test.describe('TC-111 진입점이 믿지 않는 토큰은 모두 401 {"message":"Unauthorized"}', () => {
  const get = async (token?: string) =>
    fetch(`${GATEWAY}/api/prep/today`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  const expect401 = async (r: Response) => {
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ message: 'Unauthorized' })
  }
  const now = () => Math.floor(Date.now() / 1000)
  const claims = (sub: string, over: Record<string, unknown> = {}) => ({
    sub,
    iss: envValue('AUTH_TOKEN_ISSUER') ?? 'mealroutine',
    aud: envValue('AUTH_TOKEN_AUDIENCE') ?? 'mealprep-api',
    iat: now(),
    exp: now() + 1800,
    typ: 'access',
    ...over,
  })

  test('TC-111a Bearer dev-qa-anybody (옛 체험 계정 방식) → 401', async () => expect401(await get('dev-qa-anybody')))
  test('TC-111b 토큰 없음·Bearer 빈 값·모양 아님 → 401', async () => {
    await expect401(await get())
    await expect401(await get(''))
    await expect401(await get('abc.def'))
  })
  test('TC-111c 서명 틀린 JWT → 401', async () => expect401(await get(jwt('wrong-secret-wrong-secret-wrong-1234', claims('qa-forged')))))
  test('TC-111d alg=none JWT → 401', async () => {
    const t = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(claims('qa-none'))}.`
    await expect401(await get(t))
  })
  test('TC-111e 진짜 키로 만든 만료·typ=refresh·다른 aud·다른 iss → 401 (키는 .env의 AUTH_TOKEN_SECRET)', async () => {
    const secret = envValue('AUTH_TOKEN_SECRET')
    test.skip(!secret, '.env에 AUTH_TOKEN_SECRET 없음: 이 시험은 키를 읽을 수 있을 때만 (실행 때 확인)')
    const s = secret!
    // 맞는 토큰은 통과해야 시험이 의미 있음 (정상 sub로 401이 아닌지)
    const a = await apiSignup('ok')
    const okRes = await fetch(`${GATEWAY}/api/prep/today`, { headers: { Authorization: `Bearer ${jwt(s, claims(a.sub))}` } })
    expect([200, 404], '키가 맞으면 통과(401 아님)').toContain(okRes.status)
    await expect401(await get(jwt(s, claims(a.sub, { exp: now() - 3600, iat: now() - 7200 }))))
    await expect401(await get(jwt(s, claims(a.sub, { typ: 'refresh' }))))
    await expect401(await get(jwt(s, claims(a.sub, { aud: 'other-api' }))))
    await expect401(await get(jwt(s, claims(a.sub, { iss: 'someone-else' }))))
    await expect401(await get(jwt(s, claims(a.sub, { exp: undefined }))))
  })
  test('TC-111f 진짜 접근 토큰이지만 탈퇴한 회원 → 401 MEMBER_NOT_FOUND (D-58)', async () => {
    const a = await apiSignup('gone')
    const out = await api(a, 'DELETE', '/api/prep/members/me')
    expect(out.status).toBe(204)
    const r = await api(a, 'GET', '/api/prep/today')
    expect(r.status).toBe(401)
    expect(r.json?.code).toBe('MEMBER_NOT_FOUND')
  })
})

test('TC-112 [진입점] 맞는 토큰 + 남의 X-Mealprep-User-Sub 직접 붙임 → 토큰 sub로 덮어씀 / /api/auth/login은 머리글 안 받음', async () => {
  const a = await apiSignup('hdrA')
  const b = await apiSignup('hdrB')
  const prof = await api(a, 'GET', '/api/prep/members/me/profile', undefined, { 'X-Mealprep-User-Sub': b.sub })
  expect(prof.status).toBe(200)
  expect(prof.json.nickname, 'A의 정보가 옴 (B 아님)').toBe(a.nickname)
  expect(prof.json.nickname).not.toBe(b.nickname)
  // B의 판 번호를 A 토큰 + B 머리글로 읽으려 해도 A의 것만 보임
  const plan = await apiPlanWithContainers(b, { days: 2, count: 2 })
  const spy = await api(a, 'GET', `/api/prep/plans/${plan.planId}/review`, undefined, { 'X-Mealprep-User-Sub': b.sub })
  expect([403, 404], `남의 판 ${spy.status}`).toContain(spy.status)
  // 로그인 경로에 머리글을 붙여도 아이디·비밀번호 주인(A)으로 로그인
  const lg = await fetch(`${GATEWAY}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Mealprep-User-Sub': b.sub },
    body: JSON.stringify({ loginId: a.loginId, password: PASSWORD }),
  })
  expect(lg.status).toBe(200)
  const j = await lg.json()
  expect(subFromToken(j.accessToken)).toBe(a.sub)
})

test('TC-113 [화면] 접근 토큰이 만료돼 API가 401을 주면 → 화면이 A04 한 번 부르고 같은 요청 성공, 사용자 눈에 끊김 없음', async ({ page }) => {
  const a = await apiSignup('exp')
  await uiLogin(page, a.loginId!, a.password!)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 })
  let injected = 0
  await page.route('**/api/prep/today*', async (route) => {
    if (injected === 0) {
      injected += 1
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Unauthorized' }) })
    } else await route.continue()
  })
  const refreshBefore = w.calls.filter((c) => c.url.includes('/api/auth/token/refresh')).length
  await page.goto('/today')
  await expect.poll(() => injected).toBe(1)
  await expect.poll(() => w.calls.filter((c) => c.url.includes('/api/prep/today') && c.status === 200).length, { timeout: 15_000 }).toBeGreaterThan(0)
  const refreshAfter = w.calls.filter((c) => c.url.includes('/api/auth/token/refresh')).length
  // 앱 열 때 1번 + 401 맞고 1번 = 최대 2번. 동시에 여러 개 불러도 하나만 (D-등 "하나만 부름")
  expect(refreshAfter - refreshBefore).toBeLessThanOrEqual(2)
  await expect(page).not.toHaveURL(/\/login|^\S+\/$/)
  await expect(page.getByText(/다시 로그인|오류|문제가 생겼/)).toHaveCount(0)
})

/* ------------------------------------------------------------------ 14세 없음 */

test('TC-114a [23·04] 가입 화면·체험판 시작 창에 14세 확인란이 없음', async ({ page }) => {
  await page.goto('/signup')
  await expect(page.getByLabel('아이디', { exact: true })).toBeVisible()
  await expect(page.getByText(/14세/)).toHaveCount(0)
  await page.goto('/')
  await page.getByRole('button', { name: '체험판으로 진행' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg).toBeVisible()
  await expect(dlg.getByText(/14세/)).toHaveCount(0)
  await expect(dlg.getByRole('checkbox')).toHaveCount(1) // 처리방침 동의 하나만
})

test('TC-114b [DB·05] members에 over14 칸 없음, 처리방침 끝에 14세 한 줄', async ({ page }) => {
  expect(dbRows(`select column_name from information_schema.columns where table_schema='prep' and table_name='members' and column_name like '%over14%'`)).toEqual([])
  expect(dbRows(`select conname from pg_constraint where conname='ck_members_over14'`)).toEqual([])
  await page.goto('/privacy')
  await expect(page.getByText(/만 14세 미만은 보호자와 함께 써 주세요/)).toHaveCount(1)
  // 처리방침에 소셜 계정·사진 기기 안에만 같은 옛 문구가 남지 않음 (15-8)
  const t = await page.locator('body').innerText()
  expect(t).not.toMatch(/소셜 계정 고유 번호/)
  expect(t).toMatch(/아이디/)
  expect(t).toMatch(/비밀번호/)
  expect(t).toMatch(/챌린지/)
})

test('TC-114c [A01] 옛 over14Confirmed를 본문에 실어 보내도 무시 (가입은 성공, 칸 안 만듦)', async () => {
  const r = await apiSignupRaw({ loginId: loginIdOf('o14'), password: PASSWORD, nickname: '구형앱', over14Confirmed: false })
  expect([201, 400]).toContain(r.status)
  notes.push(`over14Confirmed:false 본문 → ${r.status} (명세는 additionalProperties:false라 400도 허용으로 둠, 개발 결과 확인)`)
})

test('TC-114d [P06] 가입 없이 판 시작 → 회원이 판 시작을 만들지 못함 (D-60): 토큰 없는 P06은 401', async () => {
  const r = await fetch(`${GATEWAY}/api/prep/plans`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() }, body: '{}' })
  expect(r.status).toBe(401)
})

test('TC-114e 체험판 시작: A03 한 번으로 회원 줄 1개(TRIAL, 아이디·닉네임 NULL)', async () => {
  const before = Number(db(`select count(*) from prep.members where account_type='TRIAL'`))
  const t = await apiTrialRaw()
  expect(t.status).toBe(201)
  expect(t.json.account).toMatchObject({ accountType: 'TRIAL', loginId: null, nickname: null })
  expect(Number(db(`select count(*) from prep.members where account_type='TRIAL'`))).toBe(before + 1)
})
