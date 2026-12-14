/**
 * 행위 계약: prep-service-판짜기안내조회.puml → P03 GET /api/prep/plan-guide
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 10개 = it() 10개
 *
 * 설계 규칙 (note → 주석)
 * - 읽기만 함 (멱등 키·쓰기 없음). 안내 규칙 번호는 판 시작(P06) 때 판에 남김 (NFR-C13)
 * - 규칙 4 "불러오기 실패"는 서버가 고르지 않음. 응답을 못 받았을 때 화면이 고르고 P06 때 4를 보냄
 * - 기준 통 수는 1 ~ 28 안으로 맞춤 (넘으면 28)
 * - 나눔 안내(v1.2)는 일수만 넘기고 비교는 화면이 함. 안전 기준처럼 쓰지 않음
 * - 안내 문구("지난번 4통 먹었어요")는 화면이 만듦. 탓하는 말 0건
 * - 회원 줄이 없는 sub(로그인만 하고 P06 전, 탈퇴 뒤 남은 토큰)도 401이 아니라 200 규칙 1 (dev-plan D-42, 2026-12-14).
 *   가입은 P06에서만 하므로 가입 직전 조회는 정상 상태. 회원을 만들지 않음. 남은 토큰은 P06·P01이 401로 거름
 */
import {
  PREP,
  getAs,
  givenMember,
  givenNewSub,
  givenWithdrawnSub,
  givenPlan,
  givenConfigReload,
  givenStoreFailure,
  readRows,
  expectError,
  expectPlanGuideResponse,
} from './_helpers';

const GUIDE = `${PREP}/plan-guide`;

