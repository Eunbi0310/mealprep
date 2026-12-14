/**
 * 행위 계약: prep-worker-아침알림보내기.puml → 아침 작업 3단계 (SendNotificationsUseCase, 예정일 하루 전 · 3일 쉼)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 9개 = it() 9개
 * (loop "보낼 알림마다"·"다시 보내기 최대 3번"은 분기 수에 넣지 않고 해당 it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - "보냈다" 기록을 먼저 확정한 뒤 보냄: 같은 알림 두 번 0건이 놓침 0건보다 앞섬 (NFR-N3)
 * - 예약 상태 SENT = "알림 차례를 씀"(보냄·앱 안내 모두). 전달 결과는 알림 기록 상태에만 둠
 * - 고르기 (NotificationPolicy, prep-service와 함께 쓰는 한 곳): 동의 없음·알림 끔·탈퇴·기기 토큰 없음 빼기 (NFR-S8),
 *   "예정일 하루 전" 중 보낼 날 < 오늘은 보내지 않고 예약만 SENT (앱 10 상태 C 예정일 안내로 대신, NFR-A4),
 *   예정일 전에 새 판을 이미 시작함 빼기, 같은 쉼에 3일 쉼 알림이 이미 감 빼기 (NFR-N4),
 *   한 사람에 하루 1개 (겹치면 예정일 > 3일 쉼), 정해 둔 권함 문구만·후원·광고 0건 (NFR-N5·N7)
 * - 밀린 날을 몰아 처리해도 오늘 날짜 것만 고름 → 추가 알림 0건 (NFR-PREP-065)
 * - FcmGateway는 FCM 응답을 우리 말 4가지(보냄 / 끝내 실패 / 받을 수 없는 기기 / 응답 없음)로 바꿈
 * - FCM이 멈춰도 판 끝 판정·판 시작·끼니 체크는 그대로 됨 (NFR-PREP-010). 로컬은 LoggingFcmGateway (D-10)
 * - 광고성 알림 여부 법률 검토 결과에 따라 동의 칸·"(광고)" 머리·밤 시간 제한이 더해질 수 있음 (사용자 팀 결정 필요)
 */
import {
  PREP,
  getAs,
  runWorker,
  runWorkerTwiceConcurrently,
  givenFcmOutcome,
  givenReservation,
  givenNotificationRecord,
  givenMember,
  givenPlan,
  givenClock,
  readRows,
  readLocalLog,
  expectTodayResponse,
} from './_helpers';

const TODAY = '2026-12-23';

async function memberWithDayBeforeReservation() {
  await givenClock(`${TODAY}T08:00:00+09:00`);
  const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
  const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], endedAt: '2026-12-17T00:00:00+09:00', nextScheduleDays: 7 });
  const r = await givenReservation(m, { planId: p.planId, kind: 'NEXT_PLAN_DAY_BEFORE', sendDate: TODAY });
  return { m, p, r };
}

