/**
 * 행위 계약: E04 만든 통 기록하기
 *
 * - 원본: docs/design/sequence/outer/04-만든통기록하기.puml (UFR-PREP-150·155·160, UFR-RCP-050)
 * - API: R04 GET /api/recipes/storage-guides/common (v1.0), P09 POST .../containers, P10 PATCH .../containers,
 *        R05 GET /api/recipes/storage-guides?refs= [조건부], P13 POST .../guide-views [조건부]
 * - 분기 19개(alt 8 + else 9 + opt 2) = it() 19개. 실행하지 않는 참고 자료 (타입 검사만)
 * - 화면 번호: 08 만든 통 기록, 12 통을 더 만들었나요, 13 이번 판, 14 보관 안내 다시 보기 (uiux.md)
 *
 * 설계 규칙 (note)
 * - /api/prep/* 는 토큰 검증(Cognito 서명 키 캐시, T4) 뒤 사용자 번호를 붙여 prep-service로 전달
 * - /api/recipes/* GET은 로그인 없이 통과 (요청 상한만)
 * - 만든 통 기록·고치기는 보낼 목록으로 보냄 (기기 먼저 저장 → 화면 반영 → 보냄, P3)
 * - 통 번호는 기기가 정하므로(1부터) 뒤따르는 체크도 보낼 목록에 함께 쌓임
 * - 2장 통마다 메뉴 붙이기는 화면 안 동작 (분기 없음). 내 메뉴 통은 "보관 방법 확인 안 됨"
 * - 4장 끝: 연 기록(판 번호, 시각)을 보낼 목록에 넣고 P13 guide-views로 보냄 (NFR-C15, 지표 9)
 */
import {
  api,
  bearer,
  CONTAINERS_RESPONSE_FIELDS,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  expectVerifiedTextRule,
  fixture,
  fixtureInt,
  newIdempotencyKey,
  postRecordContainers,
  postStatusChange,
  nowIso,
  preparePlanWithContainers,
  PROGRESS_FIELDS,
  recordContainersBody,
  screenOnly,
  signUpAndStartPlan,
  uniqueSub,
} from './_helpers';

const COMMON_PATH = '/api/recipes/storage-guides/common';
const RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
const RECIPE_VERSION = fixtureInt('RECIPE_CURRENT_VERSION', 3);

