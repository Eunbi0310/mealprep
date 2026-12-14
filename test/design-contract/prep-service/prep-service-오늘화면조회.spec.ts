/**
 * 행위 계약: prep-service-오늘화면조회.puml → P01 GET /api/prep/today
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 14개 = it() 14개
 *
 * 설계 규칙 (note → 주석)
 * - 판 끝 조건 (먼저 오는 것, 한국 시간): 1) 통 기록이 있고 "안 정함" 통 0개 2) 마지막 먹을 날 다음 날 0시가 지남.
 *   통 기록 없이 2)를 넘으면 "통 기록 없음" 판. 체크(P11)에서는 판을 끝내지 않음
 * - 판 끝 판정은 JudgePlanEndUseCase 하나를 API와 prep-worker가 함께 부름 (P4). 판 번호 고유 키라 두 번 불러도 결과 1개
 * - 외부 호출 0개 → 2초 목표(NFR-P7). 반 진행 숫자는 넣지 않음 (P26 따로)
 * - 상태 나눔(가정): 판 끝났고 예정일이 아직 없으면 ENDED, 예정일이 있으면 NO_PLAN(예정일 보임)
 * - 알림 동의 상태는 처음 읽은 Member 값을 그대로 씀
 */
import {
  PREP,
  getAs,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenClock,
  givenEventHandlersRegistered,
  givenChallenge,
  givenParticipation,
  readRows,
  expectError,
  expectTodayResponse,
  expectContainer,
  expectProgress,
  expectPlanEndSummary,
  expectPlanSnapshot,
  DATE_RE,
} from './_helpers';

const TODAY = `${PREP}/today`;

