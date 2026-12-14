/**
 * 행위 계약: prep-service-챌린지참여.puml → P24 GET /api/prep/challenge-invites/{inviteCode},
 *   P25 POST /api/prep/challenges/{challengeId}/participants (v1.1)
 * 실행하지 않는 참고 자료, v1.0 구현 대상 아님 (D-03, 반 챌린지 코드 제외). 분기(alt/else/opt) 13개 = it() 13개
 *
 * 설계 규칙 (note → 주석)
 * - 챌린지 판 = 참여 뒤 처음 시작하는 판 (지금 판은 세지 않음, 비참여자와 견줄 때 섞이지 않게)
 * - 챌린지 판 묶기는 여기서 하지 않음: 참여 뒤 처음 POST /api/prep/plans가 사건 PlanStarted를 보내면
 *   LinkChallengePlanUseCase가 같은 트랜잭션에서 참가에 판 번호를 붙임 (T15)
 * - "기간 끝남" 409는 외부 시퀀스에 없는 경계 처리 (찾기 P24는 404로 막지만, 안내를 연 채 기간이 지난 경우)
 * - 반 숫자를 보일 최소 인원 5 (설정 값). 이름은 읽지 않음
 */
import {
  PREP,
  getAs,
  postAs,
  idemKey,
  givenMember,
  givenWithdrawnSub,
  givenPlan,
  givenClock,
  givenChallenge,
  readRows,
  expectError,
  expectIdempotent,
} from './_helpers';

const invite = (code: string): string => `${PREP}/challenge-invites/${code}`;
const participants = (challengeId: number): string => `${PREP}/challenges/${challengeId}/participants`;

describe('[v1.1] prep-service - 반 챌린지 찾기와 참여 (P24, P25, v1.1)', () => {
  describe('1. 초대 번호로 챌린지 안내 찾기 (P24)', () => {
    it('형식이 틀림 (길이·글자 종류) 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const res = await getAs(invite('!!'), m.sub).expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    describe('형식 맞음', () => {
      it('형식 맞음 시 sub·초대 번호·오늘(KST)을 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        await givenClock('2026-12-15T09:00:00+09:00');
        const res = await getAs(invite(ch.inviteCode), m.sub).expect(200);
        expect(res.body.challengeId).toBe(ch.challengeId);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await getAs(invite('CLASS7'), sub).expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('챌린지 없음 또는 기간이 끝남 시 404 CHALLENGE_NOT_FOUND "반 안내를 다시 확인해 주세요" 반환', async () => {
        const m = await givenMember();
        await givenChallenge({ inviteCode: 'OLD001', startDate: '2026-11-01', endDate: '2026-11-07' });
        await givenClock('2026-12-15T09:00:00+09:00');
        const res = await getAs(invite('OLD001'), m.sub).expect(404);
        expectError(res.body, 'CHALLENGE_NOT_FOUND');
      });

      it('챌린지 찾음 시 200 OK와 챌린지 번호·이름·기간·일수·내 참여 여부·반 진행 숫자(5명 이상만) 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20', participantCount: 7, checkedTodayCount: 3 });
        await givenClock('2026-12-15T09:00:00+09:00');
        const res = await getAs(invite(ch.inviteCode), m.sub).expect(200);
        for (const k of ['challengeId', 'name', 'startDate', 'endDate', 'days', 'joined']) {
          expect(res.body).toHaveProperty(k);
        }
        expect(typeof res.body.name).toBe('string');
        expect(typeof res.body.days).toBe('number');
        expect(res.body.joined).toBe(false);
        expect(typeof res.body.classProgress.participantCount).toBe('number');
      });
    });
  });

  describe('2. 참여 (P25)', () => {
    it('멱등 키 없음 시 400 VALIDATION_ERROR 반환', async () => {
      const m = await givenMember();
      const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
      const res = await postAs(participants(ch.challengeId), m.sub).send().expect(400);
      expectError(res.body, 'VALIDATION_ERROR');
    });

    describe('멱등 키 있음', () => {
      it('멱등 키 있음 시 sub·챌린지 번호·멱등 키·지금 시각을 UseCase로 넘겨 처리함', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        await givenClock('2026-12-15T09:00:00+09:00');
        const res = await postAs(participants(ch.challengeId), m.sub, idemKey()).send().expect(201);
        expectIdempotent(res.body, false);
      });

      it('회원 없음 (탈퇴 뒤 남은 토큰) 시 401 MEMBER_NOT_FOUND 반환', async () => {
        const sub = await givenWithdrawnSub();
        const res = await postAs(participants(1), sub, idemKey()).send().expect(401);
        expectError(res.body, 'MEMBER_NOT_FOUND');
      });

      it('이미 받은 키 (다시 누름) 시 200 OK와 이미 반영됨 + 남긴 응답 요약 반환', async () => {
        const m = await givenMember();
        const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
        await givenClock('2026-12-15T09:00:00+09:00');
        const key = idemKey();
        await postAs(participants(ch.challengeId), m.sub, key).send().expect(201);
        const again = await postAs(participants(ch.challengeId), m.sub, key).send().expect(200);
        expect(again.body.alreadyApplied).toBe(true);
      });

      describe('처음 받은 키', () => {
        it('처음 받은 키 시 챌린지 번호로 챌린지 한 줄을 읽음', async () => {
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          await givenClock('2026-12-15T09:00:00+09:00');
          const res = await postAs(participants(ch.challengeId), m.sub, idemKey()).send().expect(201);
          expect(res.body.challengeId).toBe(ch.challengeId);
        });

        it('챌린지 없음 시 404 CHALLENGE_NOT_FOUND 반환', async () => {
          const m = await givenMember();
          const res = await postAs(participants(999999), m.sub, idemKey()).send().expect(404);
          expectError(res.body, 'CHALLENGE_NOT_FOUND');
        });

        it('기간이 끝남 시 409 CHALLENGE_ENDED 반환', async () => {
          const m = await givenMember();
          const ch = await givenChallenge({ inviteCode: 'OLD001', startDate: '2026-11-01', endDate: '2026-11-07' });
          await givenClock('2026-12-15T09:00:00+09:00');
          const res = await postAs(participants(ch.challengeId), m.sub, idemKey()).send().expect(409);
          expectError(res.body, 'CHALLENGE_ENDED');
        });

        it('참여 가능 시 챌린지 판 없이 참가(상태 JOINED)를 넣고 201 Created와 "다음에 시작하는 판부터 셈" 여부 반환', async () => {
          const m = await givenMember();
          await givenPlan(m, { state: 'IN_PROGRESS', statuses: ['UNDECIDED'] });
          const ch = await givenChallenge({ inviteCode: 'CLASS7', startDate: '2026-12-14', endDate: '2026-12-20' });
          await givenClock('2026-12-15T09:00:00+09:00');
          const res = await postAs(participants(ch.challengeId), m.sub, idemKey()).send().expect(201);
          expect(res.body).toEqual(expect.objectContaining({ challengeId: ch.challengeId, countsFromNextPlan: true }));
          const rows = await readRows('challenge_participations', { member_id: m.memberId, challenge_id: ch.challengeId });
          expect(rows).toHaveLength(1);
          expect(rows[0]).toEqual(expect.objectContaining({ status: 'JOINED', plan_id: null }));
        });
      });
    });
  });
});
