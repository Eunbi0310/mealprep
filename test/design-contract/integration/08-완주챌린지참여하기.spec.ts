/**
 * 행위 계약: E08 기본 완주 챌린지 참여하기 (v1.1)
 *
 * - 원본: docs/design/sequence/outer/08-완주챌린지참여하기.puml (UFR-PREP-360 ~ 390)
 * - API: P23 GET /api/prep/challenge-invites/{inviteCode}, P24 POST /api/prep/challenges/{challengeId}/participants,
 *        P25 GET .../progress, P26 DELETE .../participants/me, P20 GET .../result (challengeCompleted)
 * - 출시: [v1.1] 흐름 전체. v1.0은 표만 첫 Alembic에 있고 챌린지 코드는 만들지 않음 (D-03·D-09)
 * - 분기 14개(alt 5 + else 8 + opt 1) = it() 14개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - 챌린지는 prep-service 안 challenge 칸. 밀프렙 기록 칸 → 챌린지 칸은 같은 서비스 안 사건 이름 호출(T15)
 * - 반은 초대 번호로 묶음 (2026-12-12 확정, 영문 대문자·숫자 6 ~ 10자는 가정). 챌린지 여는 사람은 v1.1 첫 묶음 전에 정함
 * - 후원·보상 0개. 반 진행 숫자에 이름·순위 없음, 참여자 5명 미만이면 반 숫자를 뺌
 * - 참여 뒤 처음 시작한 판이 챌린지 판이 됨 (02 판 시작 요청 때 같은 트랜잭션에서 묶음, T15)
 * - 완주: "판 결과 기록됨"·"판 결과 고쳐짐"을 같은 트랜잭션에서 받아 빈칸 0개면 완주 (먹음까지 요구하지 않고 상해서 버림도 완주)
 * - 5장 기간 끝(분기 없음): 08:00 KST prep-worker가 "챌린지 기간 끝남" 넣기(참여마다 고유 키), 판 없는 참여는 완주 아님,
 *   판·통 기록은 건드리지 않음. 기간 끝 안내는 앱 안에서만 (알림 3종에 후원·광고 0건)
 */
import {
  api,
  bearer,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  fixture,
  fixtureInt,
  newIdempotencyKey,
  signUpAndStartPlan,
  uniqueSub,
} from './_helpers';

/** 사전 조건: 열려 있는 챌린지의 초대 번호와 번호 (참여자 5명 이상 반, 5명 미만 반) */
const INVITE_CODE = fixture('CHALLENGE_INVITE_CODE', 'BOOT7K2');
const CHALLENGE_ID = fixtureInt('CHALLENGE_ID', 31);
const SMALL_CHALLENGE_ID = fixtureInt('SMALL_CHALLENGE_ID', 32);
/** 사전 조건: 챌린지에 참여한 사용자 (진행 중 판 있음) */
const PARTICIPANT_SUB = fixture('CHALLENGE_PARTICIPANT_SUB', 'contract-challenge-member');
const SMALL_PARTICIPANT_SUB = fixture('SMALL_CHALLENGE_PARTICIPANT_SUB', 'contract-small-member');
/** 사전 조건: 챌린지 판이 끝난 사용자와 판 (빈칸 0개 / 빈칸 남음) */
const COMPLETED_SUB = fixture('CHALLENGE_COMPLETED_SUB', 'contract-challenge-done');
const COMPLETED_PLAN_ID = fixtureInt('CHALLENGE_COMPLETED_PLAN_ID', 41);
const NOT_COMPLETED_SUB = fixture('CHALLENGE_NOT_COMPLETED_SUB', 'contract-challenge-blank');
const NOT_COMPLETED_PLAN_ID = fixtureInt('CHALLENGE_NOT_COMPLETED_PLAN_ID', 42);

const joinChallenge = (sub: string, challengeId: number, key = newIdempotencyKey()) =>
  api()
    .post(`/api/prep/challenges/${challengeId}/participants`)
    .set('Authorization', bearer(sub))
    .set('Idempotency-Key', key);
const getProgress = (sub: string, challengeId: number) =>
  api().get(`/api/prep/challenges/${challengeId}/progress`).set('Authorization', bearer(sub));