const patchContainerCount = (sub: string, planId: number, containerCount: number, key = newIdempotencyKey()) =>
  api()
    .patch(`/api/prep/plans/${planId}/containers`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send({ containerCount });

describe('E04. 만든 통 기록하기 - 외부 시퀀스 다이어그램', () => {
  describe('1. 만든 통 수 기록 화면 열기 (08)', () => {
    /** 메모리 캐시 만료(TTL 5분, 가정) 때 레시피 내용 파일 다시 읽기 (T13) */
    it('메모리 캐시 만료 옵션 활성화 시 내용 파일을 다시 읽고 200 공통 보관 안내 반환', async () => {
      const res = await api().get(COMMON_PATH).expect(200);

      expectFields(res.body, { lines: 'array', contentVersion: 'string' });
    });

    /**
     * 화면: 통 수 입력 칸(안내 통 수, +/-) · 통 칸 · 공통 보관 안내 3줄 표시
     * 셋 중 하나라도 빠진 줄은 문구 없이 "확인 안 됨" 표시값 [UFR-PREP-155]
     */
    it('정상 시 200 OK {공통 3줄, 출처, 자료 발행일, 확인한 날짜 또는 확인 안 됨} 반환', async () => {
      const res = await api().get(COMMON_PATH).expect(200);

      expect(res.body.lines).toHaveLength(3);
      for (const line of res.body.lines as Array<{ lineNo: number; guide: unknown }>) {
        expectFields(line, { lineNo: 'number', guide: 'object' });
        expectVerifiedTextRule(line.guide);
      }
    });

    /** 화면: 보관 안내 자리만 "지금은 볼 수 없어요" (통 수 기록은 그대로, NFR-RCP-020). 사전 조건: recipe-service 멈춤 */
    it('recipe-service 멈춤·시간 초과 시 서버 실패 응답이고 통 수 기록은 그대로 됨', async () => {
      const res = await api().get(COMMON_PATH);

      expectServerFailure(res);
    });
  });

  describe('3. 만든 통 수 기록 ("다 담았어요")', () => {
    /** 화면: "1통부터 28통까지 넣을 수 있어요" (보내지 않음) */
    it('통 수가 1 ~ 28 범위 밖(0, 29 등) 시 보내지 않고 범위 안내', screenOnly);

    describe('범위 안', () => {
      /**
       * 화면: 멱등 키 만들기, 기기 저장소에 통 목록 저장 + 보낼 목록 → "통 5개를 기록했어요" → 10 오늘
       * 한 트랜잭션: 통 목록(모두 "안 정함") + 통 수 = 통 목록 개수 + 통마다 레시피 번호·버전·이름 복사
       */
      it('범위 안 시 POST containers {만든 통 수, 통마다 번호·먹을 날 순서·메뉴}를 멱등 키와 함께 보냄', async () => {
        const sub = uniqueSub('e04-send');
        const planId = await signUpAndStartPlan(sub, 7, 5);
        const res = await postRecordContainers(sub, planId, recordContainersBody(5, 7));
        expect([200, 201]).toContain(res.status);
      });

      /** 화면: 보낼 목록에서 지우고 판 사본을 서버 값으로 맞춤 */
      it('처음 받은 멱등 키 시 201 Created {통 목록, 진행 현황 "5통 중 0통 먹음"} 반환', async () => {
        const sub = uniqueSub('e04-first');
        const planId = await signUpAndStartPlan(sub, 7, 5);

        const res = await postRecordContainers(sub, planId, recordContainersBody(5)).expect(201);
        expectFields(res.body, CONTAINERS_RESPONSE_FIELDS);
        expectFields(res.body.progress, PROGRESS_FIELDS);
        expect(res.body.containers).toHaveLength(5);
        expect(res.body.progress.madeCount).toBe(5);
        expect(res.body.progress.eatenCount).toBe(0);
        for (const c of res.body.containers as Array<{ status: string }>) {
          expect(c.status).toBe('UNDECIDED');
        }
      });

      /** 보낼 목록 재전송. 화면: 보낼 목록에서 지움 */
      it('이미 받은 멱등 키(재전송) 시 200 OK {이미 반영됨, 같은 통 목록} 반환', async () => {
        const sub = uniqueSub('e04-again');
        const planId = await signUpAndStartPlan(sub, 7, 5);
        const key = newIdempotencyKey();
        const body = recordContainersBody(5);
        await postRecordContainers(sub, planId, body, key).expect(201);

        const res = await postRecordContainers(sub, planId, body, key).expect(200);
        expect(res.body.alreadyApplied).toBe(true);
        expect(res.body.containers).toHaveLength(5);
      });

      /** 범위 밖·이름 1 ~ 20자 밖 (SC8). 화면: 기기의 통 기록을 "통 기록 전"으로 되돌리고 범위 안내 */
      it('서버 입력 검증 실패(범위 밖·이름 1 ~ 20자 밖) 시 400 Bad Request {안내 문구} 반환', async () => {
        const sub = uniqueSub('e04-invalid');
        const planId = await signUpAndStartPlan(sub, 7, 5);

        const res = await postRecordContainers(sub, planId, recordContainersBody(29)).expect(400);
        expectErrorShape(res.body, ['OUT_OF_RANGE', 'VALIDATION_ERROR']);
      });

      /**
       * 화면: 보낼 목록에 남김. 다시 연결되면 토큰을 새로 받아(T16) 같은 멱등 키로 재전송 (05 6장)
       * 아래는 토큰 없음(401) 경우: 진입점이 막음
       */
      it('인터넷 끊김·401 시 보낼 목록에 남기고 같은 멱등 키로 재전송', async () => {
        const res = await api()
          .post('/api/prep/plans/1/containers')
          .set('Idempotency-Key', newIdempotencyKey())
          .send(recordContainersBody(5));

        expectGatewayUnauthorized(res);
      });
    });
  });

  describe('4. 보관 안내 다시 보기 (10 오늘 → 14)', () => {
    describe('[조건부] 조건부 통과 (솔루션 2 통과, RCP-050 출시)', () => {
      /** 판 사본의 통마다 레시피 번호·버전(판에 복사된 값, P2)으로 refs를 만듦 [UFR-RCP-050] */
      it('[조건부] 조건부 통과 시 GET storage-guides?refs= 로 담은 통 메뉴의 냉장·냉동 보관 방법 요청', async () => {
        const res = await api().get('/api/recipes/storage-guides').query({ refs: `${RECIPE_ID}:${RECIPE_VERSION}` });

        expect([200, 503]).toContain(res.status);
      });

      it('[조건부] 메모리 캐시 만료 옵션 활성화 시 내용 파일을 다시 읽고 200 보관 방법 반환', async () => {
        const res = await api()
          .get('/api/recipes/storage-guides')
          .query({ refs: `${RECIPE_ID}:${RECIPE_VERSION}` })
          .expect(200);

        expectFields(res.body, { common: 'array', items: 'array', contentVersion: 'string' });
      });

      /** 화면: 같은 메뉴 통을 묶어 보관 방법과 출처. 내 메뉴 통은 "보관 방법 확인 안 됨" + 공통 3줄 (날짜 숫자 경고 없음) */
      it('[조건부] 정상 시 200 OK {공통 3줄, 메뉴마다 냉장·냉동 보관 문구·출처 또는 확인 안 됨} 반환', async () => {
        const res = await api()
          .get('/api/recipes/storage-guides')
          .query({ refs: `${RECIPE_ID}:${RECIPE_VERSION}` })
          .expect(200);

        expect(res.body.common).toHaveLength(3);
        for (const item of res.body.items as Array<{ fridge: unknown; freezer: unknown }>) {
          expectVerifiedTextRule(item.fridge);
          expectVerifiedTextRule(item.freezer);
        }
      });

      /** 화면: "지금은 볼 수 없어요" + 통 이름은 판에 남긴 문구로 (체크는 그대로). 사전 조건: recipe-service 멈춤 */
      it('[조건부] recipe-service 멈춤 시 서버 실패 응답이고 통 이름은 판에 남긴 문구로 보임', async () => {
        const res = await api().get('/api/recipes/storage-guides').query({ refs: `${RECIPE_ID}:${RECIPE_VERSION}` });

        expectServerFailure(res);
      });
    });

    /**
     * 화면: 공통 보관 안내 3줄 + 통마다 "보관 방법 확인 안 됨" (빈 화면 0개)
     * recipe-service 멈춤이면 "지금은 볼 수 없어요" [UFR-PREP-155]
     */
    it('조건부 미통과(v1.0 기본) 시 GET storage-guides/common 에 200 공통 3줄 반환', async () => {
      const res = await api().get(COMMON_PATH).expect(200);

      expectFields(res.body, { lines: 'array', contentVersion: 'string' });
      expect(res.body.lines).toHaveLength(3);
    });
  });

  describe('5. 만든 통 수 고치기 (12 "더 만들었어요" 또는 13 이번 판)', () => {
    /** 화면: "이미 체크한 3통보다 적게는 못 줄여요" (보내지 않음, 판 사본 기준) */
    it('판 사본 기준 체크된 통 수보다 적음 시 보내지 않고 줄일 수 없음 안내', screenOnly);

    describe('체크된 통 수 이상 (1 ~ 28)', () => {
      /** 화면: 멱등 키 만들기, 기기 저장소에 새 통 수 + 보낼 목록 → 진행 현황을 새 통 수로 표시 */
      it('체크된 통 수 이상(1 ~ 28) 시 PATCH containers {새 통 수}를 멱등 키와 함께 보냄', async () => {
        const sub = uniqueSub('e04-adjust-send');
        const planId = await preparePlanWithContainers(sub, 5);

        const res = await patchContainerCount(sub, planId, 6);
        expect([200, 409]).toContain(res.status);
      });

      /**
       * 한 트랜잭션: 늘리면 "안 정함" 통 붙이기 / 줄이면 "안 정함" 통만 지우기 + 고친 이력(전·후 통 수, 시각)
       * 화면: 보낼 목록에서 지우고 판 사본을 서버 값으로 맞춤
       */
      it('성공(또는 이미 받은 멱등 키) 시 200 OK {새 통 목록, 진행 현황} 반환', async () => {
        const sub = uniqueSub('e04-adjust');
        const planId = await preparePlanWithContainers(sub, 5);
        const key = newIdempotencyKey();

        const res = await patchContainerCount(sub, planId, 6, key).expect(200);
        expectFields(res.body, CONTAINERS_RESPONSE_FIELDS);
        expect(res.body.progress.madeCount).toBe(6);

        const again = await patchContainerCount(sub, planId, 6, key).expect(200);
        expect(again.body.alreadyApplied).toBe(true);
      });

      /** 다른 기기에서 먼저 체크됨. 화면: 판 사본을 서버 값으로 되돌림 → "이미 체크한 n통보다 적게는 못 줄여요" */
      it('다른 기기에서 먼저 체크되어 체크된 통보다 적음 시 409 BELOW_CHECKED_COUNT {체크된 통 수} 반환', async () => {
        const sub = uniqueSub('e04-below');
        const planId = await preparePlanWithContainers(sub, 5);
        for (const id of [1, 2, 3]) {
          await postStatusChange(sub, planId, id, { newStatus: 'EATEN', method: 'AT_THE_TIME', pressedAt: nowIso() }).expect(200);
        }

        const res = await patchContainerCount(sub, planId, 2).expect(409);
        expectErrorShape(res.body, 'BELOW_CHECKED_COUNT');
        expect(res.body.context).toHaveProperty('checkedCount', 3);
      });

      /** 화면: 판 결과 고치기로 안내 (v1.1 UFR-PREP-350). 사전 조건: 끝난 판 */
      it('판이 이미 끝남 시 409 PLAN_ENDED 반환', async () => {
        const sub = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');
        const endedPlanId = fixtureInt('ENDED_PLAN_ID', 1);

        const res = await patchContainerCount(sub, endedPlanId, 6).expect(409);
        expectErrorShape(res.body, 'PLAN_ENDED');
      });
    });
  });
});
