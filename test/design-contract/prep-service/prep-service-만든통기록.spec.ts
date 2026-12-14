/**
 * 행위 계약: prep-service-만든통기록.puml → P09 POST /api/prep/plans/{planId}/containers, P10 PATCH 같은 경로
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 25개 = it() 25개
 * (loop "통 목록마다"·"늘린 수만큼"은 분기 수에 넣지 않고 해당 it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - 두 경로 모두 보낼 목록 경로 (기기 먼저 저장, 끊기면 같은 멱등 키로 재전송, 결정 5)
 * - 통 번호 규칙 [가정]: 판 안 번호 1부터. 처음 기록은 1 ~ n 빠짐·겹침 없이. 늘릴 때 지금까지 쓴 가장 큰 번호 + 1부터,
 *   줄일 때 "안 정함" 통 중 번호가 큰 것부터 지움. 지운 번호는 다시 쓰지 않음 (last_container_id)
 * - 입력 검사: 통 수 1 ~ 28 정수, 통 목록 개수 = 통 수, 메뉴는 선택(레시피 또는 내 메뉴 중 하나만), 레시피 이름 상한 가정 40자
 * - 통 수 = 통 목록 개수, "안 정함" 통만 지움을 한 트랜잭션 안에서 Plan이 지킴 (NFR-C1·C7)
 * - 만든 통 수가 소비 완료율의 분모 (NFR-C3). 시험 예: 통 수 5 → 6, 5통 먹음 → 83%
 * - 공통 보관 안내 3줄은 화면이 recipe-service에서 따로 받음 (이 경로와 묶지 않음)
 */
import {
  PREP,
  postAs,
  patchAs,
  idemKey,
  givenMember,
  givenPlan,
  givenOtherMembersPlan,
  givenStoreFailure,
  givenConcurrentIdempotencyInsert,
  readRows,
  expectError,
  expectContainersResponse,
} from './_helpers';

const containers = (planId: number): string => `${PREP}/plans/${planId}/containers`;

function recordBody(n: number, menu?: Record<string, unknown>): Record<string, unknown> {
  return {
    containerCount: n,
    containers: Array.from({ length: n }, (_, i) => ({
      containerId: i + 1,
      mealDayOrder: Math.min(i + 1, 5),
      menu: i === 0 && menu ? menu : null,
    })),
  };
}

const FIVE_DAYS = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];

