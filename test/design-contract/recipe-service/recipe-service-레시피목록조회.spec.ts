/**
 * 행위 계약: recipe-service 레시피 목록 조회와 재료 거르기 (R01)
 *
 * - 원본: docs/design/sequence/inner/recipe-service-레시피목록조회.puml
 * - API: GET /api/recipes (operationId listRecipes), docs/design/api/recipe-service-api.yaml
 * - 출시: [조건부] UFR-RCP-010 (솔루션 2 통과 때 v1.0, 아니면 v1.1 첫 묶음, D-03), ingredients는 [v1.2]
 * - 분기 10개(alt 4 + else 5 + opt 1) = it() 10개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - Layered: RecipeRouter → RecipeService → ContentRepository(메모리 Cache-Aside 5분) → S3 내용 파일
 * - 저장소(DB) 없음, 쓰기 0건, 공개 GET (진입점 요청 상한만, 로그인 확인 없음)
 * - 레시피·문구는 내용 파일 것만 그대로 넘김. 문구를 만들거나 고치는 처리 0건 (PRD 8.8 R7)
 * - 협찬 레시피만 남는 목록 0개 (내용 파일 규칙, CI 검사). 인공지능이 고르거나 추천하는 처리 0건
 * - "재료 단추 씀" 표시는 화면이 prep-service P13 guide-views로 보냄. recipe-service는 아무것도 남기지 않음
 * - 여러 개 떠 있으면 사본이 따로라 최대 5분 차이 허용. 내용을 되돌릴 때는 운영 절차로 캐시를 비움 (F9)
 */
import {
  api,
  expectErrorShape,
  expectFields,
  fixture,
  FieldType,
} from '../integration/_helpers';

const RECIPES_PATH = '/api/recipes';

/** RecipeListResponse required 필드 */
const LIST_FIELDS: Record<string, FieldType> = {
  recipes: 'array',
  filtered: 'boolean',
  noMatch: 'boolean',
  appliedIngredients: 'array',
  contentVersion: 'string',
};

/** RecipeSummary required 필드 */
const SUMMARY_FIELDS: Record<string, FieldType> = {
  recipeId: 'string',
  version: 'number',
  name: 'string',
  sponsored: 'boolean',
  storageVerified: 'boolean',
  ingredients: 'array',
};

function expectRecipeList(body: unknown): void {
  expectFields(body, LIST_FIELDS);
  const list = body as { recipes: unknown[] };
  for (const r of list.recipes) {
    expectFields(r, SUMMARY_FIELDS);
  }
}

