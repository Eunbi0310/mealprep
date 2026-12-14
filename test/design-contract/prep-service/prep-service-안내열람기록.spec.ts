/**
 * 행위 계약: prep-service-안내열람기록.puml → P13 POST /api/prep/plans/{planId}/guide-views (조건부)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03: 솔루션 2 통과 때만 v1.1 첫 묶음).
 * 분기(alt/else/opt) 11개 = it() 11개. "재료 단추 씀" 분기는 [v1.2]
 *
 * 설계 규칙 (note → 주석)
 * - 보낼 목록 경로: 화면은 기기에 먼저 넣고 보냄. 끊기면 같은 멱등 키로 다시 보냄 (결정 5). 지표용 기록 (NFR-C15)
 * - recipe-service를 부르지 않음. 레시피 번호·버전·안내 번호는 화면이 넘긴 값 그대로 남김 (P2)
 * - 종류별 필수 값: 보관 방법 = 레시피 번호·버전, 보관 다시 보기 = 판 번호·연 시각만,
 *   같은 재료 다른 한 끼 = 안내 번호·통 번호, 재료 단추 씀 = 누른 재료는 받지 않음 (값 0개)
 * - 연 시각이 지금보다 크게 앞섬(가정 10분 넘게) → 400
 * - 판 끝남이어도 받음 (끊긴 동안 연 기록이 판 끝 뒤에 늦게 올 수 있음). 통 번호는 값으로만 남김
 * - 가입 전 둘러보기(판 없음)에서는 화면이 이 경로를 부르지 않음. 열람 기록은 탈퇴 때 지울 목록에 듦
 */
import {
  PREP,
  postAs,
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

const guideViews = (planId: number): string => `${PREP}/plans/${planId}/guide-views`;

const STORAGE_VIEW = { kind: 'STORAGE_METHOD', recipeId: 'rcp-012', recipeVersion: 3, openedAt: '2026-12-15T12:00:00+09:00' };
const FILTER_USED = { kind: 'INGREDIENT_FILTER_USED', openedAt: '2026-12-15T12:00:00+09:00' };

describe('[조건부] prep-service - 안내 열람 기록 (P13 보관 방법 · 보관 다시 보기 · 같은 재료 다른 한 끼 · 재료 단추 씀)', () => {
  describe('1. 요청 받기·형식 검사', () => {
    it('필수 값 빠짐·종류 밖 값·누른 재료가 실려 옴 시 400 반환 (화면은 보낼 목록에서 지움)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(guideViews(p.planId), m.sub, idemKey())
        .send({ kind: 'STORAGE_METHOD', openedAt: '2026-12-15T12:00:00+09:00' })
        .expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      await postAs(guideViews(p.planId), m.sub, idemKey()).send({ ...FILTER_USED, ingredients: ['닭가슴살'] }).expect(400);
    });
  });

  describe('2. 한 트랜잭션: 멱등 키 → 판 확인 → 기록 넣기', () => {
    it('이미 받은 멱등 키 (보낼 목록 재전송) 시 200 OK와 이미 반영됨 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const key = idemKey();
      await postAs(guideViews(p.planId), m.sub, key).send(STORAGE_VIEW).expect(201);
      const again = await postAs(guideViews(p.planId), m.sub, key).send(STORAGE_VIEW).expect(200);
      expectIdempotent(again.body, true);
      expect(await readRows('guide_views', { plan_id: p.planId })).toHaveLength(1);
    });

    it('판 없음 (남의 판 포함) 시 404 PLAN_NOT_FOUND 반환 (화면은 보낼 목록에서 지움)', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(guideViews(other.planId), m.sub, idemKey()).send(STORAGE_VIEW).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    describe('[v1.2] 재료 단추 씀 (판마다 1개)', () => {
      it('안내 종류 "재료 단추 씀" (v1.2, 판마다 1개) 시 이 판에 같은 기록이 있는지 확인함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        await postAs(guideViews(p.planId), m.sub, idemKey()).send(FILTER_USED).expect(201);
        expect(await readRows('guide_views', { plan_id: p.planId, kind: 'INGREDIENT_FILTER_USED' })).toHaveLength(1);
      });

      it('"재료 단추 씀"이 이미 있음 시 새 기록을 넣지 않음 (판 번호 + 종류 고유 제약)', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        await postAs(guideViews(p.planId), m.sub, idemKey()).send(FILTER_USED).expect(201);
        await postAs(guideViews(p.planId), m.sub, idemKey()).send(FILTER_USED);
        expect(await readRows('guide_views', { plan_id: p.planId, kind: 'INGREDIENT_FILTER_USED' })).toHaveLength(1);
      });
    });

    it('그 밖 시 판 번호·안내 종류·레시피 번호·버전·안내 번호·통 번호·연 시각으로 열람 기록 한 줄을 넣음 (판 끝남이어도 받음)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
      await postAs(guideViews(p.planId), m.sub, idemKey()).send(STORAGE_VIEW).expect(201);
      const rows = await readRows('guide_views', { plan_id: p.planId });
      expect(rows[0]).toEqual(expect.objectContaining({ kind: 'STORAGE_METHOD', recipe_id: 'rcp-012', recipe_version: 3 }));
    });

    it('같은 키가 동시에 먼저 들어감 시 되돌리고 200 OK와 이미 반영됨 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const key = idemKey();
      await givenConcurrentIdempotencyInsert(m.sub, key);
      const res = await postAs(guideViews(p.planId), m.sub, key).send(STORAGE_VIEW).expect(200);
      expectIdempotent(res.body, true);
    });

    it('처음 넣음 시 멱등 키와 응답 요약 {201}을 남기고 커밋', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const key = idemKey();
      await postAs(guideViews(p.planId), m.sub, key).send(STORAGE_VIEW).expect(201);
      const rows = await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key });
      expect(rows[0].status_code).toBe(201);
    });

    it('저장소 오류 시 되돌리고 500 INTERNAL_ERROR 반환 (화면은 보낼 목록에 남겨 재전송)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      await givenStoreFailure();
      const res = await postAs(guideViews(p.planId), m.sub, idemKey()).send(STORAGE_VIEW).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    describe('[v1.2] 이미 있던 재료 단추 씀 응답', () => {
      it('이미 있던 "재료 단추 씀" 시 200 OK와 이미 반영됨 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        await postAs(guideViews(p.planId), m.sub, idemKey()).send(FILTER_USED).expect(201);
        const res = await postAs(guideViews(p.planId), m.sub, idemKey()).send(FILTER_USED).expect(200);
        expectIdempotent(res.body, true);
      });
    });

    it('기록됨 시 201 Created 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(guideViews(p.planId), m.sub, idemKey())
        .send({ kind: 'SAME_INGREDIENT_OTHER_MEAL', guideId: 'flv-003', containerId: 1, openedAt: '2026-12-15T12:00:00+09:00' })
        .expect(201);
      expectIdempotent(res.body, false);
    });
  });
});
