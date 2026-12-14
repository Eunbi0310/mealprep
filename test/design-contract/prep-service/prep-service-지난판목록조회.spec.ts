/**
 * 행위 계약: prep-service-지난판목록조회.puml → P02 GET /api/prep/plans?status=ended (v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03). 분기(alt/else/opt) 5개 = it() 5개
 *
 * 설계 규칙 (note → 주석)
 * - 만든 통 수·먹은 통 수는 판 결과의 최신 값 기준 (판 결과 고치기 UFR-PREP-350 반영, 가정)
 * - 완료율은 응답에 넣지 않음. 화면이 먹은 통 수를 먼저, 크게 보임 (PRD 9장 원칙 2)
 * - 개수 제한은 API 설계에서 정함 (가정: 첫 버전은 판 수가 적어 모두 줌)
 */
import {
  PREP,
  getAs,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenStoreFailure,
  expectError,
  DATE_RE,
} from './_helpers';

const ENDED = `${PREP}/plans?status=ended`;

describe('[v1.1] prep-service - 지난 판 목록 조회 (P02, v1.1)', () => {
  it('status가 없거나 다른 값 시 400 받는 값 안내 반환', async () => {
    const m = await givenMember();
    const res = await getAs(`${PREP}/plans?status=active`, m.sub).expect(400);
    expectError(res.body, 'VALIDATION_ERROR');
  });

  it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
    const sub = await givenWithdrawnSub();
    const res = await getAs(ENDED, sub).expect(401);
    expectError(res.body, 'MEMBER_NOT_FOUND');
  });

  it('저장소 오류·시간 초과 시 500 반환 (화면 "잠시 뒤 다시 볼 수 있어요", 새 판 시작은 막지 않음)', async () => {
    const m = await givenMember();
    await givenStoreFailure();
    const res = await getAs(ENDED, m.sub).expect(500);
    expectError(res.body, 'INTERNAL_ERROR');
  });

  it('끝난 판 없음 (첫 판) 시 200 OK와 빈 판 목록 반환', async () => {
    const m = await givenMember();
    const res = await getAs(ENDED, m.sub).expect(200);
    expect(res.body).toHaveProperty('plans');
    expect(res.body.plans).toHaveLength(0);
  });

  it('끝난 판 있음 시 200 OK와 최근 판 먼저 {판 번호, 시작 날, 메뉴 이름, 만든 통 수, 먹은 통 수} 반환', async () => {
    const m = await givenMember();
    const older = await givenPlan(m, { state: 'ENDED', mealDates: ['2026-12-07'], statuses: ['EATEN'], menuNames: ['닭가슴살 카레'] });
    const newer = await givenPlan(m, { state: 'ENDED', mealDates: ['2026-12-14'], statuses: ['EATEN', 'NOT_EATEN'] });
    const res = await getAs(ENDED, m.sub).expect(200);
    expect(res.body.plans.map((p: { planId: number }) => p.planId)).toEqual([newer.planId, older.planId]);
    for (const p of res.body.plans) {
      expect(typeof p.planId).toBe('number');
      expect(p.startDate).toMatch(DATE_RE);
      expect(Array.isArray(p.menuNames)).toBe(true);
      expect(typeof p.madeCount).toBe('number');
      expect(typeof p.eatenCount).toBe('number');
      expect(p).not.toHaveProperty('completionRate');
    }
  });
});