describe('[조건부] recipe-service - 레시피 목록 조회와 재료 거르기 (R01)', () => {
  describe('1. 요청 받기와 입력 검사', () => {
    /**
     * 화면 검사를 거치지 않은 요청. 질의 검사: 재료 0개(전체) 또는 1 ~ 3개, 빈 값 버림·중복 한 번만 셈
     * [UFR-RCP-020]
     */
    it('재료 4개 이상 또는 형식 오류 시 400 VALIDATION_ERROR와 "재료는 3개까지" 안내 반환', async () => {
      const res = await api()
        .get(RECIPES_PATH)
        .query({ ingredients: '계란,양파,두부,돼지고기' })
        .expect(400);

      expectErrorShape(res.body, 'VALIDATION_ERROR');
      expect(res.body.message).toContain('3개');
    });

    describe('검사 통과', () => {
      /** 재료 없이 부르면 전체 목록. 로그인 머리글 없이도 200 (공개 GET) [UFR-RCP-010] */
      it('검사 통과 시 로그인 없이 레시피 목록 조회로 넘어가 200 반환', async () => {
        const res = await api().get(RECIPES_PATH).expect(200);

        expectRecipeList(res.body);
        expect(res.body.filtered).toBe(false);
      });

      describe('2. 내용 읽기 (Cache-Aside, T13)', () => {
        /** 사전 조건: 서비스 시작 뒤 첫 요청으로 사본을 채우고 5분 안에 다시 요청 */
        it('메모리 사본이 5분 안(캐시 적중) 시 S3를 읽지 않고 같은 내용 버전으로 200 반환', async () => {
          const first = await api().get(RECIPES_PATH).expect(200);
          const second = await api().get(RECIPES_PATH).expect(200);

          expectRecipeList(second.body);
          expect(second.body.contentVersion).toBe(first.body.contentVersion);
        });

        describe('메모리 사본 만료 또는 없음 (캐시 만료)', () => {
          /**
           * 다시 읽기 잠금: 한 요청만 S3를 읽고 나머지는 지난 사본으로 응답
           * 사전 조건: 마지막 읽기에서 5분 넘게 지남
           */
          it('캐시 만료 시 한 요청만 내용 파일을 다시 읽고 200 반환', async () => {
            const res = await api().get(RECIPES_PATH).expect(200);

            expectRecipeList(res.body);
          });

          /** 형식 검사 뒤 메모리 사본 바꾸기 + 읽은 시각 남김. 사전 조건: 내용 파일을 새 버전으로 바꾸고 5분 지남 */
          it('S3 읽기 성공 시 새 사본의 내용 버전으로 200 반환', async () => {
            const expectedVersion = fixture('RECIPE_CONTENT_VERSION_NEW', '2026.12.11-01');
            const res = await api().get(RECIPES_PATH).expect(200);

            expectRecipeList(res.body);
            expect(res.body.contentVersion).toBe(expectedVersion);
          });

          /**
           * 구조화 로그 "내용 파일 읽기 실패", 지난 사본 유지, 다음 요청 때 다시 시도
           * 사전 조건: 한 번 읽은 뒤 내용 파일을 못 읽게 하고 5분 지남
           */
          it('S3 읽기 실패 + 지난 사본 있음 시 지난 사본(마지막 내용)으로 200 반환', async () => {
            const staleVersion = fixture('RECIPE_CONTENT_VERSION_STALE', '2026.12.11-01');
            const res = await api().get(RECIPES_PATH).expect(200);

            expectRecipeList(res.body);
            expect(res.body.contentVersion).toBe(staleVersion);
          });

          /**
           * 시작 직후 첫 읽기 실패. 화면은 "지금은 목록을 볼 수 없어요" + 내 메뉴 이름 적기 (NFR-RCP-020)
           * /health도 실패로 답해 진입점·감시가 알게 함 (HEM)
           * 사전 조건: 내용 파일이 없는 상태로 서비스 시작
           */
          it('S3 읽기 실패 + 사본 없음 시 503 CONTENT_UNAVAILABLE 반환하고 처리 끝', async () => {
            const res = await api().get(RECIPES_PATH).expect(503);

            expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
          });
        });
      });

      describe('3. 목록 만들기 (메모리 안에서만)', () => {
        /**
         * 재료 칸에 고른 재료가 모두 든 레시피만 남김 (내용 파일 재료 칸과 똑같이 맞추기, 사람이 정한 표 안 규칙)
         * 누른 재료는 어디에도 저장하지 않음 (저장 0건, NFR-S7). 앱 로그에 재료 값을 남기지 않음
         * 진입점 접근 로그의 질의 문자열 처리는 물리 설계에서 확인 [UFR-RCP-020]
         */
        it('[v1.2] 재료 1 ~ 3개를 받음 옵션 활성화 시 고른 재료가 모두 든 레시피만 남겨 200 반환', async () => {
          const res = await api()
            .get(RECIPES_PATH)
            .query({ ingredients: '양파,양파, ' })
            .expect(200);

          expectRecipeList(res.body);
          expect(res.body.filtered).toBe(true);
          expect(res.body.appliedIngredients).toEqual(['양파']);
          if (res.body.noMatch === false) {
            for (const r of res.body.recipes as Array<{ ingredients: string[] }>) {
              expect(r.ingredients).toContain('양파');
            }
          }
        });

        /** 보관 확인 여부 = 보관 문구에 출처·발행일·확인 날짜가 모두 있음 [UFR-RCP-010] */
        it('맞는 레시피 있음(또는 거르기 없음) 시 200 OK 레시피 목록과 내용 버전 반환', async () => {
          const res = await api().get(RECIPES_PATH).expect(200);

          expectRecipeList(res.body);
          expect(res.body.noMatch).toBe(false);
          expect(res.body.recipes.length).toBeGreaterThan(0);
          const sponsoredOnly = (res.body.recipes as Array<{ sponsored: boolean }>).every((r) => r.sponsored);
          expect(sponsoredOnly).toBe(false);
        });

        /** 화면 "이 재료로는 아직 레시피가 없어요" [UFR-RCP-020] */
        it('재료로 걸렀는데 맞는 레시피 0개 시 200 OK noMatch=true와 전체 목록 반환', async () => {
          const res = await api()
            .get(RECIPES_PATH)
            .query({ ingredients: fixture('RECIPE_NO_MATCH_INGREDIENT', '없는재료') })
            .expect(200);

          expectRecipeList(res.body);
          expect(res.body.filtered).toBe(true);
          expect(res.body.noMatch).toBe(true);
          expect(res.body.recipes.length).toBeGreaterThan(0);
        });
      });
    });
  });
});
