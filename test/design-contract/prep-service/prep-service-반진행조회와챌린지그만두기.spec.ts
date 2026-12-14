/**
 * 행위 계약: prep-service-반진행조회와챌린지그만두기.puml → P26 GET .../progress, P27 DELETE .../participants/me (v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03, 반 챌린지 코드 제외). 분기(alt/else/opt) 9개 = it() 9개
 *
 * 설계 규칙 (note → 주석)
 * - 반 진행 숫자는 읽을 때 계산 (캐시 없음). 참여자 100 ~ 1,000명(가정)에서 챌린지 번호·날짜로 세는 읽기 1 ~ 2번
 * - 반 숫자를 보일 최소 인원은 설정 값 5. 5명 미만이면 반 숫자 칸 없음 (NFR-S5). 이름·순위 읽지 않음
 * - 실패(5xx)는 화면이 반 숫자 줄만 숨김, 끼니 체크와 무관
 * - 그만두기는 DELETE라 멱등 키 없음. 판·통·상태 이력 지우기 0건
 * - 다음 챌린지 안내는 앱 안 응답으로만 (알림 3종에 후원·광고 0건, NFR-N7)
 */
import {
  PREP,
  getAs,
  deleteAs,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenChallenge,
  givenParticipation,
  readRows,
  expectError,
  expectMyPlanNumbers,
  expectClassProgress,
} from './_helpers';

const progress = (challengeId: number): string => `${PREP}/challenges/${challengeId}/progress`;
const quit = (challengeId: number): string => `${PREP}/challenges/${challengeId}/participants/me`;

describe('[v1.1] prep-service - 반 진행 숫자 조회와 챌린지 그만두기 (P26, P27, v1.1)', () => {
  describe('1. 반 진행 숫자 (P26, 오늘 화면을 열 때·체크한 뒤, today와 따로)', () => {
    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await getAs(progress(1), sub).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('참가 없음 또는 포기함 시 404 PARTICIPATION_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
      await givenParticipation(m, ch.challengeId, { quit: true });
      const res = await getAs(progress(ch.challengeId), m.sub).expect(404);
      expectError(res.body, 'PARTICIPATION_NOT_FOUND');
    });

    describe('참여 중', () => {
      it('참여 중 시 200 OK와 챌린지 번호·내 챌린지 판(없으면 지금 판) 만든·먹은 통 수 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'EATEN', 'EATEN', 'UNDECIDED', 'UNDECIDED'] });
        await givenParticipation(m, ch.challengeId, { planId: p.planId });
        const res = await getAs(progress(ch.challengeId), m.sub).expect(200);
        expect(res.body.challengeId).toBe(ch.challengeId);
        expectMyPlanNumbers(res.body.myPlan);
        expect(res.body.myPlan).toEqual({ madeCount: 5, eatenCount: 3 });
      });

      it('참여자 5명 이상 시 내 판 숫자 + 반 숫자(참여자 수·오늘 체크한 사람 수) 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20', participantCount: 6, checkedTodayCount: 4 });
        await givenParticipation(m, ch.challengeId);
        const res = await getAs(progress(ch.challengeId), m.sub).expect(200);
        expectClassProgress(res.body.classProgress);
      });

      it('참여자 5명 미만 시 내 판 숫자만 반환하고 반 숫자 칸 없음 (NFR-S5)', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS4', startDate: '2026-12-14', endDate: '2026-12-20', participantCount: 3 });
        await givenParticipation(m, ch.challengeId);
        const res = await getAs(progress(ch.challengeId), m.sub).expect(200);
        expect(res.body.classProgress ?? null).toBeNull();
      });
    });
  });

  describe('2. 챌린지 그만두기 (P27, DELETE라 멱등 키 없음)', () => {
    it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
      const sub = await givenWithdrawnSub();
      const res = await deleteAs(quit(1), sub).expect(401);
      expectError(res.body, 'MEMBER_NOT_FOUND');
    });

    it('참가 없음 시 404 PARTICIPATION_NOT_FOUND 반환', async () => {
      const m = await givenMember();
      const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
      const res = await deleteAs(quit(ch.challengeId), m.sub).expect(404);
      expectError(res.body, 'PARTICIPATION_NOT_FOUND');
    });

    it('이미 포기함 (다시 보냄) 시 바뀜 없이 200 포기됨 반환 (DELETE는 두 번 와도 결과 같음)', async () => {
      const m = await givenMember();
      const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
      await givenParticipation(m, ch.challengeId, { quit: true });
      const res = await deleteAs(quit(ch.challengeId), m.sub).expect(200);
      expect(res.body.quit).toBe(true);
    });

    it('참여 중 시 상태 QUIT·포기한 때를 남기고 200 OK와 챌린지 포기됨·이번 판 먹은 끼니 반환 (판·통 기록 그대로)', async () => {
      const m = await givenMember();
      const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
      const p = await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['EATEN', 'UNDECIDED'] });
      await givenParticipation(m, ch.challengeId, { planId: p.planId });
      const res = await deleteAs(quit(ch.challengeId), m.sub).expect(200);
      expect(res.body).toEqual(expect.objectContaining({ challengeId: ch.challengeId, quit: true }));
      expectMyPlanNumbers(res.body.myPlan);
      const part = await readRows('challenge_participations', { member_id: m.memberId, challenge_id: ch.challengeId });
      expect(part[0].status).toBe('QUIT');
      expect(part[0].quit_at).not.toBeNull();
      expect(await readRows('containers', { plan_id: p.planId })).toHaveLength(2);
    });
  });
});
