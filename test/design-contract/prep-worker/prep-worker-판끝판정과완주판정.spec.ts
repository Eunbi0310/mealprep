/**
 * 행위 계약: prep-worker-판끝판정과완주판정.puml → 아침 작업 1단계 (EndDuePlansUseCase → JudgePlanEndUseCase)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 10개 = it() 10개. 완주 판정 분기는 [v1.1]
 * (loop "대상 판마다"는 분기 수에 넣지 않고 "저장소 오류" it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - 기준 시각 = 오늘 0시 KST. 밀린 날이 있어도 "기준 시각 이전" 한 번의 조회로 모두 잡힘. 마친 날은 판마다 규칙으로 셈
 * - 판 끝 규칙은 앱 열 때(P01)와 같은 함수 (P4): 1) 통 기록이 있고 "안 정함" 통 0개
 *   2) 마지막 먹을 날 다음 날 0시가 지남. 통 기록 없이 2)를 넘으면 "통 기록 없음" 판 (완료율 계산 안 함)
 * - 판 하나 = 트랜잭션 하나 (EndDuePlansUseCase가 판마다 UnitOfWork). 받는 쪽 예외는 그대로 → 이 판 함께 되돌림
 * - "통 기록 없음" 판은 빈칸 0개여도 완주 아님 (2026-12-12 사용자 팀 확정). 상해서 버림도 완주, 보상 없음
 * - 판 끝 돌아보기는 사용자가 다음에 앱을 열 때 P01 "판 끝 요약"으로 시작. 판 끝은 알림을 보내지 않음
 */
import {
  runWorker,
  runWorkerTwiceConcurrently,
  givenPlanStoreFailure,
  givenMember,
  givenPlan,
  givenClock,
  givenEventHandlersRegistered,
  givenChallenge,
  givenParticipation,
  readRows,
  readLocalLog,
} from './_helpers';

