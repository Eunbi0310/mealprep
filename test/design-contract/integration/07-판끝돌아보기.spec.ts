/**
 * 행위 계약: E07 판 끝 돌아보기
 *
 * - 원본: docs/design/sequence/outer/07-판끝돌아보기.puml (UFR-PREP-290 ~ 350)
 * - API: P01 GET /api/prep/today, P17 GET .../review, P18 POST .../blank-fills, P19 POST .../reflection,
 *        P20 GET .../result, P21 PATCH .../result [v1.1]
 * - 분기 14개(alt 6 + else 6 + opt 2) = it() 14개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - 판 끝 판정 규칙은 prep-service 한 곳(P4)을 API와 prep-worker가 함께 씀
 * - 판 끝 조건: 모든 통 체크 또는 마지막 먹을 날 다음 날 0시 (한국 시간). "판 마쳐짐"은 판마다 고유 키 1개 (두 번 돌아도 1개)
 * - 이틀 연속 못 돌면 운영 경보 (NFR-PREP-065). 챌린지 판 완주 판정은 같은 트랜잭션 안 챌린지 칸이 함 (T15, 08 흐름)
 * - 3장 돌아보기 조회(분기 없음): 200 빈칸 목록, 까닭 물을 통 목록 (상해서 버림 통은 까닭 "상함이 보임" 미리 정함)
 *   → 4장 "빈칸이 있음" it에서 응답 스키마를 확인함
 * - 5장 까닭·양 기록(분기 없음): 통별 까닭·양 답 저장("건너뜀"·"안 물음" 나눠 남김), "상함이 보임"이면 상해서 버림으로 바꿈,
 *   나만의 기준 정해짐·고쳐짐 (다음 판 통 수 1 ~ 28, 메뉴 짝, 바뀐 까닭, 모두 건너뜀이면 지난 기준 그대로·규칙 번호 5)
 *   → 201 까닭·양 기록됨. 8장 첫 it에서 재전송과 함께 응답 스키마를 확인함
 * - 6장 판 결과: 통 기록 없음이면 완료율 계산 안 함, 먹은 통 0이면 "사 먹었다면" 없음, 다음 판 기본 일수 7
 *   판 결과 본 판 번호·시각 남기기 (지표 7)
 * - 사전 조건: FIXTURE_ENDED_PLAN_ID = 판이 끝났고 빈칸이 있는 판, FIXTURE_SUB_WITH_ENDED_PLAN = 그 판 주인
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
  PLAN_RESULT_FIELDS,
  RESULT_NUMBERS_FIELDS,
  screenOnly,
  TODAY_FIELDS,
  workerOnly,
} from './_helpers';

const SUB = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');
const ENDED_PLAN_ID = fixtureInt('ENDED_PLAN_ID', 1);
/** 사전 조건: 판이 끝났고 빈칸이 0개인 판 (같은 주인) */
const ENDED_PLAN_NO_BLANK_ID = fixtureInt('ENDED_PLAN_NO_BLANK_ID', 2);
/** 사전 조건: 판 끝 조건을 넘었지만 아침 작업이 못 돌아 "판 마쳐짐"이 없는 판의 주인 */
const SUB_END_PENDING = fixture('SUB_END_PENDING', 'contract-end-pending');
/** 사전 조건: 끝난 판 뒤 다음 판을 이미 시작한 사용자와 그 지난 판 */
const SUB_NEXT_STARTED = fixture('SUB_NEXT_STARTED', 'contract-next-started');
const PREVIOUS_PLAN_ID = fixtureInt('PREVIOUS_PLAN_ID', 3);

const getReview = (sub: string, planId: number) =>
  api().get(`/api/prep/plans/${planId}/review`).set('Authorization', bearer(sub));
