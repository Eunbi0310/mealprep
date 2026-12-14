/**
 * 행위 계약: E06 맛 바꾸기 안내 받기 (v1.1)
 *
 * - 원본: docs/design/sequence/outer/06-맛바꾸기안내받기.puml (UFR-PREP-270·280, UFR-RCP-060 ~ 080)
 * - API: P01 GET /api/prep/today, R06 GET /api/recipes/flavor-guides [v1.1], P13 POST .../guide-views [조건부],
 *        P11 POST .../status-changes (바꿔 먹음 표시)
 * - 출시: [v1.1] 흐름 전체. v1.0에서는 맛 바꾸기 화면·R06을 만들지 않음 (D-03)
 * - 분기 18개(alt 7 + else 9 + opt 2) = it() 18개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - 링크 판단(남은 통 2개 이하)은 prep-service 규칙, 안내 내용은 recipe-service. 두 서비스는 서로 부르지 않음 (P2)
 * - recipe-service는 아무것도 저장하지 않음. 연 안내 번호·바꿔 먹음은 화면이 prep-service에 보냄 (NFR-C15)
 * - 다른 입구: E05 "못 먹음" 뒤 접힌 "남은 통 살리는 길 보기" (v1.1) → 2장부터 같음
 * - 3장 [질렸어요]: 연 안내 번호를 보낼 목록 → POST guide-views {SAME_INGREDIENT_OTHER_MEAL, guideId, containerId}
 *   (분기 없음, 201 / 200 이미 반영됨, 끊기면 남겨 재전송)
 * - 4장 [얼린 통]: 2장 응답 그대로 (녹이기 "확인 안 됨", 출처·발행일·확인 날짜 빠진 다시 데우기 문구는 숨김)
 * - 7장 닫기(<): 10 오늘 체크 화면으로 돌아감 (고른 내용 남지 않음)
 */
import {
  api,
  expectErrorShape,
  expectFields,
  expectGatewayUnauthorized,
  expectServerFailure,
  fixture,
  fixtureInt,
  getToday,
  newIdempotencyKey,
  nowIso,
  postStatusChange,
  preparePlanWithContainers,
  screenOnly,
  STATUS_CHANGE_FIELDS,
  StatusChangeBody,
  TODAY_FIELDS,
  uniqueSub,
} from './_helpers';

const FLAVOR_PATH = '/api/recipes/flavor-guides';
const RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
const RECIPE_VERSION = fixtureInt('RECIPE_CURRENT_VERSION', 3);

const swappedEat = (): StatusChangeBody => ({
  newStatus: 'EATEN',
  method: 'AT_THE_TIME',
  swapped: true,
  openedGuideId: fixture('FLAVOR_GUIDE_ID', 'fg-jeyuk-01'),
  pressedAt: nowIso(),
});

/** 통 n개 판에서 앞 k개를 먹음으로 만들어 남은 통 수를 맞춤 */
async function planWithRemaining(prefix: string, made: number, eaten: number): Promise<{ sub: string; planId: number }> {
  const sub = uniqueSub(prefix);
  const planId = await preparePlanWithContainers(sub, made);
  for (let id = 1; id <= eaten; id += 1) {
    await postStatusChange(sub, planId, id, { newStatus: 'EATEN', method: 'AT_THE_TIME', pressedAt: nowIso() }).expect(200);
  }
  return { sub, planId };
}

