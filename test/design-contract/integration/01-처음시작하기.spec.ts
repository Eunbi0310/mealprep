/**
 * 행위 계약: E01 처음 시작하기 (둘러보기 → 판 저장 때 가입 → 탈퇴)
 *
 * - 원본: docs/design/sequence/outer/01-처음시작하기.puml (UFR-PREP-010 ~ 040)
 * - API: P06 POST /api/prep/plans (가입 + 판 시작), P16 DELETE /api/prep/members/me, P01 GET /api/prep/today
 * - 분기 19개(alt 8 + else 8 + opt 3) = it() 19개. 실행하지 않는 참고 자료 (타입 검사만)
 * - 화면(PWA)·기기 저장소·Cognito·prep-worker 단계는 HTTP assertion 없이 JSDoc으로 계약을 남김
 *
 * 설계 규칙 (note)
 * - 가입 전에는 /api/prep/* 를 부르지 않음 (공개 경로 0개, SC7). 바뀐 값은 판 저장 때 prep-service가 400으로 알림
 * - 로그인 방법마다 Cognito 사용자·sub가 따로 생김. 카카오·구글로 각각 가입하면 별도 회원 (계정 합치기 없음, 가정, ADR-023)
 * - 이미 가입한 사람이 "판 시작"을 누르면 가입 안내 없이 같은 POST /api/prep/plans 를 동의 값 없이 보냄 (E02 5장)
 * - 카카오·구글·Cognito가 멈춰도 이미 가입한 사람의 체크 경로에는 영향 없음 (NFR-A1)
 * - 카카오·구글 쪽 연결 끊기 방법(Cognito 경유 여부)은 D6 시험(PoC)에서 확인. 저장소 복사본은 14일 뒤 사라짐 (NFR-S4)
 */
import {
  api,
  bearer,
  expectErrorShape,
  expectFields,
  expectServerFailure,
  getToday,
  newIdempotencyKey,
  postStartPlan,
  screenOnly,
  signUpAndStartPlan,
  START_PLAN_FIELDS,
  startPlanBody,
  TODAY_FIELDS,
  uniqueSub,
  workerOnly,
} from './_helpers';

const withdraw = (sub: string) => api().delete('/api/prep/members/me').set('Authorization', bearer(sub));

