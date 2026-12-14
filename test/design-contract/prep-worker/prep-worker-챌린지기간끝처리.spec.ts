/**
 * 행위 계약: prep-worker-챌린지기간끝처리.puml → 아침 작업 2단계 (EndChallengePeriodUseCase, v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03, 반 챌린지 코드 제외). 분기(alt/else/opt) 6개 = it() 6개
 * (loop "대상 참여마다"는 분기 수에 넣지 않고 "저장소 오류" it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - 끝 날이 오늘 이전인 챌린지의 참여 가운데 "기간 끝남" 기록이 없고 그만두지 않은 참여만 (하루 못 돌았으면 어제 끝난 것도)
 * - 참여 판이 아직 진행 중이면 판은 계속 쓰고, 판 끝 판정 때 JudgeChallengeCompletionUseCase가 완주 결과를 남김
 * - 기간 끝 안내는 앱 안에서만 (P01·P20 응답, 이번 판 먹은 끼니 먼저). 이 작업은 알림을 보내지 않음 (NFR-N7)
 * - 판·통·통 상태 이력은 읽지도 고치지도 않음, 지우기 0건 (UFR-PREP-390)
 */
import {
  runWorker,
  givenPeriodEndStoreFailure,
  givenMember,
  givenPlan,
  givenClock,
  givenChallenge,
  givenParticipation,
  readRows,
  readLocalLog,
} from './_helpers';

async function endedChallenge() {
  await givenClock('2026-12-21T08:00:00+09:00');
  return givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
}

async function periodEndOf(memberId: number, challengeId: number) {
  const part = await readRows('challenge_participations', { member_id: memberId, challenge_id: challengeId });
  return readRows('challenge_period_ends', { participation_id: part[0].participation_id });
}

describe('[v1.1] prep-worker - 챌린지 기간 끝 처리 (아침 작업 2단계, v1.1)', () => {
  describe('2. 참여마다 기간 끝 남기기', () => {
    it('참여 판 없음 (판을 시작하지 않음) 시 기간 끝남 {완주 아님}', async () => {
      const ch = await endedChallenge();
      const m = await givenMember();
      await givenParticipation(m, ch.challengeId, { planId: null });
      await runWorker('morning');
      const rows = await periodEndOf(m.memberId, ch.challengeId);
      expect(rows[0].outcome).toBe('NOT_COMPLETED');
    });

    it('참여 판 끝남, 완주 결과 있음 시 기간 끝남 {완주 결과 그대로}', async () => {
      const ch = await endedChallenge();
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], challengeId: ch.challengeId });
      await givenParticipation(m, ch.challengeId, { planId: p.planId });
      await runWorker('morning');
      const rows = await periodEndOf(m.memberId, ch.challengeId);
      expect(rows[0].outcome).toBe('COMPLETION_KEPT');
    });

    it('참여 판이 아직 진행 중 (먹을 날이 남음) 시 기간 끝남 {완주 판정은 판이 끝날 때 따로}, 판·통은 그대로', async () => {
      const ch = await endedChallenge();
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-20', '2026-12-21', '2026-12-22'], statuses: ['EATEN', 'UNDECIDED', 'UNDECIDED'], challengeId: ch.challengeId });
      await givenParticipation(m, ch.challengeId, { planId: p.planId });
      await runWorker('morning');
      const rows = await periodEndOf(m.memberId, ch.challengeId);
      expect(rows[0].outcome).toBe('JUDGED_ON_PLAN_END');
      expect((await readRows('plans', { plan_id: p.planId }))[0].status).toBe('IN_PROGRESS');
      expect(await readRows('containers', { plan_id: p.planId })).toHaveLength(3);
    });

    it('넣음 시 참여의 "챌린지 기간 끝남"(참여 고유 키 1개)을 확정하고 알림은 보내지 않음', async () => {
      const ch = await endedChallenge();
      const m = await givenMember();
      await givenParticipation(m, ch.challengeId);
      const run = await runWorker('morning');
      expect(await periodEndOf(m.memberId, ch.challengeId)).toHaveLength(1);
      expect(run.steps.END_CHALLENGE_PERIOD).toEqual(expect.objectContaining({ ended: 1 }));
      expect(await readLocalLog('fcm')).toHaveLength(0);
    });

    it('이미 있음 (두 번 돈 작업) 시 되돌림, 바뀐 것 0건', async () => {
      const ch = await endedChallenge();
      const m = await givenMember();
      await givenParticipation(m, ch.challengeId);
      await runWorker('morning');
      await runWorker('morning');
      expect(await periodEndOf(m.memberId, ch.challengeId)).toHaveLength(1);
    });

    it('저장소 오류 시 되돌리고 실패 1건 세고 다음 참여로 넘어감 (다음 실행 때 같은 고유 키로 다시)', async () => {
      const ch = await endedChallenge();
      const broken = await givenMember();
      const ok = await givenMember();
      await givenParticipation(broken, ch.challengeId);
      await givenParticipation(ok, ch.challengeId);
      await givenPeriodEndStoreFailure(broken.memberId);
      const run = await runWorker('morning');
      expect(run.steps.END_CHALLENGE_PERIOD).toEqual(expect.objectContaining({ failed: 1 }));
      expect(await periodEndOf(broken.memberId, ch.challengeId)).toHaveLength(0);
      expect(await periodEndOf(ok.memberId, ch.challengeId)).toHaveLength(1);
    });
  });
});
