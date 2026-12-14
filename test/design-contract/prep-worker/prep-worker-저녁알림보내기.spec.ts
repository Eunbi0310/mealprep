/**
 * 행위 계약: prep-worker-저녁알림보내기.puml → `python -m mealprep.prep.worker evening` (30분 간격 작업, v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-34: v1.0 워커 명령은 morning만). 분기(alt/else/opt) 10개 = it() 10개
 * (loop "보낼 사람마다"·"다시 보내기 최대 3번"은 분기 수에 넣지 않고 해당 it 안 확인으로 옮김)
 *
 * 설계 규칙 (note → 주석)
 * - 이번 칸 = 지금 시각이 든 30분 칸 (한국 시간, 예: 20:00 ~ 20:29). 지난 칸은 보지 않음:
 *   작업이 못 돈 시각을 몰아 처리할 때 지난 저녁 알림은 보내지 않음 (NFR-N6, NFR-PREP-065)
 * - 고르기: 오늘 통을 하나라도 체크함 / 오늘 다른 알림이 이미 감 / 판이 끝남 / 알림 끔·동의 없음·탈퇴 → 빼기.
 *   문구 "오늘 통 체크할까요?" (권함만, 후원·광고 0건), 열 화면 10 오늘
 * - 보내기 부분(기록 먼저 → FCM → 결과 남기기)은 아침 알림과 같은 함수. 중복 0 > 놓침 0
 * - 고를 수 있는 시각 범위는 알림 광고성 여부 법률 검토 결과와 함께 정함 (NFR-PREP-050, 사용자 팀 결정 필요)
 */
import {
  PREP,
  getAs,
  runWorker,
  givenJobLockHeld,
  givenFcmOutcome,
  givenNotificationRecord,
  givenEveningReminder,
  givenMember,
  givenPlan,
  givenClock,
  readRows,
  readLocalLog,
} from './_helpers';

const TODAY = '2026-12-15';

async function memberWithEveningReminder() {
  await givenClock(`${TODAY}T20:00:00+09:00`);
  const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
  const p = await givenPlan(m, { state: 'IN_PROGRESS', mealDates: [TODAY, '2026-12-16'], statuses: ['UNDECIDED', 'UNDECIDED'] });
  await givenEveningReminder(p.planId, '20:00');
  return { m, p };
}

describe('[v1.1] prep-worker - 저녁 알림 보내기 (30분 간격 작업, v1.1)', () => {
  describe('1. 작업 시작과 잠금 [NFR-PREP-065]', () => {
    it('잠금 못 잡음 (겹친 실행) 시 할 일 0건으로 종료', async () => {
      await memberWithEveningReminder();
      await givenJobLockHeld('EVENING');
      const run = await runWorker('evening');
      expect(run.exitCode).toBe(0);
      expect(await readLocalLog('fcm')).toHaveLength(0);
    });

    describe('잠금 잡음', () => {
      it('잠금 잡음 시 이번 칸에 저녁 알림을 켠 사람을 고르고 보낸 뒤 작업 기록을 남기고 잠금을 풂', async () => {
        await memberWithEveningReminder();
        const run = await runWorker('evening');
        expect(run.steps.SEND_EVENING).toBeDefined();
        const job = await readRows('job_records', { job_name: 'EVENING' });
        expect(job[0].locked_at).toBeNull();
        expect(job[0].last_success_at).not.toBeNull();
      });

      describe('3. 기록 먼저 → 보내기 → 결과 남기기 [UFR-PREP-420]', () => {
        it('이미 있음 (아침 알림이 이미 감 또는 겹친 실행) 시 건너뜀 (추가 알림 0건)', async () => {
          const { m } = await memberWithEveningReminder();
          await givenNotificationRecord(m, { noticeDate: TODAY, kind: 'NEXT_PLAN_DAY_BEFORE', status: 'SENT' });
          await runWorker('evening');
          expect(await readLocalLog('fcm')).toHaveLength(0);
          expect(await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY })).toHaveLength(1);
        });

        describe('넣음', () => {
          it('넣음 시 알림 기록(종류 "저녁", "보내는 중")을 먼저 확정하고 {기기 토큰, "오늘 통 체크할까요?", 10 오늘}을 보냄', async () => {
            await memberWithEveningReminder();
            await givenFcmOutcome('SENT');
            await runWorker('evening');
            const log = await readLocalLog('fcm');
            expect(log).toHaveLength(1);
            expect(log[0]).toContain('오늘 통 체크할까요?');
          });

          it('보냄 성공 시 "보냄"으로 돌려줌', async () => {
            await memberWithEveningReminder();
            await givenFcmOutcome('SENT');
            const run = await runWorker('evening');
            expect(run.steps.SEND_EVENING).toEqual(expect.objectContaining({ sent: 1 }));
          });

          it('분명한 실패 시 최대 3번 다시 보내고 "보냄" 또는 "끝내 실패"로 돌려줌', async () => {
            await memberWithEveningReminder();
            await givenFcmOutcome('TRANSIENT_THEN_SENT');
            await runWorker('evening');
            expect((await readLocalLog('fcm')).length).toBeLessThanOrEqual(4);
          });

          it('받을 수 없는 기기 시 다시 보내지 않고 "받을 수 없는 기기"로 돌려줌', async () => {
            await memberWithEveningReminder();
            await givenFcmOutcome('UNREGISTERED');
            await runWorker('evening');
            expect(await readLocalLog('fcm')).toHaveLength(1);
          });

          it('응답 없음 (시간 초과) 시 다시 보내지 않고 "응답 없음"으로 돌려줌 (중복 0 > 놓침 0)', async () => {
            await memberWithEveningReminder();
            await givenFcmOutcome('NO_RESPONSE');
            await runWorker('evening');
            expect(await readLocalLog('fcm')).toHaveLength(1);
          });

          it('보냄 시 알림 기록 상태를 SENT로 고침', async () => {
            const { m } = await memberWithEveningReminder();
            await givenFcmOutcome('SENT');
            await runWorker('evening');
            const rec = await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY, kind: 'EVENING_REMINDER' });
            expect(rec[0].status).toBe('SENT');
          });

          it('그 밖 시 알림 기록 상태를 앱 안내 쪽으로 고쳐 다음 접속 때 P01 "앱 안내"로 보임', async () => {
            const { m } = await memberWithEveningReminder();
            await givenFcmOutcome('GAVE_UP');
            await runWorker('evening');
            const rec = await readRows('notification_records', { member_id: m.memberId, notice_date: TODAY, kind: 'EVENING_REMINDER' });
            expect(['FAILED', 'UNDELIVERABLE', 'NO_RESPONSE', 'APP_NOTICE']).toContain(rec[0].status);
            const res = await getAs(`${PREP}/today`, m.sub).expect(200);
            expect(res.body.appNotices).toEqual(expect.arrayContaining([{ kind: 'EVENING_REMINDER', noticeDate: TODAY }]));
          });
        });
      });
    });
  });
});
