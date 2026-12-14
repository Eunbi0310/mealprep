/**
 * 행위 계약: E03 레시피 고르기와 보관 방법 확인
 * (레시피 목록 · 재료 단추 · 보관 방법 · 소스 변주 · 내 메뉴 · 판 레시피 확정)
 *
 * - 원본: docs/design/sequence/outer/03-레시피고르기와보관방법확인.puml (UFR-RCP-010 ~ 040, UFR-PREP-130·140)
 * - API: R01 GET /api/recipes [조건부], R02 GET /api/recipes/{recipeId} [조건부], R03 GET /api/recipes/sauce-guides [v1.1],
 *        P13 POST .../guide-views [조건부], P07 POST .../my-menus (v1.0), P08 PUT .../recipes [v1.1]
 * - 분기 27개(alt 13 + else 10 + opt 4) = it() 27개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - /api/recipes/* 는 GET만, 로그인 없이 받음 (요청 상한만, 2026-12-11 확정)
 * - recipe-service는 메모리 사본(5분, 가정)을 먼저 쓰고 만료 때만 내용 파일을 읽음 (T13)
 * - 화면은 recipe-service 응답을 "연결 먼저, 끊겼을 때만 기기 사본"으로 씀
 * - prep-service와 recipe-service는 서로 부르지 않음. 레시피 번호·버전·이름은 화면이 넘김 (P2)
 * - 판에 복사한 이름 문구로 보이므로 recipe-service가 멈추거나 내용이 바뀌어도 이 판의 통 이름은 그대로 (NFR-A3)
 * - v1.0에서는 판 레시피 확정 대신 E04 UFR-PREP-155 통마다 메뉴 붙이기로 대신함
 * - 끼니 체크·오늘 화면은 recipe-service 멈춤의 영향 없음 (NFR-RCP-020)
 */
import {
  api,
  bearer,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  expectVerifiedTextRule,
  fixture,
  fixtureInt,
  GUIDE_VIEW_FIELDS,
  newIdempotencyKey,
  nowIso,
  screenOnly,
  signUpAndStartPlan,
  uniqueSub,
} from './_helpers';

const RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
const RECIPE_VERSION = fixtureInt('RECIPE_CURRENT_VERSION', 3);
const UNVERIFIED_RECIPE_ID = fixture('RECIPE_ID_UNVERIFIED', 'gyeran-jangjorim');

const postMyMenu = (sub: string, planId: number, name: string, key = newIdempotencyKey()) =>
  api()
    .post(`/api/prep/plans/${planId}/my-menus`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key)
    .send({ name });

