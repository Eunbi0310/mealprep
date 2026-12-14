/**
 * 행위 계약: recipe-service 레시피 상세와 보관 방법 조회 (R02)
 *
 * - 원본: docs/design/sequence/inner/recipe-service-레시피보관방법조회.puml
 * - API: GET /api/recipes/{recipeId} (operationId getRecipe), docs/design/api/recipe-service-api.yaml
 * - 출시: [조건부] UFR-RCP-030 경로 사용은 R01과 함께 (솔루션 2 통과 때 v1.0, D-03). 표시 규칙은 v1.0
 * - 분기 13개(alt 6 + else 7) = it() 13개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - Layered: RecipeRouter → RecipeService → StorageTextRule → ContentRepository(메모리 5분) → S3. 쓰기 0건, 공개 GET
 * - 보관 문구는 내용 파일의 확인된 문구를 한 글자도 바꾸지 않고 넘김. 문구를 만들거나 다듬는 처리 없음
 * - "보관 방법이 보인 기록"(지표 9)은 화면이 prep-service P13 guide-views로 보냄 (이 서비스는 남기지 않음)
 * - CI가 빠진 칸 문구를 이미 막지만(NFR-RCP-010) 서비스에서 한 번 더 막음 (두 겹)
 * - 판정하는 말("아직 괜찮아요")·"며칠까지 안전" 단정은 내용 파일 단계(CI 금지어)에서 막음
 * - 응답의 번호·버전·이름은 화면이 P08 PUT .../recipes로 판에 복사함. recipe-service는 prep-service를 부르지 않음
 */
import {
  api,
  expectErrorShape,
  expectFields,
  expectVerifiedTextRule,
  fixture,
  FieldType,
} from '../integration/_helpers';

const recipePath = (recipeId: string): string => `/api/recipes/${encodeURIComponent(recipeId)}`;

/** 사전 조건: 보관 문구 셋(나눠 담기·냉장·냉동)에 출처·발행일·확인 날짜가 모두 있는 레시피 */
const VERIFIED_RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
/** 사전 조건: 보관 문구가 없거나 확인 칸이 하나라도 빠진 레시피 */
const UNVERIFIED_RECIPE_ID = fixture('RECIPE_ID_UNVERIFIED', 'gyeran-jangjorim');

/** RecipeDetailResponse required 필드 */
const DETAIL_FIELDS: Record<string, FieldType> = {
  recipeId: 'string',
  version: 'number',
  name: 'string',
  sponsored: 'boolean',
  ingredients: 'array',
  storage: 'object',
  contentVersion: 'string',
};

function expectRecipeDetail(body: unknown): void {
  expectFields(body, DETAIL_FIELDS);
  const storage = (body as { storage: Record<string, unknown> }).storage;
  expectFields(storage, { portioning: 'object', fridge: 'object', freezer: 'object' });
  expectVerifiedTextRule(storage.portioning);
  expectVerifiedTextRule(storage.fridge);
  expectVerifiedTextRule(storage.freezer);
}