describe('E01 처음 시작하기 - 외부 시퀀스 다이어그램 (둘러보기 → 판 저장 때 가입 → 탈퇴)', () => {
  describe('1. 가입 없이 첫 판 둘러보기 [UFR-PREP-010]', () => {
    /** 화면: 기기 저장소에 토큰 있음 → 01을 건너뛰고 오늘 화면(E05 흐름) [UFR-PREP-020] */
    it('이미 가입한 사람(토큰 있음) 시 01을 건너뛰고 오늘 화면 조회 200 반환', async () => {
      const sub = uniqueSub('e01-member');
      await signUpAndStartPlan(sub);

      const res = await getToday(sub).expect(200);
      expectFields(res.body, TODAY_FIELDS);
    });

    /**
     * 화면: 첫 화면(가입 벽 없음, 처리방침 링크) → "첫 판 둘러보기" → 화면 파일의 첫 판 기본값
     * (먹을 날 1 ~ 14, 통 수 1 ~ 28, 기본 7일, 안내 규칙 1) → 먹을 날·통 수를 기기 저장소에만 둠
     * 서버 호출 0건 (가입 전 /api/prep/* 호출 없음) [UFR-PREP-010]
     */
    it('처음 온 사람 시 서버 호출 없이 첫 판 둘러보기 값을 기기 저장소에만 둠', screenOnly);
  });

  describe('2. 판 저장 직전 소셜 로그인 가입 [UFR-PREP-020]', () => {
    /** 화면 파일에 든 처리방침 화면을 엶. 서버 호출 없음 [UFR-PREP-020] */
    it('처리방침 보기 옵션 활성화 시 서버 호출 없이 처리방침 화면 표시', screenOnly);

    /** "만 14세 미만은 가입하고 이용할 수 없어요" (둘러본 값 그대로), 서버 호출 없음 [UFR-PREP-020] */
    it('만 14세 미만이에요 시 가입하지 않고 안내만 표시', screenOnly);

    describe('만 14세 이상 확인', () => {
      /**
       * 화면 → Cognito authorize(고른 곳 identity_provider, 범위 openid만, T5) → 카카오(OIDC)·구글(기본 소셜)
       * 이 단계는 진입점(/api/prep/*) 밖 [UFR-PREP-020]
       */
      it('만 14세 이상 확인 시 카카오 또는 구글로 Cognito 로그인 화면으로 이동', screenOnly);

      describe('소셜 계정 확인 실패·취소·고른 곳 멈춤', () => {
        /**
         * Cognito가 오류와 함께 앱으로 돌려보냄. 둘러본 값은 기기 저장소에 그대로
         * "로그인이 되지 않았어요. 고른 내용은 그대로 있어요" (v1.0 다시 누르기 안내) [UFR-PREP-030]
         */
        it('소셜 계정 확인 실패·취소·고른 곳 멈춤 시 둘러본 값을 그대로 두고 다시 누르기 안내', screenOnly);

        /** "다시 로그인" 버튼 → 위 로그인 이동부터 다시. 성공하면 먹을 날·통 수를 다시 넣지 않음 [UFR-PREP-030] */
        it('[v1.1] 다시 로그인 옵션 활성화 시 둘러본 값을 다시 넣지 않고 로그인 이동부터 다시', screenOnly);
      });

      describe('확인됨', () => {
        /**
         * 인가 코드 교환 → ID·접근·새로 받기 토큰(sub만) → 기기 저장소 → POST /api/prep/plans (첫 가입 때만 동의 값)
         * 한 트랜잭션: 처음 보는 sub면 사용자 만들기(동의 기록) + 판 시작 (출시 번호·규칙 버전, 멱등 키 고유) [UFR-PREP-020]
         */
        it('확인됨 시 토큰을 받아 동의 값과 함께 판 시작 요청을 보냄', async () => {
          const sub = uniqueSub('e01-signup');
          const res = await postStartPlan(sub, startPlanBody(7, 7, true));

          expect([201, 400]).toContain(res.status);
        });

        /** 받아 둔 토큰 서명 키가 없거나 바뀌면 진입점이 Cognito에서 받음(캐시 우선, T4). 결과 응답은 같음 */
        it('토큰 서명 키가 없거나 바뀜 옵션 활성화 시 진입점이 키를 받은 뒤 그대로 판 시작 요청을 전달', async () => {
          const sub = uniqueSub('e01-jwks');
          const res = await postStartPlan(sub, startPlanBody(7, 7, true)).expect(201);

          expectFields(res.body, START_PLAN_FIELDS);
        });

        /** 화면: 둘러본 값 지우고 오늘 판 사본 저장 → "판을 시작했어요" → 만든 통 기록(E04) [UFR-PREP-020] */
        it('회원 가입됨 + 판 시작됨 시 201 Created {판 번호, 회원 새로 만듦 여부=true} 반환', async () => {
          const sub = uniqueSub('e01-created');
          const res = await postStartPlan(sub, startPlanBody(7, 7, true)).expect(201);

          expectFields(res.body, START_PLAN_FIELDS);
          expect(res.body.memberCreated).toBe(true);
          expect(res.body.alreadyApplied).toBe(false);
        });

        /** 화면: 가입 안내 창을 다시 보여 줌 (둘러본 값 그대로) [UFR-PREP-020] */
        it('동의 값 없음(만 14세 확인 빠짐) 시 400 CONSENT_REQUIRED로 사용자 만들기 거절', async () => {
          const sub = uniqueSub('e01-noconsent');
          const res = await postStartPlan(sub, startPlanBody(7, 7, false)).expect(400);

          expectErrorShape(res.body, 'CONSENT_REQUIRED');
        });

        /**
         * 화면: "판을 시작하지 못했어요. 다시 눌러 주세요"
         * 같은 멱등 키로 다시 보내 판이 두 번 생기지 않음 (재전송은 200 alreadyApplied)
         * 사전 조건(첫 요청): prep-service 멈춤 또는 저장소 오류
         */
        it('끊김·5xx 시 실패 응답 뒤 같은 멱등 키로 다시 보내면 판이 두 번 생기지 않음', async () => {
          const sub = uniqueSub('e01-retry');
          const key = newIdempotencyKey();
          const body = startPlanBody(7, 7, true);

          const failed = await postStartPlan(sub, body, key);
          expectServerFailure(failed);

          const first = await postStartPlan(sub, body, key);
          const again = await postStartPlan(sub, body, key).expect(200);
          expect(again.body.alreadyApplied).toBe(true);
          expect(again.body.planId).toBe(first.body.planId);
        });
      });
    });
  });

  describe('3. 앱 안 탈퇴 [UFR-PREP-040]', () => {
    /**
     * 한 트랜잭션: 사용자·판·통·이력·알림 예약·기기 토큰·열람 기록 지우기 + "뒷정리 대기" 표시
     * 오류면 되돌림 (반쯤 지운 상태 없음). 화면 "탈퇴가 끝나지 않았어요. 다시 눌러 주세요"
     * 사전 조건: 저장소 오류 흉내
     */
    it('저장소 지우기 실패 시 트랜잭션을 되돌리고 500 INTERNAL_ERROR 반환', async () => {
      const sub = uniqueSub('e01-withdraw-fail');
      await signUpAndStartPlan(sub);

      const res = await withdraw(sub).expect(500);
      expectErrorShape(res.body, 'INTERNAL_ERROR');
    });

    describe('지우기 완료', () => {
      /** 화면: 기기 저장소 비우기(토큰·오늘 판 사본·보낼 목록·둘러본 값) → "탈퇴가 끝났어요" → 첫 화면 */
      it('지우기 완료 시 Cognito 계정 지우기를 시도하고 204 No Content 반환', async () => {
        const sub = uniqueSub('e01-withdraw');
        await signUpAndStartPlan(sub);

        const res = await withdraw(sub).expect(204);
        expect(res.text).toBe('');
      });

      /**
       * T8: sub로 Cognito 사용자 이름을 찾은 뒤 지움. "뒷정리 대기" 줄은 탈퇴 표시로 남김 (D-43, 2026-12-14:
       * 접근 토큰 유효 시간이 지난 뒤 첫 아침 작업이 지움). 탈퇴한 sub로 다시 부르면 회원 없음, 다시 가입도 안 됨
       */
      it('계정 지우기 성공 시 뒷정리 대기를 탈퇴 표시로 남기고 204 반환', async () => {
        const sub = uniqueSub('e01-withdraw-ok');
        await signUpAndStartPlan(sub);

        await withdraw(sub).expect(204);
        const after = await getToday(sub).expect(401);
        expectErrorShape(after.body, 'MEMBER_NOT_FOUND');
      });

      /** 기록 지움은 이미 끝남. "뒷정리 대기"를 남겨 prep-worker가 다시 함. 응답은 같은 204. 사전 조건: Cognito 멈춤 */
      it('계정 지우기 실패·응답 없음 시 뒷정리 대기를 남기고도 204 반환', async () => {
        const sub = uniqueSub('e01-withdraw-cognito-down');
        await signUpAndStartPlan(sub);

        await withdraw(sub).expect(204);
      });
    });

    /**
     * 화면: "탈퇴가 끝나지 않았어요. 다시 눌러 주세요"
     * 탈퇴는 보낼 목록에 넣지 않음, 다시 누르면 같은 결과 [UFR-PREP-040]
     */
    it('요청 중 끊김(응답 못 받음) 시 보낼 목록에 넣지 않고 다시 누르기 안내', screenOnly);
  });

  describe('4. 탈퇴 뒷정리 다시 하기 (정해진 때) [UFR-PREP-040]', () => {
    /** 08:00 KST 아침 작업(T9) → "뒷정리 대기" sub마다 Cognito 계정 지우기 다시 → 표시 지우기 */
    it('지움 또는 이미 없음 시 prep-worker가 뒷정리 대기 표시를 지움', workerOnly);

    /** 표시를 남겨 다음 날 다시 함 */
    it('또 실패 시 prep-worker가 표시를 남겨 다음 날 다시 함', workerOnly);
  });
});
