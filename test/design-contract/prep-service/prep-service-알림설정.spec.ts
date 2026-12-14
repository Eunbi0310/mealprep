/**
 * 행위 계약: prep-service-알림설정.puml → P15 PUT /api/prep/members/me/notification-consent,
 *   P14 PUT /api/prep/plans/{planId}/evening-reminder (v1.1)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 16개 = it() 16개
 *
 * 설계 규칙 (note → 주석)
 * - 동의·기기 토큰은 사용자 단위 한 곳(Member), 저녁 알림 켬·시각은 판 단위(Plan). PUT이라 멱등 키 없음
 * - 알림을 실제로 보내는 일은 prep-worker 몫. 여기서는 기록과 예약만 하고 FCM을 부르지 않음
 * - 기기 토큰을 FCM에 확인하지 않음 (요청 경로 바깥 호출 0). 틀린 토큰은 worker가 보낼 때 알게 되고 앱 안내로 대신함
 * - 안 받음이면 기기 토큰 지움, "물어봄" 표시는 늘 남김
 * - 호출 차례는 화면이 정함: 동의가 아직 없으면 P15를 먼저 부르고 P14를 부름
 * - 저녁 알림 대상 고르기(오늘 체크 0개·오늘 다른 알림 안 감·판 진행 중·켬)는 prep-worker 30분 작업
 */
import {
  PREP,
  putAs,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenOtherMembersPlan,
  givenConfig,
  readRows,
  expectError,
  expectFieldErrors,
} from './_helpers';

const CONSENT = `${PREP}/members/me/notification-consent`;
const evening = (planId: number): string => `${PREP}/plans/${planId}/evening-reminder`;

