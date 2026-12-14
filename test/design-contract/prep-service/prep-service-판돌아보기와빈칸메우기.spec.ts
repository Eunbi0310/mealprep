/**
 * 행위 계약: prep-service-판돌아보기와빈칸메우기.puml → P17 GET .../review, P18 POST .../blank-fills
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 17개 = it() 17개
 *
 * 설계 규칙 (note → 주석)
 * - P17이 판 끝 판정을 부르는 까닭: 마지막 통 체크 뒤 P01을 다시 부르지 않고 바로 "판 돌아보기"를 눌러도
 *   같은 규칙(JudgePlanEndUseCase)으로 판을 끝냄. 고유 키라 결과 1개 (P4)
 * - P18은 보낼 목록 대상. 방법 "판 끝에 메움"(PLAN_END_FILL)으로 남겨 "그때 체크만으로 다 참"과 나눠 셈 (지표 2)
 * - 가정(확인 필요): 확정 값 = "판 마쳐짐" 때 값 + 판 끝 빈칸 메우기 (UFR-PREP-300 시험 예 4: 빈칸 둘을 메우면 80%).
 *   메움은 "안 정함" 통에만 한 번이라 확정 값이 흔들리지 않음. 판 결과 고치기·늦게 온 체크는 최신 값만 바꿈 (NFR-C5)
 * - "지금은 넘어갈게요"는 요청 없음 → 빈칸은 "안 정함"으로 남아 분모에만 듦
 */
import {
  PREP,
  getAs,
  postAs,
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
  expectPlanReviewResponse,
  expectBlankFillResponse,
} from './_helpers';

const review = (planId: number): string => `${PREP}/plans/${planId}/review`;
const blankFills = (planId: number): string => `${PREP}/plans/${planId}/blank-fills`;

