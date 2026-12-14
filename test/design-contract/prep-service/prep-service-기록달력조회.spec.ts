/**
 * 행위 계약: prep-service-기록달력조회.puml → P04 GET /api/prep/calendar, P05 GET /api/prep/calendar/{date}
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 7개 = it() 7개
 *
 * 설계 규칙 (note → 주석)
 * - 공통: 토큰 의존성이 sub를 꺼냄(없으면 401). sub로 회원을 찾고 없으면 401. 모든 조회에 회원 번호 조건 (SC1·NFR-S11)
 * - "기록 있는 날" = 그날 먹음·못 먹음·버림 체크가 하나라도 있는 날 (가정, P05와 같은 기준)
 * - "체크" = 판 안에서 누른 바꿈만 (방법 AT_THE_TIME·CORRECTION, 누른 시각의 한국 날짜, 늦은 체크는 누른 날).
 *   판 끝 뒤 바꿈(PLAN_END_FILL 빈칸 메우기·REVIEW 상함이 보임·RESULT_CORRECTION)은 달력에 잡지 않음 (D-46, 2026-12-14).
 *   메운 날은 먹은 날이 아니라서 먹을 날이 아닌 날에 지난 판 통이 보이지 않게 함. 그 값은 판 결과·지난 판 목록에서 봄
 * - 먹을 날 고르기·기본 7일은 화면이 함. 서버는 지난 기록만 줌
 * - 메뉴 이름은 통에 복사해 둔 문구 (recipe-service 안 부름). 보기만 하는 경로라 고치기 없음 (고치기는 P11)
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

const CAL = `${PREP}/calendar`;

describe('prep-service - 기록 달력 조회 (P04 달력 · P05 기록 있는 지난 날 그날 기록)', () => {
  describe('1. 달력 (P04)', () => {
    it('날짜 형식이 틀림, from이 to보다 늦음, 기간이 너무 김 (가정: 최대 26주) 시 400 반환', async () => {
      const m = await givenMember();
      const res = await getAs(`${CAL}?from=2026-12-31&to=2026-12-01`, m.sub).expect(400);
      expectError(res.body);
      expect(['VALIDATION_ERROR', 'OUT_OF_RANGE']).toContain(res.body.code);
    });

    it('회원 없음 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await getAs(`${CAL}?from=2026-12-07&to=2027-01-11`, sub).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('저장소 오류 시 500 반환 (화면은 지난 날 점 없이 오늘이 든 주부터 보이고 고르기는 계속)', async () => {
      const m = await givenMember();
      await givenStoreFailure();
      const res = await getAs(`${CAL}?from=2026-12-07&to=2027-01-11`, m.sub).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
    });

    it('정상 시 200 OK와 첫 판 시작 날·기간 안 기록 있는 날 목록 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, { state: 'IN_PROGRESS', mealDates: ['2026-12-14', '2026-12-15'], statuses: ['EATEN', 'UNDECIDED'] });
      const res = await getAs(`${CAL}?from=2026-12-07&to=2027-01-11`, m.sub).expect(200);
      expect(res.body).toHaveProperty('recordedDates');
      expect(res.body).toHaveProperty('firstPlanStartDate');
      expect(Array.isArray(res.body.recordedDates)).toBe(true);
      for (const d of res.body.recordedDates) {
        expect(d).toMatch(DATE_RE);
      }
      expect(res.body.firstPlanStartDate).toBe('2026-12-14');
    });
  });

  describe('2. 기록 있는 지난 날 그날 기록 (P05, 보기만)', () => {
    it('형식이 틀림 시 400 날짜 형식 안내 반환', async () => {
      const m = await givenMember();
      const res = await getAs(`${CAL}/2026-13-45`, m.sub).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    it('그날 기록 없음 시 200 OK와 빈 통 목록 반환', async () => {
      const m = await givenMember();
      const res = await getAs(`${CAL}/2026-12-01`, m.sub).expect(200);
      expect(res.body).toHaveProperty('date', '2026-12-01');
      expect(res.body).toHaveProperty('containers');
      expect(res.body.containers).toHaveLength(0);
    });

    it('기록 있음 시 200 OK와 그날 체크한 통 [판 번호, 통 번호, 메뉴 이름, 상태] 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, {
        state: 'IN_PROGRESS',
        mealDates: ['2026-12-14', '2026-12-15'],
        statuses: ['EATEN', 'UNDECIDED'],
        menuNames: ['닭가슴살 카레', null],
      });
      const res = await getAs(`${CAL}/2026-12-14`, m.sub).expect(200);
      expect(res.body.date).toBe('2026-12-14');
      expect(res.body.containers.length).toBeGreaterThan(0);
      const c = res.body.containers[0];
      expect(c.planId).toBe(p.planId);
      expect(typeof c.containerId).toBe('number');
      expect(c).toHaveProperty('menuName');
      expect(['UNDECIDED', 'EATEN', 'NOT_EATEN', 'DISCARDED_SPOILED']).toContain(c.status);
    });
  });
});
