/**
 * 행위 계약: E09 다음 판 이어 하기
 *
 * - 원본: docs/design/sequence/outer/09-다음판이어하기.puml (UFR-PREP-400 ~ 450)
 * - API: P22 PUT .../next-schedule, P15 PUT /api/prep/members/me/notification-consent, P01 GET /api/prep/today,
 *        P03 GET /api/prep/plan-guide, P06 POST /api/prep/plans, P27 PATCH .../next-schedule [v1.1]
 * - 출시: 400·410·420·425·430 = v1.0, 440·450 = v1.1
 * - 분기 22개(alt 8 + else 10 + opt 4) = it() 22개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - 알림 규칙(하루 1회, 예정일 > 3일 쉼 > 저녁, 기록 먼저)은 prep-service 한 곳에 두고 prep-worker가 함께 씀 (P4)
 * - 이 흐름의 쓰기(예정일·알림 동의·미루기·판 시작)는 보낼 목록에 넣지 않고 응답을 기다림
 * - "새 판 짜기"는 예정일·알림을 정하지 않고 오늘 시작하므로 이어 하기 "예". 02에서 뒤로 나오면 10 상태 C,
 *   예정일은 기본 7일로 셈 (uiux 18)
 * - 예정일을 끝내 못 보내도 prep-service는 판 끝 날 + 기본 7일로 셈 (uiux 18)
 * - 알림 서비스(FCM)가 멈춰도 예정일 정하기·판 시작·끼니 체크는 그대로 됨 (NFR-PREP-010).
 *   알림 보내기는 체크·판 저장 경로 밖에서 prep-worker만 함 (P1)
 * - 사전 조건: FIXTURE_SUB_WITH_ENDED_PLAN·FIXTURE_ENDED_PLAN_ID = 끝난 판의 주인과 판, 진행 중 판 없음
 */
import {
  api,
  bearer,
  CONSENT_FIELDS,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  fixture,
  fixtureInt,
  getToday,
  newIdempotencyKey,
  PLAN_GUIDE_FIELDS,
  postStartPlan,
  screenOnly,
  signUpAndStartPlan,
  START_PLAN_FIELDS,
  startPlanBody,
  TODAY_FIELDS,
  uniqueSub,
  workerOnly,
} from './_helpers';

const SUB = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');
const ENDED_PLAN_ID = fixtureInt('ENDED_PLAN_ID', 1);
/** 사전 조건: 알림 동의를 아직 답하지 않은 사용자와 그 끝난 판 */
const SUB_NOT_ASKED = fixture('SUB_CONSENT_NOT_ASKED', 'contract-consent-not-asked');
const NOT_ASKED_PLAN_ID = fixtureInt('CONSENT_NOT_ASKED_PLAN_ID', 5);
/** 사전 조건: 못 닿은 알림이 있고 진행 중 판이 없는 사용자 */
const SUB_WITH_APP_NOTICE = fixture('SUB_WITH_NEXT_PLAN_NOTICE', 'contract-next-plan-notice');

const putNextSchedule = (sub: string, planId: number, days: number) =>
  api().put(`/api/prep/plans/${planId}/next-schedule`).set('Authorization', bearer(sub)).send({ days });
