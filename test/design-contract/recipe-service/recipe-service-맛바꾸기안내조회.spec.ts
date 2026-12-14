/**
 * 행위 계약: recipe-service 맛 바꾸기 세 칸 안내 조회 (R06, v1.1)
 *
 * - 원본: docs/design/sequence/inner/recipe-service-맛바꾸기안내조회.puml
 * - API: GET /api/recipes/flavor-guides (operationId getFlavorGuide), docs/design/api/recipe-service-api.yaml
 * - 출시: [v1.1] UFR-RCP-060·070·080 (PREP-250·270이 입구). v1.0에서는 만들지 않음 (D-03)
 * - 분기 16개(alt 7 + else 9) = it() 16개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - Layered: RecipeRouter → FlavorGuideService → StorageTextRule → ContentRepository(메모리 5분) → S3. 쓰기 0건, 공개 GET
 * - 세 칸([질렸어요] [얼린 통] [오늘 소스])을 한 번에 줌 (결정 8). 안내 문장은 사람이 만든 내용 파일 것만, AI 문장 0건
 * - 연 안내 번호·바꿔 먹음은 화면이 prep-service(P13·P11)로 보냄. 고른 오늘 소스는 어디에도 남지 않음
 * - 요청 버전 != 현재 버전: 현재(가장 최근 확인된) 내용으로 답하고 버전 차이를 응답에 알림. 지난 버전 문구는 읽지 않음
 * - 소스 목록이 비면 화면이 [질렸어요] 안내를 먼저 보여 줌 (UFR-RCP-060). 판정하는 말·"며칠까지 안전" 단정 0건 (CI 금지어)
 * - (나) 판에만 오늘 소스 칸을 보이는 판단은 화면 몫 (판의 소스 방식은 판 사본에 있음)
 */
import {
  api,
  expectErrorShape,
  expectFields,
  expectVerifiedTextRule,
  fixture,
  fixtureInt,
  FieldType,
} from '../integration/_helpers';

const FLAVOR_PATH = '/api/recipes/flavor-guides';
const RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
const CURRENT_VERSION = fixtureInt('RECIPE_CURRENT_VERSION', 3);
const OLD_VERSION = fixtureInt('RECIPE_OLD_VERSION', 2);

/** FlavorGuideResponse required 필드 */
const FLAVOR_FIELDS: Record<string, FieldType> = {
  available: 'boolean',
  safetyFirstLine: 'object?',
  scope: 'string?',
  recipeId: 'string?',
  requestedVersion: 'number?',
  currentVersion: 'number?',
  contentChanged: 'boolean',
  sameIngredientMeals: 'array',
  frozen: 'object?',
  sauces: 'array',
  contentVersion: 'string',
};

function expectAvailableGuide(body: unknown): void {
  expectFields(body, FLAVOR_FIELDS);
  const b = body as {
    available: boolean;
    safetyFirstLine: unknown;
    sameIngredientMeals: unknown[];
    frozen: { thawing: unknown; reheating: unknown };
    sauces: unknown[];
  };
  expect(b.available).toBe(true);
  expectVerifiedTextRule(b.safetyFirstLine);
  expect(b.sameIngredientMeals.length).toBeLessThanOrEqual(5);
  for (const m of b.sameIngredientMeals) {
    expectFields(m, { guideId: 'string', text: 'string' });
  }
  for (const s of b.sauces) {
    expectFields(s, { sauceId: 'string', name: 'string', sponsored: 'boolean' });
  }
}