describe('prep-service - 오늘 화면 조회 (P01, 앱 열 때 판 끝 판정 포함)', () => {
  it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
    const sub = await givenWithdrawnSub();
    const res = await getAs(TODAY, sub).expect(401);
    expectError(res.body, 'MEMBER_NOT_FOUND');
  });

  describe('1. 마지막 판 찾기', () => {
    it('판이 한 번도 없음 (가입 전 판 없음·첫 판 전) 시 200 status NO_PLAN, 예정일 없음 반환', async () => {
      const m = await givenMember();
      const res = await getAs(TODAY, m.sub).expect(200);
      expectTodayResponse(res.body);
      expect(res.body.status).toBe('NO_PLAN');
      expect(res.body.nextPlanDate ?? null).toBeNull();
      expect(res.body.plan ?? null).toBeNull();
    });

    describe('마지막 판이 "진행 중"', () => {
      it('마지막 판이 "진행 중" 시 앱 열 때 판 끝 판정을 거친 뒤 200 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED', 'UNDECIDED'] });
        const res = await getAs(TODAY, m.sub).expect(200);
        expectTodayResponse(res.body);
        expect(res.body.planId).toBe(p.planId);
        expect(['IN_PROGRESS', 'ENDED']).toContain(res.body.status);
      });

      describe('2. 앱 열 때 판 끝 판정 (8장 1번, 같은 고유 키)', () => {
        it('끝 조건을 넘음 시 판 마쳐짐 결과를 넣고 status ENDED와 판 끝 요약 반환', async () => {
          const m = await givenMember();
          await givenClock('2026-12-21T09:00:00+09:00');
          const p = await givenPlan(m, {
            state: 'IN_PROGRESS',
            mealDates: ['2026-12-14', '2026-12-15', '2026-12-16'],
            statuses: ['EATEN', 'EATEN', 'UNDECIDED'],
            endConditionPassed: true,
          });
          const res = await getAs(TODAY, m.sub).expect(200);
          expectTodayResponse(res.body);
          expect(res.body.status).toBe('ENDED');
          expectPlanEndSummary(res.body.planEndSummary);
          expect(res.body.planEndSummary.madeCount).toBe(3);
          expect(res.body.planEndSummary.blankCount).toBe(1);
          expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
        });

        it('넣음 (처음 넣었을 때만) 옵션 활성화 시 사건 PlanResultRecorded를 한 번만 보내고 두 번 불러도 판 결과 1개', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN'], endConditionPassed: true });
          await getAs(TODAY, m.sub).expect(200);
          const again = await getAs(TODAY, m.sub).expect(200);
          expect(again.body.status).toBe('ENDED');
          /** 이미 있음(prep-worker가 먼저 넣음 포함)이면 사건 없음. 판 번호 고유 키 (NFR-C12) */
          expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
        });

        describe('[v1.1] 챌린지 완주 판정 (같은 트랜잭션)', () => {
          it('받는 쪽 등록됨 (v1.1) 옵션 활성화 시 JudgeChallengeCompletionUseCase가 이 판 참가를 읽음', async () => {
            await givenEventHandlersRegistered();
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN'], endConditionPassed: true });
            await getAs(TODAY, m.sub).expect(200);
            /** 참가 없음 = 할 일 없음. 받는 쪽 예외는 그대로 → 판 끝도 함께 되돌림 */
            expect(await readRows('challenge_participations', { plan_id: p.planId })).toHaveLength(0);
          });

          it('참가 있음 (챌린지 판) 옵션 활성화 시 빈칸 0개면 완주 여부·판정 시각 저장', async () => {
            await givenEventHandlersRegistered();
            const m = await givenMember();
            const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
            const p = await givenPlan(m, {
              state: 'IN_PROGRESS',
              statuses: ['EATEN', 'NOT_EATEN'],
              endConditionPassed: true,
              challengeId: ch.challengeId,
            });
            await givenParticipation(m, ch.challengeId, { planId: p.planId });
            await getAs(TODAY, m.sub).expect(200);
            const rows = await readRows('challenge_participations', { plan_id: p.planId });
            expect(rows).toHaveLength(1);
            expect(rows[0]).toHaveProperty('completed', true);
          });
        });

        it('아직 진행 중 (끝 조건 안 넘음) 시 판 결과 없이 status IN_PROGRESS 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
          const res = await getAs(TODAY, m.sub).expect(200);
          expect(res.body.status).toBe('IN_PROGRESS');
          expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(0);
        });
      });

      describe('3. 진행 중 판 화면 값', () => {
        it('진행 중 옵션 활성화 시 오늘의 통(다음 "안 정함" 통, 번호 작은 것부터)과 진행 현황 반환', async () => {
          const m = await givenMember();
          await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED', 'UNDECIDED'] });
          const res = await getAs(TODAY, m.sub).expect(200);
          expect(res.body.status).toBe('IN_PROGRESS');
          expectContainer(res.body.todayContainer);
          expect(res.body.todayContainer.containerId).toBe(2);
          expectProgress(res.body.progress);
          expect(res.body.progress).toEqual({ madeCount: 3, eatenCount: 1, remainingCount: 2 });
        });

        describe('[v1.1] 도시락 싼 날 수·돌아옴 대상·맛 바꾸기 링크', () => {
          it('v1.1 칸 옵션 활성화 시 도시락 싼 날 수·몇 판째·돌아옴 대상 지난 통·맛 바꾸기 링크 여부 반환', async () => {
            const m = await givenMember();
            await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
            const res = await getAs(TODAY, m.sub).expect(200);
            /**
             * 가정: 지난 먹을 날 중 체크가 0개인 날 수만큼 "안 정함" 통을 앞 번호부터 돌아옴 대상으로 함.
             * 맛 바꾸기 링크는 남은 통 수 ≤ 설정 값(가정 2)일 때 보임
             */
            expect(typeof res.body.lunchboxDays).toBe('number');
            expect(typeof res.body.planOrdinal).toBe('number');
            expect(Array.isArray(res.body.returnContainers)).toBe(true);
            expect(typeof res.body.showFlavorLink).toBe('boolean');
          });
        });
      });
    });

    it('마지막 판이 "판 끝남" 시 판 결과 한 줄에서 판 끝 요약 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'EATEN', 'NOT_EATEN'], endedAt: '2026-12-17T00:00:00+09:00' });
      const res = await getAs(TODAY, m.sub).expect(200);
      expectTodayResponse(res.body);
      expect(res.body.status).toBe('ENDED');
      expectPlanEndSummary(res.body.planEndSummary);
    });
  });

  describe('4. 판 없음·판 끝남일 때 다음 판 예정일', () => {
    it('마지막 판이 끝남 옵션 활성화 시 예정일이 있으면 status NO_PLAN과 다음 판 예정일·지난 판 번호 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
      const res = await getAs(TODAY, m.sub).expect(200);
      expect(res.body.status).toBe('NO_PLAN');
      expect(res.body.nextPlanDate).toMatch(DATE_RE);
      expect(res.body.lastPlanId).toBe(p.planId);
    });
  });

  describe('5. 앱 안내·참여 챌린지', () => {
    describe('[v1.1] 참여 중 챌린지 번호', () => {
      it('v1.1 옵션 활성화 시 기간 안·포기 안 한 참여 중 챌린지 번호 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        await givenParticipation(m, ch.challengeId);
        await givenClock('2026-12-15T12:00:00+09:00');
        const res = await getAs(TODAY, m.sub).expect(200);
        expect(res.body.challengeId).toBe(ch.challengeId);
      });
    });
  });

  describe('6. 판 사본·알림 동의 상태 (2026-12-12 개발 계획 보완 D-02)', () => {
    it('마지막 판이 있고 예정일 없음 (통 기록 전·진행 중·판 끝남) 옵션 활성화 시 판 사본·진행 현황·알림 동의 상태 반환', async () => {
      const m = await givenMember({ notificationConsent: 'ACCEPTED' });
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'], myMenuNames: ['닭가슴살 볶음밥'] });
      const res = await getAs(TODAY, m.sub).expect(200);
      expectPlanSnapshot(res.body.plan);
      expect(res.body.plan.planId).toBe(p.planId);
      expect(res.body.plan.myMenus).toHaveLength(1);
      expectProgress(res.body.progress);
      expect(res.body.notificationStatus).toBe('ACCEPTED');
      /** lastPlanId는 상태와 상관없이 가장 최근 끝난 판 번호 (없으면 null) */
      expect(res.body).toHaveProperty('lastPlanId');
    });
  });
});
