/**
 * 행위 계약 테스트 공용 도우미 (recipe-service · integration 공용)
 *
 * - 작성: 아키(2조) / 2026-12-12 / develop Phase 1 Step 1-2
 * - 이 폴더의 spec은 실행하지 않는 "행위 참고 자료"임. 타입 검사(`npx tsc --noEmit`)만 함
 * - 모든 HTTP 호출은 supertest로, 로컬 진입점 흉내(nginx, D-01)를 거침
 *   - `GATEWAY_URL` 기본값 http://127.0.0.1:8080
 *   - `/api/prep/*`: `Authorization: Bearer dev-{sub}` → 흉내가 `X-Mealprep-User-Sub`로 덮어씀
 *     토큰 없음·모양 다름이면 진입점이 401 `{"message":"Unauthorized"}` (code 없음)
 *   - `/api/recipes/*`: GET만, 로그인 없이 받음 (recipe yaml `security: []`)
 * - 사전 조건(판 끝남, 내용 파일 없음 등)은 각 it()의 JSDoc에 적음. 실제 준비는 Step 4 API 시험 몫
 */
import request from 'supertest';
import { randomUUID } from 'crypto';

/** 진입점 주소 (환경변수로 바꿈) */
export const GATEWAY_URL: string = process.env.GATEWAY_URL ?? 'http://127.0.0.1:8080';

/** supertest 요청 시작점 */
export const api = () => request(GATEWAY_URL);

/** 로컬 dev 토큰 머리글 값 (D-01) */
export const bearer = (sub: string): string => `Bearer dev-${sub}`;

/** 매 요청마다 새 멱등 키 (보낼 목록 재전송 때는 같은 값을 다시 씀) */
export const newIdempotencyKey = (): string => randomUUID();

/** 시험용 사용자 번호. 같은 이름이면 같은 sub */
export const testSub = (name: string): string => `contract-${name}`;

/**
 * 사전 조건으로 준비해 둔 값(판 번호·통 번호·초대 번호 등)을 환경변수 `FIXTURE_{name}`에서 읽음.
 * 없으면 기본값. 값의 뜻은 각 it()의 JSDoc 사전 조건을 따름
 */
export const fixture = (name: string, fallback: string): string =>
  process.env[`FIXTURE_${name}`] ?? fallback;

/** fixture를 정수로 */
export const fixtureInt = (name: string, fallback: number): number =>
  Number(fixture(name, String(fallback)));

/** 지금 시각 (ISO 8601) */
export const nowIso = (): string => new Date().toISOString();

/** 오늘부터 n일 뒤 날짜 (YYYY-MM-DD, KST 기준) */
export const kstDate = (offsetDays: number): string => {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
};

/** 내일부터 n일 (기본 판의 먹을 날) */
export const mealDatesFromTomorrow = (days: number): string[] =>
  Array.from({ length: days }, (_, i) => kstDate(i + 1));

/** 필드 형 표기: '?'가 붙으면 null 허용 */
export type FieldType =
  | 'string' | 'number' | 'boolean' | 'array' | 'object'
  | 'string?' | 'number?' | 'boolean?' | 'array?' | 'object?';

/** 응답 스키마 필드 존재·형 확인 (API 명세 required 필드 기준) */
export function expectFields(obj: unknown, spec: Record<string, FieldType>): void {
  expect(obj).toBeDefined();
  const target = obj as Record<string, unknown>;
  for (const [field, type] of Object.entries(spec)) {
    expect(target).toHaveProperty(field);
    const value = target[field];
    const nullable = type.endsWith('?');
    const base = nullable ? type.slice(0, -1) : type;
    if (nullable && value === null) continue;
    if (base === 'array') {
      expect(Array.isArray(value)).toBe(true);
    } else if (base === 'object') {
      expect(typeof value).toBe('object');
      expect(value).not.toBeNull();
      expect(Array.isArray(value)).toBe(false);
    } else {
      expect(typeof value).toBe(base);
    }
  }
}

/** 오류 응답 모양 {code, message, details, context} (prep·recipe 공통, 422 대신 400) */
export function expectErrorShape(body: unknown, codes?: string | string[]): void {
  expectFields(body, { code: 'string', message: 'string', details: 'array', context: 'object?' });
  if (codes !== undefined) {
    const list = Array.isArray(codes) ? codes : [codes];
    expect(list).toContain((body as { code: string }).code);
  }
}

/** 진입점이 돌려주는 401 (code 없음, 운영 진입점과 같은 모양) */
export function expectGatewayUnauthorized(res: { status: number; body: unknown }): void {
  expect(res.status).toBe(401);
  expect(res.body).toHaveProperty('message');
}