describe('E03 레시피 고르기와 보관 방법 확인 - 외부 시퀀스 다이어그램 (레시피 목록 · 재료 단추 · 보관 방법 · 소스 변주 · 내 메뉴 · 판 레시피 확정)', () => {
  describe('[조건부] 1. 레시피 목록 보기 (조건부) [UFR-RCP-010]', () => {
    /** Cache-Aside: 메모리 사본이 5분 지나면 내용 파일(현재 버전)을 읽음. 로그인 없이 부름 */
    it('메모리 사본이 5분 지남 옵션 활성화 시 내용 파일을 다시 읽고 200 레시피 목록 반환', async () => {
      const res = await api().get('/api/recipes').expect(200);

      expectFields(res.body, { recipes: 'array', filtered: 'boolean', noMatch: 'boolean', contentVersion: 'string' });
    });

    it('내용 파일 읽기 성공 시 레시피·보관 문구·출처·내용 버전으로 200 반환', async () => {
      const res = await api().get('/api/recipes').expect(200);

      for (const r of res.body.recipes) {
        expectFields(r, {
          recipeId: 'string',
          version: 'number',
          name: 'string',
          sponsored: 'boolean',
          storageVerified: 'boolean',
          ingredients: 'array',
        });
      }
    });

    /** 오류여도 마지막 읽은 내용으로 계속. 사전 조건: 한 번 읽은 뒤 내용 파일을 못 읽게 함 */
    it('내용 파일 읽기 실패 시 마지막 읽은 내용으로 계속해 200 반환', async () => {
      const res = await api().get('/api/recipes').expect(200);

      expect(typeof res.body.contentVersion).toBe('string');
    });

    /** 화면: 레시피 목록 ("협찬" 표시, 협찬 아닌 레시피 늘 함께, 보관 확인 칩) */
    it('목록 받음 시 협찬 아닌 레시피가 늘 함께 있는 목록 반환', async () => {
      const res = await api().get('/api/recipes').expect(200);

      const sponsoredOnly = (res.body.recipes as Array<{ sponsored: boolean }>).every((r) => r.sponsored);
      expect(sponsoredOnly).toBe(false);
    });

    /** 화면: "지금은 목록을 볼 수 없어요" + "내 메뉴 이름 적기" 버튼 (기기 사본도 없음). 사전 조건: recipe-service 멈춤 */
    it('recipe-service 멈춤·5xx·끊김(기기 사본도 없음) 시 서버 실패 응답이고 화면은 내 메뉴 이름 적기로 안내', async () => {
      const res = await api().get('/api/recipes');

      expectServerFailure(res);
    });
  });

  describe('[v1.2] 2. 재료 단추 거르개 (v1.2) [UFR-RCP-020]', () => {
    /** 재료 단추 누르기 (1 ~ 3개) */
    it('재료 단추로 거르기 옵션 활성화 시 고른 재료로 목록을 다시 받음', async () => {
      const res = await api().get('/api/recipes').query({ ingredients: '계란' }).expect(200);

      expect(res.body.filtered).toBe(true);
    });

    /** 화면: "3개까지 고를 수 있어요" (보내지 않음) */
    it('4개째를 누름 시 보내지 않고 3개까지 안내', screenOnly);

    describe('1 ~ 3개', () => {
      /**
       * 재료 칸이 똑같이 맞는 확인된 레시피만 (누른 재료 저장 0건)
       * 화면: 기기에 "이 판에서 재료 단추 씀" 표시 하나만 둠 (누른 재료는 두지 않음)
       */
      it('1 ~ 3개 시 GET /api/recipes?ingredients= 에 200 걸러진 목록 반환', async () => {
        const res = await api().get('/api/recipes').query({ ingredients: '계란,양파' }).expect(200);

        expect(res.body.filtered).toBe(true);
        expect(res.body.appliedIngredients).toEqual(['계란', '양파']);
      });

      it('맞는 레시피 있음 시 걸러진 레시피 목록(noMatch=false) 반환', async () => {
        const res = await api().get('/api/recipes').query({ ingredients: '양파' }).expect(200);

        expect(res.body.noMatch).toBe(false);
        expect(res.body.recipes.length).toBeGreaterThan(0);
      });

      /** 화면: "이 재료로는 아직 레시피가 없어요" + 전체 목록 */
      it('맞는 레시피 없음 시 noMatch=true와 전체 목록 반환', async () => {
        const res = await api()
          .get('/api/recipes')
          .query({ ingredients: fixture('RECIPE_NO_MATCH_INGREDIENT', '없는재료') })
          .expect(200);

        expect(res.body.noMatch).toBe(true);
        expect(res.body.recipes.length).toBeGreaterThan(0);
      });
    });
  });

  describe('[조건부] 3. 보관 방법 표시 [UFR-RCP-030]', () => {
    it('메모리 사본이 5분 지남 옵션 활성화 시 내용 파일을 다시 읽고 200 레시피 상세 반환', async () => {
      const res = await api().get(`/api/recipes/${RECIPE_ID}`).expect(200);

      expectFields(res.body, { recipeId: 'string', version: 'number', name: 'string', storage: 'object', contentVersion: 'string' });
    });

    /** 화면: 보관 방법 (내용 파일 문구 그대로) + 출처·발행일·확인한 날짜 */
    it('공식 자료로 확인된 메뉴 시 보관 문구 그대로와 출처·발행일·확인 날짜(VERIFIED) 반환', async () => {
      const res = await api().get(`/api/recipes/${RECIPE_ID}`).expect(200);

      expect(res.body.storage.fridge.status).toBe('VERIFIED');
      expectVerifiedTextRule(res.body.storage.fridge);
    });

    /** 화면: "보관 방법 확인 안 됨" + "공통 보관 안내는 만든 통 기록 화면에 있어요" (셋 중 하나라도 빠지면) */
    it('확인 안 된 메뉴 시 문구 없이 UNVERIFIED("확인 안 됨") 반환', async () => {
      const res = await api().get(`/api/recipes/${UNVERIFIED_RECIPE_ID}`).expect(200);

      const statuses = ['portioning', 'fridge', 'freezer'].map((k) => res.body.storage[k].status);
      expect(statuses).toContain('UNVERIFIED');
    });

    /** 화면: 그 칸만 "지금은 볼 수 없어요". 사전 조건: recipe-service 멈춤 */
    it('recipe-service 멈춤·끊김 시 서버 실패 응답이고 화면은 그 칸만 볼 수 없음 표시', async () => {
      const res = await api().get(`/api/recipes/${RECIPE_ID}`);

      expectServerFailure(res);
    });
  });

  describe('[조건부] 3-1. 안내 열람 기록 보내기 (판이 있을 때만, 보낼 목록) [UFR-RCP-030] [UFR-RCP-020]', () => {
    describe('판 번호 있음 (판 시작 뒤)', () => {
      /**
       * 보낼 목록에 {안내 종류 "보관 방법"(레시피 번호·버전, 연 시각), "재료 단추 씀"(있으면), 멱등 키}
       * 기록마다 한 요청 (04·06과 같은 경로). "재료 단추 씀"은 판마다 1개. 응답 받으면 보낼 목록에서 지움
       */
      it('판 번호 있음 시 POST guide-views에 201 Created(이미 받은 키면 200 이미 반영됨) 반환', async () => {
        const sub = uniqueSub('e03-guide-view');
        const planId = await signUpAndStartPlan(sub);
        const key = newIdempotencyKey();
        const body = { kind: 'STORAGE_METHOD', recipeId: RECIPE_ID, recipeVersion: RECIPE_VERSION, openedAt: nowIso() };

        const first = await api()
          .post(`/api/prep/plans/${planId}/guide-views`)
          .set('Authorization', bearer(sub))
          .set('Idempotency-Key', key)
          .send(body)
          .expect(201);
        expectFields(first.body, GUIDE_VIEW_FIELDS);

        const again = await api()
          .post(`/api/prep/plans/${planId}/guide-views`)
          .set('Authorization', bearer(sub))
          .set('Idempotency-Key', key)
          .send(body)
          .expect(200);
        expect(again.body.alreadyApplied).toBe(true);
      });

      /** 화면: 보낼 목록에 남김. 다시 연결되면 토큰을 새로 받아(T16) 다시 보냄 (E05 6장). 아래는 401 경우 */
      it('끊김·401·5xx 시 보낼 목록에 남기고 다시 연결 때 다시 보냄', async () => {
        const res = await api()
          .post('/api/prep/plans/1/guide-views')
          .set('Idempotency-Key', newIdempotencyKey())
          .send({ kind: 'STORAGE_METHOD', recipeId: RECIPE_ID, recipeVersion: RECIPE_VERSION, openedAt: nowIso() });

        expectGatewayUnauthorized(res);
      });
    });

    /** 화면: 기록하지 않고 재료 단추 씀 표시도 지움 (서버 호출 없음) */
    it('가입 전 둘러보기(판 없음) 시 기록하지 않고 재료 단추 씀 표시도 지움', screenOnly);
  });

  describe('[v1.1] 4. 소스 변주 방식 고르기 (v1.1) [UFR-RCP-040]', () => {
    /** 화면: 소스 변주 방법과 소스 보관 방법 → 고른 방식을 판 레시피 확정 때 넘길 값으로 둠 (안 골라도 다음으로 감) */
    it('소스 방식 고르기 옵션 활성화 시 200 OK {변주 방법, 소스 보관 문구, 협찬 표시} 반환', async () => {
      const res = await api().get('/api/recipes/sauce-guides').query({ method: 'b' }).expect(200);

      expectFields(res.body, { method: 'string', howTo: 'array', sauces: 'array', contentVersion: 'string' });
    });

    /** 화면: 그 칸만 "지금은 볼 수 없어요" (방식 고르기는 그대로 둠). 사전 조건: recipe-service 멈춤 */
    it('recipe-service 멈춤·끊김 시 서버 실패 응답이고 방식 고르기는 그대로 둠', async () => {
      const res = await api().get('/api/recipes/sauce-guides').query({ method: 'b' });

      expectServerFailure(res);
    });
  });

  describe('5. 내 메뉴 이름 적기 [UFR-PREP-130]', () => {
    /** 화면: "메뉴 이름을 한 글자 이상 적어 주세요" / "20자까지 적을 수 있어요" (보내지 않음). 건강 정보 적지 않음 안내 늘 보임 */
    it('빈 이름 또는 21자 이상 시 보내지 않고 글자 수 안내', screenOnly);

    describe('1 ~ 20자', () => {
      /** 본인 판에 내 메뉴 이름 넣기 (레시피 목록과 섞이지 않음) */
      it('1 ~ 20자 시 POST my-menus 를 멱등 키와 함께 보냄', async () => {
        const sub = uniqueSub('e03-mymenu-send');
        const planId = await signUpAndStartPlan(sub);

        const res = await postMyMenu(sub, planId, '엄마표 김치볶음');
        expect([200, 201]).toContain(res.status);
      });

      /** 화면: 내 메뉴가 고르기 목록에 보임, 보관 방법 "확인 안 됨" */
      it('내 메뉴 이름 적힘 시 201 Created {내 메뉴 번호, 보관 방법 UNVERIFIED} 반환', async () => {
        const sub = uniqueSub('e03-mymenu');
        const planId = await signUpAndStartPlan(sub);

        const res = await postMyMenu(sub, planId, '닭가슴살 볶음').expect(201);
        expectFields(res.body, { alreadyApplied: 'boolean', myMenuId: 'number', name: 'string', storageInfo: 'string' });
        expect(res.body.storageInfo).toBe('UNVERIFIED');
      });

      it('범위 밖(화면 검사를 거치지 않은 요청) 시 400 {1 ~ 20자} 반환', async () => {
        const sub = uniqueSub('e03-mymenu-range');
        const planId = await signUpAndStartPlan(sub);

        const res = await postMyMenu(sub, planId, '가'.repeat(21)).expect(400);
        expectErrorShape(res.body, ['VALIDATION_ERROR', 'OUT_OF_RANGE']);
      });

      /** 화면: "저장하지 못했어요. 다시 눌러 주세요" (적은 이름은 칸에 그대로). 사전 조건: prep-service 멈춤 */
      it('끊김·5xx 시 서버 실패 응답이고 적은 이름은 칸에 그대로', async () => {
        const res = await postMyMenu(uniqueSub('e03-mymenu-down'), 1, '도시락');

        expectServerFailure(res);
      });
    });
  });

  describe('[v1.1] 6. 이번 판 레시피 확정 (v1.1) [UFR-PREP-140]', () => {
    /** 화면: 건너뛰기로 보고 만든 통 기록(E04)으로 감 (서버 호출 없음) */
    it('하나도 고르지 않음 시 서버 호출 없이 만든 통 기록으로 감', screenOnly);

    /**
     * 목록 전체 덮어쓰기라 멱등 키 없음. 레시피 번호·버전·이름 문구는 recipe-service 응답에서 꺼냄
     * prep-service는 형식만 검사하고 recipe-service를 부르지 않음. 화면: 오늘 판 사본에 판 레시피 반영 → E04
     */
    it('1개 이상 고름 시 PUT recipes에 200 OK {판 레시피 목록} 반환', async () => {
      const sub = uniqueSub('e03-recipes');
      const planId = await signUpAndStartPlan(sub);

      const res = await api()
        .put(`/api/prep/plans/${planId}/recipes`)
        .set('Authorization', bearer(sub))
        .send({
          recipes: [{ recipeId: RECIPE_ID, recipeVersion: RECIPE_VERSION, name: '제육볶음' }],
          myMenuIds: [],
          sauceMethod: 'B',
        })
        .expect(200);
      expectFields(res.body, { recipes: 'array', myMenuIds: 'array', sauceMethod: 'string' });
    });

    /** 화면: "레시피를 정하지 못했어요. 다시 눌러 주세요" (같은 목록을 다시 보냄). 사전 조건: prep-service 멈춤 */
    it('끊김·5xx 시 서버 실패 응답이고 같은 목록을 다시 보냄', async () => {
      const res = await api()
        .put('/api/prep/plans/1/recipes')
        .set('Authorization', bearer(uniqueSub('e03-recipes-down')))
        .send({ recipes: [], myMenuIds: [], sauceMethod: 'NONE' });

      expectServerFailure(res);
    });
  });
});
