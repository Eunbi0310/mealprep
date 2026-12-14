/**
 * prep-service 행위 계약 도우미 (실행하지 않는 참고 자료, `npx tsc --noEmit` 타입 검사만 함)
 *
 * - 호출은 모두 supertest. 진입점 흉내(nginx, D-01) `GATEWAY_URL`(없으면 http://127.0.0.1:8080)로 보냄
 * - 로그인은 `Authorization: Bearer dev-{sub}`. 진입점이 sub를 `X-Mealprep-User-Sub`로 덮어씀
 * - `declare`로 둔 준비·확인 함수는 몸통이 없음. 백엔드 구현(데브-백)이 pytest 쪽에서
 *   같은 뜻의 준비 함수(FixedClock, DB 줄 넣기, 로컬 대체 클래스 결과 바꾸기)로 옮겨 씀
 * - 상태 코드·필드 이름은 docs/design/api/prep-service-api.yaml 기준
 */
import request from 'supertest';

// ---------------------------------------------------------------- 호출

/** 진입점 흉내 주소 (D-01, D-06). 환경 변수 GATEWAY_URL이 있으면 그 값 */
export const GATEWAY_URL: string = process.env.GATEWAY_URL ?? 'http://127.0.0.1:8080';

/** prep-service 경로 앞머리 (R1) */
export const PREP = '/api/prep';

export function api(): ReturnType<typeof request> {
  return request(GATEWAY_URL);
}

/** 로컬 진입점 흉내 토큰 (D-01) */
export function bearer(sub: string): string {
  return `Bearer dev-${sub}`;
}

let keySeq = 0;
/** 요청마다 새 멱등 키 (R9) */
export function idemKey(): string {
  keySeq += 1;
  return `contract-${Date.now()}-${keySeq}`;
}

export function getAs(path: string, sub: string) {
  return api().get(path).set('Authorization', bearer(sub));
}

export function postAs(path: string, sub: string, key?: string) {
  const t = api().post(path).set('Authorization', bearer(sub));
  return key === undefined ? t : t.set('Idempotency-Key', key);
}

export function putAs(path: string, sub: string) {
  return api().put(path).set('Authorization', bearer(sub));
}

export function patchAs(path: string, sub: string, key?: string) {
  const t = api().patch(path).set('Authorization', bearer(sub));
  return key === undefined ? t : t.set('Idempotency-Key', key);
}

export function deleteAs(path: string, sub: string) {
  return api().delete(path).set('Authorization', bearer(sub));
}

// ---------------------------------------------------------------- 값 이름 (yaml enum)

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'OUT_OF_RANGE'
  | 'CONSENT_REQUIRED'
  | 'NOT_ASKABLE_CONTAINER'
  | 'UNAUTHORIZED'
  | 'MEMBER_NOT_FOUND'
  | 'PLAN_NOT_FOUND'
  | 'CONTAINER_NOT_FOUND'
  | 'CHALLENGE_NOT_FOUND'
  | 'PARTICIPATION_NOT_FOUND'
  | 'PLAN_IN_PROGRESS_EXISTS'
  | 'CONTAINERS_ALREADY_RECORDED'
  | 'CONTAINERS_NOT_RECORDED'
  | 'BELOW_CHECKED_COUNT'
  | 'ALL_CONTAINERS_CHECKED'
  | 'PLAN_ENDED'
  | 'PLAN_IN_PROGRESS'
  | 'NEXT_PLAN_STARTED'
  | 'ALREADY_ANSWERED'
  | 'NOTIFICATION_CONSENT_REQUIRED'
  | 'CHALLENGE_ENDED'
  | 'INTERNAL_ERROR'
  | 'TOO_MANY_REQUESTS';

export type ContainerStatus = 'UNDECIDED' | 'EATEN' | 'NOT_EATEN' | 'DISCARDED_SPOILED';
export type DecidedStatus = Exclude<ContainerStatus, 'UNDECIDED'>;
export type Reason = 'TOO_MUCH' | 'SCHEDULE' | 'UNSURE_SAFE' | 'BORED' | 'LOOKED_SPOILED' | 'OTHER';
export type ConsentStatus = 'NOT_ASKED' | 'ACCEPTED' | 'DECLINED';

