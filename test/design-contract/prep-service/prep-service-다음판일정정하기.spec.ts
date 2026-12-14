/**
 * 행위 계약: prep-service-다음판일정정하기.puml → P22 PUT .../next-schedule, P23 PATCH .../next-schedule (v1.1)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 21개 = it() 21개
 *
 * 설계 규칙 (note → 주석)
 * - P22 (8장 3번): 처음이면 처음 정한 일수 고정 + 예정일 = 마친 날 + 일수. 같은 값이 다시 오면 바뀜 없음 (PUT 멱등).
 *   다른 값이 다시 오면 예정일·지금 일수만 새 값, 처음 정한 일수는 그대로, 미룬 횟수는 늘리지 않음 (미루기는 P23만)
 *   처음 정한 일수 고정은 PRD FR-09-1 그대로: 1일 → 7일로 바꿔도 이어 하기는 1일로 셈 (D-44, 2026-12-14)
 * - D-45 (2026-12-14): 예정일(마친 날 + 일수)이 오늘(KST)보다 이르면 저장하지 않고 400 OUT_OF_RANGE,
 *   context.minDays = 오늘 이후가 되는 가장 작은 일수. 검사 차례: 범위 → 같은 값(바뀜 없음 200) → 지난 날.
 *   오늘은 고를 수 있음. P20 nextSchedule.minDays가 같은 값을 줌 (화면 18 최소·처음 값)
 * - 이어 하기 판정 = 마친 날 0일째 ~ 처음 일수째 23:59 (NFR-C8)
 * - P23: 일정이 없으면 마친 날 + 기본 7일로 먼저 만든 뒤 미룸. 가정: 새 예정일 = 오늘과 지금 예정일 중 늦은 날 + 미룰 일수.
 *   처음 정한 일수는 그대로, 미룬 횟수 + 1
 * - 범위(1 ~ 60)·기본 일수(7)·쉼 일수(3)는 설정 값 (원칙 P6). 예약 줄은 "알림 보낼 후보"일 뿐 (보낼 때 worker가 다시 확인)
 * - 새 판을 시작하면 지난 판 예약 취소는 StartPlanUseCase가 같은 트랜잭션에서 함
 */
import {
  PREP,
  putAs,
  patchAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  givenClock,
  readRows,
  expectError,
  expectFieldErrors,
  expectNextScheduleResponse,
  expectPostponeResponse,
} from './_helpers';

const schedule = (planId: number): string => `${PREP}/plans/${planId}/next-schedule`;