describe('prep-service - 판 짜기 안내 조회 (P03 통 수 안내 바탕 · 메뉴 짝 · 나눔 일수 · 진행 중 판)', () => {
  describe('1. 요청 받기', () => {
    it('회원 없음 (로그인만 하고 P06 전, 탈퇴 뒤 남은 토큰) 시 회원을 만들지 않고 200 OK와 규칙 1 반환 (D-42)', async () => {
      for (const sub of [givenNewSub(), await givenWithdrawnSub()]) {
        const res = await getAs(GUIDE, sub).expect(200);
        expectPlanGuideResponse(res.body);
        expect(res.body.guideRuleNo).toBe(1);
        expect(res.body.baseContainerCount ?? null).toBeNull();
        expect(res.body.inProgressPlanId ?? null).toBeNull();
        expect(await readRows('members', { sub })).toHaveLength(0);
      }
    });
  });

  describe('2. 규칙 값 읽기 (메모리 사본 5분)', () => {
    it('메모리 사본이 5분 지남 (T7) 옵션 활성화 시 Parameter Store에서 다시 읽고, 실패해도 마지막 값으로 200 반환', async () => {
      const m = await givenMember();
      await givenConfigReload('FAIL');
      const res = await getAs(GUIDE, m.sub).expect(200);
      expectPlanGuideResponse(res.body);
      expect(res.body.ranges.mealDays).toEqual({ min: 1, max: 14 });
      expect(res.body.ranges.containerCount).toEqual({ min: 1, max: 28 });
    });
  });

  describe('3. 지난 판 결과 읽기 (읽기 전용 세션)', () => {
    it('지난 판 있음 옵션 활성화 시 판 결과·나만의 기준·통별 까닭을 읽어 안내 바탕에 씀', async () => {
      const m = await givenMember();
      await givenPlan(m, {
        state: 'ENDED',
        statuses: ['EATEN', 'EATEN', 'EATEN', 'NOT_EATEN'],
        reflection: { containerAnswers: ['TOO_MUCH'], portionAnswer: 'SKIPPED' },
      });
      const res = await getAs(GUIDE, m.sub).expect(200);
      expectPlanGuideResponse(res.body);
      expect(res.body.guideRuleNo).not.toBe(1);
      expect(typeof res.body.baseContainerCount).toBe('number');
    });
  });

  describe('4. 통 수 안내 규칙 고르기 (도메인 규칙)', () => {
    it('끝난 판 없음 (첫 판) 시 규칙 1, 기준 통 수 없음 반환', async () => {
      const m = await givenMember();
      const res = await getAs(GUIDE, m.sub).expect(200);
      expect(res.body.guideRuleNo).toBe(1);
      expect(res.body.baseContainerCount ?? null).toBeNull();
    });

    it('지난 판 까닭·양을 모두 건너뜀 시 규칙 5, 기준 통 수 = 나만의 기준 (줄이지 않음) 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, {
        state: 'ENDED',
        statuses: ['EATEN', 'EATEN', 'NOT_EATEN', 'NOT_EATEN', 'EATEN'],
        reflection: { containerAnswers: ['SKIPPED', 'SKIPPED'], portionAnswer: 'SKIPPED' },
      });
      const res = await getAs(GUIDE, m.sub).expect(200);
      expect(res.body.guideRuleNo).toBe(5);
      expect(res.body.baseContainerCount).toBe(5);
    });

    /** +1은 P19가 기준(만든 4 + 1 = 5)에 이미 넣음. 안내는 그 기준 그대로 (두 번 늘지 않음, D-36) */
    it('지난 판 양 답에 "모자랐음" 있음 시 규칙 3, 기준 통 수 = 나만의 기준(만든 통 + 1) 그대로 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, {
        state: 'ENDED',
        statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN'],
        reflection: { containerAnswers: [], portionAnswer: 'NOT_ENOUGH' },
      });
      const res = await getAs(GUIDE, m.sub).expect(200);
      expect(res.body.guideRuleNo).toBe(3);
      expect(res.body.baseContainerCount).toBe(5);
      expect(res.body.baseContainerCount).toBeLessThanOrEqual(28);
    });

    it('그 밖 (나만의 기준 있음) 시 규칙 2, 기준 통 수 = 나만의 기준 통 수 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, {
        state: 'ENDED',
        statuses: ['EATEN', 'EATEN', 'EATEN', 'EATEN', 'NOT_EATEN'],
        reflection: { containerAnswers: ['TOO_MUCH'], portionAnswer: 'SKIPPED' },
      });
      const res = await getAs(GUIDE, m.sub).expect(200);
      expect(res.body.guideRuleNo).toBe(2);
      expect(res.body.baseContainerCount).toBe(4);
    });

    describe('[v1.1] 메뉴 짝 안내', () => {
      it('v1.1 메뉴 짝 안내 옵션 활성화 시 지난 판 까닭에 "질림"이 있고 메뉴 붙인 통이 있으면 suggestMenuPairing true', async () => {
        const m = await givenMember();
        await givenPlan(m, {
          state: 'ENDED',
          statuses: ['EATEN', 'NOT_EATEN'],
          menuNames: ['닭가슴살 카레', '닭가슴살 카레'],
          reflection: { containerAnswers: ['BORED'], portionAnswer: 'SKIPPED' },
        });
        const res = await getAs(GUIDE, m.sub).expect(200);
        /** "건너뜀"뿐이거나 첫 판이면 false */
        expect(res.body.suggestMenuPairing).toBe(true);
      });
    });
  });

  describe('5. 응답', () => {
    it('저장소 오류·시간 초과 시 500 INTERNAL_ERROR 반환 (화면은 규칙 4로 고른 날 수만큼 안내)', async () => {
      const m = await givenMember();
      await givenStoreFailure();
      const res = await getAs(GUIDE, m.sub).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    it('정상 시 200 OK와 안내 규칙 번호·기준 통 수·범위 값·규칙 버전·진행 중 판 번호 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await getAs(GUIDE, m.sub).expect(200);
      expectPlanGuideResponse(res.body);
      expect(res.body.inProgressPlanId).toBe(p.planId);
      expect(res.body).toHaveProperty('splitGuideDays');
    });
  });
});
