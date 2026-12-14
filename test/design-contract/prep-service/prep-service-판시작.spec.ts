/**
 * 행위 계약: prep-service-판시작.puml → P06 POST /api/prep/plans
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 20개 = it() 20개 (2026-12-14 탈퇴 표시 갈래 1개 더함, D-43)
 *
 * 설계 규칙 (note → 주석)
 * - 같은 경로·같은 본문 하나로 네 경우를 받음 (결정 3): 첫 가입+판 시작(동의 함께), 가입한 사람 판 시작(동의 없음),
 *   1통 지름길(v1.1), 다음 판 시작(지난 판 번호를 받지 않고 서버가 본인 마지막 끝난 판을 찾음)
 * - 범위 검사 (SC8): 먹을 날 1 ~ 14일·날짜 겹침 없음, 확정·안내 통 수 1 ~ 28 정수, 안내 규칙 번호 1 ~ 5,
 *   1통 지름길이면 먹을 날 [오늘] 하나·확정 통 수 1. 화면 파일의 첫 판 기본값이 낡았어도 여기서 걸림
 * - 이어 하기 판정은 처음 정한 일수로 (NFR-C8). 마친 날 0일째 ~ 처음 일수째 23:59 안이면 이어 감,
 *   일정이 없으면 기본 7일로 셈
 * - 1통 지름길은 기본 흐름(P06 → P09)으로 만든 1통 판과 같은 기록이 남음
 * - 카카오·구글·Cognito·recipe-service를 부르지 않음. 로그인 방법마다 sub가 달라 두 방법 가입은 별도 회원
 * - D-04: v1.1 요청 칸(oneContainerShortcut)에 기본값이 아닌 값이 오면 v1.0은 400 VALIDATION_ERROR
 * - D-43 (2026-12-14): 회원 줄이 없어도 탈퇴 표시(pending_cleanups에 같은 sub)가 있으면 회원을 만들지 않고
 *   401 MEMBER_NOT_FOUND (동의 검사보다 먼저). 탈퇴 뒤 남은 접근 토큰(가정 최대 1시간)·Cognito 지우기 실패 동안의
 *   다시 가입을 막아 지울 수 없는 회원이 생기지 않게 함. 다시 로그인하면 새 sub라 새 회원 (UFR-PREP-040)
 */
import {
  PREP,
  postAs,
  idemKey,
  givenMember,
  givenNewSub,
  givenWithdrawnSub,
  givenPlan,
  givenClock,
  givenConfigReload,
  givenStoreFailure,
  givenConcurrentIdempotencyInsert,
  givenEventHandlersRegistered,
  givenChallenge,
  givenParticipation,
  readRows,
  expectError,
  expectFieldErrors,
  expectStartPlanResponse,
} from './_helpers';

const PLANS = `${PREP}/plans`;

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    mealDates: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'],
    confirmedContainerCount: 5,
    suggestedContainerCount: 5,
    guideRuleNo: 2,
    oneContainerShortcut: false,
    ...overrides,
  };
}

const CONSENT = { over14Confirmed: true, privacyPolicyVersion: '2026-12-01' };