describe('prep-service - 다음 판 일정 정하기와 미루기 (P22, P23)', () => {
  describe('1. 다음 판까지 일수 정하기 (P22, PUT 덮어쓰기, 멱등 키 없음)', () => {
    it('정수가 아님 시 400 VALIDATION_ERROR와 틀린 칸 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
      const res = await putAs(schedule(p.planId), m.sub).send({ days: 'seven' }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      expectFieldErrors(res.body);
    });

    describe('정수', () => {
      it('정수 시 sub·판 번호·일수·오늘(KST)을 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
        const res = await putAs(schedule(p.planId), m.sub).send({ days: 7 }).expect(200);
        expectNextScheduleResponse(res.body);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await putAs(schedule(1), sub).send({ days: 7 }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('일수가 범위 밖 (0, -3, 61) 또는 예정일이 오늘보다 이름 (D-45) 시 400 OUT_OF_RANGE 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
        for (const days of [0, -3, 61]) {
          const res = await putAs(schedule(p.planId), m.sub).send({ days }).expect(400);
          expectError(res.body, 'OUT_OF_RANGE');
        }
        /** 마친 날 12-10, 오늘 12-14 → 3일(12-13)은 지난 날, 4일(12-14 오늘)부터 됨 */
        await givenClock('2026-12-14T09:00:00+09:00');
        const late = await givenPlan(m, {
          state: 'ENDED',
          mealDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
          statuses: ['EATEN'],
          endedAt: '2026-12-11T00:00:00+09:00',
        });
        const past = await putAs(schedule(late.planId), m.sub).send({ days: 3 }).expect(400);
        expectError(past.body, 'OUT_OF_RANGE');
        expect(past.body.context).toEqual({ minDays: 4 });
        expect(await readRows('next_schedules', { plan_id: late.planId, first_days: 3 })).toHaveLength(0);
        const today = await putAs(schedule(late.planId), m.sub).send({ days: 4 }).expect(200);
        expect(today.body.scheduledDate).toBe('2026-12-14');
      });

      describe('범위 안', () => {
        it('범위 안 시 한 트랜잭션에서 판과 다음 판 시작 여부를 읽음', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
          await putAs(schedule(p.planId), m.sub).send({ days: 3 }).expect(200);
          expect(await readRows('next_schedules', { plan_id: p.planId })).toHaveLength(1);
        });

        it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
          const m = await givenMember();
          const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['EATEN'] });
          const res = await putAs(schedule(other.planId), m.sub).send({ days: 7 }).expect(404);
          expectError(res.body, 'PLAN_NOT_FOUND');
        });

        it('판이 아직 진행 중 시 409 PLAN_IN_PROGRESS 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
          const res = await putAs(schedule(p.planId), m.sub).send({ days: 7 }).expect(409);
          expectError(res.body, 'PLAN_IN_PROGRESS');
        });

        it('다음 판이 이미 시작됨 시 409 NEXT_PLAN_STARTED 반환', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextPlanStarted: true });
          const res = await putAs(schedule(p.planId), m.sub).send({ days: 7 }).expect(409);
          expectError(res.body, 'NEXT_PLAN_STARTED');
        });

        it('정할 수 있음 시 처음 정한 일수를 고정하고 200 OK와 예정일·알림 동의 물을지(아직 안 물음이면 true) 반환', async () => {
          const m = await givenMember({ notificationConsent: 'NOT_ASKED' });
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], endedAt: '2026-12-17T00:00:00+09:00' });
          const first = await putAs(schedule(p.planId), m.sub).send({ days: 7 }).expect(200);
          expectNextScheduleResponse(first.body);
          expect(first.body.scheduledDate).toBe('2026-12-24');
          expect(first.body.askNotificationConsent).toBe(true);
          const changed = await putAs(schedule(p.planId), m.sub).send({ days: 3 }).expect(200);
          expect(changed.body).toEqual(expect.objectContaining({ firstDays: 7, currentDays: 3, postponeCount: 0 }));
        });

        it('동의 "받음" + 예정일이 바뀜 옵션 활성화 시 보내기 전 예약을 취소하고 예정일 하루 전 예약을 다시 넣음', async () => {
          const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], endedAt: '2026-12-17T00:00:00+09:00' });
          await putAs(schedule(p.planId), m.sub).send({ days: 7 }).expect(200);
          await putAs(schedule(p.planId), m.sub).send({ days: 3 }).expect(200);
          const reserved = await readRows('reminder_reservations', { plan_id: p.planId, kind: 'NEXT_PLAN_DAY_BEFORE', status: 'RESERVED' });
          expect(reserved).toHaveLength(1);
          expect(reserved[0].send_date).toBe('2026-12-19');
          expect((await readRows('reminder_reservations', { plan_id: p.planId, status: 'CANCELLED' })).length).toBeGreaterThan(0);
        });
      });
    });
  });

  describe('[v1.1] 2. 예정일 미루기 (P23, v1.1, 미룬 횟수가 늘어 멱등 키 필수)', () => {
    it('검증 실패 시 400 VALIDATION_ERROR와 틀린 칸 반환', async () => {
      const m = await givenMember();
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
      const res = await patchAs(schedule(p.planId), m.sub).send({ postponeDays: 7 }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    describe('검증 통과', () => {
      it('검증 통과 시 sub·판 번호·미룰 일수·멱등 키·오늘(KST)을 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
        const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(200);
        expectPostponeResponse(res.body);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await patchAs(schedule(1), sub, idemKey()).send({ postponeDays: 7 }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('범위 밖 시 400 OUT_OF_RANGE "60일까지 정할 수 있어요" 반환', async () => {
        const m = await givenMember();
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
        const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 61 }).expect(400);
        expectError(res.body, 'OUT_OF_RANGE');
      });

      describe('범위 안', () => {
        it('범위 안 시 한 트랜잭션에서 멱등 키를 찾음', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
          const key = idemKey();
          await patchAs(schedule(p.planId), m.sub, key).send({ postponeDays: 3 }).expect(200);
          expect(await readRows('idempotency_records', { owner_sub: m.sub, idempotency_key: key })).toHaveLength(1);
        });

        it('이미 받은 키 (다시 누름) 시 200 이미 반영됨, 미룬 횟수는 한 번만 늘어남', async () => {
          const m = await givenMember();
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
          const key = idemKey();
          await patchAs(schedule(p.planId), m.sub, key).send({ postponeDays: 7 }).expect(200);
          const again = await patchAs(schedule(p.planId), m.sub, key).send({ postponeDays: 7 }).expect(200);
          expect(again.body.alreadyApplied).toBe(true);
          expect(again.body.postponeCount).toBe(1);
        });

        describe('처음 받은 키', () => {
          it('처음 받은 키 시 판과 다음 판 시작 여부를 읽음', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
            const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(200);
            expect(res.body.alreadyApplied).toBe(false);
          });

          it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
            const m = await givenMember();
            const other = await givenOtherMembersPlan({ state: 'ENDED', statuses: ['EATEN'] });
            const res = await patchAs(schedule(other.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(404);
            expectError(res.body, 'PLAN_NOT_FOUND');
          });

          it('판 진행 중 또는 다음 판이 이미 시작됨 시 409 PLAN_IN_PROGRESS / NEXT_PLAN_STARTED 반환', async () => {
            const m = await givenMember();
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextPlanStarted: true });
            const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(409);
            expectError(res.body);
            expect(['PLAN_IN_PROGRESS', 'NEXT_PLAN_STARTED']).toContain(res.body.code);
          });

          it('미룰 수 있음 시 처음 정한 일수는 그대로 두고 미룬 횟수 + 1, 200 OK와 새 예정일·"쉬어도 기록은 그대로 남아요" 반환', async () => {
            const m = await givenMember();
            await givenClock('2026-12-25T09:00:00+09:00');
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], endedAt: '2026-12-17T00:00:00+09:00', nextScheduleDays: 7 });
            const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(200);
            expectPostponeResponse(res.body);
            /** 지난 예정일(12-24)보다 오늘(12-25)이 늦으므로 오늘 + 7 */
            expect(res.body.scheduledDate).toBe('2027-01-01');
            expect(res.body.firstDays).toBe(7);
            expect(res.body.postponeCount).toBe(1);
          });

          it('동의 "받음" 옵션 활성화 시 예약을 취소하고 새 예정일 하루 전·새 예정일 + 3일 예약을 다시 넣음', async () => {
            const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
            const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
            const res = await patchAs(schedule(p.planId), m.sub, idemKey()).send({ postponeDays: 7 }).expect(200);
            expect(res.body.remindersRescheduled).toBe(true);
            const reserved = await readRows('reminder_reservations', { plan_id: p.planId, status: 'RESERVED' });
            expect(reserved.map((r) => r.kind).sort()).toEqual(['NEXT_PLAN_DAY_BEFORE', 'REST_3DAYS']);
          });
        });
      });
    });
  });
});
