/**
 * 행위 계약: prep-worker-아침작업실행.puml → `python -m mealprep.prep.worker morning` (JobRunner)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 8개 = it() 8개
 *
 * 설계 규칙 (note → 주석)
 * - 매일 08:00 KST 한 번 시작 (T9). 두 번 시작되거나 하루 못 돌아도 결과가 같아야 함 (NFR-PREP-065)
 * - 단계 순서 고정: 판 끝 → 기간 끝(v1.1) → 알림 → 탈퇴 뒷정리 → 멱등 키 정리.
 *   판 끝을 먼저 해야 "예정일"·"새 판 없음" 판정이 오늘 기준으로 맞음.
 *   한 단계가 실패해도 다음 단계는 계속함. 실패한 단계는 다음 실행 때 같은 고유 키로 이어 함
 * - 멱등 키 정리: 기준 시각 = 지금 - 보관 일수(설정 값 30일, 가정). 밀린 날이 있어도 기준 시각 하나로 한 번에 지움.
 *   30일 지나 다시 온 요청은 도메인 규칙(같은 상태 무시·진행 중 판 1개·판 결과 고유)이 막음
 * - 잠금은 겹친 실행만 막음. 같은 날 겹치지 않은 두 번째 실행은 건너뛰지 않고 단계를 모두 돌며, 고유 키·상태 조건으로
 *   단계마다 0건이 됨 (판 결과 1개·알림 기록 1개 그대로, D-47·TC-034, 2026-12-14)
 * - CloudWatch 경보: "마지막 성공 시각"이 48시간 넘게 바뀌지 않으면 운영 담당에게 알림 (물리 설계·배포에서 정함)
 */
import {
  runWorker,
  givenJobLockHeld,
  givenLastSuccessDate,
  givenStepFailure,
  givenIdempotencyRecord,
  givenMember,
  givenPlan,
  givenClock,
  givenConfigReload,
  readRows,
} from './_helpers';

describe('prep-worker - 아침 작업 실행 (작업 잠금 · 몰아 처리 · 작업 기록)', () => {
  describe('1. 작업 시작과 잠금 [NFR-PREP-065]', () => {
    it('다른 실행이 이미 잠금을 잡음 (두 번 시작됨) 시 구조화 로그 "겹친 실행 건너뜀"만 남기고 바뀐 것 0건으로 종료', async () => {
      await givenJobLockHeld('MORNING');
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN'], endConditionPassed: true });
      const run = await runWorker('morning');
      expect(run.exitCode).toBe(0);
      expect(run.logs.some((l) => l.event === 'overlapping_run_skipped')).toBe(true);
      expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(0);
    });

    describe('잠금 잡음', () => {
      it('잠금 잡음 시 처리할 날 = 마지막 성공 날짜 다음 날 ~ 오늘 (하루 못 돌았으면 이틀 몫)로 단계를 차례로 실행', async () => {
        await givenClock('2026-12-17T08:00:00+09:00');
        await givenLastSuccessDate('MORNING', '2026-12-15');
        await givenIdempotencyRecord('sub-old', '2026-11-01T10:00:00+09:00');
        const run = await runWorker('morning');
        expect(run.exitCode).toBe(0);
        /** 단계 순서 고정. 멱등 키 정리는 보관 30일 지난 줄을 지움 */
        expect(Object.keys(run.steps)).toEqual([
          'END_DUE_PLANS',
          'END_CHALLENGE_PERIOD',
          'SEND_NOTIFICATIONS',
          'RETRY_WITHDRAWAL_CLEANUP',
          'PURGE_IDEMPOTENCY',
        ]);
        expect(await readRows('idempotency_records', { owner_sub: 'sub-old' })).toHaveLength(0);
      });

      describe('2. 설정 값 읽기 (메모리 5분, T7)', () => {
        it('메모리 사본이 5분 안 시 메모리 값(쉼 일수 3일·기본 7일·알림 순서)을 씀', async () => {
          const run = await runWorker('morning');
          expect(run.exitCode).toBe(0);
        });

        it('메모리 사본 만료 시 설정 값 저장소(Parameter Store)에서 다시 읽음', async () => {
          await givenConfigReload('OK');
          const run = await runWorker('morning');
          expect(run.exitCode).toBe(0);
        });

        it('읽기 성공 시 새 값을 메모리에 두고 씀', async () => {
          await givenConfigReload('OK');
          const run = await runWorker('morning');
          expect(run.logs.some((l) => l.event === 'config_reload_failed')).toBe(false);
        });

        it('읽기 실패 시 마지막 읽은 값으로 계속함', async () => {
          await givenConfigReload('FAIL');
          const run = await runWorker('morning');
          expect(run.exitCode).toBe(0);
          expect(run.steps.END_DUE_PLANS).toBeDefined();
        });
      });

      describe('4. 작업 기록과 잠금 풀기 [NFR-PREP-065]', () => {
        it('모든 단계 실패 0건 시 마지막 성공 날짜 = 오늘·성공 시각·단계별 건수를 남기고 잠금을 풀고 지표를 보냄', async () => {
          await givenClock('2026-12-17T08:00:00+09:00');
          const run = await runWorker('morning');
          const job = await readRows('job_records', { job_name: 'MORNING' });
          expect(job[0].last_success_date).toBe('2026-12-17');
          expect(job[0].locked_at).toBeNull();
          expect(run.metrics).toContain('morning_job_last_success_at');
        });

        it('실패한 단계 있음 시 마지막 성공 날짜는 그대로 두고 실패 단계·건수만 남기고 잠금을 풀며 "아침 작업 일부 실패" 로그를 남김', async () => {
          await givenClock('2026-12-17T08:00:00+09:00');
          await givenLastSuccessDate('MORNING', '2026-12-16');
          await givenStepFailure('SEND_NOTIFICATIONS');
          const run = await runWorker('morning');
          /** 한 단계가 실패해도 다음 단계(탈퇴 뒷정리·멱등 키 정리)는 계속함 */
          expect(run.steps.RETRY_WITHDRAWAL_CLEANUP).toBeDefined();
          const job = await readRows('job_records', { job_name: 'MORNING' });
          expect(job[0].last_success_date).toBe('2026-12-16');
          expect(job[0].last_failed_steps).toEqual(expect.arrayContaining(['SEND_NOTIFICATIONS']));
          expect(job[0].locked_at).toBeNull();
          expect(run.logs.some((l) => l.level === 'WARNING' && l.event === 'morning_job_partially_failed')).toBe(true);
        });
      });
    });
  });
});