describe('[조건부] recipe-service - 레시피 상세와 보관 방법 조회 (R02)', () => {
  /** 경로 변수 형식 검사 (레시피 번호: 소문자·숫자·하이픈 1 ~ 40자) */
  it('레시피 번호 형식 오류 시 400 VALIDATION_ERROR 반환', async () => {
    const res = await api().get(recipePath('Bad_ID!')).expect(400);

    expectErrorShape(res.body, 'VALIDATION_ERROR');
  });

  describe('형식 맞음', () => {
    /** 로그인 머리글 없이 부름 (공개 GET) [UFR-RCP-030] */
    it('형식 맞음 시 로그인 없이 레시피 상세 조회로 넘어가 200 반환', async () => {
      const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

      expectRecipeDetail(res.body);
    });

    describe('1. 내용 읽기 (Cache-Aside, T13)', () => {
      /** 사전 조건: 5분 안에 같은 서비스에 두 번 요청 */
      it('캐시 적중(5분 안) 시 메모리 사본으로 같은 내용 버전의 200 반환', async () => {
        const first = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);
        const second = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

        expect(second.body.contentVersion).toBe(first.body.contentVersion);
      });

      describe('캐시 만료', () => {
        /** 사전 조건: 마지막 읽기에서 5분 넘게 지남 */
        it('캐시 만료 시 레시피 내용 파일을 다시 읽고 응답', async () => {
          const res = await api().get(recipePath(VERIFIED_RECIPE_ID));

          expect([200, 503]).toContain(res.status);
        });

        /** 메모리 사본 바꾸기. 사전 조건: 내용 파일을 새 버전으로 바꾸고 5분 지남 */
        it('S3 읽기 성공 시 새 사본으로 200 반환', async () => {
          const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

          expectRecipeDetail(res.body);
          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_NEW', '2026.12.11-01'));
        });

        /** 오류·시간 초과여도 마지막 내용으로 계속. 사전 조건: 한 번 읽은 뒤 내용 파일을 못 읽게 함 */
        it('S3 읽기 실패(지난 사본 있음) 시 지난 사본으로 200 반환', async () => {
          const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

          expectRecipeDetail(res.body);
          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_STALE', '2026.12.11-01'));
        });

        /** 저장소가 "내용 없음 오류"를 서비스로 넘김 → 아래 "내용 없음 오류" 분기로 이어짐. 사전 조건: 시작 직후 첫 읽기 실패 */
        it('S3 읽기 실패(사본 없음) 시 내용 없음 오류로 이어져 503 반환', async () => {
          const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(503);

          expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
        });
      });
    });

    describe('내용 읽기 결과', () => {
      /** 화면은 그 칸만 "지금은 볼 수 없어요" (NFR-RCP-020) [UFR-RCP-030] */
      it('내용 없음 오류 시 503 CONTENT_UNAVAILABLE 반환', async () => {
        const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(503);

        expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
        expect(res.body.message).toBe('지금은 볼 수 없어요');
      });

      describe('내용 있음', () => {
        it('내용 있음 시 사본에서 레시피 번호로 찾아 응답', async () => {
          const res = await api().get(recipePath(VERIFIED_RECIPE_ID));

          expect([200, 404]).toContain(res.status);
        });

        describe('2. 레시피 찾기와 보관 문구 고르기', () => {
          it('없는 레시피 번호 시 404 RECIPE_NOT_FOUND와 요청 번호 context 반환', async () => {
            const missingId = fixture('RECIPE_ID_MISSING', 'no-such-recipe');
            const res = await api().get(recipePath(missingId)).expect(404);

            expectErrorShape(res.body, 'RECIPE_NOT_FOUND');
            expect(res.body.context).toHaveProperty('recipeId', missingId);
          });

          describe('레시피 있음', () => {
            /** 나눠 담기·냉장·냉동 문구마다 StorageTextRule이 표시 여부 판단 [UFR-RCP-030] */
            it('레시피 있음 시 200 OK 레시피 상세(번호·버전·이름·협찬·보관 문구·내용 버전) 반환', async () => {
              const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

              expectRecipeDetail(res.body);
              expect(res.body.recipeId).toBe(VERIFIED_RECIPE_ID);
            });

            /** 공식 자료로 확인된 문구: 문구 그대로 + 출처·발행일·확인 날짜 [UFR-RCP-030] */
            it('출처·발행일·확인 날짜 셋 다 있음 시 문구 그대로와 출처를 VERIFIED로 반환', async () => {
              const res = await api().get(recipePath(VERIFIED_RECIPE_ID)).expect(200);

              const storage = res.body.storage as Record<string, { status: string }>;
              for (const key of ['portioning', 'fridge', 'freezer']) {
                expect(storage[key].status).toBe('VERIFIED');
                expectVerifiedTextRule(storage[key]);
              }
            });

            /** 하나라도 빠짐 또는 문구 없음 (확인 안 된 메뉴): 문구는 넘기지 않음 [UFR-RCP-030] */
            it('하나라도 빠짐 또는 문구 없음 시 문구 없이 UNVERIFIED("확인 안 됨") 반환', async () => {
              const res = await api().get(recipePath(UNVERIFIED_RECIPE_ID)).expect(200);

              const storage = res.body.storage as Record<string, { status: string; text: unknown }>;
              const unverified = ['portioning', 'fridge', 'freezer'].filter((k) => storage[k].status === 'UNVERIFIED');
              expect(unverified.length).toBeGreaterThan(0);
              for (const key of unverified) {
                expect(storage[key].text).toBeNull();
              }
            });
          });
        });
      });
    });
  });
});
