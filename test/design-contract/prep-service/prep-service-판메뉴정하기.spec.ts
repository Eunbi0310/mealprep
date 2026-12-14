/**
 * 행위 계약: prep-service-판메뉴정하기.puml → P07 POST /api/prep/plans/{planId}/my-menus, P08 PUT .../recipes (v1.1)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 16개 = it() 16개
 *
 * 설계 규칙 (note → 주석)
 * - 공통: 판은 "판 번호 + 회원 번호"로만 찾음. 남의 판이면 없는 판과 같이 404 (SC1)
 * - 두 경로 모두 보낼 목록이 아니라 응답을 기다림 (결정 5). recipe-service는 부르지 않음 (P2)
 * - 내 메뉴 이름은 앞뒤 빈칸 뺀 길이 1 ~ 20자 (SC8). 이름 칸만 받음, 건강 정보 칸 0개 (SC2). 보관 방법은 늘 "확인 안 됨"
 * - P08은 PUT 목록 전체 덮어쓰기라 멱등 키 없음 (R9). 레시피가 실제로 있는지·버전이 맞는지는 묻지 않음 (형식만)
 * - 판에 복사한 이름 문구로 보이므로 recipe-service가 바뀌어도 이 판의 이름은 그대로 (NFR-A3)
 * - 이미 통에 붙인 메뉴(P09에서 복사)는 판 레시피를 바꿔도 그대로 둠 (가정). v1.0에는 P08이 없고 P09로 대신함
 */
import {
  PREP,
  postAs,
  putAs,
  idemKey,
  givenMember,
  givenPlan,
  givenOtherMembersPlan,
  givenStoreFailure,
  givenConcurrentIdempotencyInsert,
  readRows,
  expectError,
  expectIdempotent,
} from './_helpers';

const myMenus = (planId: number): string => `${PREP}/plans/${planId}/my-menus`;
const recipes = (planId: number): string => `${PREP}/plans/${planId}/recipes`;

/* eslint-disable @typescript-eslint/no-explicit-any */
function expectMyMenuResponse(b: any): void {
  expectIdempotent(b);
  expect(b).toHaveProperty('myMenuId');
  expect(b).toHaveProperty('name');
  expect(b).toHaveProperty('storageInfo', 'UNVERIFIED');
  expect(typeof b.myMenuId).toBe('number');
  expect(typeof b.name).toBe('string');
}

const RECIPE_BODY = {
  recipes: [{ recipeId: 'rcp-012', recipeVersion: 3, name: '닭가슴살 카레' }],
  myMenuIds: [] as number[],
  sauceMethod: 'A',
};

