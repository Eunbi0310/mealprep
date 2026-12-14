/**
 * 행위 계약: prep-service-판결과보기와고치기.puml → P20 GET .../result, P21 PATCH .../result (v1.1)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 15개 = it() 15개
 *
 * 설계 규칙 (note → 주석)
 * - 화면에 보이는 값은 최신 값 (회사 지표는 확정 값)
 * - 완료율 = 먹음 통 ÷ 만든 통. 만든 통 0이면 계산 안 함 ("통 기록 없음")
 * - 안전한 버림 수 따로, 실패라는 말 0건. 사 먹었다면 약 n원 = 먹은 통 × 점심값(설정 9,500원). 먹은 통 0이면 없음
 * - 응원 문구 종류: 먹은 끼니를 먼저 말하는 것만 (효과 표현 0건). 다음 판 기본 일수 7 (설정 값)
 * - 판 결과 본 기록(지표 7)은 판 번호 고유, 처음 본 시각만
 * - (D-41) 판 기간 mealDates = 먹을 날 그대로, 이번 판 메뉴 menus = 통 번호 차례로 처음 나온 메뉴만(kind + name 겹침 없이),
 *   메뉴 없는 판은 빈 목록. 이미 잠가 읽은 판·통에서 만듦 (분기 아님 → it() 수 그대로)
 * - P21은 보낼 목록에 넣지 않고 응답을 기다림 (멱등 키 필수). 확정 값은 그대로, 최신 값만 고침 (NFR-C5)
 * - "다음 판 시작됨" 판단은 같은 트랜잭션 안에서 판을 잠근 뒤 함 (판 시작과 겹치면 하나가 기다림)
 */
import {
  PREP,
  getAs,
  patchAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  givenEventHandlersRegistered,
  givenChallenge,
  givenParticipation,
  readRows,
  expectError,
  expectFieldErrors,
  expectPlanResultResponse,
  expectResultCorrectionResponse,
} from './_helpers';

const result = (planId: number): string => `${PREP}/plans/${planId}/result`;