/** 데이터 설계 표 이름 (docs/design/database/prep-service-schema.md) */
export type TableName =
  | 'members'
  | 'pending_cleanups'
  | 'idempotency_records'
  | 'job_records'
  | 'plans'
  | 'containers'
  | 'container_status_histories'
  | 'container_count_changes'
  | 'my_menus'
  | 'plan_recipes'
  | 'plan_results'
  | 'next_schedules'
  | 'reflections'
  | 'container_reflections'
  | 'personal_standards'
  | 'guide_views'
  | 'reminder_reservations'
  | 'notification_records'
  | 'challenges'
  | 'challenge_participations'
  | 'challenge_period_ends';

export type Row = Record<string, unknown>;

// ---------------------------------------------------------------- 준비·확인 (선언만, 실행 안 함)

export interface TestMember {
  sub: string;
  memberId: number;
}

export interface MemberSeed {
  notificationConsent?: ConsentStatus;
  deviceToken?: string | null;
}

export type PlanState = 'BEFORE_RECORD' | 'IN_PROGRESS' | 'ENDED';

export interface PlanSeed {
  state: PlanState;
  /** 먹을 날 (한국 날짜). 없으면 오늘부터 기본 일수 */
  mealDates?: string[];
  /** 통 기록이 있을 때 통별 상태 (길이 = 만든 통 수) */
  statuses?: ContainerStatus[];
  /** 통에 붙인 메뉴 이름 (통 번호 차례) */
  menuNames?: (string | null)[];
  /** 내 메뉴 이름 (판에 딸림) */
  myMenuNames?: string[];
  /** 판 결과 없이 "진행 중"으로 남았지만 끝 조건을 넘음 */
  endConditionPassed?: boolean;
  /** 통 기록 없이 끝난 판 */
  noContainerRecord?: boolean;
  /** 판이 끝난 한국 시각 (ENDED일 때) */
  endedAt?: string;
  /** 이 판 뒤에 새 판을 이미 시작함 */
  nextPlanStarted?: boolean;
  /** 까닭·양 답을 이미 남김 */
  reflectionAnswered?: boolean;
  /** 까닭·양 답 내용 (판짜기 안내 규칙 시험용) */
  reflection?: { containerAnswers: (Reason | 'SKIPPED')[]; portionAnswer?: 'NOT_ENOUGH' | 'JUST_RIGHT' | 'TOO_MUCH' | 'SKIPPED' };
  /** 다음 판까지 일수를 이미 정함 */
  nextScheduleDays?: number;
  /** 미룬 횟수 */
  postponeCount?: number;
  /** v1.1 챌린지 참가에 묶인 판 */
  challengeId?: number;
}

export interface SeededPlan {
  planId: number;
  containerIds: number[];
  myMenuIds: number[];
}

/** 가입한 회원 (members 한 줄) */
export declare function givenMember(seed?: MemberSeed): Promise<TestMember>;
/** 처음 보는 sub (members 줄 없음, 첫 가입 전) */
export declare function givenNewSub(): string;
/** 탈퇴 뒤 남은 토큰의 sub (members 줄 없음, 탈퇴 표시 pending_cleanups 줄 있음(D-43), 진입점은 통과) */
export declare function givenWithdrawnSub(): Promise<string>;
/** 회원의 판 (판·통·이력·결과 줄을 바로 넣음) */
export declare function givenPlan(member: TestMember, seed: PlanSeed): Promise<SeededPlan>;
/** 다른 회원의 판 (남의 판 = 없는 판과 같은 404 시험용) */
export declare function givenOtherMembersPlan(seed: PlanSeed): Promise<SeededPlan>;
/** 서버 시계 고정 (FixedClock, 한국 시각 ISO 문자열) */
export declare function givenClock(kstIso: string): Promise<void>;
/** 설정 값 바꾸기 (LocalFileConfigProvider, D-10) */
export declare function givenConfig(values: Record<string, unknown>): Promise<void>;
/** 설정 값 저장소(Parameter Store) 메모리 사본 만료 + 다시 읽기 결과 */
export declare function givenConfigReload(result: 'OK' | 'FAIL'): Promise<void>;
/** 다음 요청 한 번은 저장소 오류·시간 초과 (되돌림 확인용) */
export declare function givenStoreFailure(): Promise<void>;
/** 같은 멱등 키가 거의 동시에 먼저 들어감 (ON CONFLICT DO NOTHING 0줄 경로) */
export declare function givenConcurrentIdempotencyInsert(sub: string, key: string): Promise<void>;
/** 로컬 Cognito 대체(LocalCognitoGateway) 지우기 결과 */
export declare function givenCognitoDelete(result: 'DELETED' | 'NOT_FOUND' | 'FAILURE'): Promise<void>;
/** v1.1 반 챌린지 (초대 번호, 기간) */
export declare function givenChallenge(seed: {
  inviteCode: string;
  startDate: string;
  endDate: string;
  participantCount?: number;
  checkedTodayCount?: number;
}): Promise<{ challengeId: number; inviteCode: string }>;
/** v1.1 챌린지 참가 */
export declare function givenParticipation(
  member: TestMember,
  challengeId: number,
  seed?: { planId?: number | null; quit?: boolean },
): Promise<void>;
/** v1.1 받는 쪽 등록 (wiring.register_event_handlers) */
export declare function givenEventHandlersRegistered(): Promise<void>;
/** DB 줄 읽기 (확인용) */
export declare function readRows(table: TableName, where: Row): Promise<Row[]>;
/** 로컬 대체 클래스가 남긴 로그 (LocalCognitoGateway·LoggingFcmGateway, D-10) */
export declare function readLocalLog(gateway: 'cognito' | 'fcm'): Promise<string[]>;

