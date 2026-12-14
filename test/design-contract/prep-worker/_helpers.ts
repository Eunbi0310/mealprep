/**
 * prep-worker 행위 계약 도우미 (실행하지 않는 참고 자료, `npx tsc --noEmit` 타입 검사만 함)
 *
 * - prep-worker는 HTTP API가 없음. 명령 `uv run --package mealprep-prep python -m mealprep.prep.worker morning`
 *   (D-34: v1.0은 morning만, evening은 v1.1)을 실행한 뒤 DB 줄·로컬 대체 로그·P01 응답으로 결과를 확인함
 * - `declare`로 둔 함수는 몸통이 없음. 데브-백이 pytest 쪽에서 같은 뜻의 준비 함수
 *   (JobRunner 직접 호출, FixedClock, LoggingFcmGateway·LocalCognitoGateway 결과 바꾸기)로 옮겨 씀
 * - prep-service 도우미(givenMember·givenPlan·readRows·getAs 등)를 그대로 다시 내보냄
 */
export * from '../prep-service/_helpers';

import type { TestMember } from '../prep-service/_helpers';

/** 작업 명령 (D-34). evening은 v1.1 */
export type WorkerCommand = 'morning' | 'evening';

/** job_records.job_name */
export type JobName = 'MORNING' | 'EVENING';

/** 아침 작업 단계 (순서 고정: 판 끝 → 기간 끝 → 알림 → 탈퇴 뒷정리 → 멱등 키 정리) */
export type MorningStep =
  | 'END_DUE_PLANS'
  | 'END_CHALLENGE_PERIOD'
  | 'SEND_NOTIFICATIONS'
  | 'RETRY_WITHDRAWAL_CLEANUP'
  | 'PURGE_IDEMPOTENCY';

/**
 * 구조화 로그 한 줄 (sub 원문 없음, HL 6.5 6번)
 * event 값과 WorkerRun.metrics 이름은 시퀀스 문구("겹친 실행 건너뜀" 등)를 snake_case로 옮긴 제안 이름 (가정, 구현 때 정함)
 */
export interface StructuredLog {
  level: 'INFO' | 'WARNING' | 'ERROR';
  event: string;
  [key: string]: unknown;
}

/** 단계별 결과 건수 (시퀀스의 "결과 {…}") */
export interface StepCounts {
  [key: string]: number;
}

export interface WorkerRun {
  exitCode: number;
  logs: StructuredLog[];
  /** 단계 이름 → 건수 (예: END_DUE_PLANS → {ended, alreadyExists, inProgress, failed}) */
  steps: Partial<Record<MorningStep | 'SEND_EVENING', StepCounts>>;
  /** 내보낸 지표 (로컬은 로그로 대신, 예: "아침 작업 마지막 성공 시각") */
  metrics: string[];
}

/** 작업 실행: `python -m mealprep.prep.worker {command}` */
export declare function runWorker(command: WorkerCommand): Promise<WorkerRun>;

/** 같은 작업을 거의 동시에 두 번 시작 (스케줄러 두 번 시작 흉내) */
export declare function runWorkerTwiceConcurrently(command: WorkerCommand): Promise<[WorkerRun, WorkerRun]>;

/** 다른 실행이 작업 잠금을 잡고 있음 */
export declare function givenJobLockHeld(job: JobName): Promise<void>;

/** job_records.last_success_date (하루 못 돌았으면 이틀 몫 처리 시험) */
export declare function givenLastSuccessDate(job: JobName, kstDate: string): Promise<void>;

/** 이번 실행에서 이 단계가 실패하게 함 */
export declare function givenStepFailure(step: MorningStep): Promise<void>;

/** 이 판을 저장할 때 저장소 오류 (판마다 트랜잭션 시험) */
export declare function givenPlanStoreFailure(planId: number): Promise<void>;

/** 이 참여의 기간 끝 기록을 넣을 때 저장소 오류 */
export declare function givenPeriodEndStoreFailure(participationMemberId: number): Promise<void>;

/** 로컬 FCM 대체(LoggingFcmGateway, D-10)가 돌려줄 결과. 우리 말 4가지 + 재시도 뒤 성공 */
export type FcmOutcome = 'SENT' | 'TRANSIENT_THEN_SENT' | 'GAVE_UP' | 'UNREGISTERED' | 'NO_RESPONSE';
export declare function givenFcmOutcome(outcome: FcmOutcome): Promise<void>;

/** 알림 예약 한 줄 (reminder_reservations) */
export declare function givenReservation(
  member: TestMember,
  seed: { planId: number; kind: 'NEXT_PLAN_DAY_BEFORE' | 'REST_3DAYS'; sendDate: string; status?: 'RESERVED' | 'CANCELLED' | 'SENT' },
): Promise<{ reservationId: number }>;

/** 알림 기록 한 줄 (notification_records) */
export declare function givenNotificationRecord(
  member: TestMember,
  seed: {
    noticeDate: string;
    kind: 'NEXT_PLAN_DAY_BEFORE' | 'REST_3DAYS' | 'EVENING_REMINDER';
    status: 'SENDING' | 'SENT' | 'FAILED' | 'UNDELIVERABLE' | 'NO_RESPONSE' | 'APP_NOTICE';
    reservationId?: number;
  },
): Promise<{ recordId: number }>;

/** 탈퇴 뒷정리 대기 한 줄 (pending_cleanups) */
export declare function givenPendingCleanup(
  sub: string,
  seed?: { createdAt?: string; attemptCount?: number },
): Promise<{ cleanupId: number }>;

/** 멱등 키 한 줄 (idempotency_records, 만든 시각 지정) */
export declare function givenIdempotencyRecord(sub: string, createdAt: string): Promise<void>;

/** v1.1 이 판에 저녁 알림 켬 */
export declare function givenEveningReminder(planId: number, time: string): Promise<void>;