describe('prep-service - 판 메뉴 정하기 (P07 내 메뉴 이름 적기 · P08 이번 판 레시피 확정)', () => {
  describe('1. 내 메뉴 이름 적기 (P07) [UFR-PREP-130]', () => {
    it('빈 이름 또는 21자 이상 (화면 검사를 거치지 않은 요청) 시 400 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '가'.repeat(21) }).expect(400);
      expectError(res.body);
      expect(['VALIDATION_ERROR', 'OUT_OF_RANGE']).toContain(res.body.code);
      await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '   ' }).expect(400);
    });

    it('이미 받은 멱등 키 (다시 누름) 시 200 OK와 이미 반영됨·같은 내 메뉴 번호 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const key = idemKey();
      const first = await postAs(myMenus(p.planId), m.sub, key).send({ name: '엄마표 제육' }).expect(201);
      const again = await postAs(myMenus(p.planId), m.sub, key).send({ name: '엄마표 제육' }).expect(200);
      expectMyMenuResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
      expect(again.body.myMenuId).toBe(first.body.myMenuId);
    });

    it('판 없음 (남의 판 포함) 시 404 PLAN_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'BEFORE_RECORD' });
      const res = await postAs(myMenus(other.planId), m.sub, idemKey()).send({ name: '엄마표 제육' }).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    it('판 끝남 시 되돌리고 409 PLAN_ENDED 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
      const res = await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '엄마표 제육' }).expect(409);
      expectError(res.body, 'PLAN_ENDED');
    });

    it('판 끝 전 ("통 기록 전"·"진행 중") 시 본인 판에만 딸린 내 메뉴를 보관 방법 "확인 안 됨"으로 만듦', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '  엄마표 제육  ' }).expect(201);
      const rows = await readRows('my_menus', { plan_id: p.planId });
      expect(rows).toHaveLength(1);
      expect(rows[0].storage_info).toBe('UNVERIFIED');
      expect(res.body.name).toBe('엄마표 제육');
    });

    it('같은 키가 동시에 먼저 들어감 시 되돌리고 먼저 들어간 응답을 읽어 200 OK 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const key = idemKey();
      await givenConcurrentIdempotencyInsert(m.sub, key);
      const res = await postAs(myMenus(p.planId), m.sub, key).send({ name: '엄마표 제육' }).expect(200);
      expect(res.body.alreadyApplied).toBe(true);
    });

    it('처음 넣음 시 멱등 키와 응답 요약 {201, 내 메뉴 번호}을 남기고 커밋', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const key = idemKey();
      await postAs(myMenus(p.planId), m.sub, key).send({ name: '엄마표 제육' }).expect(201);
      const rows = await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key });
      expect(rows).toHaveLength(1);
    });

    it('저장소 오류 시 되돌리고 500 INTERNAL_ERROR 반환 (화면은 같은 멱등 키로 다시 누름)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      await givenStoreFailure();
      const res = await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '엄마표 제육' }).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    it('적힘 시 201 Created와 내 메뉴 번호·보관 방법 "확인 안 됨" 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await postAs(myMenus(p.planId), m.sub, idemKey()).send({ name: '엄마표 제육' }).expect(201);
      expectMyMenuResponse(res.body);
      expect(res.body.alreadyApplied).toBe(false);
    });
  });

  describe('[v1.1] 2. 이번 판 레시피 확정 (P08, v1.1) [UFR-PREP-140]', () => {
    it('빈 목록·겹침·길이 넘음 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await putAs(recipes(p.planId), m.sub).send({ ...RECIPE_BODY, recipes: [] }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    it('판 없음 (남의 판 포함) 시 404 PLAN_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'BEFORE_RECORD' });
      const res = await putAs(recipes(other.planId), m.sub).send(RECIPE_BODY).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    it('판 끝남 시 되돌리고 409 PLAN_ENDED 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
      const res = await putAs(recipes(p.planId), m.sub).send(RECIPE_BODY).expect(409);
      expectError(res.body, 'PLAN_ENDED');
    });

    it('내 메뉴 번호가 이 판의 것이 아님 시 되돌리고 400 OUT_OF_RANGE 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await putAs(recipes(p.planId), m.sub).send({ ...RECIPE_BODY, myMenuIds: [999999] }).expect(400);
      expectError(res.body, 'OUT_OF_RANGE');
    });

    it('판 끝 전 시 판 레시피 목록을 통째로 바꾸고 소스 방식을 남김 (같은 목록 두 번이면 같은 결과)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      await putAs(recipes(p.planId), m.sub).send(RECIPE_BODY).expect(200);
      await putAs(recipes(p.planId), m.sub).send(RECIPE_BODY).expect(200);
      expect(await readRows('plan_recipes', { plan_id: p.planId })).toHaveLength(1);
      const plans = await readRows('plans', { plan_id: p.planId });
      expect(plans[0].sauce_method).toBe('A');
    });

    it('저장소 오류 시 되돌리고 500 INTERNAL_ERROR 반환 (화면은 같은 목록을 다시 보냄)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      await givenStoreFailure();
      const res = await putAs(recipes(p.planId), m.sub).send(RECIPE_BODY).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    it('정해짐 시 200 OK와 판 레시피 목록·내 메뉴 번호·소스 방식 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await putAs(recipes(p.planId), m.sub).send(RECIPE_BODY).expect(200);
      expect(res.body).toHaveProperty('recipes');
      expect(res.body).toHaveProperty('myMenuIds');
      expect(res.body).toHaveProperty('sauceMethod', 'A');
      expect(res.body.recipes[0]).toEqual({ recipeId: 'rcp-012', recipeVersion: 3, name: '닭가슴살 카레' });
    });
  });
});