// ---------------------------------------------------------------- 응답 모양 확인 (yaml 스키마)

/* eslint-disable @typescript-eslint/no-explicit-any */
type Body = any;

/** ErrorResponse {code, message, details, context} (모든 4xx·5xx) */
export function expectError(body: Body, code?: ErrorCode): void {
  expect(body).toHaveProperty('code');
  expect(body).toHaveProperty('message');
  expect(body).toHaveProperty('details');
  expect(body).toHaveProperty('context');
  expect(typeof body.code).toBe('string');
  expect(typeof body.message).toBe('string');
  expect(Array.isArray(body.details)).toBe(true);
  if (code !== undefined) {
    expect(body.code).toBe(code);
  }
}

/** 400 칸별 까닭 FieldError {field, reason} */
export function expectFieldErrors(body: Body): void {
  expect(body.details.length).toBeGreaterThan(0);
  for (const d of body.details) {
    expect(typeof d.field).toBe('string');
    expect(typeof d.reason).toBe('string');
  }
}

export function expectIdempotent(body: Body, alreadyApplied?: boolean): void {
  expect(body).toHaveProperty('alreadyApplied');
  expect(typeof body.alreadyApplied).toBe('boolean');
  if (alreadyApplied !== undefined) {
    expect(body.alreadyApplied).toBe(alreadyApplied);
  }
}

export function expectProgress(p: Body): void {
  expect(p).toHaveProperty('madeCount');
  expect(p).toHaveProperty('eatenCount');
  expect(p).toHaveProperty('remainingCount');
  expect(typeof p.madeCount).toBe('number');
  expect(typeof p.eatenCount).toBe('number');
  expect(typeof p.remainingCount).toBe('number');
  expect(p.eatenCount).toBeLessThanOrEqual(p.madeCount);
}

export function expectContainer(c: Body): void {
  expect(c).toHaveProperty('containerId');
  expect(c).toHaveProperty('mealDayOrder');
  expect(c).toHaveProperty('status');
  expect(typeof c.containerId).toBe('number');
  expect(typeof c.mealDayOrder).toBe('number');
  expect(['UNDECIDED', 'EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED']).toContain(c.status);
  if (c.menu != null) {
    expect(['RECIPE', 'MY_MENU']).toContain(c.menu.kind);
    expect(typeof c.menu.name).toBe('string');
  }
}

export function expectPlanEndSummary(s: Body): void {
  expect(s).toHaveProperty('endedDate');
  expect(s).toHaveProperty('madeCount');
  expect(s).toHaveProperty('blankCount');
  expect(typeof s.endedDate).toBe('string');
  expect(typeof s.madeCount).toBe('number');
  expect(typeof s.blankCount).toBe('number');
}

export function expectPlanSnapshot(p: Body): void {
  expect(p).toHaveProperty('planId');
  expect(p).toHaveProperty('status');
  expect(p).toHaveProperty('mealDates');
  expect(p).toHaveProperty('containers');
  expect(p).toHaveProperty('myMenus');
  expect(['BEFORE_RECORD', 'IN_PROGRESS', 'ENDED']).toContain(p.status);
  expect(Array.isArray(p.mealDates)).toBe(true);
  expect(Array.isArray(p.containers)).toBe(true);
  for (const c of p.containers) {
    expectContainer(c);
    expect(c).toHaveProperty('checkedDate');
  }
  for (const m of p.myMenus) {
    expect(typeof m.myMenuId).toBe('number');
    expect(typeof m.name).toBe('string');
  }
}