/**
 * 서버 쪽 실패(멈춤·5xx). 진입점 흉내는 뒤 서비스가 멈추면 502·504, 서비스 오류는 500·503
 * 사전 조건: 해당 서비스를 멈추거나 저장소 오류를 흉내 냄
 */
export function expectServerFailure(res: { status: number }): void {
  expect(res.status).toBeGreaterThanOrEqual(500);
  expect(res.status).toBeLessThan(600);
}

/** 판 진행 현황 Progress */
export const PROGRESS_FIELDS: Record<string, FieldType> = {
  madeCount: 'number',
  eatenCount: 'number',
  remainingCount: 'number',
};

/** 통 Container */
export const CONTAINER_FIELDS: Record<string, FieldType> = {
  containerId: 'number',
  mealDayOrder: 'number',
  status: 'string',
};

/** 확인 표시 규칙이 붙은 문구 VerifiedText (recipe) */
export const VERIFIED_TEXT_FIELDS: Record<string, FieldType> = {
  status: 'string',
  text: 'string?',
  source: 'object?',
};

/** VerifiedText 규칙: VERIFIED면 문구·출처 셋(name·publishedOn·checkedOn) 있음, UNVERIFIED면 문구·출처 없음 */
export function expectVerifiedTextRule(v: unknown): void {
  expectFields(v, VERIFIED_TEXT_FIELDS);
  const t = v as { status: string; text: string | null; source: Record<string, unknown> | null };
  expect(['VERIFIED', 'UNVERIFIED']).toContain(t.status);
  if (t.status === 'VERIFIED') {
    expect(typeof t.text).toBe('string');
    expectFields(t.source, { name: 'string', publishedOn: 'string', checkedOn: 'string' });
  } else {
    expect(t.text).toBeNull();
    expect(t.source).toBeNull();
  }
}

/**
 * 서버 호출이 없는 화면(PWA)·기기 저장소 분기.
 * 이 분기의 계약은 it() 위 JSDoc에 적고, 화면 구현(Step 2)과 브라우저 시험(Step 4)에서 확인함
 */
export const screenOnly = async (): Promise<void> => {
  /* 서버 호출 없음 */
};

/**
 * 공개 API가 없는 정해진 때 작업(prep-worker)·외부 서비스(Cognito·FCM) 사이 분기.
 * 계약은 it() 위 JSDoc에 적고, prep-worker 단위 시험·내부 시퀀스 spec(1조 몫)에서 확인함
 */
export const workerOnly = async (): Promise<void> => {
  /* 화면·진입점에서 부르는 HTTP 없음 */
};

/* ------------------------------------------------------------------ */
/* prep-service 공용 (외부 시퀀스용)                                    */
/* ------------------------------------------------------------------ */

/** 사용자마다 다른 sub (처음 보는 sub = 첫 가입) */
export const uniqueSub = (prefix: string): string => `contract-${prefix}-${randomUUID().slice(0, 8)}`;

/** 처리방침 판 번호 (가정 값, U-7) */
export const PRIVACY_POLICY_VERSION = fixture('PRIVACY_POLICY_VERSION', '2026-12-v1');

/** P06 판 시작 본문 */
export interface StartPlanBody {
  mealDates: string[];
  confirmedContainerCount: number;
  suggestedContainerCount: number;
  guideRuleNo: number;
  consent?: { over14Confirmed: boolean; privacyPolicyVersion: string } | null;
  oneContainerShortcut?: boolean;
}

/** 기본 판 본문: 내일부터 days일, 통 count개, 안내 규칙 1(첫 판) */
export const startPlanBody = (days = 7, count = 7, withConsent = false): StartPlanBody => ({
  mealDates: mealDatesFromTomorrow(days),
  confirmedContainerCount: count,
  suggestedContainerCount: days,
  guideRuleNo: 1,
  ...(withConsent ? { consent: { over14Confirmed: true, privacyPolicyVersion: PRIVACY_POLICY_VERSION } } : {}),
});

/** P06 판 시작 호출 */
export const postStartPlan = (sub: string, body: StartPlanBody, key = newIdempotencyKey()) =>
  api().post('/api/prep/plans').set('Authorization', bearer(sub)).set('Idempotency-Key', key).send(body);

/** 사전 준비: 새 사용자로 가입 + 판 시작 → 판 번호 */
export async function signUpAndStartPlan(sub: string, days = 7, count = 7): Promise<number> {
  const res = await postStartPlan(sub, startPlanBody(days, count, true)).expect(201);
  return res.body.planId as number;
}

/** P09 만든 통 기록 본문: 통 번호 1..count, 먹을 날 순서는 days 안에서 돌림 */
export const recordContainersBody = (count: number, days = 7) => ({
  containerCount: count,
  containers: Array.from({ length: count }, (_, i) => ({
    containerId: i + 1,
    mealDayOrder: (i % days) + 1,
    menu: null,
  })),
});