describe('[v1.1] 08. 기본 완주 챌린지 참여하기 - 외부 시퀀스 (E08, v1.1, UFR-PREP-360 ~ 390)', () => {
  describe('1. 반 챌린지 안내 보기', () => {
    /** 받아 둔 토큰 서명 키가 없으면 진입점이 Cognito에서 받음 (캐시 우선). 응답은 같음 */
    it('받아 둔 토큰 서명 키가 없음 옵션 활성화 시 진입점이 키를 받은 뒤 챌린지 안내 조회를 전달', async () => {
      const res = await api().get(`/api/prep/challenge-invites/${INVITE_CODE}`).set('Authorization', bearer(PARTICIPANT_SUB));

      expect([200, 404]).toContain(res.status);
    });

    /** 화면: 24 안내 + "우리 반 12명 중 8명 체크 중" (이름·순위 없음) + "참여" [UFR-PREP-370] */
    it('챌린지를 찾음 시 200 {챌린지 번호, 이름, 기간, 반 진행 숫자(5명 미만이면 뺌)} 반환', async () => {
      const res = await api()
        .get(`/api/prep/challenge-invites/${INVITE_CODE}`)
        .set('Authorization', bearer(PARTICIPANT_SUB))
        .expect(200);

      expectFields(res.body, {
        challengeId: 'number',
        name: 'string',
        startDate: 'string',
        endDate: 'string',
        days: 'number',
        joined: 'boolean',
        classProgress: 'object?',
      });
    });

    /** 반 소속을 확인하지 못함. 화면: "반 안내를 다시 확인해 주세요" */
    it('반 소속을 확인하지 못함(없는 초대 번호) 시 404 CHALLENGE_NOT_FOUND 반환', async () => {
      const res = await api()
        .get(`/api/prep/challenge-invites/${fixture('MISSING_INVITE_CODE', 'NOPE0000')}`)
        .set('Authorization', bearer(PARTICIPANT_SUB))
        .expect(404);

      expectErrorShape(res.body, 'CHALLENGE_NOT_FOUND');
    });
  });

  describe('2. 참여', () => {
    /** 참여 넣기 (사용자·챌린지 고유). 화면: 02 먹을 날 고르기로 이동 (판 시작은 02 흐름과 같은 호출) */
    it('진행 중인 판이 없음 시 201 챌린지 참여됨 {countsFromNextPlan=false, 다음에 시작하는 판부터 셈} 반환', async () => {
      const sub = fixture('SUB_WITH_ENDED_PLAN', 'contract-ended-plan');
      const res = await joinChallenge(sub, CHALLENGE_ID).expect(201);

      expectFields(res.body, { alreadyApplied: 'boolean', challengeId: 'number', countsFromNextPlan: 'boolean' });
      expect(res.body.countsFromNextPlan).toBe(false);
    });

    /** 지금 판은 세지 않음. 화면: "챌린지는 다음에 시작하는 판부터 세요" 띠 → 10 오늘 */
    it('진행 중인 판이 있음 시 201 챌린지 참여됨 {countsFromNextPlan=true} 반환', async () => {
      const sub = uniqueSub('e08-join-inprogress');
      await signUpAndStartPlan(sub);

      const res = await joinChallenge(sub, CHALLENGE_ID).expect(201);
      expect(res.body.countsFromNextPlan).toBe(true);
    });

    /** 화면: 참여되지 않음, 다시 누르기 (같은 멱등 키). 사전 조건: prep-service 멈춤 */
    it('연결 끊김 또는 5xx 시 서버 실패 응답이고 같은 멱등 키로 다시 누르기', async () => {
      const res = await joinChallenge(uniqueSub('e08-join-down'), CHALLENGE_ID);

      expectServerFailure(res);
    });
  });

  describe('3. 반 진행 숫자 (10 오늘 화면, 체크할 때마다)', () => {
    /** GET /api/prep/today 와 따로 부름. 읽을 때 계산. 화면: "이번 판 5통 중 3통 먹음 · 우리 반 12명 중 8명 체크 중" (내 판 먼저) */
    it('참여자 5명 이상 시 200 내 판 숫자 + 반 숫자 반환', async () => {
      const res = await getProgress(PARTICIPANT_SUB, CHALLENGE_ID).expect(200);

      expectFields(res.body, { challengeId: 'number', myPlan: 'object', classProgress: 'object' });
      expectFields(res.body.myPlan, { madeCount: 'number', eatenCount: 'number' });
      expectFields(res.body.classProgress, { participantCount: 'number', checkedTodayCount: 'number' });
      expect(res.body.classProgress.participantCount).toBeGreaterThanOrEqual(5);
    });

    /** 화면: 내 판 숫자만 보임 */
    it('참여자 5명 미만 시 200 내 판 숫자만(반 숫자 없음) 반환', async () => {
      const res = await getProgress(SMALL_PARTICIPANT_SUB, SMALL_CHALLENGE_ID).expect(200);

      expectFields(res.body.myPlan, { madeCount: 'number', eatenCount: 'number' });
      expect(res.body.classProgress ?? null).toBeNull();
    });

    /** 화면: 반 숫자 줄만 숨김, 끼니 체크는 그대로 됨. 사전 조건: prep-service 멈춤 */
    it('반 숫자를 못 불러옴(끊김·5xx) 시 서버 실패 응답이고 끼니 체크는 그대로 됨', async () => {
      const res = await getProgress(PARTICIPANT_SUB, CHALLENGE_ID);

      expectServerFailure(res);
    });
  });

  describe('4. 완주 판정 (챌린지 판 끝)', () => {
    /** 판 결과·챌린지 완주 여부(최신 값 기준). 화면: 카드 위 "챌린지 완주" 표시 (보상 없음) [UFR-PREP-380] */
    it('빈칸 0개 시 200 판 결과 + challengeCompleted=true 반환', async () => {
      const res = await api()
        .get(`/api/prep/plans/${COMPLETED_PLAN_ID}/result`)
        .set('Authorization', bearer(COMPLETED_SUB))
        .expect(200);

      expect(res.body.numbers.blankCount).toBe(0);
      expect(res.body.challengeCompleted).toBe(true);
    });

    /** 화면: 완주 아님, 탓하는 말 없이 다음 챌린지 안내 */
    it('빈칸이 남음 시 200 판 결과 + challengeCompleted=false 반환', async () => {
      const res = await api()
        .get(`/api/prep/plans/${NOT_COMPLETED_PLAN_ID}/result`)
        .set('Authorization', bearer(NOT_COMPLETED_SUB))
        .expect(200);

      expect(res.body.numbers.blankCount).toBeGreaterThan(0);
      expect(res.body.challengeCompleted).toBe(false);
    });
  });

  describe('6. 그만두기', () => {
    /** "챌린지 포기됨" 남기기 (판·통 기록 지우기 0건). 화면: 챌린지에서만 빠짐, 판은 그대로 + 다음 챌린지 안내 */
    it('토큰 유효 시 200 포기됨 + 이번 판 먹은 끼니 숫자 반환', async () => {
      const res = await api()
        .delete(`/api/prep/challenges/${CHALLENGE_ID}/participants/me`)
        .set('Authorization', bearer(PARTICIPANT_SUB))
        .expect(200);

      expectFields(res.body, { challengeId: 'number', quit: 'boolean', myPlan: 'object' });
      expect(res.body.quit).toBe(true);
    });

    /** 화면: Cognito에서 토큰 새로 받기(T16) → 같은 요청 다시 보냄 */
    it('401 토큰 만료 시 진입점이 401을 돌려주고 화면은 토큰을 새로 받아 다시 보냄', async () => {
      const res = await api()
        .delete(`/api/prep/challenges/${CHALLENGE_ID}/participants/me`)
        .set('Authorization', 'Bearer expired-token');

      expectGatewayUnauthorized(res);
    });

    /** 화면: 그만두지 않은 상태 그대로, 다시 누르기. 사전 조건: prep-service 멈춤 */
    it('연결 끊김 또는 5xx 시 서버 실패 응답이고 그만두지 않은 상태 그대로', async () => {
      const res = await api()
        .delete(`/api/prep/challenges/${CHALLENGE_ID}/participants/me`)
        .set('Authorization', bearer(PARTICIPANT_SUB));

      expectServerFailure(res);
    });
  });
});
