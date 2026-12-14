/**
 * 행위 계약: E05 매 끼니 체크하기 (하루 10초)
 *
 * - 원본: docs/design/sequence/outer/05-매끼니체크하기.puml (UFR-PREP-170 ~ 260)
 * - API: P01 GET /api/prep/today, P11 POST .../containers/{containerId}/status-changes,
 *        P12 POST .../containers/bulk-status-changes [v1.1]
 * - 분기 32개(alt 11 + else 15 + opt 6) = it() 32개. 실행하지 않는 참고 자료 (타입 검사만)
 * - 화면 번호: 10 오늘, 11 못 먹음 고르기, 12 통을 더 만들었나요, 13 이번 판, 23 맛 바꾸기 (uiux.md)
 *
 * 설계 규칙 (note)
 * - 누르면 기기에 먼저 저장 → 1초 안 화면 반영 → 보냄. 서버는 멱등 키로 같은 요청 두 번을 무시
 * - 체크 경로에 recipe-service·FCM·카카오·구글 호출 0개 (P1). 모두 멈춰도 1 ~ 6장은 동작 (NFR-A1·A3)
 * - {containerId}는 판 안 통 번호(1부터)
 * - 5장 돌아옴 안내는 오늘 화면 응답에 "돌아옴 대상 지난 통"이 있을 때만. 판 끝 뒤에는 빈칸 메우기(E07 UFR-PREP-300)
 * - 6장 계기: 인터넷 다시 연결됨 · 앱 다시 열림. 보낼 목록은 누른 차례대로, 처음 만든 멱등 키 그대로 보냄
 * - 7장 작업이 못 돈 시각을 몰아 처리할 때 지난 저녁 알림은 보내지 않음 (NFR-N6)
 * - P11 받는 규칙(ContainerStatusPolicy): 같은 상태·더 이른 누른 시각은 200 alreadyApplied, 판 끝남은 늦게 온 체크
 *   또는 409 PLAN_ENDED, 정해진 통 + AT_THE_TIME + 다른 상태는 "안 정함" 0개면 409 ALL_CONTAINERS_CHECKED
 */
import {
  api,
  bearer,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  fixture,
  fixtureInt,
  getToday,
  newIdempotencyKey,
  nowIso,
  postStatusChange,
  preparePlanWithContainers,
  PROGRESS_FIELDS,
  screenOnly,
  signUpAndStartPlan,
  STATUS_CHANGE_FIELDS,
  StatusChangeBody,
  TODAY_FIELDS,
  uniqueSub,
  workerOnly,
} from './_helpers';

const eatNow = (): StatusChangeBody => ({
  newStatus: 'EATEN',
  method: 'AT_THE_TIME',
  pressedAt: nowIso(),
  screenOpenedAt: nowIso(),
});

/** 사전 조건: 끝난 판(확정 마감 지남)과 그 판의 통 */
const SUB_WITH_ENDED_PLAN = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');
const ENDED_PLAN_ID = fixtureInt('ENDED_PLAN_ID', 1);