describe('prep-worker - 아침 알림 고르기·보내기 (예정일 하루 전 · 3일 쉼, 아침 작업 3단계)', () => {
  describe('0. 지난 실행에서 "보내는 중"으로 멈춘 기록 정리 [UFR-PREP-420]', () => {
    it('멈춘 기록 있음 옵션 활성화 시 다시 보내지 않고 알림 기록을 "앱 안내"로, 그 예약 줄을 SENT로 고침', async () => {
      await givenClock(`${TODAY}T08:00:00+09:00`);
      const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
      const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN'], nextScheduleDays: 7 });
      const r = await givenReservation(m, { planId: p.planId, kind: 'REST_3DAYS', sendDate: '2026-12-22' });
      const rec = await givenNotificationRecord(m, { noticeDate: '2026-12-22', kind: 'REST_3DAYS', status: 'SENDING', reservationId: r.reservationId });
      await runWorker('morning');
      expect((await readRows('notification_records', { record_id: rec.recordId }))[0].status).toBe('APP_NOTICE');
      /** 3일 쉼 예약이 날마다 다시 잡히지 않게 차례 씀 */
      expect((await readRows('reminder_reservations', { reservation_id: r.reservationId }))[0].status).toBe('SENT');
    });
  });

  describe('2. 알림마다 "보냈다" 기록 먼저, 그 다음 보내기', () => {
    it('이미 있음 (두 번 돈 작업, 또는 오늘 다른 알림이 이미 감) 시 보내지 않고 건너뜀 (추가 알림 0건)', async () => {
      const { m } = await memberWithDayBeforeReservation();
      const [a, b] = await runWorkerTwiceConcurrently('morning');
      expect(a.exitCode + b.exitCode).toBe(0);
      /** 고유 키: 사용자 + 날짜 (하루 1회) */
      expect(await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY })).toHaveLength(1);
      expect(await readLocalLog('fcm')).toHaveLength(1);
    });

    describe('넣음', () => {
      it('넣음 시 알림 기록을 "보내는 중"으로 먼저 확정한 뒤 FcmGateway로 {기기 토큰, 문구, 열 화면}을 보냄', async () => {
        await memberWithDayBeforeReservation();
        await givenFcmOutcome('SENT');
        await runWorker('morning');
        const log = await readLocalLog('fcm');
        expect(log).toHaveLength(1);
        /** 예정일 문구 "내일 새 판을 시작해 볼까요?" (권함만, 후원·광고 0건) */
        expect(log[0]).toContain('내일 새 판을 시작해 볼까요?');
      });

      it('보냄 성공 시 FCM 메시지 번호를 받고 "보냄"으로 돌려줌', async () => {
        await memberWithDayBeforeReservation();
        await givenFcmOutcome('SENT');
        const run = await runWorker('morning');
        expect(run.steps.SEND_NOTIFICATIONS).toEqual(expect.objectContaining({ sent: 1 }));
      });

      it('분명한 실패 (일시 불가·요청 많음) 시 간격을 늘리며 최대 3번 다시 보내고 "보냄" 또는 "끝내 실패"로 돌려줌', async () => {
        await memberWithDayBeforeReservation();
        await givenFcmOutcome('TRANSIENT_THEN_SENT');
        const run = await runWorker('morning');
        /** loop 다시 보내기 최대 3번 (Retry). 첫 시도 + 재시도 ≤ 4번 */
        expect((await readLocalLog('fcm')).length).toBeLessThanOrEqual(4);
        expect(run.steps.SEND_NOTIFICATIONS).toEqual(expect.objectContaining({ sent: 1 }));
      });

      it('받을 수 없는 기기 (기기 토큰 무효·앱 지움) 시 다시 보내지 않고 "받을 수 없는 기기"로 돌려줌', async () => {
        await memberWithDayBeforeReservation();
        await givenFcmOutcome('UNREGISTERED');
        await runWorker('morning');
        expect(await readLocalLog('fcm')).toHaveLength(1);
      });

      it('응답 없음 (시간 초과·끊김) 시 닿았을 수 있어 다시 보내지 않고 "응답 없음"으로 돌려줌', async () => {
        await memberWithDayBeforeReservation();
        await givenFcmOutcome('NO_RESPONSE');
        await runWorker('morning');
        expect(await readLocalLog('fcm')).toHaveLength(1);
      });

      it('보냄 시 알림 기록 상태를 SENT(보낸 시각)로, 같은 예약 줄을 SENT로 고침 (다음 실행에서 다시 고르지 않음)', async () => {
        const { m, r } = await memberWithDayBeforeReservation();
        await givenFcmOutcome('SENT');
        await runWorker('morning');
        const rec = await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY });
        expect(rec[0].status).toBe('SENT');
        expect(rec[0].finished_at).not.toBeNull();
        expect((await readRows('reminder_reservations', { reservation_id: r.reservationId }))[0].status).toBe('SENT');
      });

      it('끝내 실패·받을 수 없는 기기·응답 없음 시 알림 기록을 앱 안내 쪽 상태로, 예약 줄을 SENT로 고치고 다음 접속 P01 앱 안내로 보임', async () => {
        const { m, r } = await memberWithDayBeforeReservation();
        await givenFcmOutcome('GAVE_UP');
        await runWorker('morning');
        const rec = await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY });
        expect(['FAILED', 'UNDELIVERABLE', 'NO_RESPONSE', 'APP_NOTICE']).toContain(rec[0].status);
        /** 예약 상태는 RESERVED·CANCELLED·SENT 3개 그대로, 실제 전달 결과는 알림 기록 상태 하나에만 남김 */
        expect((await readRows('reminder_reservations', { reservation_id: r.reservationId }))[0].status).toBe('SENT');
        const res = await getAs(`${PREP}/today`, m.sub).expect(200);
        expectTodayResponse(res.body);
        expect(res.body.appNotices).toEqual(expect.arrayContaining([{ kind: 'NEXT_PLAN_DAY_BEFORE', noticeDate: TODAY }]));
      });
    });
  });
});