/** P01 TodayResponse */
export function expectTodayResponse(body: Body): void {
  expect(body).toHaveProperty('status');
  expect(body).toHaveProperty('appNotices');
  expect(body).toHaveProperty('returnContainers');
  expect(['NO_PLAN', 'BEFORE_RECORD', 'IN_PROGRESS', 'ENDED']).toContain(body.status);
  expect(Array.isArray(body.appNotices)).toBe(true);
  expect(Array.isArray(body.returnContainers)).toBe(true);
  for (const n of body.appNotices) {
    expect(['EVENING_REMINDER', 'NEXT_PLAN_DAY_BEFORE', 'REST_3DAYS']).toContain(n.kind);
    expect(typeof n.noticeDate).toBe('string');
  }
  if (body.notificationStatus != null) {
    expect(['NOT_ASKED', 'ACCEPTED', 'DECLINED']).toContain(body.notificationStatus);
  }
}

/** P03 PlanGuideResponse */
export function expectPlanGuideResponse(body: Body): void {
  expect(body).toHaveProperty('guideRuleNo');
  expect(body).toHaveProperty('ranges');
  expect(body).toHaveProperty('ruleVersion');
  expect([1, 2, 3, 5]).toContain(body.guideRuleNo);
  expect(typeof body.ruleVersion).toBe('string');
  expect(typeof body.ranges.mealDays.min).toBe('number');
  expect(typeof body.ranges.mealDays.max).toBe('number');
  expect(typeof body.ranges.containerCount.min).toBe('number');
  expect(typeof body.ranges.containerCount.max).toBe('number');
}

/** P06 StartPlanResponse */
export function expectStartPlanResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('planId');
  expect(body).toHaveProperty('memberCreated');
  expect(body).toHaveProperty('startDate');
  expect(typeof body.planId).toBe('number');
  expect(typeof body.memberCreated).toBe('boolean');
  expect(typeof body.startDate).toBe('string');
}

/** P09·P10 ContainersResponse */
export function expectContainersResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('containers');
  expect(body).toHaveProperty('progress');
  expect(Array.isArray(body.containers)).toBe(true);
  body.containers.forEach(expectContainer);
  expectProgress(body.progress);
  expect(body.progress.madeCount).toBe(body.containers.length);
}

/** P11 StatusChangeResponse */
export function expectStatusChangeResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('container');
  expect(body).toHaveProperty('progress');
  expect(body).toHaveProperty('lateCheck');
  expectContainer(body.container);
  expectProgress(body.progress);
  expect(typeof body.lateCheck).toBe('boolean');
}

/** P17 PlanReviewResponse */
export function expectPlanReviewResponse(body: Body): void {
  for (const k of ['planId', 'noContainerRecord', 'blankContainers', 'reasonTargets', 'presetReasons', 'askPortion']) {
    expect(body).toHaveProperty(k);
  }
  expect(typeof body.planId).toBe('number');
  expect(typeof body.noContainerRecord).toBe('boolean');
  expect(Array.isArray(body.blankContainers)).toBe(true);
  expect(Array.isArray(body.reasonTargets)).toBe(true);
  expect(Array.isArray(body.presetReasons)).toBe(true);
  expect(typeof body.askPortion).toBe('boolean');
}

/** P18 BlankFillResponse */
export function expectBlankFillResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('results');
  expect(body).toHaveProperty('remainingBlankCount');
  for (const r of body.results) {
    expect(typeof r.containerId).toBe('number');
    expect(['FILLED', 'SKIPPED_ALREADY_DECIDED']).toContain(r.result);
  }
  expect(typeof body.remainingBlankCount).toBe('number');
}

export function expectPersonalStandard(s: Body): void {
  expect(s).toHaveProperty('nextContainerCount');
  expect(s).toHaveProperty('changedReasons');
  expect(s).toHaveProperty('ruleNo');
  expect(s).toHaveProperty('basePlanId');
  expect(typeof s.nextContainerCount).toBe('number');
  expect(s.nextContainerCount).toBeGreaterThanOrEqual(1);
  expect(s.nextContainerCount).toBeLessThanOrEqual(28);
  expect(Array.isArray(s.changedReasons)).toBe(true);
  expect(typeof s.ruleNo).toBe('number');
  expect(typeof s.basePlanId).toBe('number');
}