describe('prep-service - 만든 통 기록 (P09 만든 통 수 기록·통마다 메뉴 붙이기 · P10 만든 통 수 고치기)', () => {
  describe('1. 만든 통 수 기록 (P09) [UFR-PREP-150] [UFR-PREP-155]', () => {
    it('범위 밖 (0, 29, 번호 빠짐) 시 400 OUT_OF_RANGE 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(29)).expect(400);
      expectError(res.body, 'OUT_OF_RANGE');
      await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(0)).expect(400);
    });

    it('이미 받은 멱등 키 (보낼 목록 재전송) 시 200 OK와 이미 반영됨·같은 통 목록·진행 현황 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const key = idemKey();
      await postAs(containers(p.planId), m.sub, key).send(recordBody(5)).expect(201);
      const again = await postAs(containers(p.planId), m.sub, key).send(recordBody(5)).expect(200);
      expectContainersResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
      expect(again.body.containers).toHaveLength(5);
    });

    it('판 없음 (남의 판 포함) 시 404 PLAN_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const res = await postAs(containers(other.planId), m.sub, idemKey()).send(recordBody(5)).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    it('판 끝남 시 되돌리고 409 PLAN_ENDED 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', noContainerRecord: true, mealDates: FIVE_DAYS });
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(5)).expect(409);
      expectError(res.body, 'PLAN_ENDED');
    });

    it('이미 통이 기록됨 (다른 기기에서 다른 멱등 키로 먼저 기록) 시 409 CONTAINERS_ALREADY_RECORDED와 지금 통 목록 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: FIVE_DAYS, statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(5)).expect(409);
      expectError(res.body, 'CONTAINERS_ALREADY_RECORDED');
      expect(res.body.context).toHaveProperty('containers');
      expect(res.body.context).toHaveProperty('progress');
      expect(res.body.context.containers).toHaveLength(3);
    });

    it('먹을 날 순서가 이 판 먹을 날 수를 넘음 또는 내 메뉴 번호가 이 판의 것이 아님 시 되돌리고 400 OUT_OF_RANGE 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: ['2026-12-14', '2026-12-15'] });
      const body = { containerCount: 1, containers: [{ containerId: 1, mealDayOrder: 3, menu: null }] };
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(body).expect(400);
      expectError(res.body, 'OUT_OF_RANGE');
      const other = await givenOtherMembersPlan({ state: 'BEFORE_RECORD', myMenuNames: ['남의 메뉴'] });
      const foreignMenu = { myMenuId: other.myMenuIds[0] };
      await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(1, foreignMenu)).expect(400);
    });

    it('"통 기록 전" 시 통마다 "안 정함" 통을 만들고 통 수 = 통 목록 개수, 상태 "진행 중"으로 바꿈', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(5)).expect(201);
      /** loop 통 목록마다: 통 줄 n개, 모두 "안 정함". last_container_id = n */
      const rows = await readRows('containers', { plan_id: p.planId });
      expect(rows).toHaveLength(5);
      expect(rows.every((r) => r.status === 'UNDECIDED')).toBe(true);
      const plans = await readRows('plans', { plan_id: p.planId });
      expect(plans[0].status).toBe('IN_PROGRESS');
      expect(plans[0].last_container_id).toBe(5);
    });

    it('메뉴를 붙임 옵션 활성화 시 레시피 번호·그때의 버전·이름 문구 또는 내 메뉴 번호와 이름을 통에 복사', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const recipeMenu = { recipeId: 'rcp-012', recipeVersion: 3, recipeName: '닭가슴살 카레' };
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(2, recipeMenu)).expect(201);
      const first = res.body.containers.find((c: { containerId: number }) => c.containerId === 1);
      expect(first.menu).toEqual(expect.objectContaining({ kind: 'RECIPE', recipeId: 'rcp-012', recipeVersion: 3, name: '닭가슴살 카레' }));
    });

    it('같은 키가 동시에 먼저 들어감 시 되돌리고 먼저 들어간 응답을 읽어 200 OK·이미 반영됨 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const key = idemKey();
      await givenConcurrentIdempotencyInsert(m.sub, key);
      const res = await postAs(containers(p.planId), m.sub, key).send(recordBody(5)).expect(200);
      expect(res.body.alreadyApplied).toBe(true);
    });

    it('처음 넣음 시 멱등 키와 응답 요약 {201, 통 목록}을 남기고 커밋', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const key = idemKey();
      await postAs(containers(p.planId), m.sub, key).send(recordBody(5)).expect(201);
      const rows = await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key });
      expect(rows[0].status_code).toBe(201);
    });

    it('저장소 오류 시 되돌리고 500 INTERNAL_ERROR 반환 (화면은 보낼 목록에 남겨 같은 멱등 키로 재전송)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      await givenStoreFailure();
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(5)).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
      expect(await readRows('containers', { plan_id: p.planId })).toHaveLength(0);
    });

    it('기록됨 시 201 Created와 통 목록·진행 현황 "5통 중 0통 먹음" 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD', mealDates: FIVE_DAYS });
      const res = await postAs(containers(p.planId), m.sub, idemKey()).send(recordBody(5)).expect(201);
      expectContainersResponse(res.body);
      expect(res.body.alreadyApplied).toBe(false);
      expect(res.body.progress).toEqual({ madeCount: 5, eatenCount: 0, remainingCount: 5 });
    });
  });

  describe('2. 만든 통 수 고치기 (P10) [UFR-PREP-160]', () => {
    it('범위 밖 시 400 "1통부터 28통까지" 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 0 }).expect(400);
      expectError(res.body);
      expect(['VALIDATION_ERROR', 'OUT_OF_RANGE']).toContain(res.body.code);
    });

    it('이미 받은 멱등 키 (보낼 목록 재전송) 시 200 OK와 이미 반영됨·통 목록·진행 현황 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
      const key = idemKey();
      await patchAs(containers(p.planId), m.sub, key).send({ containerCount: 3 }).expect(200);
      const again = await patchAs(containers(p.planId), m.sub, key).send({ containerCount: 3 }).expect(200);
      expectContainersResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
      expect(await readRows('containers', { plan_id: p.planId })).toHaveLength(3);
    });

    it('판 없음 (남의 판 포함) 시 404 PLAN_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await patchAs(containers(other.planId), m.sub, idemKey()).send({ containerCount: 2 }).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    it('판 끝남 (판 끝 판정 뒤) 시 되돌리고 409 PLAN_ENDED 반환 (화면은 판 결과 고치기로 안내)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'EATEN'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 3 }).expect(409);
      expectError(res.body, 'PLAN_ENDED');
    });

    it('"통 기록 전" (보낼 목록 차례가 지켜지면 생기지 않음) 시 되돌리고 409 CONTAINERS_NOT_RECORDED 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'BEFORE_RECORD' });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 3 }).expect(409);
      expectError(res.body, 'CONTAINERS_NOT_RECORDED');
    });

    it('새 통 수 < 체크된 통 수 (다른 기기에서 먼저 체크됨) 시 되돌리고 409 BELOW_CHECKED_COUNT와 체크된 통 수 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN', 'NOT_EATEN', 'UNDECIDED'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 2 }).expect(409);
      expectError(res.body, 'BELOW_CHECKED_COUNT');
      expect(res.body.context.checkedCount).toBe(3);
    });

    it('새 통 수 = 지금 통 수 시 바뀐 것 없이 고친 이력을 남기지 않음', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 2 }).expect(200);
      expect(res.body.containers).toHaveLength(2);
      expect(await readRows('container_count_changes', { plan_id: p.planId })).toHaveLength(0);
    });

    it('늘림 시 가장 큰 번호 + 1부터 "안 정함" 통을 이어 붙이고 고친 이력 {전·후 통 수}을 남김', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN', 'EATEN'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 6 }).expect(200);
      /** loop 늘린 수만큼: 새 통 먹을 날 순서 = 마지막 먹을 날 순서 (가정). 시험 예 5 → 6, 5통 먹음 → 83% */
      expect(res.body.containers.map((c: { containerId: number }) => c.containerId)).toContain(6);
      expect(res.body.progress).toEqual({ madeCount: 6, eatenCount: 5, remainingCount: 1 });
      const changes = await readRows('container_count_changes', { plan_id: p.planId });
      expect(changes[0]).toEqual(expect.objectContaining({ before_count: 5, after_count: 6 }));
    });

    it('줄임 (체크된 통 수 이상) 시 "안 정함" 통 중 번호가 큰 것부터 지우고 체크된 통·last_container_id는 그대로', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 2 }).expect(200);
      expect(res.body.containers.map((c: { containerId: number }) => c.containerId)).toEqual([1, 2]);
      const plans = await readRows('plans', { plan_id: p.planId });
      expect(plans[0].last_container_id).toBe(4);
    });

    it('같은 키가 동시에 먼저 들어감 시 되돌리고 먼저 들어간 응답을 읽어 200 OK·이미 반영됨 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const key = idemKey();
      await givenConcurrentIdempotencyInsert(m.sub, key);
      const res = await patchAs(containers(p.planId), m.sub, key).send({ containerCount: 2 }).expect(200);
      expect(res.body.alreadyApplied).toBe(true);
    });

    it('처음 넣음 시 멱등 키와 응답 요약 {200, 통 목록}을 남기고 커밋', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const key = idemKey();
      await patchAs(containers(p.planId), m.sub, key).send({ containerCount: 2 }).expect(200);
      const rows = await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key });
      expect(rows[0].status_code).toBe(200);
    });

    it('저장소 오류 시 되돌리고 500 INTERNAL_ERROR 반환 (화면은 보낼 목록에 남겨 재전송)', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      await givenStoreFailure();
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 2 }).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    it('고쳐짐 시 200 OK와 새 통 목록·진행 현황 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN', 'EATEN'] });
      const res = await patchAs(containers(p.planId), m.sub, idemKey()).send({ containerCount: 6 }).expect(200);
      expectContainersResponse(res.body);
      expect(res.body.alreadyApplied).toBe(false);
    });
  });
});
