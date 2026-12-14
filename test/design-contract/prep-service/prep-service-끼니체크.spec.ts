/**
 * 행위 계약: prep-service-끼니체크.puml → P11 POST /api/prep/plans/{planId}/containers/{containerId}/status-changes
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 16개 = it() 16개
 *
 * 설계 규칙 (note → 주석, ContainerStatusPolicy 규칙 순서 NFR-C1·C2·C6·C10, UFR-PREP-200)
 * - 누른 시각이 미래이거나 판 시작보다 이르면 UseCase가 받은 시각으로 바꿔 넘김 (HLA 5.2)
 * - 1) 지금 상태 = 새 상태 → 무시 (두 번 누름)
 * - 1-1) 누른 시각 < 그 통의 마지막 바뀜 누른 시각 → 무시 "더 나중 기록 있음" (두 기기·늦은 재전송)
 * - 2) 판이 끝남: 방법 "그때" + 누른 시각 ≤ 끝 시각 → 늦게 온 체크.
 *      받은 시각 < 확정 마감(판 끝 뒤 첫 08:00 KST) → 확정·최신 모두에 듦, 그 뒤 → 최신 값만. 그 밖 → 거절 "판 끝남"
 * - 3) 통이 "안 정함" → 바꿈. 4) 이미 정해짐 + 방법 "고침" 또는 되돌리기 → 바꿈
 * - 5) 이미 정해짐 + 방법 "그때" + 다른 상태: "안 정함" 통 0개 → 거절 "모든 통 체크됨", 남아 있음 → 나중 것이 덮어씀
 * - 보낼 목록 대상: 기기가 먼저 저장·화면 반영(1초)한 뒤 보냄. 외부 호출 0개, 한 트랜잭션
 * - 판 끝 판정·챌린지 칸 호출을 이 경로에서 하지 않음. 마지막 통을 체크해도 판을 바로 끝내지 않음 (되돌리기가 409가 되지 않게)
 * - D-04: v1.1 칸(swapped·openedGuideId)에 기본값이 아닌 값이 오면 v1.0은 400 VALIDATION_ERROR
 */
import {
  PREP,
  postAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  givenClock,
  givenConcurrentIdempotencyInsert,
  readRows,
  expectError,
  expectFieldErrors,
  expectStatusChangeResponse,
} from './_helpers';

const statusChanges = (planId: number, containerId: number): string =>
  `${PREP}/plans/${planId}/containers/${containerId}/status-changes`;

function eat(pressedAt = '2026-12-15T12:30:00+09:00', method: 'AT_THE_TIME' | 'CORRECTION' = 'AT_THE_TIME') {
  return { newStatus: 'EATEN', method, pressedAt, screenOpenedAt: '2026-12-15T12:29:55+09:00' };
}