/** P19 ReflectionResponse */
export function expectReflectionResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('standardChange');
  expect(body).toHaveProperty('personalStandard');
  expect(['SET', 'UPDATED']).toContain(body.standardChange);
  expectPersonalStandard(body.personalStandard);
}

export function expectResultNumbers(n: Body): void {
  for (const k of ['madeCount', 'eatenCount', 'notEatenCount', 'safeDiscardCount', 'blankCount']) {
    expect(n).toHaveProperty(k);
    expect(typeof n[k]).toBe('number');
  }
  if (n.completionRate != null) {
    expect(typeof n.completionRate).toBe('number');
  }
}

/** P20 PlanResultResponse */
export function expectPlanResultResponse(body: Body): void {
  for (const k of ['planId', 'noContainerRecord', 'mealDates', 'menus', 'numbers', 'cheerMessageType', 'lunchPriceWon', 'nextSchedule']) {
    expect(body).toHaveProperty(k);
  }
  expect(typeof body.planId).toBe('number');
  expect(typeof body.noContainerRecord).toBe('boolean');
  // D-41: 판 기간 = 먹을 날 1 ~ 14개 (오름차순), 이번 판 메뉴 = ContainerMenu 목록 (null 아님, 없으면 빈 목록)
  expect(Array.isArray(body.mealDates)).toBe(true);
  expect(body.mealDates.length).toBeGreaterThanOrEqual(1);
  expect(body.mealDates.length).toBeLessThanOrEqual(14);
  expect([...body.mealDates].sort()).toEqual(body.mealDates);
  expect(Array.isArray(body.menus)).toBe(true);
  for (const menu of body.menus) {
    expect(['RECIPE', 'MY_MENU']).toContain(menu.kind);
    expect(typeof menu.name).toBe('string');
  }
  expectResultNumbers(body.numbers);
  expect(typeof body.cheerMessageType).toBe('string');
  expect(typeof body.lunchPriceWon).toBe('number');
  expect(typeof body.nextSchedule.defaultDays).toBe('number');
  /** D-45: 오늘 이후 예정일이 되는 가장 작은 일수 (화면 18 최소·처음 값) */
  expect(typeof body.nextSchedule.minDays).toBe('number');
}

/** P21 ResultCorrectionResponse */
export function expectResultCorrectionResponse(body: Body): void {
  expectIdempotent(body);
  expect(body).toHaveProperty('numbers');
  expect(body).toHaveProperty('personalStandard');
  expectResultNumbers(body.numbers);
}

/** P22 NextScheduleResponse */
export function expectNextScheduleResponse(body: Body): void {
  for (const k of ['scheduledDate', 'firstDays', 'currentDays', 'postponeCount', 'askNotificationConsent']) {
    expect(body).toHaveProperty(k);
  }
  expect(typeof body.scheduledDate).toBe('string');
  expect(typeof body.firstDays).toBe('number');
  expect(typeof body.currentDays).toBe('number');
  expect(typeof body.postponeCount).toBe('number');
  expect(typeof body.askNotificationConsent).toBe('boolean');
}

/** P23 PostponeResponse */
export function expectPostponeResponse(body: Body): void {
  expectIdempotent(body);
  for (const k of ['scheduledDate', 'firstDays', 'postponeCount', 'remindersRescheduled', 'message']) {
    expect(body).toHaveProperty(k);
  }
  expect(typeof body.scheduledDate).toBe('string');
  expect(typeof body.firstDays).toBe('number');
  expect(typeof body.postponeCount).toBe('number');
  expect(typeof body.remindersRescheduled).toBe('boolean');
  expect(typeof body.message).toBe('string');
}

export function expectMyPlanNumbers(n: Body): void {
  expect(typeof n.madeCount).toBe('number');
  expect(typeof n.eatenCount).toBe('number');
}

export function expectClassProgress(c: Body): void {
  expect(typeof c.participantCount).toBe('number');
  expect(typeof c.checkedTodayCount).toBe('number');
}

/** 날짜 문자열 YYYY-MM-DD */
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