describe('prep-service - 판 결과 보기와 고치기 (P20, P21)', () => {
  describe('1. 판 결과 보기 (P20)', () => {
    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await getAs(result(1), sub).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('판 결과 없음 (판이 없거나 아직 진행 중) 시 404 PLAN_NOT_FOUND 또는 409 PLAN_IN_PROGRESS 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['EATEN'] });
      const notFound = await getAs(result(other.planId), m.sub).expect(404);
      expectError(notFound.body, 'PLAN_NOT_FOUND');
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const inProgress = await getAs(result(p.planId), m.sub).expect(409);
      expectError(inProgress.body, 'PLAN_IN_PROGRESS');
    });

    it('판 결과 있음 시 200 OK와 최신 값·완료율·응원 문구·사 먹었다면 금액·나만의 기준·다음 판 일정·판 기간·이번 판 메뉴 반환, 처음 본 시각 기록', async () => {
      const m = await givenMember();
      const mealDates = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
      const p = await givenPlan(m, {
        state: 'ENDED',
        mealDates,
        statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN', 'DISCARDED_SPOILED'],
        myMenuNames: ['엄마표 제육', '닭가슴살 덮밥'],
        menuNames: ['엄마표 제육', null, '엄마표 제육', '닭가슴살 덮밥', '엄마표 제육'],
      });
      const res = await getAs(result(p.planId), m.sub).expect(200);
      expectPlanResultResponse(res.body);
      // D-41: 판 기간 = plans.meal_dates 그대로, 메뉴 = 통 번호 차례로 처음 나온 것만 (같은 메뉴 1번, 안 붙인 통 뺌)
      expect(res.body.mealDates).toEqual(mealDates);
      expect(res.body.menus.map((x: { kind: string; name: string }) => [x.kind, x.name])).toEqual([
        ['MY_MENU', '엄마표 제육'],
        ['MY_MENU', '닭가슴살 덮밥'],
      ]);
      expect(res.body.menus[0].myMenuId).toBe(p.myMenuIds[0]);
      // 메뉴를 하나도 안 붙인 판·통 기록 없음 판은 빈 목록 (null 아님) → 화면 17·20이 그림 줄을 숨김
      const bare = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
      const bareRes = await getAs(result(bare.planId), m.sub).expect(200);
      expect(bareRes.body.menus).toEqual([]);
      expect(bareRes.body.mealDates.length).toBeGreaterThanOrEqual(1);
      expect(res.body.numbers).toEqual(expect.objectContaining({ madeCount: 5, eatenCount: 4, safeDiscardCount: 1, blankCount: 0 }));
      expect(res.body.numbers.completionRate).toBeCloseTo(0.8);
      expect(res.body.lunchPriceWon).toBe(9500);
      expect(res.body.eatOutCostWon).toBe(4 * 9500);
      expect(res.body.nextSchedule.defaultDays).toBe(7);
      await getAs(result(p.planId), m.sub).expect(200);
      const r = await readRows('plan_results', { plan_id: p.planId });
      expect(r[0].first_viewed_at).not.toBeNull();
    });

    describe('[v1.1] 챌린지 완주 여부', () => {
      it('챌린지 판 (v1.1) 옵션 활성화 시 ChallengeStatusGateway로 읽은 완주 여부(최신 값 기준) 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'], challengeId: ch.challengeId });
        await givenParticipation(m, ch.challengeId, { planId: p.planId });
        const res = await getAs(result(p.planId), m.sub).expect(200);
        expect(typeof res.body.challengeCompleted).toBe('boolean');
      });
    });
  });

  describe('[v1.1] 2. 판 결과 고치기 (P21, v1.1, 다음 판 시작 전까지)', () => {
    it('검증 실패 (새 상태 UNDECIDED·통 번호 0·멱등 키 없음) 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
      const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 0, newStatus: 'UNDECIDED' }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      expectFieldErrors(res.body);
    });

    describe('검증 통과', () => {
      it('검증 통과 시 sub·판 번호·통 번호·새 상태·멱등 키를 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
        const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
        expectResultCorrectionResponse(res.body);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await patchAs(result(1), sub, idemKey()).send({ containerId: 1, newStatus: 'EATEN' }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('이미 받은 키 (다시 누름) 시 200 OK와 이미 반영됨 + 남긴 응답 요약 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
        const key = idemKey();
        await patchAs(result(p.planId), m.sub, key).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
        const again = await patchAs(result(p.planId), m.sub, key).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
        expect(again.body.alreadyApplied).toBe(true);
      });

      describe('처음 받은 키', () => {
        it('처음 받은 키 시 판을 잠가 읽고 이 판 뒤에 시작한 판이 있는지 함께 봄', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'] });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 1, newStatus: 'EATEN' }).expect(200);
          expect(res.body.alreadyApplied).toBe(false);
        });

        it('판·통 없음, 내 판 아님 시 404 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'] });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 9, newStatus: 'EATEN' }).expect(404);
          expectError(res.body, 'CONTAINER_NOT_FOUND');
        });

        it('판이 아직 진행 중 시 409 PLAN_IN_PROGRESS 반환 (진행 중 고치기는 P11 "고침")', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['NOT_EATEN', 'UNDECIDED'] });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 1, newStatus: 'EATEN' }).expect(409);
          expectError(res.body, 'PLAN_IN_PROGRESS');
        });

        it('다음 판이 이미 시작됨 시 409 NEXT_PLAN_STARTED 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'], nextPlanStarted: true });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 1, newStatus: 'EATEN' }).expect(409);
          expectError(res.body, 'NEXT_PLAN_STARTED');
        });

        it('고칠 수 있음 시 통 상태(방법 RESULT_CORRECTION)·최신 값·나만의 기준을 고치고 200 반환 (확정 값 그대로)', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
          const before = await readRows('plan_results', { plan_id: p.planId });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
          expectResultCorrectionResponse(res.body);
          expect(res.body.numbers.eatenCount).toBe(2);
          const after = await readRows('plan_results', { plan_id: p.planId });
          expect(after[0].confirmed_numbers).toEqual(before[0].confirmed_numbers);
          const hist = await readRows('container_status_histories', { plan_id: p.planId, method: 'RESULT_CORRECTION' });
          expect(hist).toHaveLength(1);
        });

        it('받는 쪽 등록됨 (v1.1) + 챌린지 판 옵션 활성화 시 사건 {source=RESULT_CORRECTED}로 완주를 최신 값으로 다시 판정', async () => {
          await givenEventHandlersRegistered();
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'], challengeId: ch.challengeId });
          await givenParticipation(m, ch.challengeId, { planId: p.planId });
          await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
          const rows = await readRows('challenge_participations', { plan_id: p.planId });
          expect(rows[0].completed).toBe(true);
        });

        it('챌린지 판 (v1.1) 옵션 활성화 시 응답에 완주 여부 challengeCompleted를 넣음', async () => {
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS8', startDate: '2026-12-14', endDate: '2026-12-20' });
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'], challengeId: ch.challengeId });
          await givenParticipation(m, ch.challengeId, { planId: p.planId });
          const res = await patchAs(result(p.planId), m.sub, idemKey()).send({ containerId: 2, newStatus: 'EATEN' }).expect(200);
          expect(typeof res.body.challengeCompleted).toBe('boolean');
        });
      });
    });
  });
});