describe('prep-worker - 판 끝 판정과 완주 판정 (아침 작업 1단계)', () => {
  describe('2. 판마다 같은 규칙으로 판정 (판 하나 = 트랜잭션 하나)', () => {
    it('아직 진행 중 (조회 뒤 통이 늘어남 등) 시 바뀐 것 0건, 진행 중 건수로 셈', async () => {
      await givenClock('2026-12-15T08:00:00+09:00');
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14', '2026-12-15', '2026-12-16'], statuses: ['EATEN', 'UNDECIDED'] });
      const run = await runWorker('morning');
      expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(0);
      const plans = await readRows('plans', { plan_id: p.planId });
      expect(plans[0].status).toBe('IN_PROGRESS');
      expect(run.steps.END_DUE_PLANS).toBeDefined();
    });

    describe('끝 조건을 넘음', () => {
      it('끝 조건을 넘음 시 판을 마치고 확정 값을 만들어 판 결과 한 줄(방법 "정해진 때")을 넣고 판 상태를 ENDED로 고침', async () => {
        await givenClock('2026-12-18T08:00:00+09:00');
        const m = await givenMember();
        const p = await givenPlan(m, {
          state: 'IN_PROGRESS',
          mealDates: ['2026-12-14', '2026-12-15', '2026-12-16'],
          statuses: ['EATEN', 'NOT_EATEN', 'UNDECIDED'],
        });
        await runWorker('morning');
        const r = await readRows('plan_results', { plan_id: p.planId });
        expect(r).toHaveLength(1);
        /** 마친 날은 판마다 규칙으로 셈, 작업이 돈 날(2026-12-18)이 아님 */
        expect(r[0].ended_date).not.toBe('2026-12-18');
        expect((await readRows('plans', { plan_id: p.planId }))[0].status).toBe('ENDED');
        expect(await readLocalLog('fcm')).toHaveLength(0);
      });

      it('이미 있음 (앱 열 때 P01이 먼저 마침, 또는 두 번 돈 작업) 시 바뀐 것 0건, 판 결과는 판마다 1개', async () => {
        await givenClock('2026-12-18T08:00:00+09:00');
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
        const [a, b] = await runWorkerTwiceConcurrently('morning');
        expect(a.exitCode).toBe(0);
        expect(b.exitCode).toBe(0);
        expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
      });

      it('넣음 시 같은 트랜잭션 안 사건 PlanResultRecorded {source=PLAN_ENDED}를 보냄', async () => {
        await givenClock('2026-12-18T08:00:00+09:00');
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
        const run = await runWorker('morning');
        expect(run.steps.END_DUE_PLANS).toEqual(expect.objectContaining({ ended: 1 }));
        expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
      });

      describe('[v1.1] 챌린지 완주 판정 (JudgeChallengeCompletionUseCase)', () => {
        it('받는 쪽 등록됨 (v1.1) 옵션 활성화 시 이 판에 묶인 챌린지 참가(그만둔 참가 빼고)를 읽음', async () => {
          await givenEventHandlersRegistered();
          await givenClock('2026-12-18T08:00:00+09:00');
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
          const run = await runWorker('morning');
          expect(run.exitCode).toBe(0);
          expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
        });

        it('참가 없음 시 할 일 없음', async () => {
          await givenEventHandlersRegistered();
          await givenClock('2026-12-18T08:00:00+09:00');
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
          await runWorker('morning');
          expect(await readRows('challenge_participations', { plan_id: p.planId })).toHaveLength(0);
        });

        it('빈칸 0개이고 통 기록 있음 시 완주 여부 = 완주(최신 값)·판정 시각 저장 (상해서 버림도 완주)', async () => {
          await givenEventHandlersRegistered();
          await givenClock('2026-12-18T08:00:00+09:00');
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          const p = await givenPlan(m, {
            state: 'IN_PROGRESS',
            mealDates: ['2026-12-14', '2026-12-15'],
            statuses: ['EATEN', 'DISCARDED_SPOILED'],
            endConditionPassed: true,
            challengeId: ch.challengeId,
          });
          await givenParticipation(m, ch.challengeId, { planId: p.planId });
          await runWorker('morning');
          const rows = await readRows('challenge_participations', { plan_id: p.planId });
          expect(rows[0].completed).toBe(true);
        });

        it('빈칸 남음 또는 통 기록 없음 (2026-12-12 확정) 시 완주 여부 = 완주 아님(최신 값) 저장', async () => {
          await givenEventHandlersRegistered();
          await givenClock('2026-12-18T08:00:00+09:00');
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          const p = await givenPlan(m, {
            state: 'IN_PROGRESS',
            mealDates: ['2026-12-14', '2026-12-15'],
            noContainerRecord: true,
            endConditionPassed: true,
            challengeId: ch.challengeId,
          });
          await givenParticipation(m, ch.challengeId, { planId: p.planId });
          await runWorker('morning');
          const rows = await readRows('challenge_participations', { plan_id: p.planId });
          expect(rows[0].completed).toBe(false);
        });
      });

      it('커밋 성공 시 판 끝남(또는 이미 끝남)으로 셈', async () => {
        await givenClock('2026-12-18T08:00:00+09:00');
        const m = await givenMember();
        await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
        const run = await runWorker('morning');
        expect(run.steps.END_DUE_PLANS).toEqual(expect.objectContaining({ failed: 0 }));
      });

      it('저장소 오류 (함께 되돌림) 시 실패 1건 세고 다음 판으로 넘어감 (다음 실행 때 같은 고유 키로 다시)', async () => {
        await givenClock('2026-12-18T08:00:00+09:00');
        const m = await givenMember();
        const broken = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
        const other = await givenMember();
        const ok = await givenPlan(other, { state: 'IN_PROGRESS', mealDates: ['2026-12-14'], statuses: ['EATEN'], endConditionPassed: true });
        await givenPlanStoreFailure(broken.planId);
        const run = await runWorker('morning');
        /** loop 대상 판마다: 한 판의 실패가 다른 판을 막지 않음 */
        expect(run.steps.END_DUE_PLANS).toEqual(expect.objectContaining({ failed: 1 }));
        expect(await readRows('plan_results', { plan_id: broken.planId })).toHaveLength(0);
        expect(await readRows('plan_results', { plan_id: ok.planId })).toHaveLength(1);
      });
    });
  });
});