describe('prep-service - 판 시작 (P06 첫 가입+판 시작 · 가입한 사람 판 시작 · 1통 지름길 · 다음 판 시작)', () => {
  describe('1. 요청 받기·형식 검사', () => {
    it('형식이 틀림 (2.5통, 날짜 아님, 멱등 키 없음) 시 422 대신 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const res = await postAs(PLANS, m.sub, idemKey()).send(body({ confirmedContainerCount: 2.5 })).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      expectFieldErrors(res.body);
      await postAs(PLANS, m.sub).send(body()).expect(400);
    });
  });

  describe('2. 규칙 값 읽기 (메모리 사본 5분)', () => {
    it('메모리 사본이 5분 지남 (T7) 옵션 활성화 시 Parameter Store에서 규칙 숫자·출시 번호를 다시 읽음', async () => {
      const m = await givenMember();
      await givenConfigReload('OK');
      const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
      expectStartPlanResponse(res.body);
    });

    it('읽기 실패 시 마지막 읽은 값으로 계속해 201 반환', async () => {
      const m = await givenMember();
      await givenConfigReload('FAIL');
      const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
      expectStartPlanResponse(res.body);
    });

    it('읽기 성공 시 새 설정 값(범위·출시 번호·규칙 버전)으로 판에 남김', async () => {
      const m = await givenMember();
      await givenConfigReload('OK');
      const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
      const rows = await readRows('plans', { plan_id: res.body.planId });
      expect(rows[0]).toHaveProperty('release_no');
      expect(rows[0]).toHaveProperty('rule_version');
    });

    it('범위 밖 (화면 검사를 거치지 않은 요청) 시 400 OUT_OF_RANGE 반환', async () => {
      const m = await givenMember();
      const res = await postAs(PLANS, m.sub, idemKey()).send(body({ confirmedContainerCount: 29 })).expect(400);
      expectError(res.body, 'OUT_OF_RANGE');
      expectFieldErrors(res.body);
    });
  });

  describe('3. 한 트랜잭션: 멱등 키 확인 → 회원 → 판', () => {
    it('이미 받은 멱등 키 (끊김 뒤 다시 누름) 시 새로 만들지 않고 200 OK와 이미 만든 판 번호 반환', async () => {
      const m = await givenMember();
      const key = idemKey();
      const first = await postAs(PLANS, m.sub, key).send(body()).expect(201);
      const again = await postAs(PLANS, m.sub, key).send(body()).expect(200);
      expectStartPlanResponse(again.body);
      expect(again.body.alreadyApplied).toBe(true);
      expect(again.body.planId).toBe(first.body.planId);
    });

    describe('처음 보는 sub (첫 가입)', () => {
      it('처음 보는 sub (첫 가입) 시 동의 기록과 함께 회원을 만들고 memberCreated true 반환', async () => {
        const sub = givenNewSub();
        const res = await postAs(PLANS, sub, idemKey()).send(body({ consent: CONSENT })).expect(201);
        expectStartPlanResponse(res.body);
        expect(res.body.memberCreated).toBe(true);
        const members = await readRows('members', { sub });
        expect(members).toHaveLength(1);
        /** 이름·이메일·전화번호 칸 없음 (SC2) */
        expect(members[0]).not.toHaveProperty('email');
      });

      it('동의 값 없음 또는 만 14세 확인 안 됨 (SC3) 시 되돌리고 400 CONSENT_REQUIRED 반환', async () => {
        const sub = givenNewSub();
        const res = await postAs(PLANS, sub, idemKey())
          .send(body({ consent: { over14Confirmed: false, privacyPolicyVersion: '2026-12-01' } }))
          .expect(400);
        expectError(res.body, 'CONSENT_REQUIRED');
        expect(await readRows('members', { sub })).toHaveLength(0);
      });

      it('탈퇴 표시가 남은 sub (탈퇴 뒤 남은 토큰) 시 동의 값이 있어도 회원을 만들지 않고 401 MEMBER_NOT_FOUND 반환 (D-43)', async () => {
        const sub = await givenWithdrawnSub();
        const res = await postAs(PLANS, sub, idemKey()).send(body({ consent: CONSENT })).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
        expect(await readRows('members', { sub })).toHaveLength(0);
      });
    });

    it('이미 가입한 회원 시 본문에 동의 값이 와도 처음 동의 기록을 다시 쓰지 않음', async () => {
      const m = await givenMember();
      const before = await readRows('members', { sub: m.sub });
      const res = await postAs(PLANS, m.sub, idemKey())
        .send(body({ consent: { over14Confirmed: true, privacyPolicyVersion: '2099-01-01' } }))
        .expect(201);
      expect(res.body.memberCreated).toBe(false);
      const after = await readRows('members', { sub: m.sub });
      expect(after[0].privacy_policy_version).toBe(before[0].privacy_policy_version);
    });

    it('진행 중 판 있음 (다른 기기에서 먼저 시작, 이전 판이 아직 진행 중) 시 409 PLAN_IN_PROGRESS_EXISTS와 진행 중 판 번호 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(409);
      expectError(res.body, 'PLAN_IN_PROGRESS_EXISTS');
      expect(res.body.context.inProgressPlanId).toBe(p.planId);
    });

    it('지난 판 있음 (다음 판 시작) 옵션 활성화 시 처음 정한 일수로 이어 하기를 판정해 판에 남김', async () => {
      const m = await givenMember();
      await givenClock('2026-12-20T09:00:00+09:00');
      const last = await givenPlan(m, {
        state: 'ENDED',
        statuses: ['EATEN'],
        endedAt: '2026-12-17T00:00:00+09:00',
        nextScheduleDays: 7,
        postponeCount: 1,
      });
      const res = await postAs(PLANS, m.sub, idemKey())
        .send(body({ mealDates: ['2026-12-20'], confirmedContainerCount: 1, suggestedContainerCount: 1 }))
        .expect(201);
      expect(res.body.previousPlanId).toBe(last.planId);
      const rows = await readRows('plans', { plan_id: res.body.planId });
      expect(rows[0].continuation).toBe(true);
    });

    describe('[v1.1] 1통 지름길', () => {
      it('1통 지름길 "예" (v1.1) 옵션 활성화 시 통 1개 "안 정함"을 붙여 상태 IN_PROGRESS로 만들고 통 번호 반환', async () => {
        const m = await givenMember();
        await givenClock('2026-12-14T09:00:00+09:00');
        const res = await postAs(PLANS, m.sub, idemKey())
          .send(body({ mealDates: ['2026-12-14'], confirmedContainerCount: 1, suggestedContainerCount: 1, oneContainerShortcut: true }))
          .expect(201);
        expect(res.body.containerId).toBe(1);
        const plans = await readRows('plans', { plan_id: res.body.planId });
        expect(plans[0].status).toBe('IN_PROGRESS');
        expect(await readRows('containers', { plan_id: res.body.planId })).toHaveLength(1);
      });
    });

    it('지난 판 있음 (다음 판 시작) 옵션 활성화 시 지난 판의 예정일 알림·3일 쉼 알림 예약을 취소함', async () => {
      const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
      const last = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
      await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
      const rsv = await readRows('reminder_reservations', { plan_id: last.planId, status: 'RESERVED' });
      expect(rsv).toHaveLength(0);
    });

    describe('[v1.1] 챌린지 판 묶기 (사건 PlanStarted, 같은 트랜잭션)', () => {
      it('v1.1: 받는 쪽 등록됨 옵션 활성화 시 LinkChallengePlanUseCase가 판 없는 진행 중 참가를 찾음', async () => {
        await givenEventHandlersRegistered();
        const m = await givenMember();
        const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
        /** 묶을 참가가 없으면 묶은 참가 수 0. 받는 쪽 예외는 그대로 → 판 시작도 함께 되돌림 */
        expect(await readRows('challenge_participations', { plan_id: res.body.planId })).toHaveLength(0);
      });

      it('묶을 참가 있음 (참여 중인 반 챌린지) 옵션 활성화 시 참가에 새 판 번호를 붙여 저장', async () => {
        await givenEventHandlersRegistered();
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        await givenParticipation(m, ch.challengeId, { planId: null });
        const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
        const rows = await readRows('challenge_participations', { member_id: m.memberId, challenge_id: ch.challengeId });
        expect(rows[0].plan_id).toBe(res.body.planId);
      });
    });

    it('같은 키가 동시에 먼저 들어감 (고유 제약 걸림) 시 되돌리고 먼저 들어간 응답을 읽어 200 OK 반환', async () => {
      const m = await givenMember();
      const key = idemKey();
      await givenConcurrentIdempotencyInsert(m.sub, key);
      const res = await postAs(PLANS, m.sub, key).send(body()).expect(200);
      expectStartPlanResponse(res.body);
      expect(res.body.alreadyApplied).toBe(true);
    });

    it('처음 넣음 시 멱등 키와 응답 요약 {201, 판 번호, 회원 새로 만듦 여부, 통 번호}을 남기고 커밋', async () => {
      const m = await givenMember();
      const key = idemKey();
      const res = await postAs(PLANS, m.sub, key).send(body()).expect(201);
      const rows = await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key });
      expect(rows).toHaveLength(1);
      expect(rows[0].status_code).toBe(201);
      expect(res.body.alreadyApplied).toBe(false);
    });

    it('저장소 오류·시간 초과 시 되돌려 반쯤 만든 회원·판 없이 500 INTERNAL_ERROR 반환', async () => {
      const sub = givenNewSub();
      await givenStoreFailure();
      const res = await postAs(PLANS, sub, idemKey()).send(body({ consent: CONSENT })).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
      expect(await readRows('members', { sub })).toHaveLength(0);
    });

    it('판 시작됨 시 201 Created와 판 번호·회원 새로 만듦 여부·시작 날 반환 (상태 BEFORE_RECORD)', async () => {
      const m = await givenMember();
      const res = await postAs(PLANS, m.sub, idemKey()).send(body()).expect(201);
      expectStartPlanResponse(res.body);
      expect(res.body.startDate).toBe('2026-12-14');
      const rows = await readRows('plans', { plan_id: res.body.planId });
      expect(rows[0].status).toBe('BEFORE_RECORD');
      expect(rows[0].guide_rule_no).toBe(2);
    });
  });
});