describe('[v1.1] recipe-service - 맛 바꾸기 세 칸 안내 조회 (R06, v1.1)', () => {
  /** recipeId가 있으면 version도 있어야 함 (숫자) */
  it('recipeId만 있고 version 없음·형식 오류 시 400 VALIDATION_ERROR 반환', async () => {
    const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID }).expect(400);

    expectErrorShape(res.body, 'VALIDATION_ERROR');
  });

  describe('검사 통과', () => {
    /** 로그인 없이 부름 [UFR-RCP-070] */
    it('검사 통과 시 로그인 없이 맛 바꾸기 안내 조회로 넘어가 200 반환', async () => {
      const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: CURRENT_VERSION }).expect(200);

      expectFields(res.body, FLAVOR_FIELDS);
    });

    describe('1. 내용 읽기 (Cache-Aside, T13)', () => {
      it('캐시 적중(5분 안) 시 메모리 사본으로 같은 내용 버전의 200 반환', async () => {
        const first = await api().get(FLAVOR_PATH).expect(200);
        const second = await api().get(FLAVOR_PATH).expect(200);

        expect(second.body.contentVersion).toBe(first.body.contentVersion);
      });

      describe('캐시 만료', () => {
        it('캐시 만료 시 레시피 내용 파일을 다시 읽고 응답', async () => {
          const res = await api().get(FLAVOR_PATH);

          expect([200, 503]).toContain(res.status);
        });

        it('S3 읽기 성공 시 새 사본으로 200 반환', async () => {
          const res = await api().get(FLAVOR_PATH).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_NEW', '2026.12.11-01'));
        });

        it('S3 읽기 실패(지난 사본 있음) 시 지난 사본으로 200 반환', async () => {
          const res = await api().get(FLAVOR_PATH).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_STALE', '2026.12.11-01'));
        });

        /** 저장소가 "내용 없음 오류"를 넘김 → 아래 "내용 없음 오류" 분기로 이어짐 */
        it('S3 읽기 실패(사본 없음) 시 내용 없음 오류로 이어져 503 반환', async () => {
          const res = await api().get(FLAVOR_PATH).expect(503);

          expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
        });
      });
    });

    describe('내용 읽기 결과', () => {
      /** 화면 "지금은 안내를 볼 수 없어요" 한 줄, 체크는 그대로 (NFR-RCP-020) [UFR-RCP-060, 070, 080] */
      it('내용 없음 오류 시 503 CONTENT_UNAVAILABLE 반환', async () => {
        const res = await api().get(FLAVOR_PATH).expect(503);

        expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
      });

      describe('내용 있음', () => {
        it('내용 있음 시 공식 첫 줄 확인으로 넘어가 200 반환', async () => {
          const res = await api().get(FLAVOR_PATH).expect(200);

          expectFields(res.body, FLAVOR_FIELDS);
        });

        describe('2. 출시 조건: 공식 첫 줄 확인', () => {
          /**
           * 화면 "아직 안내가 없어요", 06 안내를 내놓지 않음 [UFR-RCP-070, 080]
           * 사전 조건: 내용 파일 확인 표에 공식 첫 줄("상태가 의심되면 먹지 않기"에 해당)이 없음
           */
          it('공식 첫 줄이 확인 표에 없음(출시 조건 미충족) 시 200 OK available=false와 빈 안내 반환', async () => {
            const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: CURRENT_VERSION }).expect(200);

            expectFields(res.body, FLAVOR_FIELDS);
            expect(res.body.available).toBe(false);
            expect(res.body.safetyFirstLine).toBeNull();
            expect(res.body.sameIngredientMeals).toEqual([]);
            expect(res.body.frozen).toBeNull();
            expect(res.body.sauces).toEqual([]);
          });

          describe('공식 첫 줄 있음', () => {
            it('공식 첫 줄 있음 시 공식 첫 줄(문구·출처·확인 날짜)을 맨 위에 두고 200 반환', async () => {
              const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: CURRENT_VERSION }).expect(200);

              expectAvailableGuide(res.body);
              expect(res.body.safetyFirstLine.status).toBe('VERIFIED');
            });

            describe('3. 레시피 찾기와 버전 맞추기', () => {
              /** 내 메뉴·메뉴 없는 통 → recipeId 없이 부름. 메뉴와 상관없는 안내만 (없으면 "아직 안내가 없어요") [UFR-RCP-070] */
              it('recipeId 없음 또는 없는 번호 시 scope=GENERAL 메뉴와 상관없는 안내만 반환', async () => {
                const noId = await api().get(FLAVOR_PATH).expect(200);
                const missing = await api()
                  .get(FLAVOR_PATH)
                  .query({ recipeId: fixture('RECIPE_ID_MISSING', 'no-such-recipe'), version: 1 })
                  .expect(200);

                for (const res of [noId, missing]) {
                  expectAvailableGuide(res.body);
                  expect(res.body.scope).toBe('GENERAL');
                }
              });

              it('레시피 있음 + 요청 버전 = 현재 버전 시 그 레시피의 세 칸 안내와 contentChanged=false 반환', async () => {
                const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: CURRENT_VERSION }).expect(200);

                expectAvailableGuide(res.body);
                expect(res.body.scope).toBe('RECIPE');
                expect(res.body.recipeId).toBe(RECIPE_ID);
                expect(res.body.contentChanged).toBe(false);
              });

              /** 판 시작 뒤 내용이 고쳐짐. 현재 버전 안내 + {요청 버전, 현재 버전, "내용이 바뀜"} (8장 4번) */
              it('레시피 있음 + 요청 버전 != 현재 버전 시 현재 버전 안내와 contentChanged=true·두 버전 반환', async () => {
                const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: OLD_VERSION }).expect(200);

                expectAvailableGuide(res.body);
                expect(res.body.contentChanged).toBe(true);
                expect(res.body.requestedVersion).toBe(OLD_VERSION);
                expect(res.body.currentVersion).toBe(CURRENT_VERSION);
              });
            });

            describe('4. 세 칸 채우기 (내용 파일 문구 그대로)', () => {
              /** 녹이기: 공식 자료를 찾기 전까지 모든 메뉴 "확인 안 됨" [UFR-RCP-080] */
              it('다시 데우기 문구에 출처·발행일·확인 날짜 셋 다 있음 시 녹이기 UNVERIFIED + 다시 데우기 문구 그대로 반환', async () => {
                const res = await api().get(FLAVOR_PATH).query({ recipeId: RECIPE_ID, version: CURRENT_VERSION }).expect(200);

                expectFields(res.body.frozen, { thawing: 'object', reheating: 'object' });
                expect(res.body.frozen.thawing.status).toBe('UNVERIFIED');
                expect(res.body.frozen.reheating.status).toBe('VERIFIED');
                expectVerifiedTextRule(res.body.frozen.reheating);
              });

              /** 사전 조건: 다시 데우기 문구의 확인 칸이 하나라도 빠진 레시피 */
              it('다시 데우기 문구 확인 칸이 하나라도 빠짐 시 녹이기·다시 데우기 모두 UNVERIFIED(숨김) 반환', async () => {
                const res = await api()
                  .get(FLAVOR_PATH)
                  .query({ recipeId: fixture('RECIPE_ID_UNVERIFIED', 'gyeran-jangjorim'), version: 1 })
                  .expect(200);

                expect(res.body.frozen.thawing.status).toBe('UNVERIFIED');
                expect(res.body.frozen.reheating.status).toBe('UNVERIFIED');
                expect(res.body.frozen.reheating.text).toBeNull();
              });
            });
          });
        });
      });
    });
  });
});
