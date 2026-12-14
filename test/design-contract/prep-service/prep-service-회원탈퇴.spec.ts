/**
 * 행위 계약: prep-service-회원탈퇴.puml → P16 DELETE /api/prep/members/me
 * 실행하지 않는 참고 자료. 분기(alt/else/opt) 6개 = it() 6개
 *
 * 설계 규칙 (note → 주석)
 * - DELETE라 멱등 키 없음 (R9). 다시 와도 결과가 같게: 회원이 이미 없으면 지울 기록 없이 Cognito 지우기 단계로 감
 * - 보낼 목록에 넣지 않음. 응답을 못 받으면 화면이 "다시 눌러 주세요"
 * - 지우는 차례·외래 키 연쇄 지우기는 데이터 설계. 뒷정리 대기 줄에는 sub만 둠 (계정 지우기를 다시 하는 데 필요한 최소 값)
 * - Cognito 지우기는 트랜잭션 밖 (T8). 바깥 로그인 사용자는 ListUsers로 사용자 이름을 먼저 찾은 뒤 AdminDeleteUser
 * - 로컬은 LocalCognitoGateway(D-10)가 지우기 요청을 로그에 남기고 성공 반환
 * - 저장소 복사본은 14일 보관 뒤 저절로 사라짐 (NFR-S4). 같은 소셜 계정으로 다시 오면 새 회원
 * - 뒷정리 대기 줄 = 탈퇴 표시 겸함 (D-43, 2026-12-14). Cognito 지우기 성공이어도 바로 지우지 않음.
 *   그 sub로 P06이 오면 다시 가입하지 않고 401 (판시작 spec)
 */
import {
  PREP,
  deleteAs,
  givenMember,
  givenNewSub,
  givenPlan,
  givenStoreFailure,
  givenCognitoDelete,
  givenChallenge,
  givenParticipation,
  readRows,
  readLocalLog,
  expectError,
} from './_helpers';

const ME = `${PREP}/members/me`;

describe('prep-service - 회원 탈퇴 (P16 기록 지우기 · Cognito 계정 지우기 · 실패 때 뒷정리 대기)', () => {
  describe('2. 한 트랜잭션: 기록 모두 지우기 + 뒷정리 대기 표시 (SC4)', () => {
    describe('회원 있음', () => {
      it('회원 있음 시 안내 열람·알림 예약·알림 기록·판과 딸린 것·멱등 키·회원 줄을 모두 지움', async () => {
        const m = await givenMember({ notificationConsent: 'ACCEPTED', deviceToken: 'device-token-1' });
        const p = await givenPlan(m, { state: 'ENDED', statuses: ['EATEN', 'NOT_EATEN'], nextScheduleDays: 7, reflectionAnswered: true });
        await deleteAs(ME, m.sub).expect(204);
        expect(await readRows('members', { sub: m.sub })).toHaveLength(0);
        expect(await readRows('plans', { plan_id: p.planId })).toHaveLength(0);
        expect(await readRows('containers', { plan_id: p.planId })).toHaveLength(0);
        expect(await readRows('plan_results', { plan_id: p.planId })).toHaveLength(0);
        expect(await readRows('guide_views', { plan_id: p.planId })).toHaveLength(0);
        /** 남은 예약 0건 (NFR-S8) */
        expect(await readRows('reminder_reservations', { member_id: m.memberId })).toHaveLength(0);
        expect(await readRows('notification_records', { member_id: m.memberId })).toHaveLength(0);
        expect(await readRows('personal_standards', { member_id: m.memberId })).toHaveLength(0);
        expect(await readRows('idempotency_records', { owner_sub: m.sub })).toHaveLength(0);
      });

      describe('[v1.1] 챌린지 참여 기록', () => {
        it('v1.1 챌린지 참여 기록 있음 옵션 활성화 시 이 회원의 챌린지 참여·반 소속을 지움', async () => {
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          await givenParticipation(m, ch.challengeId);
          await deleteAs(ME, m.sub).expect(204);
          expect(await readRows('challenge_participations', { member_id: m.memberId })).toHaveLength(0);
        });
      });
    });

    it('회원 없음 (이미 탈퇴함, 또는 로그인만 하고 판을 시작하지 않음) 시 지울 기록 없이 Cognito 지우기 단계로 가 204 반환', async () => {
      const sub = givenNewSub();
      await deleteAs(ME, sub).expect(204);
      const log = await readLocalLog('cognito');
      expect(log.some((line) => line.includes('delete'))).toBe(true);
    });

    it('저장소 지우기 실패·시간 초과 시 되돌려 반쯤 지운 상태 없이 500 INTERNAL_ERROR 반환', async () => {
      const m = await givenMember();
      await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
      await givenStoreFailure();
      const res = await deleteAs(ME, m.sub).expect(500);
      expectError(res.body, 'INTERNAL_ERROR');
      expect(await readRows('members', { sub: m.sub })).toHaveLength(1);
    });
  });

  describe('3. Cognito 계정 지우기 (트랜잭션 밖, T8)', () => {
    /**
     * D-43 (2026-12-14): 성공해도 줄을 바로 지우지 않고 "탈퇴 표시"로 둠. 남은 접근 토큰(가정 최대 1시간)으로
     * P06 다시 가입을 막기 위함. 접근 토큰 유효 시간이 지난 뒤 첫 아침 작업 4단계가 지움
     */
    it('지움 또는 이미 없는 계정 시 "뒷정리 대기" 줄을 탈퇴 표시로 남기고 204 No Content 반환', async () => {
      const m = await givenMember();
      await givenCognitoDelete('NOT_FOUND');
      const res = await deleteAs(ME, m.sub).expect(204);
      expect(res.text).toBe('');
      expect(await readRows('pending_cleanups', { sub: m.sub })).toHaveLength(1);
    });

    it('오류·시간 초과 시 기록 지움은 끝난 채 "뒷정리 대기"를 남기고 204 반환 (prep-worker 아침 작업이 다시 함)', async () => {
      const m = await givenMember();
      await givenCognitoDelete('FAILURE');
      await deleteAs(ME, m.sub).expect(204);
      expect(await readRows('members', { sub: m.sub })).toHaveLength(0);
      const pending = await readRows('pending_cleanups', { sub: m.sub });
      expect(pending).toHaveLength(1);
      /** 경고 기록에는 sub 대신 뒷정리 대기 번호만 적음 */
      expect(pending[0]).toHaveProperty('cleanup_id');
    });
  });
});