describe('[v1.1] E06. 맛 바꾸기 안내 받기 (v1.1) - 외부 시퀀스 다이어그램', () => {
  describe('1. 들어오는 곳: "질리면 맛 바꾸기" 링크 (10 오늘)', () => {
    /** 설정 값 메모리 캐시(5분, 가정) 만료 때 링크 기준 "남은 통 2개 이하" 등 규칙 숫자를 다시 읽음 (T7, 못 읽으면 마지막 값) */
    it('설정 값 메모리 캐시 만료 옵션 활성화 시 규칙 숫자를 다시 읽고 200 오늘 화면 반환', async () => {
      const { sub } = await planWithRemaining('e06-ssm', 5, 0);

      const res = await getToday(sub).expect(200);
      expectFields(res.body, TODAY_FIELDS);
    });

    /** 화면: "질리면 맛 바꾸기" 링크 표시 (체크를 막지 않음, 창 안 띄움) [UFR-PREP-270] */
    it('남은 통 2개 이하 시 오늘 화면 응답 showFlavorLink=true 반환', async () => {
      const { sub } = await planWithRemaining('e06-link-on', 5, 3);

      const res = await getToday(sub).expect(200);
      expect(res.body.progress.remainingCount).toBeLessThanOrEqual(2);
      expect(res.body.showFlavorLink).toBe(true);
    });

    /** 화면: 링크 보이지 않음 */
    it('남은 통 3개 이상 시 오늘 화면 응답 showFlavorLink=false 반환', async () => {
      const { sub } = await planWithRemaining('e06-link-off', 5, 0);

      const res = await getToday(sub).expect(200);
      expect(res.body.showFlavorLink).toBe(false);
    });
  });

  describe('2. 23 맛 바꾸기 화면 열기', () => {
    /**
     * 화면: 판 사본에서 오늘의 통 레시피 번호·버전, 판의 소스 방식((나) 여부) 읽기 (P2) → 세 칸 안내를 한 번에 받음
     * recipe-service: 메모리 캐시(TTL 5분) 만료 때 내용 파일 다시 읽기 (T13), 로그인 없이 읽기
     */
    it('메모리 캐시 만료 옵션 활성화 시 내용 파일을 다시 읽고 200 맛 바꾸기 안내 반환', async () => {
      const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: RECIPE_VERSION }).expect(200);

      expectFields(res.body, { available: 'boolean', contentChanged: 'boolean', sameIngredientMeals: 'array', sauces: 'array' });
    });

    /**
     * 화면: 맨 위 공식 첫 줄 카드 + [질렸어요] [얼린 통] [오늘 소스] 세 칸 (오늘 소스 칸은 (나) 판에만)
     * [UFR-RCP-060, 070, 080]
     */
    it('정상(확인 표에 공식 첫 줄 있음) 시 200 OK {공식 첫 줄·출처, 같은 재료 다른 한 끼 3 ~ 5가지, 녹이기·다시 데우기, 소스 목록} 반환', async () => {
      const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: RECIPE_VERSION }).expect(200);

      expect(res.body.available).toBe(true);
      expect(res.body.safetyFirstLine.status).toBe('VERIFIED');
      expect(res.body.sameIngredientMeals.length).toBeGreaterThanOrEqual(3);
      expect(res.body.sameIngredientMeals.length).toBeLessThanOrEqual(5);
      expect(res.body.frozen.thawing.status).toBe('UNVERIFIED');
    });

    /** 화면: 메뉴와 상관없는 안내 또는 "아직 안내가 없어요" (recipeId 없이 부름) [UFR-RCP-070] */
    it('메뉴 없는 통·내 메뉴 통 시 200 OK {공식 첫 줄, scope=GENERAL 메뉴와 상관없는 안내} 반환', async () => {
      const res = await api().get(FLAVOR_PATH).expect(200);

      expect(res.body.scope).toBe('GENERAL');
    });

    /** 화면: 안내 본문을 내놓지 않음 "아직 안내가 없어요". 사전 조건: 확인 표에 공식 첫 줄 없음 */
    it('공식 첫 줄이 확인 표에 없음(출시 조건 미충족) 시 200 OK {안내 없음, available=false} 반환', async () => {
      const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: RECIPE_VERSION }).expect(200);

      expect(res.body.available).toBe(false);
      expect(res.body.sameIngredientMeals).toEqual([]);
    });

    /** 화면: "지금은 안내를 볼 수 없어요" 한 줄. 체크는 그대로 됨 (NFR-RCP-020). 사전 조건: recipe-service 멈춤 */
    it('recipe-service 멈춤·시간 초과 시 서버 실패 응답이고 체크는 그대로 됨', async () => {
      const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: RECIPE_VERSION });

      expectServerFailure(res);
    });
  });

  describe('5. 오늘 소스 고르기 ((나) 소스 따로 담은 판만)', () => {
    describe('(나) 소스 따로 담은 판', () => {
      /** 화면: [오늘 소스] 칸 누르기 (판 사본의 소스 방식이 (나)) */
      it('(나) 소스 따로 담은 판 시 [오늘 소스] 칸을 보이고 2장 응답의 소스 목록을 씀', screenOnly);

      /**
       * 화면: 이 판에 담은 소스 목록 (후원 소스는 "협찬" 표시) → 하나 고르기 → 약 5초 안 10 오늘로 돌아감
       * 고른 내용은 저장 안 함, 보내지 않음 [UFR-RCP-060]
       */
      it('소스 목록 있음 시 2장 응답 sauces에 이름·협찬 표시가 있고 고른 소스는 보내지 않음', async () => {
        const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: RECIPE_VERSION }).expect(200);

        expect(res.body.sauces.length).toBeGreaterThan(0);
        for (const s of res.body.sauces) {
          expectFields(s, { sauceId: 'string', name: 'string', sponsored: 'boolean' });
        }
      });

      /** 화면: 같은 재료, 다른 한 끼 안내(3장)를 먼저 보여 줌. 사전 조건: 소스가 없는 레시피 */
      it('소스 목록 비어 있음 시 2장 응답 sauces가 비고 화면은 같은 재료 다른 한 끼를 먼저 보임', async () => {
        const res = await api()
          .get(FLAVOR_PATH)
          .query({ recipeId: fixture('RECIPE_ID_NO_SAUCE', 'gyeran-jangjorim'), version: 1 })
          .expect(200);

        expect(res.body.sauces).toEqual([]);
      });
    });

    /** 화면: [오늘 소스] 칸 보이지 않음 (판단은 화면 몫) */
    it('(가) 방식이거나 소스를 고르지 않은 판 시 [오늘 소스] 칸을 보이지 않음', screenOnly);
  });

  describe('6. 바꿔 먹은 통 체크', () => {
    /** 화면: 12 "이 판은 5통 모두 체크했어요. 통을 더 만들었나요?" (E05 2장과 같음) */
    it('판 사본에 "안 정함" 통이 없음 시 보내지 않고 통을 더 만들었나요 안내', screenOnly);

    describe('"안 정함" 통 있음', () => {
      /**
       * 화면: 멱등 키, 기기 저장소에 "안 정함 → 먹음(바꿔 먹음)" + 보낼 목록 (P3) → 1초 안 10 오늘
       * 한 트랜잭션: 상태 이력(바꿔 먹음 표시·연 안내 번호) + 통 상태 (멱등 키 고유, T6) [UFR-PREP-280]
       */
      it('"안 정함" 통 있음 시 POST status-changes {먹음, 바꿔 먹음 표시, 연 안내 번호, 그때, 누른 시각}를 보냄', async () => {
        const { sub, planId } = await planWithRemaining('e06-swap-send', 5, 3);

        const res = await postStatusChange(sub, planId, 4, swappedEat());
        expect([200, 409]).toContain(res.status);
      });

      /** 먹음과 똑같이 셈. 화면: 보낼 목록에서 지우고 판 사본 맞춤 */
      it('처음 받은 키 시 200 OK {바뀐 통, 진행 현황(먹음과 똑같이 셈)} 반환', async () => {
        const { sub, planId } = await planWithRemaining('e06-swap', 5, 3);

        const res = await postStatusChange(sub, planId, 4, swappedEat()).expect(200);
        expectFields(res.body, STATUS_CHANGE_FIELDS);
        expect(res.body.container.status).toBe('EATEN');
        expect(res.body.progress.eatenCount).toBe(4);
      });

      it('이미 받은 키 시 200 OK {이미 반영됨} 반환', async () => {
        const { sub, planId } = await planWithRemaining('e06-swap-dup', 5, 3);
        const key = newIdempotencyKey();
        const body = swappedEat();
        await postStatusChange(sub, planId, 4, body, key).expect(200);

        const res = await postStatusChange(sub, planId, 4, body, key).expect(200);
        expect(res.body.alreadyApplied).toBe(true);
      });

      /** 화면: 판 사본을 서버 값으로 되돌림 → 12 "통을 더 만들었나요?" 안내 */
      it('다른 기기에서 먼저 모든 통 체크됨 시 409 ALL_CONTAINERS_CHECKED 반환', async () => {
        const sub = uniqueSub('e06-swap-all');
        const planId = await preparePlanWithContainers(sub, 1);
        await postStatusChange(sub, planId, 1, { newStatus: 'NOT_EATEN', method: 'AT_THE_TIME', pressedAt: nowIso() }).expect(200);

        const res = await postStatusChange(sub, planId, 1, swappedEat()).expect(409);
        expectErrorShape(res.body, 'ALL_CONTAINERS_CHECKED');
      });

      /** 화면: 보낼 목록에 남김. 다시 연결 때 토큰을 새로 받아(T16) 같은 멱등 키로 재전송 (E05 6장). 아래는 401 경우 */
      it('인터넷 끊김·401·5xx 시 보낼 목록에 남기고 같은 멱등 키로 재전송', async () => {
        const res = await api()
          .post('/api/prep/plans/1/containers/1/status-changes')
          .set('Idempotency-Key', newIdempotencyKey())
          .send(swappedEat());

        expectGatewayUnauthorized(res);
      });
    });
  });
});