const postReflection = (sub: string, planId: number, body: object, key = newIdempotencyKey()) =>
  api()
    .post(`/api/prep/plans/${planId}/reflection`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send(body);
const patchResult = (sub: string, planId: number, body: object, key = newIdempotencyKey()) =>
  api()
    .patch(`/api/prep/plans/${planId}/result`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send(body);

describe('07. 판 끝 돌아보기 - 외부 시퀀스 (E07, UFR-PREP-290 ~ 350)', () => {
  describe('1. 판 끝 판정 - 정해진 때 (매일 08:00 KST)', () => {
    /**
     * prep-worker: 작업 잠금·마지막 성공 날짜 → 끝날 때가 된 판 찾기 → (못 돈 날이 있으면) 마지막 성공 날짜부터 날마다 몰아 판정
     * → "판 마쳐짐" 결과 넣기(판마다 고유 키, 확정 값·통 기록 없음 표시) → 마지막 성공 시각 [UFR-PREP-290]
     */
    it('못 돈 날이 있음 시 prep-worker가 마지막 성공 날짜부터 날마다 몰아 판정', workerOnly);
  });

  describe('2. 판 끝 판정 - 앱을 열 때 (같은 규칙)', () => {
    /** 받아 둔 토큰 서명 키가 없으면 진입점이 Cognito에서 받음 (캐시 우선). 응답은 같음 */
    it('받아 둔 토큰 서명 키가 없음 옵션 활성화 시 진입점이 키를 받은 뒤 오늘 화면 조회를 전달', async () => {
      const res = await getToday(SUB).expect(200);

      expectFields(res.body, TODAY_FIELDS);
    });

    /** 작업이 못 돎 → 오늘 화면 조회 안에서 같은 고유 키로 "판 마쳐짐" 넣기 (넣음 / 이미 있음) [UFR-PREP-290] */
    it('판 끝 조건을 넘었는데 아직 "판 마쳐짐"이 없음 시 오늘 화면 조회가 판을 마치고 상태 ENDED 반환', async () => {
      const res = await getToday(SUB_END_PENDING).expect(200);

      expect(res.body.status).toBe('ENDED');
      expectFields(res.body.planEndSummary, { endedDate: 'string', madeCount: 'number', blankCount: 'number' });
    });

    /** 화면: 10 상태 G "이번 판 다 먹었어요" + "판 돌아보기" 단추 (다음 날 열었으면 "n월 n일에 판이 끝났어요") */
    it('판이 끝남 시 200 오늘 화면 값 {판 상태 "판 끝남", 판 끝 요약 {마친 날, 만든 통 수, 빈칸 수}} 반환', async () => {
      const res = await getToday(SUB).expect(200);

      expect(res.body.status).toBe('ENDED');
      expectFields(res.body.planEndSummary, { endedDate: 'string', madeCount: 'number', blankCount: 'number' });
    });

    /** 화면: 기기 사본 그대로 보임, 연결되면 다시 조회 */
    it('연결 끊김 시 서버 호출 없이 기기 사본을 그대로 보이고 연결되면 다시 조회', screenOnly);
  });

  describe('4. 빈칸 메우기 (15, 빈칸이 있을 때만)', () => {
    /**
     * 화면: 15 "체크 안 된 통이 n개 있어요" → "모두 먹음" 한 번 또는 통마다 → 기기에 저장, 보낼 목록 (Idempotency-Key)
     * 상태 이력(방법 "판 끝에 메움") + 통 상태, 한 트랜잭션. 앞 단계 3장 돌아보기 조회 응답도 함께 확인 [UFR-PREP-300]
     */
    it('빈칸이 있음 시 돌아보기 조회 200 뒤 POST blank-fills에 200 빈칸 메워짐 반환', async () => {
      const review = await getReview(SUB, ENDED_PLAN_ID).expect(200);
      expectFields(review.body, {
        planId: 'number',
        noContainerRecord: 'boolean',
        blankContainers: 'array',
        reasonTargets: 'array',
        presetReasons: 'array',
        askPortion: 'boolean',
      });
      expect(review.body.blankContainers.length).toBeGreaterThan(0);

      const res = await api()
        .post(`/api/prep/plans/${ENDED_PLAN_ID}/blank-fills`)
        .set('Authorization', bearer(SUB))
        .set('Idempotency-Key', newIdempotencyKey())
        .send({ allEaten: true })
        .expect(200);
      expectFields(res.body, { alreadyApplied: 'boolean', results: 'array', remainingBlankCount: 'number' });
      expect(res.body.remainingBlankCount).toBe(0);
    });

    /** 화면: 빈칸은 "안 정함"으로 남김, 16으로 넘어감 (서버 호출 없음) */
    it('"지금은 넘어갈게요" 시 보내지 않고 빈칸을 "안 정함"으로 남긴 채 16으로 넘어감', screenOnly);

    /** 화면: 15를 건너뛰고 16이 "1 / 2"로 시작 */
    it('빈칸이 없음 시 돌아보기 조회의 빈칸 목록이 비어 15를 건너뜀', async () => {
      const res = await getReview(SUB, ENDED_PLAN_NO_BLANK_ID).expect(200);

      expect(res.body.blankContainers).toEqual([]);
    });
  });

  describe('6. 판 결과와 응원 (17)', () => {
    /**
     * 점심값 메모리 값이 5분 지나면 Parameter Store에서 점심값·다음 판 기본 일수 다시 읽기 (점심값 9,500원, 기본 7일)
     * 화면: 17 "5통 중 4통 먹음 · 80%", 응원 한 줄, 나만의 기준 카드, "다음 판은 7일 뒤 (바꾸기)" → 09 흐름
     * [UFR-PREP-320, 330, 340, 400]
     */
    it('점심값 메모리 값이 5분 지남 옵션 활성화 시 설정 값을 다시 읽고 200 판 결과 반환', async () => {
      const res = await api().get(`/api/prep/plans/${ENDED_PLAN_ID}/result`).set('Authorization', bearer(SUB)).expect(200);

      expectFields(res.body, PLAN_RESULT_FIELDS);
      expectFields(res.body.numbers, RESULT_NUMBERS_FIELDS);
      expectFields(res.body.nextSchedule, { defaultDays: 'number', minDays: 'number' }); // minDays: D-45
      expect(res.body.lunchPriceWon).toBeGreaterThan(0);
      // D-41: 17 메뉴 그림 줄 · 20 판 기간 (먹을 날 1개 이상, 메뉴는 kind · name을 가진 목록)
      expect(res.body.mealDates.length).toBeGreaterThanOrEqual(1);
      for (const menu of res.body.menus) {
        expectFields(menu, { kind: 'string', name: 'string' });
      }
    });
  });

  describe('[v1.1] 7. 판 결과 고치기 (v1.1, 다음 판 시작 전까지)', () => {
    /**
     * 보낼 목록 아님, 응답을 기다림. 한 트랜잭션: 상태 이력 + 최신 값 고치기(확정 값은 그대로),
     * 나만의 기준 다시 셈, 챌린지 완주 다시 셈 (T15). 화면: 고친 판 결과 다시 보임 [UFR-PREP-350]
     */
    it('다음 판을 아직 시작하지 않음 시 PATCH result에 200 판 결과 고쳐짐 {최신 값, 나만의 기준} 반환', async () => {
      const res = await patchResult(SUB, ENDED_PLAN_ID, { containerId: 1, newStatus: 'EATEN' }).expect(200);

      expectFields(res.body, {
        alreadyApplied: 'boolean',
        numbers: 'object',
        personalStandard: 'object?',
        challengeCompleted: 'boolean?',
      });
      expectFields(res.body.numbers, RESULT_NUMBERS_FIELDS);
    });

    /** 화면: 고치지 않고 안내 */
    it('다음 판이 이미 시작됨 시 409 NEXT_PLAN_STARTED 고칠 수 없음 반환', async () => {
      const res = await patchResult(SUB_NEXT_STARTED, PREVIOUS_PLAN_ID, { containerId: 1, newStatus: 'EATEN' }).expect(409);

      expectErrorShape(res.body, 'NEXT_PLAN_STARTED');
    });
  });

  describe('8. 끊김·실패 (4 ~ 7 공통)', () => {
    /**
     * 화면: 보낼 목록에 남김 (빈칸 메우기·까닭·양) → 다시 연결되면 토큰 새로 받아(T16) 차례대로 재전송 (E05 6장)
     * 같은 멱등 키는 한 번만 반영 → 반영됨 / 이미 반영됨 → 판 결과 다시 조회. 5장 까닭·양 응답 스키마도 여기서 확인
     */
    it('연결 끊김 또는 5xx(빈칸 메우기·까닭·양) 시 같은 멱등 키 재전송은 한 번만 반영', async () => {
      const key = newIdempotencyKey();
      const body = { containerAnswers: null, sameReasonForAll: 'TOO_MUCH', portionAnswer: 'TOO_MUCH' };

      const first = await postReflection(SUB, ENDED_PLAN_ID, body, key);
      expect([200, 201]).toContain(first.status);
      expectFields(first.body, { alreadyApplied: 'boolean', standardChange: 'string', personalStandard: 'object' });
      expectFields(first.body.personalStandard, {
        nextContainerCount: 'number',
        changedReasons: 'array',
        ruleNo: 'number',
        basePlanId: 'number',
      });

      const again = await postReflection(SUB, ENDED_PLAN_ID, body, key).expect(200);
      expect(again.body.alreadyApplied).toBe(true);
    });

    /** 화면: "고치지 못했어요. 다시 눌러 주세요" (같은 멱등 키, 화면은 고치기 전 값). 사전 조건: prep-service 멈춤 */
    it('연결 끊김 또는 5xx(판 결과 고치기) 시 서버 실패 응답이고 화면은 고치기 전 값', async () => {
      const res = await patchResult(SUB, ENDED_PLAN_ID, { containerId: 1, newStatus: 'EATEN' });

      expectServerFailure(res);
    });

    /** 화면: Cognito에서 토큰 새로 받기(T16) → 같은 요청을 같은 멱등 키로 다시 보냄 */
    it('401 토큰 만료 시 진입점이 401을 돌려주고 화면은 토큰을 새로 받아 같은 요청을 다시 보냄', async () => {
      const res = await api()
        .post(`/api/prep/plans/${ENDED_PLAN_ID}/blank-fills`)
        .set('Authorization', 'Bearer expired-token')
        .set('Idempotency-Key', newIdempotencyKey())
        .send({ allEaten: true });

      expectGatewayUnauthorized(res);
    });
  });
});
