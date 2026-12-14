/**
 * 행위 계약: E02 판 시작하기 (지난 판 목록 · 먹을 날 달력 · 통 수 안내 · 판 시작 · 저녁 알림)
 *
 * - 원본: docs/design/sequence/outer/02-판시작하기.puml (UFR-PREP-050 ~ 120, 075 포함)
 * - API: P02 GET /api/prep/plans?status=ended [v1.1], P03 GET /api/prep/plan-guide, P04 GET /api/prep/calendar,
 *        P05 GET /api/prep/calendar/{date}, P06 POST /api/prep/plans, P14 PUT .../evening-reminder [v1.1],
 *        P15 PUT /api/prep/members/me/notification-consent
 * - 분기 32개(alt 12 + else 13 + opt 7) = it() 32개. 실행하지 않는 참고 자료 (타입 검사만)
 * - 가입한 사람 기준. 가입 전 둘러보기와 첫 판 저장은 01-처음시작하기
 *
 * 설계 규칙 (note)
 * - 모든 /api/prep/* 요청: 진입점이 받아 둔 서명 키로 토큰을 검증하고 사용자 번호만 넘김 (T4)
 * - 401이면 화면이 Cognito에서 토큰을 새로 받아(T16) 한 번 다시 보냄
 * - prep-service는 모든 조회·변경에 사용자 번호 조건을 붙임 (본인 판만, NFR-S11)
 * - 4장 통 수 안내는 화면 계산, 서버를 다시 부르지 않음
 * - 7장: 진행 중인 판이 있으면 지름길 버튼을 보이지 않음. 3일 쉼 알림(UFR-PREP-450)을 누르면 이 지름길로 옴
 * - D-04: v1.0에서 v1.1 요청 칸(oneContainerShortcut 등)에 기본값 아닌 값은 400 VALIDATION_ERROR
 */
import {
  api,
  bearer,
  CONSENT_FIELDS,
  expectErrorShape,
  expectFields,
  expectServerFailure,
  fixture,
  kstDate,
  newIdempotencyKey,
  PLAN_GUIDE_FIELDS,
  postStartPlan,
  preparePlanWithContainers,
  screenOnly,
  signUpAndStartPlan,
  START_PLAN_FIELDS,
  startPlanBody,
  uniqueSub,
} from './_helpers';

const getPlanGuide = (sub: string) => api().get('/api/prep/plan-guide').set('Authorization', bearer(sub));
const getCalendar = (sub: string, from: string, to: string) =>
  api().get('/api/prep/calendar').query({ from, to }).set('Authorization', bearer(sub));
const putEveningReminder = (sub: string, planId: number, enabled: boolean, time: string | null = null) =>
  api()
    .put(`/api/prep/plans/${planId}/evening-reminder`)
    .set('Authorization', bearer(sub))
    .send({ enabled, time });

/** 사전 조건: 끝난 판이 1개 이상 있고 진행 중 판이 없는 사용자 (판 끝 판정은 E07) */
const SUB_WITH_ENDED_PLAN = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');