describe('prep-service - 끼니 체크 (P11 통 상태 바꾸기)', () => {
  it('검증 실패 (상태 이름 틀림·멱등 키 없음·시각 형식 틀림) 시 422 대신 400 VALIDATION_ERROR 반환', async () => {
    const m = await givenMember();
    const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
    const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey())
      .send({ newStatus: 'ATE', method: 'AT_THE_TIME', pressedAt: 'yesterday' })
      .expect(400);
    expectError(res.body, 'VALIDATION_ERROR');
    expectFieldErrors(res.body);
    await postAs(statusChanges(p.planId, 1), m.sub).send(eat()).expect(400);
  });

  describe('검증 통과', () => {
    it('검증 통과 시 sub·판 번호·통 번호·명령·멱등 키를 UseCase로 넘겨 처리함', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
      expectStatusChangeResponse(res.body);
    });

    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await postAs(statusChanges(1, 1), sub, idemKey()).send(eat()).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('이미 받은 멱등 키 (재전송·두 번 보냄) 시 200 OK와 이미 반영됨 + 남긴 응답 요약 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED'] });
      const key = idemKey();
      await postAs(statusChanges(p.planId, 1), m.sub, key).send(eat()).expect(200);
      const again = await postAs(statusChanges(p.planId, 1), m.sub, key).send(eat()).expect(200);
      expectStatusChangeResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
      expect(await readRows('container_status_histories', { plan_id: p.planId, container_id: 1 })).toHaveLength(1);
    });

    describe('처음 받은 멱등 키', () => {
      it('처음 받은 멱등 키 시 판·회원 번호로 판을 잠가 읽고 규칙 판단으로 넘어감', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
        expect(res.body.alreadyApplied).toBe(false);
      });

      it('판이 없거나 내 판이 아님, 또는 통 번호가 없음 시 404 반환 (남의 판인지 알려 주지 않음)', async () => {
        const m = await givenMember();
        const other = await givenOtherMembersPlan({ state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await postAs(statusChanges(other.planId, 1), m.sub, idemKey()).send(eat()).expect(404);
        expectError(res.body, 'PLAN_NOT_FOUND');
        const mine = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const noContainer = await postAs(statusChanges(mine.planId, 9), m.sub, idemKey()).send(eat()).expect(404);
        expectError(noContainer.body, 'CONTAINER_NOT_FOUND');
      });

      describe('판 있음', () => {
        it('판 있음 시 ContainerStatusPolicy로 받을지 판단하고 바꿀 때만 상태 이력 하나를 붙임', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
          await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
          const hist = await readRows('container_status_histories', { plan_id: p.planId, container_id: 1 });
          expect(hist).toHaveLength(1);
          /** 이력 칸: 전·후 상태, 방법, 누른 시각, 받은 시각, 걸린 초 = 누른 시각 − 화면 열린 시각 */
          expect(hist[0]).toEqual(expect.objectContaining({ before_status: 'UNDECIDED', after_status: 'EATEN', method: 'AT_THE_TIME' }));
          expect(hist[0].elapsed_seconds).toBe(5);
        });

        it('거절 "모든 통 체크됨" 시 409 ALL_CONTAINERS_CHECKED와 진행 현황 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN'] });
          const res = await postAs(statusChanges(p.planId, 2), m.sub, idemKey())
            .send({ newStatus: 'NOT_EATEN', method: 'AT_THE_TIME', pressedAt: '2026-12-15T12:30:00+09:00' })
            .expect(409);
          expectError(res.body, 'ALL_CONTAINERS_CHECKED');
          expect(res.body.context).toHaveProperty('progress');
        });

        it('거절 "판 끝남" (판 끝 뒤 고치기) 시 409 PLAN_ENDED 반환 (화면이 판 결과 고치기로 안내)', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'], endedAt: '2026-12-17T00:00:00+09:00' });
          await givenClock('2026-12-17T10:00:00+09:00');
          const res = await postAs(statusChanges(p.planId, 2), m.sub, idemKey())
            .send(eat('2026-12-17T09:59:00+09:00', 'CORRECTION'))
            .expect(409);
          expectError(res.body, 'PLAN_ENDED');
        });

        it('무시 (같은 상태·더 나중 기록 있음) 시 멱등 키만 남기고 200 이미 반영됨, 먹은 통 수 그대로', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
          const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
          expectStatusChangeResponse(res.body);
          expect(res.body.alreadyApplied).toBe(true);
          expect(res.body.progress.eatenCount).toBe(1);
        });

        describe('바꿈 / 늦게 온 체크', () => {
          it('바꿈 / 늦게 온 체크 시 통 한 줄의 상태를 고치고 상태 이력 한 줄을 넣음', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
            const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey())
              .send({ newStatus: 'UNDECIDED', method: 'CORRECTION', pressedAt: '2026-12-15T12:31:00+09:00' })
              .expect(200);
            /** 되돌리기(UFR-PREP-210): 이미 정해짐 + 되돌리기 → 바꿈 */
            expect(res.body.container.status).toBe('UNDECIDED');
            expect(res.body.progress.eatenCount).toBe(0);
          });

          it('늦게 온 체크, 확정 마감(판 끝 뒤 첫 08:00 KST) 전 도착 시 판 결과 확정·최신 값을 모두 다시 셈', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'], endedAt: '2026-12-17T00:00:00+09:00' });
            await givenClock('2026-12-17T07:30:00+09:00');
            const res = await postAs(statusChanges(p.planId, 2), m.sub, idemKey())
              .send(eat('2026-12-16T21:00:00+09:00'))
              .expect(200);
            /** lateCheck는 확정 마감 뒤 도착(최신 값에만 듦)일 때만 true. 마감 전 도착은 확정에도 들어 false (D-35) */
            expect(res.body.lateCheck).toBe(false);
            const r = await readRows('plan_results', { plan_id: p.planId });
            expect(r[0].confirmed_numbers).toEqual(r[0].latest_numbers);
          });

          it('늦게 온 체크, 확정 마감 뒤 도착 시 판 결과 최신 값만 다시 셈 (확정 값은 그대로)', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'], endedAt: '2026-12-17T00:00:00+09:00' });
            await givenClock('2026-12-17T08:10:00+09:00');
            const before = await readRows('plan_results', { plan_id: p.planId });
            const res = await postAs(statusChanges(p.planId, 2), m.sub, idemKey())
              .send(eat('2026-12-16T21:00:00+09:00'))
              .expect(200);
            expect(res.body.lateCheck).toBe(true);
            const after = await readRows('plan_results', { plan_id: p.planId });
            expect(after[0].confirmed_numbers).toEqual(before[0].confirmed_numbers);
            expect(after[0].latest_numbers).not.toEqual(before[0].latest_numbers);
          });

          describe('[v1.1] 도시락 싼 날 수', () => {
            it('v1.1 도시락 싼 날 수 옵션 활성화 시 "먹음"이 남은 날짜 수를 세어 lunchboxDays로 반환', async () => {
              const m = await givenMember();
              const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
              const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
              /** 되돌려 "먹음" 0개가 된 날은 빠짐 */
              expect(typeof res.body.lunchboxDays).toBe('number');
            });
          });

          it('넣음 시 200 OK와 반영됨 {바뀐 통, 진행 현황, "그때 체크" 또는 "최신 값에만 듦"} 반환', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED', 'UNDECIDED'] });
            const res = await postAs(statusChanges(p.planId, 1), m.sub, idemKey()).send(eat()).expect(200);
            expectStatusChangeResponse(res.body);
            expect(res.body.alreadyApplied).toBe(false);
            expect(res.body.lateCheck).toBe(false);
            expect(res.body.container).toEqual(expect.objectContaining({ containerId: 1, status: 'EATEN' }));
            expect(res.body.progress).toEqual({ madeCount: 2, eatenCount: 1, remainingCount: 1 });
          });

          it('0줄 (같은 키가 거의 동시에 두 번 옴) 시 되돌리고 새 트랜잭션에서 먼저 끝난 응답을 읽어 200 이미 반영됨', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
            const key = idemKey();
            await givenConcurrentIdempotencyInsert(m.sub, key);
            const res = await postAs(statusChanges(p.planId, 1), m.sub, key).send(eat()).expect(200);
            expect(res.body.alreadyApplied).toBe(true);
          });
        });
      });
    });
  });
});