describe('E05. 매 끼니 체크하기 (하루 10초) - 외부 시퀀스 다이어그램', () => {
  describe('1. 오늘 화면 열기 (10)', () => {
    /** 화면: 앱 껍데기(Service Worker)와 판 사본으로 먼저 그린 뒤, 보낼 목록을 먼저 재전송 (6장과 같음) [UFR-PREP-220] */
    it('보낼 목록에 남은 요청이 있음 옵션 활성화 시 오늘 화면 조회 전에 보낼 목록을 먼저 재전송', screenOnly);

    /**
     * 진입점 토큰 검증(T4) 뒤 사용자 번호. 응답 범위: api-path-list.md 2장
     * 화면: 오늘의 통 · 진행 현황 · "도시락 싼 날 모두 11일 · 3판째" (연속 날 수는 보이지 않음) [UFR-PREP-170, 230]
     */
    it('판 진행 중 시 200 OK {상태 IN_PROGRESS, 판 번호, 오늘의 통, 진행 현황, 도시락 싼 날 수·몇 판째} 반환', async () => {
      const sub = uniqueSub('e05-today');
      const planId = await preparePlanWithContainers(sub, 5);

      const res = await getToday(sub).expect(200);
      expectFields(res.body, TODAY_FIELDS);
      expect(res.body.status).toBe('IN_PROGRESS');
      expect(res.body.planId).toBe(planId);
      expectFields(res.body.todayContainer, { containerId: 'number', mealDayOrder: 'number', status: 'string' });
      expectFields(res.body.progress, PROGRESS_FIELDS);
    });

    /** 화면: "먹음" 대신 맨 위 "만든 통 수 적기" 입구 (누르면 E04 만든 통 기록) */
    it('판은 시작했지만 만든 통 수를 아직 안 적음 시 200 OK 상태 BEFORE_RECORD 반환', async () => {
      const sub = uniqueSub('e05-before-record');
      await signUpAndStartPlan(sub);

      const res = await getToday(sub).expect(200);
      expect(res.body.status).toBe('BEFORE_RECORD');
    });

    /** 화면: 다음 판 예정일과 "새 판 시작". 사전 조건: 끝난 판만 있고 진행 중 판 없음 */
    it('진행 중인 판 없음 시 200 OK 상태 NO_PLAN 또는 ENDED와 다음 판 예정일 반환', async () => {
      const res = await getToday(SUB_WITH_ENDED_PLAN).expect(200);

      expectFields(res.body, TODAY_FIELDS);
      expect(['NO_PLAN', 'ENDED']).toContain(res.body.status);
    });

    /** 화면: 기기 저장소의 판 사본 화면 그대로 (체크 가능) [UFR-PREP-170, 220] */
    it('인터넷 끊김 시 서버 호출 없이 판 사본 화면 그대로 체크 가능', screenOnly);

    /** 화면: 앱 안 안내 한 줄 "오늘 통 체크할까요?" (저녁 알림 발송 실패, 7장) [UFR-PREP-260] */
    it('[v1.1] 못 받은 알림이 있음 옵션 활성화 시 오늘 화면 응답 appNotices에 저녁 알림 안내 포함', async () => {
      const sub = fixture('SUB_WITH_APP_NOTICE', 'contract-app-notice');
      const res = await getToday(sub).expect(200);

      const kinds = (res.body.appNotices as Array<{ kind: string; noticeDate: string }>).map((n) => n.kind);
      expect(kinds).toContain('EVENING_REMINDER');
    });
  });

  describe('2. "먹음" 한 번 누르기', () => {
    /** 화면: 12 "이 판은 5통 모두 체크했어요. 통을 더 만들었나요?" (기록은 바뀌지 않음, 보내지 않음) [UFR-PREP-200] */
    it('판 사본에 "안 정함" 통이 없음(모든 통 체크됨) 시 보내지 않고 통을 더 만들었나요 안내', screenOnly);

    /** 화면: E04 만든 통 수 고치기(늘리기)로 이동 */
    it('"더 만들었어요" 누름 옵션 활성화 시 E04 만든 통 수 고치기로 이동', screenOnly);

    describe('"안 정함" 통 있음', () => {
      /**
       * 화면: 멱등 키 만들기, 기기 저장소 {오늘의 통, 안 정함 → 먹음, 누른 시각, 화면 열린 시각} + 보낼 목록 (P3)
       * 1초 안 "먹음" 표시 · 진행 현황 · 오늘 첫 먹음이면 도시락 싼 날 수 · 잠깐 "되돌리기"
       */
      it('"안 정함" 통 있음 시 POST status-changes {먹음, 그때, 누른 시각, 화면 열린 시각}를 멱등 키와 함께 보냄', async () => {
        const sub = uniqueSub('e05-eat-send');
        const planId = await preparePlanWithContainers(sub, 5);

        const res = await postStatusChange(sub, planId, 1, eatNow());
        expect([200, 409]).toContain(res.status);
      });

      describe('토큰 유효', () => {
        /** 한 트랜잭션: 상태 이력(멱등 키 고유, 전·후 상태, 방법) + 통 상태 바꾸기 + "안 정함" 통 남았는지 확인 (T6) */
        it('토큰 유효 시 prep-service가 상태 바꾸기를 받아 200 반환', async () => {
          const sub = uniqueSub('e05-token-ok');
          const planId = await preparePlanWithContainers(sub, 5);

          const res = await postStatusChange(sub, planId, 1, eatNow()).expect(200);
          expectFields(res.body, STATUS_CHANGE_FIELDS);
        });

        /** 화면: 보낼 목록에서 지우고 판 사본을 서버 값으로 맞춤 [UFR-PREP-180, 230] */
        it('처음 받은 멱등 키 시 200 OK {바뀐 통, 진행 현황, 도시락 싼 날 수} 반환', async () => {
          const sub = uniqueSub('e05-eat');
          const planId = await preparePlanWithContainers(sub, 5);

          const res = await postStatusChange(sub, planId, 1, eatNow()).expect(200);
          expect(res.body.alreadyApplied).toBe(false);
          expect(res.body.container.status).toBe('EATEN');
          expect(res.body.progress.eatenCount).toBe(1);
          expect(res.body.progress.remainingCount).toBe(4);
        });

        /** 두 번 누름. 화면: 보낼 목록에서 지움 */
        it('이미 받은 멱등 키 또는 같은 상태 시 200 OK {이미 반영됨, 먹은 통 수 그대로} 반환', async () => {
          const sub = uniqueSub('e05-eat-twice');
          const planId = await preparePlanWithContainers(sub, 5);
          const key = newIdempotencyKey();
          const body = eatNow();
          await postStatusChange(sub, planId, 1, body, key).expect(200);

          const sameKey = await postStatusChange(sub, planId, 1, body, key).expect(200);
          const sameState = await postStatusChange(sub, planId, 1, eatNow()).expect(200);
          for (const res of [sameKey, sameState]) {
            expect(res.body.alreadyApplied).toBe(true);
            expect(res.body.progress.eatenCount).toBe(1);
          }
        });

        /** 화면: 보낼 목록에서 지우고 판 사본을 서버 값으로 되돌림 → 12 "통을 더 만들었나요?" [UFR-PREP-200] */
        it('다른 기기에서 먼저 체크되어 "안 정함" 통 없음 시 409 ALL_CONTAINERS_CHECKED {진행 현황} 반환', async () => {
          const sub = uniqueSub('e05-all-checked');
          const planId = await preparePlanWithContainers(sub, 1);
          await postStatusChange(sub, planId, 1, { newStatus: 'NOT_EATEN', method: 'AT_THE_TIME', pressedAt: nowIso() }).expect(200);

          const res = await postStatusChange(sub, planId, 1, eatNow()).expect(409);
          expectErrorShape(res.body, 'ALL_CONTAINERS_CHECKED');
          expect(res.body.context).toHaveProperty('progress');
        });
      });

      /** 화면: 보낼 목록에 남김 (6장에서 토큰 새로 받아 재전송) [UFR-PREP-222] */
      it('토큰 만료(401) 시 진입점이 401을 돌려주고 화면은 보낼 목록에 남김', async () => {
        const res = await api()
          .post('/api/prep/plans/1/containers/1/status-changes')
          .set('Authorization', 'Bearer expired-token')
          .set('Idempotency-Key', newIdempotencyKey())
          .send(eatNow());

        expectGatewayUnauthorized(res);
      });

      /** 화면: 보낼 목록에 남김 ("체크 보류됨", 화면은 "먹음" 그대로). 사전 조건: prep-service 멈춤 [UFR-PREP-220] */
      it('인터넷 끊김·5xx 시 서버 실패 응답이고 화면은 "먹음" 그대로 보낼 목록에 남김', async () => {
        const res = await postStatusChange(uniqueSub('e05-down'), 1, 1, eatNow());

        expectServerFailure(res);
      });
    });
  });

  describe('3. "못 먹음"·"상해서 버림" 남기기 (11)', () => {
    /**
     * 화면: 11 아래 창 "못 먹었어요" / "상해서 버렸어요" → 1초 안 표시 (실패라는 말 없음)
     * v1.1 체크 결과 아래 접힌 "남은 통 살리는 길 보기" → 23 맛 바꾸기 (안내 조회·실패 처리는 E06, 저절로 열리지 않음)
     * 이 장의 POST(못 먹음·상해서 버림 200, 모든 통 체크됨 409)는 분기가 없어 아래 JSDoc으로만 남김:
     *   POST status-changes {NOT_EATEN | DISCARDED_SPOILED, AT_THE_TIME, 누른 시각} → 200 {진행 현황}
     */
    it('[v1.1] "남은 통 살리는 길 보기" 누름 옵션 활성화 시 23 맛 바꾸기 화면을 엶', screenOnly);
  });

  describe('4. 체크 되돌리기·지난 날 고치기', () => {
    /** 화면: 새 멱등 키로 "먹음 → 안 정함" 기기 저장 + 보낼 목록. 그날 먹음 0개면 도시락 싼 날 수에서 빠짐 [UFR-PREP-210, 230] */
    it('방금 체크 되돌리기 시 POST status-changes {안 정함, 고침}에 200과 "안 정함" 통 반환', async () => {
      const sub = uniqueSub('e05-undo');
      const planId = await preparePlanWithContainers(sub, 5);
      await postStatusChange(sub, planId, 1, eatNow()).expect(200);

      const res = await postStatusChange(sub, planId, 1, { newStatus: 'UNDECIDED', method: 'CORRECTION', pressedAt: nowIso() }).expect(200);
      expect(res.body.container.status).toBe('UNDECIDED');
      expect(res.body.progress.eatenCount).toBe(0);
    });

    /** 13 이번 판 달력에서 어제 통 고르고 새 상태. 화면: 진행 현황 바로 바뀜 */
    it('지난 날 통 고치기 시 POST status-changes {새 상태, 고침}에 200 반환', async () => {
      const sub = uniqueSub('e05-correct');
      const planId = await preparePlanWithContainers(sub, 5);
      await postStatusChange(sub, planId, 1, eatNow()).expect(200);

      const res = await postStatusChange(sub, planId, 1, { newStatus: 'NOT_EATEN', method: 'CORRECTION', pressedAt: nowIso() }).expect(200);
      expect(res.body.container.status).toBe('NOT_EATEN');
    });

    /** 한 트랜잭션: 바뀐 이력(전·후 상태, 방법) + 통 상태. 화면: 보낼 목록에서 지움 */
    it('판 끝 전 시 200 OK {바뀐 통, 진행 현황} 반환', async () => {
      const sub = uniqueSub('e05-before-end');
      const planId = await preparePlanWithContainers(sub, 3);

      const res = await postStatusChange(sub, planId, 2, { newStatus: 'EATEN', method: 'CORRECTION', pressedAt: nowIso() }).expect(200);
      expectFields(res.body, STATUS_CHANGE_FIELDS);
    });

    /** 화면: 판 사본을 서버 값으로 되돌림 → v1.1 "판 결과 고치기"(P21) / v1.0 "다음 판 통 수 +/- 로 바로잡기" 안내 */
    it('판이 이미 끝남 시 409 PLAN_ENDED 반환', async () => {
      const res = await postStatusChange(SUB_WITH_ENDED_PLAN, ENDED_PLAN_ID, 1, {
        newStatus: 'EATEN',
        method: 'CORRECTION',
        pressedAt: nowIso(),
      }).expect(409);

      expectErrorShape(res.body, 'PLAN_ENDED');
    });
  });

  describe('[v1.1] 5. 돌아옴 안내·몰아 체크 (v1.1)', () => {
    /**
     * "돌아왔네요. 지난 통 2개를 한 번에 정할까요?" (탓하는 말 없음). 요청 하나에 멱등 키 하나, 먹은 날은 묻지 않고 누른 시각만
     * 한 트랜잭션: 통마다 상태 이력 + 통 상태 (이미 받은 키면 통째로 건너뜀) [UFR-PREP-240, 230]
     */
    it('한 화면에서 지난 통마다 고르기(또는 "모두 먹음") 시 POST bulk-status-changes에 200 {통마다 결과, 진행 현황} 반환', async () => {
      const sub = uniqueSub('e05-bulk');
      const planId = await preparePlanWithContainers(sub, 5);

      const res = await api()
        .post(`/api/prep/plans/${planId}/containers/bulk-status-changes`)
        .set('Authorization', bearer(sub))
        .set('Idempotency-Key', newIdempotencyKey())
        .send({
          changes: [
            { containerId: 1, newStatus: 'EATEN', pressedAt: nowIso() },
            { containerId: 2, newStatus: 'NOT_EATEN', pressedAt: nowIso() },
          ],
        })
        .expect(200);
      expectFields(res.body, { alreadyApplied: 'boolean', results: 'array', progress: 'object', lunchboxDays: 'number?' });
      expect(res.body.results).toHaveLength(2);
    });

    /** 화면: 안내를 닫고 빈칸은 그대로 둠 (보내지 않음) */
    it('"나중에" 누름 시 보내지 않고 빈칸을 그대로 둠', screenOnly);
  });

  describe('6. 끊김 뒤 다시 연결: 보낼 목록 재전송·맞춤', () => {
    describe('토큰 갱신 성공', () => {
      /**
       * Cognito 갱신 토큰으로 새 토큰(T16) → 보낼 목록 요청마다(누른 차례대로, loop) 같은 멱등 키로 재전송
       * 대상: status-changes, bulk-status-changes, containers, blank-fills, reflection, guide-views
       * 끝나면 GET /api/prep/today 로 판 사본 맞춤 ("체크 맞춰짐") [UFR-PREP-220]
       */
      it('토큰 갱신 성공 시 보낼 목록을 같은 멱등 키로 차례대로 다시 보내고 오늘 화면으로 맞춤', async () => {
        const sub = uniqueSub('e05-resend');
        const planId = await preparePlanWithContainers(sub, 5);
        const queued = [
          { containerId: 1, key: newIdempotencyKey(), body: eatNow() },
          { containerId: 2, key: newIdempotencyKey(), body: eatNow() },
        ];
        for (const q of queued) {
          await postStatusChange(sub, planId, q.containerId, q.body, q.key).expect(200);
        }

        const today = await getToday(sub).expect(200);
        expect(today.body.progress.eatenCount).toBe(2);
      });

      /** 판 끝 확정 작업 전 도착이면 누른 시각으로 "그때"(lateCheck=false), 뒤면 최신 값만(lateCheck=true) [UFR-PREP-221] */
      it('처음 받은 키 시 200 OK {반영됨, "그때 체크" 또는 "최신 값에만 듦"(lateCheck)} 반환', async () => {
        const sub = uniqueSub('e05-late');
        const planId = await preparePlanWithContainers(sub, 5);

        const res = await postStatusChange(sub, planId, 1, eatNow()).expect(200);
        expect(res.body.alreadyApplied).toBe(false);
        expect(typeof res.body.lateCheck).toBe('boolean');
      });

      /** 두 번 세지 않음 [UFR-PREP-220] */
      it('이미 받은 키 시 200 OK {이미 반영됨} 반환하고 두 번 세지 않음', async () => {
        const sub = uniqueSub('e05-resend-dup');
        const planId = await preparePlanWithContainers(sub, 5);
        const key = newIdempotencyKey();
        const body = eatNow();
        await postStatusChange(sub, planId, 1, body, key).expect(200);

        const res = await postStatusChange(sub, planId, 1, body, key).expect(200);
        expect(res.body.alreadyApplied).toBe(true);
        expect(res.body.progress.eatenCount).toBe(1);
      });

      /** 나중 것이 덮어쓰고 이력은 남음 ("안 정함" 통이 남아 있을 때, P11 규칙 5) [UFR-PREP-220] */
      it('두 기기에서 같은 통을 다르게 누름 시 200 OK 나중 것이 덮어씀', async () => {
        const sub = uniqueSub('e05-two-devices');
        const planId = await preparePlanWithContainers(sub, 2);
        const earlier = new Date(Date.now() - 60_000).toISOString();
        await postStatusChange(sub, planId, 1, { newStatus: 'EATEN', method: 'AT_THE_TIME', pressedAt: earlier }).expect(200);

        const res = await postStatusChange(sub, planId, 1, { newStatus: 'NOT_EATEN', method: 'AT_THE_TIME', pressedAt: nowIso() }).expect(200);
        expect(res.body.container.status).toBe('NOT_EATEN');
      });
    });

    /** 화면: 보낼 목록 지우지 않음. 오래 못 보내면 화면 구석에 "아직 보내지 못한 체크 1개" [UFR-PREP-222] */
    it('토큰 갱신 실패·여전히 끊김 시 보낼 목록을 지우지 않고 못 보낸 체크 수를 보임', screenOnly);
  });

  describe('[v1.1] 7. 저녁 알림 받기 (v1.1, 30분 간격 작업)', () => {
    /**
     * prep-worker: 작업 잠금(T10) → 보낼 사람 고르기(저녁 알림 켬·오늘 체크 0개·오늘 다른 알림 안 감·판 진행 중)
     * → 알림 기록 먼저(사용자 + 날짜 고유, 하루 1회) → FCM 보내기(T11) → 푸시 "오늘 통 체크할까요?"(T12)
     */
    it('발송 성공 시 FCM이 푸시 알림 "오늘 통 체크할까요?"를 기기에 전달', workerOnly);

    /** 다시 보내기 (최대 3번, Retry) */
    it('분명한 실패 시 prep-worker가 최대 3번 다시 보냄', workerOnly);

    /** 앱 안내 표시로 남김 (다음 접속 때 1장 응답 appNotices에 포함) */
    it('3번 모두 실패 옵션 활성화 시 앱 안내 표시로 남겨 다음 오늘 화면 응답에 포함', workerOnly);

    /** 다시 보내지 않고 앱 안내 표시로 남김 (중복 0 > 놓침 0) */
    it('응답 없음(끊김) 시 다시 보내지 않고 앱 안내 표시로 남김', workerOnly);

    /** 화면: 10 오늘 화면 열림 (1장과 같음) */
    it('사용자가 푸시 알림을 누름 옵션 활성화 시 오늘 화면을 엶', screenOnly);
  });
});