describe('E02 판 시작하기 - 외부 시퀀스 다이어그램 (지난 판 목록 · 먹을 날 달력 · 통 수 안내 · 판 시작 · 저녁 알림)', () => {
  describe('[v1.1] 1. 지난 판 목록 보기 (v1.1) [UFR-PREP-050]', () => {
    /** 화면: 판마다 "5통 중 4통 먹음" (먹은 통 수를 크게) */
    it('지난 판 있음 시 200 OK 끝난 판 목록(시작 날·메뉴·만든 통 수·먹은 통 수, 최근 판 먼저) 반환', async () => {
      const res = await api()
        .get('/api/prep/plans')
        .query({ status: 'ended' })
        .set('Authorization', bearer(SUB_WITH_ENDED_PLAN))
        .expect(200);

      expectFields(res.body, { plans: 'array' });
      expect(res.body.plans.length).toBeGreaterThan(0);
      for (const p of res.body.plans) {
        expectFields(p, { planId: 'number', startDate: 'string', menuNames: 'array', madeCount: 'number', eatenCount: 'number' });
      }
    });

    /** 화면: "첫 판을 시작해 볼까요?" */
    it('빈 목록(첫 판) 시 200 OK 빈 판 목록 반환', async () => {
      const sub = uniqueSub('e02-first');
      await signUpAndStartPlan(sub);

      const res = await api().get('/api/prep/plans').query({ status: 'ended' }).set('Authorization', bearer(sub)).expect(200);
      expect(res.body.plans).toEqual([]);
    });

    /** 화면: "잠시 뒤 다시 볼 수 있어요" (새 판 시작은 막지 않음). 사전 조건: prep-service 멈춤 */
    it('목록 불러오기 실패·끊김 시 서버 실패 응답이고 화면은 새 판 시작을 막지 않음', async () => {
      const res = await api().get('/api/prep/plans').query({ status: 'ended' }).set('Authorization', bearer(SUB_WITH_ENDED_PLAN));

      expectServerFailure(res);
    });
  });

  describe('2. 판 짜기 준비: 통 수 안내 바탕 받기 [UFR-PREP-070] [UFR-PREP-075]', () => {
    /** 설정 값 메모리 사본이 5분 지나면 Parameter Store에서 규칙 숫자(먹을 날 1 ~ 14, 통 수 1 ~ 28, 나눔 안내 일수)를 다시 읽음 (T7) */
    it('설정 값 메모리 사본이 5분 지남 옵션 활성화 시 규칙 숫자를 다시 읽고 200 안내 바탕 반환', async () => {
      const res = await getPlanGuide(SUB_WITH_ENDED_PLAN).expect(200);

      expectFields(res.body, PLAN_GUIDE_FIELDS);
      expect([1, 2, 3, 5]).toContain(res.body.guideRuleNo);
      expectFields(res.body.ranges, { mealDays: 'object', containerCount: 'object' });
    });

    /** 화면: 규칙 4 "불러오기 실패"로 정하고 고른 날 수로 안내하기로 함. 사전 조건: prep-service 멈춤 */
    it('안내 바탕 불러오기 실패·끊김 시 서버 실패 응답이고 화면은 규칙 4로 고른 날 수만큼 안내', async () => {
      const res = await getPlanGuide(SUB_WITH_ENDED_PLAN);

      expectServerFailure(res);
    });
  });

  describe('3. 먹을 날 달력 [UFR-PREP-060]', () => {
    /** 화면: 지난 날 점 없이 오늘이 든 주부터 보임 (먹을 날 고르기는 계속). 사전 조건: prep-service 멈춤 */
    it('달력 응답 실패·끊김 시 서버 실패 응답이고 화면은 오늘이 든 주부터 먹을 날 고르기를 계속', async () => {
      const res = await getCalendar(SUB_WITH_ENDED_PLAN, kstDate(-28), kstDate(28));

      expectServerFailure(res);
    });

    /** 화면: "먹을 날을 하루 이상 골라 주세요" (다음으로 못 감, 서버 호출 없음) */
    it('0일이 됨 시 다음으로 못 가고 하루 이상 고르기 안내', screenOnly);

    /** 화면: "먹을 날은 최대 14일이에요" (서버 호출 없음) */
    it('15일째를 누름 시 최대 14일 안내만 표시', screenOnly);

    /** 점 있는 날 누르기(보기만) → "12월 10일 기록" 아래 창 */
    it('기록 있는 지난 날 누르기 옵션 활성화 시 200 OK 그날 체크한 통(통 번호·메뉴·상태) 반환', async () => {
      const calendar = await getCalendar(SUB_WITH_ENDED_PLAN, kstDate(-28), kstDate(28)).expect(200);
      expectFields(calendar.body, { firstPlanStartDate: 'string?', recordedDates: 'array' });

      const day = fixture('RECORDED_DATE', calendar.body.recordedDates[0] ?? kstDate(-3));
      const res = await api().get(`/api/prep/calendar/${day}`).set('Authorization', bearer(SUB_WITH_ENDED_PLAN)).expect(200);

      expectFields(res.body, { date: 'string', containers: 'array' });
      for (const c of res.body.containers) {
        expectFields(c, { planId: 'number', containerId: 'number', menuName: 'string?', status: 'string' });
      }
    });
  });

  describe('4. 통 수 안내 (화면 계산, 서버 다시 부르지 않음)', () => {
    describe('규칙 1 첫 판 또는 규칙 4 불러오기 실패', () => {
      /** 화면: "첫 판이라 고른 날 수만큼 안내해요." 안내 통 수 = 고른 날 수. 안내 바탕은 규칙 1 [UFR-PREP-070] */
      it('규칙 1 첫 판 또는 규칙 4 불러오기 실패 시 안내 바탕 규칙 1이고 안내 통 수 = 고른 날 수', async () => {
        const sub = uniqueSub('e02-rule1');
        await signUpAndStartPlan(sub);

        const res = await getPlanGuide(sub).expect(200);
        expect(res.body.guideRuleNo).toBe(1);
      });

      /** 화면: 안내 통 수가 새 날 수로 바뀜 (서버 호출 없음) */
      it('먹을 날을 바꾸고 돌아옴 옵션 활성화 시 안내 통 수가 새 날 수로 바뀜', screenOnly);
    });

    /** 화면: "지난번 4통 먹었어요. 이번엔 4통 어때요?" (규칙 3이면 +1통) [UFR-PREP-075] */
    it('규칙 2·3·5 나만의 기준 시 안내 바탕의 기준 통 수로 안내', async () => {
      const res = await getPlanGuide(SUB_WITH_ENDED_PLAN).expect(200);

      expect([2, 3, 5]).toContain(res.body.guideRuleNo);
      expect(typeof res.body.baseContainerCount).toBe('number');
    });

    /** 화면: "이번엔 메뉴를 두 가지로 나눠 볼까요?" (권함만). 지난 판에 "질림" [UFR-PREP-080] */
    it('[v1.1] 메뉴 짝 안내 여부 = 예 옵션 활성화 시 메뉴를 두 가지로 나눠 보기를 권함', async () => {
      const res = await getPlanGuide(SUB_WITH_ENDED_PLAN).expect(200);

      expect(res.body.suggestMenuPairing).toBe(true);
    });

    /** 화면: "먼저 먹을 통과 얼려 둘 통을 나눠 담아 보세요" (일수를 안전 기준처럼 쓰지 않음) [UFR-PREP-090] */
    it('[v1.2] 먹을 날 수 ≥ 나눔 안내 일수 옵션 활성화 시 나눠 담기를 권함', async () => {
      const res = await getPlanGuide(SUB_WITH_ENDED_PLAN).expect(200);

      expect(typeof res.body.splitGuideDays).toBe('number');
    });
  });

  describe('5. 통 수 확정·판 시작 [UFR-PREP-100]', () => {
    /** 화면: "1통부터 28통까지 넣을 수 있어요" (보내지 않음) */
    it('범위 밖(0, 2.5, 29) 시 보내지 않고 범위 안내', screenOnly);

    /** 화면: "진행 중인 판이 있어요" + "오늘로 가기". 근거는 안내 바탕의 진행 중 판 번호 */
    it('진행 중인 판이 이미 있음 시 안내 바탕에 진행 중 판 번호가 있어 판 시작을 보내지 않음', async () => {
      const sub = uniqueSub('e02-inprogress');
      const planId = await signUpAndStartPlan(sub);

      const res = await getPlanGuide(sub).expect(200);
      expect(res.body.inProgressPlanId).toBe(planId);
    });

    /** 화면: 가입 안내 아래 창 → 01-처음시작하기 2장 흐름 (서버 호출 없음) */
    it('가입 전 시 가입 안내 아래 창으로 01 흐름을 이어 감', screenOnly);

    describe('범위 안, 가입한 사람', () => {
      /** 한 트랜잭션: 판 만들기(확정·안내 통 수, 규칙 번호, 그대로/고침, 출시 번호·규칙 버전, 이어 하기 판정), 멱등 키 고유 */
      it('범위 안, 가입한 사람 시 POST /api/prep/plans 를 멱등 키와 함께 보냄', async () => {
        const res = await postStartPlan(SUB_WITH_ENDED_PLAN, startPlanBody(7, 5));

        expect([200, 201, 409]).toContain(res.status);
      });

      /** 화면: 오늘 판 사본 저장 → "판을 시작했어요" → 만든 통 기록 (조건부 통과 때 레시피 고르기, E03) */
      it('판 시작됨 시 201 Created {판 번호} 반환', async () => {
        const sub = uniqueSub('e02-start');
        const res = await postStartPlan(sub, startPlanBody(7, 5, true)).expect(201);

        expectFields(res.body, START_PLAN_FIELDS);
        expect(res.body.alreadyApplied).toBe(false);
      });

      it('같은 멱등 키로 다시 옴 시 200 OK {이미 만든 판 번호} 반환', async () => {
        const sub = uniqueSub('e02-idem');
        const key = newIdempotencyKey();
        const body = startPlanBody(7, 5, true);
        const first = await postStartPlan(sub, body, key).expect(201);

        const again = await postStartPlan(sub, body, key).expect(200);
        expect(again.body.alreadyApplied).toBe(true);
        expect(again.body.planId).toBe(first.body.planId);
      });

      /** 다른 기기에서 먼저 시작. 화면: "진행 중인 판이 있어요" + "오늘로 가기" */
      it('진행 중인 판 있음(다른 기기에서 먼저 시작) 시 409 PLAN_IN_PROGRESS_EXISTS {진행 중 판 번호} 반환', async () => {
        const sub = uniqueSub('e02-conflict');
        const planId = await signUpAndStartPlan(sub);

        const res = await postStartPlan(sub, startPlanBody(7, 5)).expect(409);
        expectErrorShape(res.body, 'PLAN_IN_PROGRESS_EXISTS');
        expect(res.body.context).toHaveProperty('inProgressPlanId', planId);
      });

      /** 화면 검사를 거치지 않은 요청 */
      it('범위 밖 값(화면 검사를 거치지 않은 요청) 시 400 {범위 안내} 반환', async () => {
        const sub = uniqueSub('e02-range');
        const res = await postStartPlan(sub, startPlanBody(7, 29, true)).expect(400);

        expectErrorShape(res.body, ['OUT_OF_RANGE', 'VALIDATION_ERROR']);
      });

      /** 화면: "판을 시작하지 못했어요. 다시 눌러 주세요" (같은 멱등 키 유지). 사전 조건: prep-service 멈춤 */
      it('끊김·5xx 시 서버 실패 응답이고 화면은 같은 멱등 키를 유지해 다시 누르기 안내', async () => {
        const res = await postStartPlan(uniqueSub('e02-down'), startPlanBody(7, 5, true));

        expectServerFailure(res);
      });
    });
  });

  describe('[v1.1] 6. 저녁 알림 묻기·켜기 (v1.1, 판마다 한 번) [UFR-PREP-110]', () => {
    describe('받을래요 + 시각 (기본 저녁 8시)', () => {
      /** 화면: "저녁에 '오늘 통 체크할까요?' 알림 받을까요?" (기본 안 받음) → "받을래요"와 시각 고르기 */
      it('받을래요 + 시각 시 기기 알림 허락과 알림 동의를 거쳐 저녁 알림 켜기로 감', screenOnly);

      /** 09 날짜 정할 때보다 먼저 온 경우 휴대폰 알림 허락 창 (기기 화면) */
      it('기기 알림 허락이 아직 없음 옵션 활성화 시 휴대폰 알림 허락 창을 띄움', screenOnly);

      describe('허락함', () => {
        /**
         * 이 판의 저녁 알림 설정 저장 (판 끝나면 저절로 꺼짐). 기기 토큰은 보내지 않음
         * 알림 동의 "받음"이 없으면 409 NOTIFICATION_CONSENT_REQUIRED. 화면 "저녁 알림 켜짐"
         */
        it('허락함 시 PUT evening-reminder {켬, 시각}에 200 OK 반환', async () => {
          const sub = uniqueSub('e02-evening-on');
          const planId = await preparePlanWithContainers(sub, 5);
          await api()
            .put('/api/prep/members/me/notification-consent')
            .set('Authorization', bearer(sub))
            .send({ accepted: true, deviceToken: 'fcm-test-token' })
            .expect(200);

          const res = await putEveningReminder(sub, planId, true, '20:00').expect(200);
          expectFields(res.body, { enabled: 'boolean', time: 'string?' });
          expect(res.body.enabled).toBe(true);
        });

        /** FCM에서 기기 토큰 받기 → 09 2장과 같은 호출. 동의 여부·동의한 때·기기 토큰 저장 (사용자 단위) [UFR-PREP-410] */
        it('알림 동의를 아직 안 남김 옵션 활성화 시 PUT notification-consent {받음, 기기 토큰}에 200 OK 반환', async () => {
          const sub = uniqueSub('e02-consent');
          await signUpAndStartPlan(sub);

          const res = await api()
            .put('/api/prep/members/me/notification-consent')
            .set('Authorization', bearer(sub))
            .send({ accepted: true, deviceToken: 'fcm-test-token' })
            .expect(200);
          expectFields(res.body, CONSENT_FIELDS);
          expect(res.body.consentStatus).toBe('ACCEPTED');
        });
      });

      /** 꺼진 채로 둠 기록 (이 판에서 다시 묻지 않음). 화면: 알림은 꺼진 채, 판 시작은 그대로 */
      it('기기 허락 거절 또는 FCM 토큰 받기 실패 시 PUT evening-reminder {끔}에 200 OK 반환', async () => {
        const sub = uniqueSub('e02-evening-denied');
        const planId = await signUpAndStartPlan(sub);

        const res = await putEveningReminder(sub, planId, false).expect(200);
        expect(res.body.enabled).toBe(false);
      });
    });

    /** 저녁 알림 꺼짐 저장 (이 판에서 다시 묻지 않음) */
    it('안 받을래요 또는 건너뜀 시 PUT evening-reminder {끔}에 200 OK 반환', async () => {
      const sub = uniqueSub('e02-evening-off');
      const planId = await signUpAndStartPlan(sub);

      const res = await putEveningReminder(sub, planId, false).expect(200);
      expect(res.body.enabled).toBe(false);
    });

    /** 화면: "알림 설정을 저장하지 못했어요" (내 정보에서 다시 켬, 판은 그대로). 사전 조건: prep-service 멈춤 */
    it('저녁 알림 요청 끊김·5xx 시 서버 실패 응답이고 판은 그대로', async () => {
      const res = await putEveningReminder(SUB_WITH_ENDED_PLAN, 1, false);

      expectServerFailure(res);
    });
  });

  describe('[v1.1] 7. 오늘 1통만 기록 지름길 (v1.1) [UFR-PREP-120]', () => {
    /** 한 트랜잭션: 판 만들기 + 만든 통 1개 "안 정함". 화면: 오늘 "1통 중 0통 먹음" (저녁 알림은 묻지 않음) */
    it('판 시작됨 + 만든 통 기록됨 시 201 Created {판 번호, 통 번호} 반환', async () => {
      const sub = uniqueSub('e02-shortcut');
      const body = {
        mealDates: [kstDate(0)],
        confirmedContainerCount: 1,
        suggestedContainerCount: 1,
        guideRuleNo: 1,
        consent: { over14Confirmed: true, privacyPolicyVersion: fixture('PRIVACY_POLICY_VERSION', '2026-12-v1') },
        oneContainerShortcut: true,
      };
      const res = await postStartPlan(sub, body).expect(201);

      expectFields(res.body, START_PLAN_FIELDS);
      expect(typeof res.body.containerId).toBe('number');
    });

    /** 화면: 진행 중인 판의 오늘 화면으로 감 */
    it('진행 중인 판 있음 시 409 Conflict PLAN_IN_PROGRESS_EXISTS 반환', async () => {
      const sub = uniqueSub('e02-shortcut-conflict');
      await signUpAndStartPlan(sub);

      const res = await postStartPlan(sub, {
        mealDates: [kstDate(0)],
        confirmedContainerCount: 1,
        suggestedContainerCount: 1,
        guideRuleNo: 1,
        oneContainerShortcut: true,
      }).expect(409);
      expectErrorShape(res.body, 'PLAN_IN_PROGRESS_EXISTS');
    });
  });
});