/** P09 만든 통 기록 호출 */
export const postRecordContainers = (
  sub: string,
  planId: number,
  body: ReturnType<typeof recordContainersBody>,
  key = newIdempotencyKey(),
) =>
  api()
    .post(`/api/prep/plans/${planId}/containers`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send(body);

/** 사전 준비: 가입 + 판 시작 + 통 count개 기록 → 판 번호 */
export async function preparePlanWithContainers(sub: string, count = 5, days = 7): Promise<number> {
  const planId = await signUpAndStartPlan(sub, days, count);
  await postRecordContainers(sub, planId, recordContainersBody(count, days)).expect(201);
  return planId;
}

/** P11 통 상태 바꾸기 본문 */
export interface StatusChangeBody {
  newStatus: 'UNDECIDED' | 'EATEN' | 'NOT_EATEN' | 'DISCARDED_SPOILED';
  method: 'AT_THE_TIME' | 'CORRECTION';
  swapped?: boolean;
  openedGuideId?: string | null;
  pressedAt: string;
  screenOpenedAt?: string | null;
}

/** P11 통 상태 바꾸기 호출 */
export const postStatusChange = (
  sub: string,
  planId: number,
  containerId: number,
  body: StatusChangeBody,
  key = newIdempotencyKey(),
) =>
  api()
    .post(`/api/prep/plans/${planId}/containers/${containerId}/status-changes`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send(body);

/** P01 오늘 화면 조회 */
export const getToday = (sub: string) => api().get('/api/prep/today').set('Authorization', bearer(sub));

/** TodayResponse required + 주요 필드 */
export const TODAY_FIELDS: Record<string, FieldType> = {
  status: 'string',
  planId: 'number?',
  todayContainer: 'object?',
  progress: 'object?',
  lunchboxDays: 'number?',
  planOrdinal: 'number?',
  returnContainers: 'array',
  showFlavorLink: 'boolean?',
  planEndSummary: 'object?',
  nextPlanDate: 'string?',
  lastPlanId: 'number?',
  appNotices: 'array',
  challengeId: 'number?',
  notificationStatus: 'string?',
  plan: 'object?',
};

/** StartPlanResponse */
export const START_PLAN_FIELDS: Record<string, FieldType> = {
  alreadyApplied: 'boolean',
  planId: 'number',
  memberCreated: 'boolean',
  startDate: 'string',
  containerId: 'number?',
  previousPlanId: 'number?',
};

/** PlanGuideResponse */
export const PLAN_GUIDE_FIELDS: Record<string, FieldType> = {
  guideRuleNo: 'number',
  baseContainerCount: 'number?',
  suggestMenuPairing: 'boolean?',
  splitGuideDays: 'number?',
  ranges: 'object',
  ruleVersion: 'string',
  inProgressPlanId: 'number?',
};

/** ContainersResponse (P09·P10) */
export const CONTAINERS_RESPONSE_FIELDS: Record<string, FieldType> = {
  alreadyApplied: 'boolean',
  containers: 'array',
  progress: 'object',
};

/** StatusChangeResponse (P11) */
export const STATUS_CHANGE_FIELDS: Record<string, FieldType> = {
  alreadyApplied: 'boolean',
  container: 'object',
  progress: 'object',
  lunchboxDays: 'number?',
  lateCheck: 'boolean',
};

/** GuideViewResponse (P13) */
export const GUIDE_VIEW_FIELDS: Record<string, FieldType> = { alreadyApplied: 'boolean' };

/** NotificationConsentResponse (P15) */
export const CONSENT_FIELDS: Record<string, FieldType> = {
  consentStatus: 'string',
  remindersScheduled: 'boolean',
};

/** PlanResultResponse (P20) */
export const PLAN_RESULT_FIELDS: Record<string, FieldType> = {
  planId: 'number',
  noContainerRecord: 'boolean',
  /** 판 기간 (먹을 날, 늘 1개 이상) · 이번 판 메뉴 (없으면 빈 목록) — D-41 */
  mealDates: 'array',
  menus: 'array',
  numbers: 'object',
  cheerMessageType: 'string',
  eatOutCostWon: 'number?',
  lunchPriceWon: 'number',
  personalStandard: 'object?',
  nextSchedule: 'object',
  challengeCompleted: 'boolean?',
};

/** ResultNumbers */
export const RESULT_NUMBERS_FIELDS: Record<string, FieldType> = {
  madeCount: 'number',
  eatenCount: 'number',
  notEatenCount: 'number',
  safeDiscardCount: 'number',
  blankCount: 'number',
  completionRate: 'number?',
};
