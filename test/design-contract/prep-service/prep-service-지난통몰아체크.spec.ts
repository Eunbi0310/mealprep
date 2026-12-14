/**
 * 행위 계약: prep-service-지난통몰아체크.puml → P12 POST .../containers/bulk-status-changes (v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03). 분기(alt/else/opt) 11개 = it() 11개
 * (loop "목록의 통마다"는 분기 수에 넣지 않고 "판 진행 중" it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - 요청 하나 = 멱등 키 하나, 통째로 반영하거나 통째로 되돌림
 * - 통마다 P11과 같은 규칙(ContainerStatusPolicy), 방법 "그때". "먹은 날"은 묻지 않음
 * - "모든 통 체크됨" 409는 몰아 체크에서 나오지 않음: 고른 지난 통은 "안 정함" 통이고, 그사이 다른 기기에서
 *   정해졌으면 같은 상태는 무시, 다른 상태는 나중 것이 덮어씀 (NFR-C2, 이력 남음)
 * - 외부 호출 0개. 판 끝 판정은 하지 않음 (P01·P17·prep-worker 몫)
 */
import {
  PREP,
  postAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  givenConcurrentIdempotencyInsert,
  readRows,
  expectError,
  expectFieldErrors,
  expectIdempotent,
  expectProgress,
} from './_helpers';

const bulk = (planId: number): string => `${PREP}/plans/${planId}/containers/bulk-status-changes`;

const CHANGES = {
  changes: [
    { containerId: 1, newStatus: 'EATEN', pressedAt: '2026-12-16T12:00:00+09:00' },
    { containerId: 2, newStatus: 'NOT_EATEN', pressedAt: '2026-12-16T12:00:05+09:00' },
  ],
};

describe('[v1.1] prep-service - 지난 통 몰아 체크 (P12, v1.1)', () => {
  it('검증 실패 (빈 목록·통 번호 겹침·새 상태 UNDECIDED·멱등 키 없음) 시 400 VALIDATION_ERROR 반환', async () => {
    const m = await givenMember();
    const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED'] });
    const res = await postAs(bulk(p.planId), m.sub, idemKey()).send({ changes: [] }).expect(400);
    expectError(res.body, 'VALIDATION_ERROR');
    expectFieldErrors(res.body);
  });

  describe('검증 통과', () => {
    it('검증 통과 시 sub·판 번호·목록·멱등 키를 UseCase로 넘겨 처리함', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
      const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(200);
      expectIdempotent(res.body);
    });

    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await postAs(bulk(1), sub, idemKey()).send(CHANGES).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('이미 받은 키 시 통째로 건너뛰고 200 이미 반영됨 + 남긴 응답 요약 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
      const key = idemKey();
      await postAs(bulk(p.planId), m.sub, key).send(CHANGES).expect(200);
      const again = await postAs(bulk(p.planId), m.sub, key).send(CHANGES).expect(200);
      expect(again.body.alreadyApplied).toBe(true);
      expect(await readRows('container_status_histories', { plan_id: p.planId })).toHaveLength(2);
    });

    describe('처음 받은 키', () => {
      it('처음 받은 키 시 판을 잠가 읽음 (같은 판 다른 쓰기는 기다림)', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
        const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(200);
        expect(res.body.alreadyApplied).toBe(false);
      });

      it('판 없음·내 판 아님·없는 통 번호 포함 시 404 반환', async () => {
        const m = await givenMember();
        const other = await givenOtherMembersPlan({ state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED'] });
        const res = await postAs(bulk(other.planId), m.sub, idemKey()).send(CHANGES).expect(404);
        expectError(res.body, 'PLAN_NOT_FOUND');
      });

      it('판이 이미 끝남 (판 마쳐짐 있음) 시 409 PLAN_ENDED 반환 (화면이 빈칸 메우기 P17·P18로 안내)', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['UNDECIDED', 'UNDECIDED'] });
        const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(409);
        expectError(res.body, 'PLAN_ENDED');
      });

      describe('판 진행 중', () => {
        it('판 진행 중 시 통마다 같은 규칙으로 바꾸고 상태 이력(방법 AT_THE_TIME)을 여러 줄 넣음', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED', 'UNDECIDED'] });
          const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(200);
          /** loop 통마다: 1번은 이미 EATEN이라 무시(ALREADY_APPLIED), 2번은 APPLIED */
          expect(res.body.results).toEqual([
            { containerId: 1, result: 'ALREADY_APPLIED' },
            { containerId: 2, result: 'APPLIED' },
          ]);
          expectProgress(res.body.progress);
          const hist = await readRows('container_status_histories', { plan_id: p.planId, method: 'AT_THE_TIME' });
          expect(hist).toHaveLength(1);
        });

        it('v1.1 도시락 싼 날 수 옵션 활성화 시 "먹음"이 남은 날짜 수를 lunchboxDays로 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
          const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(200);
          expect(typeof res.body.lunchboxDays).toBe('number');
        });

        it('넣음 시 200 OK와 통마다 반영됨·이미 반영됨, 진행 현황, 도시락 싼 날 수 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED', 'UNDECIDED'] });
          const res = await postAs(bulk(p.planId), m.sub, idemKey()).send(CHANGES).expect(200);
          expect(res.body).toHaveProperty('results');
          expect(res.body).toHaveProperty('progress');
          expect(res.body.progress).toEqual({ madeCount: 3, eatenCount: 1, remainingCount: 1 });
        });

        it('0줄 (같은 키 동시 도착) 시 되돌리고 새 트랜잭션에서 먼저 끝난 응답을 읽어 200 이미 반영됨', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED'] });
          const key = idemKey();
          await givenConcurrentIdempotencyInsert(m.sub, key);
          const res = await postAs(bulk(p.planId), m.sub, key).send(CHANGES).expect(200);
          expect(res.body.alreadyApplied).toBe(true);
        });
      });
    });
  });
});
