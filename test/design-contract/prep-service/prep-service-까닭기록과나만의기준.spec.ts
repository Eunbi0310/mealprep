/**
 * 행위 계약: prep-service-까닭기록과나만의기준.puml → P19 POST /api/prep/plans/{planId}/reflection
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 11개 = it() 11개
 *
 * 설계 규칙 (note → 주석, PersonalStandardPolicy)
 * - 다음 판 통 수 1 ~ 28 안 (예: "양이 많아 남음" 1통 → 5통이 4통, "모자랐음" → 만든 통 + 1)
 * - "모자랐음" +1은 여기서 한 번만 더함. P03 안내 규칙 3은 이 기준을 그대로 씀 (D-36)
 * - 메뉴 짝: 통에 메뉴가 붙은 판에서만
 * - 모두 건너뜀: 통 수를 줄이지 않음. 지난 기준 그대로, 첫 판이면 이번 판 만든 통 수. 메뉴 짝 없음, 규칙 번호 5
 * - 바뀐 까닭을 함께 남김 (UFR-PREP-075 통 수 안내가 읽음). 나만의 기준은 새 판(版)으로 넣고 지난 기준은 지우지 않음
 * - 통마다 "까닭"·"건너뜀"(못 먹음 통) / "안 물음"(빈칸 통) 나눠 남김 (NFR-C14). 먹음 통은 줄을 남기지 않음.
 *   상해서 버림 통은 "상함이 보임" 미리 정함 (D-37)
 * - "모두 같은 까닭"은 못 먹음 통에만 펼침. 버림 통은 "상함이 보임" 그대로, 못 먹음 0개면 무시 (D-37). 글 칸 0개 (NFR-S1)
 * - 쓰지 않는 칸(containerAnswers·sameReasonForAll·portionAnswer)은 빼도·null이어도 "없음" (D-38)
 * - "상함이 보임"으로 바뀐 통은 판 결과 최신 값만 다시 셈, 확정 값은 판 끝 값 그대로 (D-39)
 * - 한 판에 한 번만 물음 (NFR-P5). 외부 호출 0개
 */
import {
  PREP,
  postAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  readRows,
  expectError,
  expectFieldErrors,
  expectReflectionResponse,
} from './_helpers';

const reflection = (planId: number): string => `${PREP}/plans/${planId}/reflection`;

describe('prep-service - 통별 까닭·양 기록과 나만의 기준 정하기 (P19)', () => {
  it('검증 실패 (없는 까닭 이름·글 칸 들어옴) 시 400 VALIDATION_ERROR와 틀린 칸 반환', async () => {
    const m = await givenMember();
    const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'] });
    const res = await postAs(reflection(p.planId), m.sub, idemKey())
      .send({ containerAnswers: [{ containerId: 1, answer: 'LAZY' }], memo: '귀찮았음' })
      .expect(400);
    expectError(res.body, 'VALIDATION_ERROR');
    expectFieldErrors(res.body);
  });

  describe('검증 통과', () => {
    it('검증 통과 시 sub·판 번호·답·멱등 키를 UseCase로 넘겨 처리함', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
      const res = await postAs(reflection(p.planId), m.sub, idemKey())
        .send({ containerAnswers: [{ containerId: 2, answer: 'SCHEDULE' }] })
        .expect(201);
      expectReflectionResponse(res.body);
    });

    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await postAs(reflection(1), sub, idemKey()).send({ containerAnswers: [] }).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('이미 받은 키 시 200 OK와 이미 반영됨 + 남긴 응답 요약 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
      const key = idemKey();
      const send = { containerAnswers: [{ containerId: 2, answer: 'TOO_MUCH' }] };
      await postAs(reflection(p.planId), m.sub, key).send(send).expect(201);
      const again = await postAs(reflection(p.planId), m.sub, key).send(send).expect(200);
      expectReflectionResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
    });

    describe('처음 받은 키', () => {
      it('처음 받은 키 시 판을 잠가 읽고 이 판의 까닭·양 답이 이미 있는지 확인함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'] });
        const res = await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 1, answer: 'SKIPPED' }] })
          .expect(201);
        expect(res.body.alreadyApplied).toBe(false);
      });

      it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
        const m = await givenMember();
        const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['NOT_EATEN'] });
        const res = await postAs(reflection(other.planId), m.sub, idemKey()).send({ containerAnswers: [] }).expect(404);
        expectError(res.body, 'PLAN_NOT_FOUND');
      });

      it('판이 아직 진행 중 시 409 PLAN_IN_PROGRESS 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['NOT_EATEN', 'UNDECIDED'] });
        const res = await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 1, answer: 'TOO_MUCH' }] })
          .expect(409);
        expectError(res.body, 'PLAN_IN_PROGRESS');
      });

      it('이미 답한 판 (다른 멱등 키로 또 옴) 시 409 ALREADY_ANSWERED 반환 (한 판에 한 번만 물음)', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['NOT_EATEN'], reflectionAnswered: true });
        const res = await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 1, answer: 'TOO_MUCH' }] })
          .expect(409);
        expectError(res.body, 'ALREADY_ANSWERED');
      });

      it('먹음 통에 까닭이 오거나 모두 먹지 않은 판에 양 답이 옴 시 400 NOT_ASKABLE_CONTAINER 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
        const res = await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 1, answer: 'BORED' }] })
          .expect(400);
        expectError(res.body, 'NOT_ASKABLE_CONTAINER');
        await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [], portionAnswer: 'NOT_ENOUGH' })
          .expect(400);
      });

      it('받음 시 통별 답·나만의 기준 새 판을 저장하고 201 Created와 기준 정해짐(SET)·바뀐 까닭 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN', 'NOT_EATEN'] });
        const res = await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 5, answer: 'TOO_MUCH' }] })
          .expect(201);
        expectReflectionResponse(res.body);
        expect(res.body.standardChange).toBe('SET');
        expect(res.body.personalStandard.nextContainerCount).toBe(4);
        expect(res.body.personalStandard.changedReasons).toContain('TOO_MUCH');
        expect(res.body.personalStandard.basePlanId).toBe(p.planId);
        /** 먹음 통은 줄을 남기지 않음 → 못 먹음 1통 줄만 (D-37) */
        expect(await readRows('container_reflections', { plan_id: p.planId })).toHaveLength(1);
        expect(await readRows('personal_standards', { member_id: m.memberId })).toHaveLength(1);
      });

      it('못 먹음 통에 "상함이 보임" 옵션 활성화 시 그 통을 "상해서 버림"으로 바꾸고 판 결과 안전한 버림 수를 다시 셈 (완료율 그대로)', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'] });
        await postAs(reflection(p.planId), m.sub, idemKey())
          .send({ containerAnswers: [{ containerId: 2, answer: 'LOOKED_SPOILED' }] })
          .expect(201);
        const c = await readRows('containers', { plan_id: p.planId, container_id: 2 });
        expect(c[0].status).toBe('DISCARDED_SPOILED');
        const hist = await readRows('container_status_histories', { plan_id: p.planId, container_id: 2, method: 'REVIEW' });
        expect(hist).toHaveLength(1);
      });
    });
  });
});