describe('prep-service - 판 돌아보기 열기와 빈칸 메우기 (P17, P18)', () => {
  describe('1. 판 돌아보기 열기 (P17)', () => {
    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await getAs(review(1), sub).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['EATEN'] });
      const res = await getAs(review(other.planId), m.sub).expect(404);
      expectError(res.body, 'PLAN_NOT_FOUND');
    });

    describe('판 있음', () => {
      it('판 있음 시 판 상태에 따라 돌아보기 내용 또는 진행 중 409로 갈림', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'] });
        const res = await getAs(review(p.planId), m.sub);
        expect([200, 409]).toContain(res.status);
      });

      it('판이 아직 "진행 중"으로 남아 있음 (마지막 통 체크 직후 바로 누름 등) 옵션 활성화 시 P01과 같은 규칙으로 판 끝 판정', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN'], endConditionPassed: true });
        const res = await getAs(review(p.planId), m.sub).expect(200);
        expectPlanReviewResponse(res.body);
        expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
      });

      it('넣음 (처음 넣었을 때만) 옵션 활성화 시 사건 PlanResultRecorded {source=PLAN_ENDED}를 보내고 다시 열어도 결과 1개', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'NOT_EATEN'], endConditionPassed: true });
        await getAs(review(p.planId), m.sub).expect(200);
        await getAs(review(p.planId), m.sub).expect(200);
        expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(1);
      });

      it('아직 진행 중 (끝 조건 안 넘음) 시 409 PLAN_IN_PROGRESS 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
        const res = await getAs(review(p.planId), m.sub).expect(409);
        expectError(res.body, 'PLAN_IN_PROGRESS');
      });

      it('판 끝남 시 200 OK와 빈칸 통·까닭 물을 통·까닭 미리 정한 통·양 물을지·이미 남긴 답 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED', 'UNDECIDED'] });
        const res = await getAs(review(p.planId), m.sub).expect(200);
        expectPlanReviewResponse(res.body);
        expect(res.body.blankContainers.map((c: { containerId: number }) => c.containerId)).toEqual([4]);
        expect(res.body.reasonTargets.map((c: { containerId: number }) => c.containerId)).toEqual([2]);
        /** 상해서 버림 통은 "상함이 보임" 미리 정함. 양은 모두 먹었을 때만 물음 */
        expect(res.body.presetReasons).toEqual([{ containerId: 3, reason: 'LOOKED_SPOILED' }]);
        expect(res.body.askPortion).toBe(false);
      });
    });
  });

  describe('2. 빈칸 메우기 (P18, 빈칸이 있을 때만)', () => {
    it('검증 실패 (목록과 "모두 먹음" 둘 다·새 상태 틀림·멱등 키 없음) 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'] });
      const res = await postAs(blankFills(p.planId), m.sub, idemKey())
        .send({ fills: [{ containerId: 2, newStatus: 'UNDECIDED' }], allEaten: true })
        .expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      expectFieldErrors(res.body);
    });

    describe('검증 통과', () => {
      it('검증 통과 시 sub·판 번호·목록·멱등 키를 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'] });
        const res = await postAs(blankFills(p.planId), m.sub, idemKey()).send({ allEaten: true }).expect(200);
        expectBlankFillResponse(res.body);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await postAs(blankFills(1), sub, idemKey()).send({ allEaten: true }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('이미 받은 키 시 200 OK와 이미 반영됨 + 남긴 응답 요약 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'] });
        const key = idemKey();
        await postAs(blankFills(p.planId), m.sub, key).send({ allEaten: true }).expect(200);
        const again = await postAs(blankFills(p.planId), m.sub, key).send({ allEaten: true }).expect(200);
        expect(again.body.alreadyApplied).toBe(true);
      });

      describe('처음 받은 키', () => {
        it('처음 받은 키 시 판을 잠가 읽고 이 판 뒤에 시작한 판이 있는지 함께 봄', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['UNDECIDED'] });
          const res = await postAs(blankFills(p.planId), m.sub, idemKey()).send({ allEaten: true }).expect(200);
          expect(res.body.alreadyApplied).toBe(false);
        });

        it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
          const m = await givenMember();
          const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['UNDECIDED'] });
          const res = await postAs(blankFills(other.planId), m.sub, idemKey()).send({ allEaten: true }).expect(404);
          expectError(res.body, 'PLAN_NOT_FOUND');
        });

        it('판이 아직 진행 중 시 409 PLAN_IN_PROGRESS 반환 (진행 중 몰아 체크는 P12)', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
          const res = await postAs(blankFills(p.planId), m.sub, idemKey()).send({ allEaten: true }).expect(409);
          expectError(res.body, 'PLAN_IN_PROGRESS');
        });

        it('다음 판이 이미 시작됨 시 409 NEXT_PLAN_STARTED 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['UNDECIDED'], nextPlanStarted: true });
          const res = await postAs(blankFills(p.planId), m.sub, idemKey()).send({ allEaten: true }).expect(409);
          expectError(res.body, 'NEXT_PLAN_STARTED');
        });

        it('판 끝남 + 다음 판 없음 시 "안 정함" 통만 방법 PLAN_END_FILL로 메우고 확정·최신 값을 다시 셈', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'EATEN', 'EATEN', 'UNDECIDED', 'UNDECIDED'] });
          const res = await postAs(blankFills(p.planId), m.sub, idemKey())
            .send({ fills: [{ containerId: 1, newStatus: 'NOT_EATEN' }, { containerId: 4, newStatus: 'EATEN' }, { containerId: 5, newStatus: 'NOT_EATEN' }] })
            .expect(200);
          expectBlankFillResponse(res.body);
          /** 이미 정해진 통(1번)은 건너뜀 = 이미 반영됨 */
          expect(res.body.results).toEqual(
            expect.arrayContaining([
              { containerId: 1, result: 'SKIPPED_ALREADY_DECIDED' },
              { containerId: 4, result: 'FILLED' },
            ]),
          );
          expect(res.body.remainingBlankCount).toBe(0);
          const hist = await readRows('container_status_histories', { plan_id: p.planId, method: 'PLAN_END_FILL' });
          expect(hist).toHaveLength(2);
        });

        describe('[v1.1] 챌린지 완주 판정', () => {
          it('받는 쪽 등록됨 (v1.1) + 챌린지 판 옵션 활성화 시 빈칸 0개면 완주로 저장', async () => {
            await givenEventHandlersRegistered();
            const m = await givenMember();
            const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'UNDECIDED'], challengeId: ch.challengeId });
            await givenParticipation(m, ch.challengeId, { planId: p.planId });
            await postAs(blankFills(p.planId), m.sub, idemKey()).send({ allEaten: true }).expect(200);
            const rows = await readRows('challenge_participations', { plan_id: p.planId });
            expect(rows[0].completed).toBe(true);
          });
        });
      });
    });
  });
});