describe('prep-service - 알림 설정 (P15 알림 동의·기기 토큰, P14 저녁 알림 켬·끔)', () => {
  describe('1. 알림 동의·기기 토큰 (P15, 02·09 중 먼저 온 곳 한 번 + 설정에서 끄기)', () => {
    it('검증 실패 (받음인데 기기 토큰 없음 등) 시 400 VALIDATION_ERROR와 틀린 칸 반환', async () => {
      const m = await givenMember();
      const res = await putAs(CONSENT, m.sub).send({ accepted: true }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
      expectFieldErrors(res.body);
    });

    describe('검증 통과', () => {
      it('검증 통과 시 한 트랜잭션에서 sub로 회원을 찾아 알림 동의를 바꿈', async () => {
        const m = await givenMember();
        const res = await putAs(CONSENT, m.sub).send({ accepted: false }).expect(200);
        expect(res.body).toHaveProperty('consentStatus', 'DECLINED');
        expect(res.body).toHaveProperty('remindersScheduled');
        expect(typeof res.body.remindersScheduled).toBe('boolean');
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await putAs(CONSENT, sub).send({ accepted: false }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      describe('회원 있음', () => {
        it('회원 있음 시 동의 여부·답한 때·기기 토큰을 갈아 끼우고 "물어봄" 표시를 남김', async () => {
          const m = await givenMember({ notificationConsent: 'NOT_ASKED' });
          await putAs(CONSENT, m.sub).send({ accepted: true, deviceToken: 'device-token-1' }).expect(200);
          const rows = await readRows('members', { sub: m.sub });
          expect(rows[0]).toEqual(expect.objectContaining({ notification_status: 'ACCEPTED', device_token: 'device-token-1', notification_asked: true }));
          expect(rows[0].notification_answered_at).not.toBeNull();
        });

        it('받음 시 200 OK와 consentStatus ACCEPTED 반환, 아직 시작 안 한 다음 판 예정일을 읽음', async () => {
          const m = await givenMember({ notificationConsent: 'NOT_ASKED' });
          const res = await putAs(CONSENT, m.sub).send({ accepted: true, deviceToken: 'device-token-1' }).expect(200);
          expect(res.body.consentStatus).toBe('ACCEPTED');
        });

        it('예정일 있고 예약이 아직 없음 옵션 활성화 시 예정일 하루 전 예약을 넣고 remindersScheduled true 반환', async () => {
          const m = await givenMember({ notificationConsent: 'NOT_ASKED' });
          const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
          const res = await putAs(CONSENT, m.sub).send({ accepted: true, deviceToken: 'device-token-1' }).expect(200);
          expect(res.body.remindersScheduled).toBe(true);
          /** 같은 종류가 있으면 넣지 않음. 3일 쉼(v1.1) 예약도 같은 자리 */
          const rsv = await readRows('reminder_reservations', { plan_id: p.planId, kind: 'NEXT_PLAN_DAY_BEFORE', status: 'RESERVED' });
          expect(rsv).toHaveLength(1);
        });

        it('안 받음 (처음 거절 또는 설정에서 끄기) 시 기기 토큰을 지우고 보내기 전 예약을 모두 취소함', async () => {
          const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
          await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
          const res = await putAs(CONSENT, m.sub).send({ accepted: false, deviceToken: 'ignored' }).expect(200);
          expect(res.body).toEqual({ consentStatus: 'DECLINED', remindersScheduled: false });
          expect(await readRows('reminder_reservations', { member_id: m.memberId, status: 'RESERVED' })).toHaveLength(0);
          const rows = await readRows('members', { sub: m.sub });
          expect(rows[0].device_token).toBeNull();
        });
      });
    });
  });

  describe('[v1.1] 2. 이 판 저녁 알림 켬·끔·시각 (P14, v1.1, 판마다 한 번 물음)', () => {
    it('검증 실패 (켬인데 시각 없음·30분 단위 아님) 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      const res = await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '20:15' }).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    describe('검증 통과', () => {
      it('검증 통과 시 sub·판 번호·켬 여부·시각을 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await putAs(evening(p.planId), m.sub).send({ enabled: false }).expect(200);
        expect(res.body).toHaveProperty('enabled', false);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await putAs(evening(1), sub).send({ enabled: false }).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('켬 옵션 활성화 시 고를 수 있는 시각 범위(법률 검토 뒤 정함)를 설정 값에서 읽음', async () => {
        await givenConfig({ eveningReminderStart: '18:00', eveningReminderEnd: '21:00' });
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '20:00' }).expect(200);
      });

      it('판 없음·내 판 아님 시 404 PLAN_NOT_FOUND 반환', async () => {
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const other = await givenOtherMembersPlan({ state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await putAs(evening(other.planId), m.sub).send({ enabled: false }).expect(404);
        expectError(res.body, 'PLAN_NOT_FOUND');
      });

      it('켬 + 시각이 범위 밖 시 400 OUT_OF_RANGE 반환', async () => {
        await givenConfig({ eveningReminderStart: '18:00', eveningReminderEnd: '21:00' });
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '23:30' }).expect(400);
        expectError(res.body, 'OUT_OF_RANGE');
      });

      it('판이 이미 끝남 시 409 PLAN_ENDED 반환', async () => {
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'] });
        const res = await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '20:00' }).expect(409);
        expectError(res.body, 'PLAN_ENDED');
      });

      it('켬 + 알림 동의 "받음"이 없음 시 409 NOTIFICATION_CONSENT_REQUIRED와 동의 상태 반환', async () => {
        const m = await givenMember({ notificationConsent: 'DECLINED' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '20:00' }).expect(409);
        expectError(res.body, 'NOTIFICATION_CONSENT_REQUIRED');
        expect(res.body.context.consentStatus).toBe('DECLINED');
      });

      it('받음 (켬 + 동의 있음, 또는 끔) 시 판의 저녁 알림 칸과 "이 판에서 물어봄"을 고치고 200 {켬 여부, 시각} 반환', async () => {
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
        const res = await putAs(evening(p.planId), m.sub).send({ enabled: true, time: '20:00' }).expect(200);
        expect(res.body).toEqual({ enabled: true, time: '20:00' });
        const plans = await readRows('plans', { plan_id: p.planId });
        expect(plans[0]).toEqual(expect.objectContaining({ evening_enabled: true, evening_asked: true }));
      });
    });
  });
});
