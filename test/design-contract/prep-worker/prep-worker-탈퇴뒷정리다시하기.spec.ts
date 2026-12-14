/**
 * 행위 계약: prep-worker-탈퇴뒷정리다시하기.puml → 아침 작업 4단계 (RetryWithdrawalCleanupUseCase)
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 6개 = it() 6개
 * (loop "대기 줄마다"는 분기 수에 넣지 않음)
 *
 * 설계 규칙 (note → 주석)
 * - 앱 안 탈퇴(P16)는 기록 지움 + 첫 Cognito 지우기. 여기서는 남은 "뒷정리 대기"(Cognito sub)만 다룸. 개인 기록은 없음
 * - Cognito: sub로 사용자 이름 찾기(ListUsers) 뒤 AdminDeleteUser. 찾기 0건이면 지우기 요청 없이 "이미 없음"
 * - 카카오·구글 연결 끊기를 Cognito 지우기가 함께 하는지는 D6 PoC에서 확인 (결과에 따라 Gateway가 더해질 수 있음)
 * - 저장소 복사본(백업)은 14일 보관 뒤 저절로 사라짐 (NFR-S4). 이 작업은 복사본을 건드리지 않음
 * - 로컬은 LocalCognitoGateway (D-10, 지우기 요청을 로그에 남기고 성공 반환)
 * - D-43 (2026-12-14): 뒷정리 대기 줄 = 탈퇴 표시 겸함. P16이 Cognito 지우기에 성공해도 줄이 남아 여기로 옴
 *   (다시 지우기는 "이미 없음"). 줄은 "지움·이미 없음" + 넣은 지 접근 토큰 유효 시간(설정 값, 가정 1시간)이 지났을 때만 지움.
 *   그 전이면 지움 결과와 상관없이 남겨 두고 다음 날 다시 봄 (최대 약 하루 더 둠)
 */
import {
  runWorker,
  givenPendingCleanup,
  givenCognitoDelete,
  givenClock,
  readRows,
  readLocalLog,
} from './_helpers';

describe('prep-worker - 탈퇴 뒷정리 다시 하기 (Cognito 계정 지우기, 아침 작업 4단계)', () => {
  it('지움 시 Cognito 계정 지우기가 완료되어 "지움"으로 돌려줌', async () => {
    await givenPendingCleanup('sub-left-1');
    await givenCognitoDelete('DELETED');
    const run = await runWorker('morning');
    expect((await readLocalLog('cognito')).some((l) => l.includes('delete'))).toBe(true);
    expect(run.steps.RETRY_WITHDRAWAL_CLEANUP).toEqual(expect.objectContaining({ deleted: 1 }));
  });

  it('이미 없음 (지난번에 사실은 지워졌음, 찾기 0건) 시 지움과 같게 봄 (멱등)', async () => {
    await givenPendingCleanup('sub-left-2');
    await givenCognitoDelete('NOT_FOUND');
    const run = await runWorker('morning');
    expect(run.steps.RETRY_WITHDRAWAL_CLEANUP).toEqual(expect.objectContaining({ deleted: 1 }));
  });

  it('실패·시간 초과 시 "실패"로 돌려줌', async () => {
    await givenPendingCleanup('sub-left-3');
    await givenCognitoDelete('FAILURE');
    const run = await runWorker('morning');
    expect(run.steps.RETRY_WITHDRAWAL_CLEANUP).toEqual(expect.objectContaining({ kept: 1 }));
  });

  /** D-43: 탈퇴 표시를 접근 토큰 유효 시간(가정 1시간) 동안은 남겨 P06 다시 가입을 막음 */
  it('지움 또는 이미 없음 시 해당 sub의 "뒷정리 대기" 줄을 지움 (넣은 지 접근 토큰 유효 시간이 안 지났으면 남김)', async () => {
    await givenClock('2026-12-17T08:00:00+09:00');
    await givenPendingCleanup('sub-left-4', { createdAt: '2026-12-16T21:00:00+09:00' });
    await givenPendingCleanup('sub-left-7', { createdAt: '2026-12-17T07:30:00+09:00' });
    await givenCognitoDelete('DELETED');
    await runWorker('morning');
    expect(await readRows('pending_cleanups', { sub: 'sub-left-4' })).toHaveLength(0);
    expect(await readRows('pending_cleanups', { sub: 'sub-left-7' })).toHaveLength(1);
  });

  describe('실패', () => {
    it('실패 시 시도 횟수·마지막 시도 시각을 고치고 줄을 남김 (다음 날 다시)', async () => {
      await givenPendingCleanup('sub-left-5', { attemptCount: 1 });
      await givenCognitoDelete('FAILURE');
      await runWorker('morning');
      const rows = await readRows('pending_cleanups', { sub: 'sub-left-5' });
      expect(rows).toHaveLength(1);
      expect(rows[0].attempt_count).toBe(2);
      expect(rows[0].last_tried_at).not.toBeNull();
    });

    it('처음 실패 뒤 7일 넘게 남음 (가정) 옵션 활성화 시 sub 대신 줄 번호만 적은 구조화 로그 "탈퇴 뒷정리 오래 남음"을 남김', async () => {
      await givenClock('2026-12-20T08:00:00+09:00');
      const c = await givenPendingCleanup('sub-left-6', { createdAt: '2026-12-10T10:00:00+09:00', attemptCount: 9 });
      await givenCognitoDelete('FAILURE');
      const run = await runWorker('morning');
      const log = run.logs.find((l) => l.event === 'withdrawal_cleanup_stale');
      expect(log).toBeDefined();
      expect(log).toHaveProperty('cleanupId', c.cleanupId);
      expect(JSON.stringify(log)).not.toContain('sub-left-6');
    });
  });
});