const patchNextSchedule = (sub: string, planId: number, postponeDays: number, key = newIdempotencyKey()) =>
  api()
    .patch(`/api/prep/plans/${planId}/next-schedule`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send({ postponeDays });
const putConsent = (sub: string, accepted: boolean, deviceToken: string | null = null) =>
  api()
    .put('/api/prep/members/me/notification-consent')
    .set('Authorization', bearer(sub))
    .send({ accepted, deviceToken });

const NEXT_SCHEDULE_FIELDS = {
  scheduledDate: 'string',
  firstDays: 'number',
  currentDays: 'number',
  postponeCount: 'number',
  askNotificationConsent: 'boolean',
} as const;

describe('09. 다음 판 이어 하기 - 외부 시퀀스 (E09, UFR-PREP-400 ~ 450)', () => {
  describe('1. 다음 판까지 일수 정하기 (17 → 18 아래 창)', () => {
    describe('"그날 시작할게요" (일수 1 ~ 60) 또는 정하지 않고 닫음 (7일)', () => {
      /** 화면에서 범위 먼저 확인(1 ~ 60) → PUT next-schedule {일수} (값 덮어쓰기라 멱등 키 없음) [UFR-PREP-400] */
      it('"그날 시작할게요"(일수 1 ~ 60) 또는 정하지 않고 닫음(7일) 시 PUT next-schedule {일수}를 보냄', async () => {
        const res = await putNextSchedule(SUB, ENDED_PLAN_ID, 7);

        expect([200, 400]).toContain(res.status);
      });

      /** 받아 둔 토큰 서명 키가 없으면 진입점이 Cognito에서 받음 (캐시 우선). 응답은 같음 */
      it('받아 둔 토큰 서명 키가 없음 옵션 활성화 시 진입점이 키를 받은 뒤 예정일 정하기를 전달', async () => {
        const res = await putNextSchedule(SUB, ENDED_PLAN_ID, 7).expect(200);

        expectFields(res.body, NEXT_SCHEDULE_FIELDS);
      });

      /** 설정 값 메모리가 5분 지나면 Parameter Store에서 기본 일수·일수 범위 다시 읽기 (기본 7일, 1 ~ 60) */
      it('설정 값 메모리가 5분 지남 옵션 활성화 시 기본 일수·범위를 다시 읽고 예정일을 정함', async () => {
        const res = await putNextSchedule(SUB, ENDED_PLAN_ID, 60).expect(200);

        expect(res.body.currentDays).toBe(60);
      });

      /**
       * 처음 정한 일수 고정·예정일 저장, 알림 동의가 있으면 예정일 하루 전 알림 예약 (한 트랜잭션), 같은 값이면 그대로
       * [UFR-PREP-425, 410]
       */
      it('일수가 1 ~ 60 시 200 {예정일, 처음 정한 일수, 알림 동의 물을지} 반환', async () => {
        const res = await putNextSchedule(SUB, ENDED_PLAN_ID, 7).expect(200);

        expectFields(res.body, NEXT_SCHEDULE_FIELDS);
        expect(res.body.currentDays).toBe(7);
      });

      /** 화면: "60일까지 정할 수 있어요" */
      it('범위 밖(0, -3, 61) 시 400 OUT_OF_RANGE 반환', async () => {
        for (const days of [0, -3, 61]) {
          const res = await putNextSchedule(SUB, ENDED_PLAN_ID, days).expect(400);
          expectErrorShape(res.body, ['OUT_OF_RANGE', 'VALIDATION_ERROR']);
        }
      });
    });

    /** 화면: 02 먹을 날 고르기로 이동 → 5. 다음 판 시작 (서버 호출 없음) [UFR-PREP-430] */
    it('"새 판 짜기"(지금 바로) 시 예정일을 보내지 않고 02 먹을 날 고르기로 이동', screenOnly);
  });

  describe('2. 알림 동의 (19, 아직 안 물은 사람에게 한 번만)', () => {
    /** 화면: 19 "예정일 하루 전에 알려 드릴까요?" (1장 응답 askNotificationConsent=true일 때만) [UFR-PREP-410] */
    it('응답의 "알림 동의 물을지" = 예 옵션 활성화 시 예정일 응답 askNotificationConsent=true', async () => {
      const res = await putNextSchedule(SUB_NOT_ASKED, NOT_ASKED_PLAN_ID, 7).expect(200);

      expect(res.body.askNotificationConsent).toBe(true);
    });

    /**
     * 휴대폰 알림 허락 창 → 허락 → FCM 기기 토큰 → PUT consent {받음, 기기 토큰} (02 6장과 같은 호출)
     * 동의 여부·동의한 때·기기 토큰 저장 + 예정일 하루 전 알림 예약 (한 트랜잭션) [UFR-PREP-410, 425]
     */
    it('"받을래요" 시 PUT notification-consent {받음, 기기 토큰}에 200 알림 동의 기록됨·알림 예약됨 반환', async () => {
      const res = await putConsent(SUB_NOT_ASKED, true, 'fcm-test-token').expect(200);

      expectFields(res.body, CONSENT_FIELDS);
      expect(res.body.consentStatus).toBe('ACCEPTED');
      expect(res.body.remindersScheduled).toBe(true);
    });

    /** 안 받음·답한 때 저장 (예약 0건). 화면: 10 상태 C (판 없음 · 예정일 보임, 다시 묻지 않음) */
    it('"안 받을래요" 또는 기기 허락 거절 시 PUT notification-consent {안 받음}에 200 예약 안 함 반환', async () => {
      const sub = uniqueSub('e09-decline');
      await signUpAndStartPlan(sub);

      const res = await putConsent(sub, false).expect(200);
      expect(res.body.consentStatus).toBe('DECLINED');
      expect(res.body.remindersScheduled).toBe(false);
    });
  });

  describe('3. 정해진 때 알림 보내기 (매일 08:00 KST)', () => {
    /**
     * 설정 값 메모리가 5분 지나면 쉼 일수 3일·FCM 서비스 계정 키 읽기 (캐시 우선)
     * 오늘 보낼 알림 고르기 (밀린 날 몰아 처리해도 추가 알림 0건): 예정일 하루 전 / 예정일 + 3일 지나도 새 판 없음(한 쉼에 1번)
     * 동의함·알림 켬·탈퇴 아님, 하루 1회, 겹치면 예정일 > 3일 쉼. "보냈다" 기록 먼저(사람·날짜·종류 고유 키)
     */
    it('설정 값 메모리가 5분 지남 옵션 활성화 시 prep-worker가 쉼 일수·FCM 키를 다시 읽음', workerOnly);

    /** 발송됨 기록 → 푸시: 예정일 "내일 새 판을 시작해 볼까요?" / 3일 쉼 "쉬어도 기록은 그대로예요. 1통만 기록해 볼까요?" */
    it('보냄 성공 시 prep-worker가 발송됨을 기록하고 FCM이 푸시를 전달', workerOnly);

    /** 3번까지 다시 보냄 → 그래도 실패면 실패 기록, 다음 접속 때 앱 안내로 표시 */
    it('분명한 실패 시 prep-worker가 3번까지 다시 보내고 실패를 앱 안내로 남김', workerOnly);

    /** 다시 보내지 않음, 다음 접속 때 앱 안내로 표시 (같은 알림 두 번 0건) */
    it('응답 없음(끊김) 시 prep-worker가 다시 보내지 않고 앱 안내로 남김', workerOnly);
  });

  describe('4. 알림 누름 · 다음 접속 때 앱 안내', () => {
    /** 화면: 10 상태 C → "새 판 시작"으로 5. 다음 판 시작 [UFR-PREP-425] */
    it('예정일 알림을 누름 시 상태 C 오늘 화면에서 새 판 시작으로 이어 감', screenOnly);

    /** 화면: 1통 지름길 (UFR-PREP-120, 02 흐름) [UFR-PREP-450] */
    it('[v1.1] 3일 쉼 알림을 누름 시 1통 지름길로 이어 감', screenOnly);

    /** 기기 사정·보내기 실패. 화면: 10 상태 C 안에 같은 안내 [UFR-PREP-420] */
    it('알림이 닿지 않음 시 다음 오늘 화면 조회가 200 {판 없음, 다음 판 예정일, 앱 안내} 반환', async () => {
      const res = await getToday(SUB_WITH_APP_NOTICE).expect(200);

      expectFields(res.body, TODAY_FIELDS);
      expect(res.body.status).toBe('NO_PLAN');
      expect(typeof res.body.nextPlanDate).toBe('string');
      expect(res.body.appNotices.length).toBeGreaterThan(0);
    });
  });

  describe('5. 다음 판 시작', () => {
    /**
     * 판 짜기 안내 조회(02 2장과 같은 호출) → 나만의 기준 4통 미리 채움 → 판 시작(02 5장과 같은 본문, 지난 판은 prep-service가 찾음)
     * 한 트랜잭션: 새 판 + 본인 마지막 끝난 판으로 이어 하기 여부(처음 정한 일수 기준, 예정일 없으면 판 끝 날 + 기본 7일)
     * + 지난 판의 예정일·3일 쉼 알림 예약 취소. 화면: 08 만든 통 기록 (04 흐름) [UFR-PREP-430]
     */
    it('진행 중인 판이 없음 시 201 다음 판 시작됨 {새 판 번호, 지난 판 번호, 시작 날} 반환', async () => {
      const guide = await api().get('/api/prep/plan-guide').set('Authorization', bearer(SUB)).expect(200);
      expectFields(guide.body, PLAN_GUIDE_FIELDS);

      const res = await postStartPlan(SUB, startPlanBody(7, guide.body.baseContainerCount ?? 7)).expect(201);
      expectFields(res.body, START_PLAN_FIELDS);
      expect(res.body.previousPlanId).toBe(ENDED_PLAN_ID);
    });

    /** 화면: 진행 중인 판으로 안내 (10 오늘) */
    it('이전 판이 아직 진행 중 시 409 PLAN_IN_PROGRESS_EXISTS 반환', async () => {
      const sub = uniqueSub('e09-inprogress');
      await signUpAndStartPlan(sub);

      const res = await postStartPlan(sub, startPlanBody(7, 4)).expect(409);
      expectErrorShape(res.body, 'PLAN_IN_PROGRESS_EXISTS');
    });
  });

  describe('[v1.1] 6. 예정일 미루기 (v1.1, 10 상태 C)', () => {
    /**
     * 미룬 횟수가 늘어 멱등 키 필요. 새 일수·미룬 횟수 저장(처음 정한 일수는 그대로),
     * 예약된 알림 취소 후 새 예정일로 다시 예약 (동의 있을 때, 한 트랜잭션)
     * 화면: 새 예정일 + "쉬어도 기록은 그대로 남아요" [UFR-PREP-440]
     */
    it('새 일수가 1 ~ 60 시 PATCH next-schedule에 200 예정일 미뤄짐, 알림 다시 예약됨 반환', async () => {
      const res = await patchNextSchedule(SUB, ENDED_PLAN_ID, 3).expect(200);

      expectFields(res.body, {
        alreadyApplied: 'boolean',
        scheduledDate: 'string',
        firstDays: 'number',
        postponeCount: 'number',
        remindersRescheduled: 'boolean',
        message: 'string',
      });
    });

    /** 화면: "60일까지 정할 수 있어요" */
    it('범위 밖 시 400 범위 밖 반환', async () => {
      const res = await patchNextSchedule(SUB, ENDED_PLAN_ID, 61).expect(400);

      expectErrorShape(res.body, ['OUT_OF_RANGE', 'VALIDATION_ERROR']);
    });
  });

  describe('7. 끊김·실패 (1·2·6 공통)', () => {
    /**
     * 화면: "저장하지 못했어요. 다시 눌러 주세요" (보낼 목록에 넣지 않음, 화면은 전 값) → 다시 누름 →
     * 같은 요청 다시 보냄 (PUT은 같은 값, 미루기는 같은 멱등 키). 사전 조건(첫 요청): prep-service 멈춤
     */
    it('연결 끊김 또는 5xx 시 실패 응답 뒤 같은 요청을 다시 보내면 같은 결과', async () => {
      const failed = await putNextSchedule(SUB, ENDED_PLAN_ID, 7);
      expectServerFailure(failed);

      const first = await putNextSchedule(SUB, ENDED_PLAN_ID, 7).expect(200);
      const again = await putNextSchedule(SUB, ENDED_PLAN_ID, 7).expect(200);
      expect(again.body.scheduledDate).toBe(first.body.scheduledDate);
    });

    /** 화면: Cognito에서 토큰 새로 받기(T16) → 같은 요청 다시 보냄 (멱등 키가 있으면 같은 키) */
    it('401 토큰 만료 시 진입점이 401을 돌려주고 화면은 토큰을 새로 받아 같은 요청을 다시 보냄', async () => {
      const res = await api()
        .put(`/api/prep/plans/${ENDED_PLAN_ID}/next-schedule`)
        .set('Authorization', 'Bearer expired-token')
        .send({ days: 7 });

      expectGatewayUnauthorized(res);
    });
  });
});
