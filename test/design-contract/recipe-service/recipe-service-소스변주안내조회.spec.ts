/**
 * 행위 계약: recipe-service 소스 변주 안내 조회 (R03, v1.1)
 *
 * - 원본: docs/design/sequence/inner/recipe-service-소스변주안내조회.puml
 * - API: GET /api/recipes/sauce-guides?method={a|b} (operationId getSauceGuide), docs/design/api/recipe-service-api.yaml
 * - 출시: [v1.1] UFR-RCP-040. v1.0에서는 만들지 않음 (D-03)
 * - 분기 11개(alt 5 + else 6) = it() 11개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - Layered: RecipeRouter → SauceGuideService → StorageTextRule → ContentRepository(메모리 5분) → S3. 쓰기 0건, 공개 GET
 * - 고른 방식((가)/(나))은 이 서비스가 남기지 않음. 화면이 P08 판 레시피 확정 때 prep-service로 넘김
 * - 라우터 등록 순서: 고정 글자 경로(/sauce-guides)를 경로 변수(/{recipeId})보다 먼저 등록 (R11)
 */
import {
  api,
  expectErrorShape,
  expectFields,
  expectVerifiedTextRule,
  fixture,
  FieldType,
} from '../integration/_helpers';

const SAUCE_PATH = '/api/recipes/sauce-guides';

/** SauceGuideResponse required 필드 */
const SAUCE_GUIDE_FIELDS: Record<string, FieldType> = {
  method: 'string',
  howTo: 'array',
  sauces: 'array',
  contentVersion: 'string',
};

/** SauceItem required 필드 */
const SAUCE_ITEM_FIELDS: Record<string, FieldType> = {
  sauceId: 'string',
  name: 'string',
  sponsored: 'boolean',
  storage: 'object',
};

function expectSauceGuide(body: unknown, method: 'a' | 'b'): void {
  expectFields(body, SAUCE_GUIDE_FIELDS);
  const b = body as { method: string; sauces: Array<{ storage: unknown }> };
  expect(b.method).toBe(method);
  for (const s of b.sauces) {
    expectFields(s, SAUCE_ITEM_FIELDS);
    expectVerifiedTextRule(s.storage);
  }
}

describe('[v1.1] recipe-service - 소스 변주 안내 조회 (R03, v1.1)', () => {
  /** method 검사 (a = (가) 만드는 날 소스 달리 조리, b = (나) 소스 따로 담기) [UFR-RCP-040] */
  it('method 없음·a, b 밖 시 400 VALIDATION_ERROR와 "소스 방식은 (가) 또는 (나)" 안내 반환', async () => {
    const missing = await api().get(SAUCE_PATH).expect(400);
    const outside = await api().get(SAUCE_PATH).query({ method: 'c' }).expect(400);

    expectErrorShape(missing.body, 'VALIDATION_ERROR');
    expectErrorShape(outside.body, 'VALIDATION_ERROR');
  });

  describe('검사 통과', () => {
    it('검사 통과 시 로그인 없이 소스 변주 안내 조회로 넘어가 200 반환', async () => {
      const res = await api().get(SAUCE_PATH).query({ method: 'b' }).expect(200);

      expectSauceGuide(res.body, 'b');
    });

    describe('내용 읽기 (Cache-Aside, T13)', () => {
      it('캐시 적중(5분 안) 시 메모리 사본으로 같은 내용 버전의 200 반환', async () => {
        const first = await api().get(SAUCE_PATH).query({ method: 'a' }).expect(200);
        const second = await api().get(SAUCE_PATH).query({ method: 'a' }).expect(200);

        expect(second.body.contentVersion).toBe(first.body.contentVersion);
      });

      describe('캐시 만료', () => {
        it('캐시 만료 시 레시피 내용 파일을 다시 읽고 응답', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'a' });

          expect([200, 503]).toContain(res.status);
        });

        it('S3 읽기 성공 시 새 사본으로 200 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'a' }).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_NEW', '2026.12.11-01'));
        });

        it('S3 읽기 실패(지난 사본 있음) 시 지난 사본으로 200 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'a' }).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_STALE', '2026.12.11-01'));
        });

        it('S3 읽기 실패(사본 없음) 시 내용 없음 오류로 이어져 503 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'a' }).expect(503);

          expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
        });
      });
    });

    describe('내용 읽기 결과', () => {
      /** 화면은 그 칸만 "지금은 볼 수 없어요", 방식 고르기는 그대로 [UFR-RCP-040] */
      it('내용 없음 오류 시 503 CONTENT_UNAVAILABLE 반환', async () => {
        const res = await api().get(SAUCE_PATH).query({ method: 'b' }).expect(503);

        expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
      });

      describe('내용 있음', () => {
        /** 안내 표에서 방식에 맞는 변주 방법·소스 목록 꺼내기 (협찬 여부 함께) [UFR-RCP-040] */
        it('내용 있음 시 200 OK {방식, 변주 방법, 소스마다 이름·협찬·보관 문구, 내용 버전} 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'b' }).expect(200);

          expectSauceGuide(res.body, 'b');
          expect(res.body.howTo.length).toBeGreaterThan(0);
        });

        /** 사전 조건: 확인 칸 셋이 다 있는 소스가 있는 내용 파일 */
        it('소스 보관 문구에 출처·발행일·확인 날짜 셋 다 있음 시 문구 그대로와 출처를 VERIFIED로 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'b' }).expect(200);

          const verified = (res.body.sauces as Array<{ storage: { status: string } }>).filter(
            (s) => s.storage.status === 'VERIFIED',
          );
          expect(verified.length).toBeGreaterThan(0);
          verified.forEach((s) => expectVerifiedTextRule(s.storage));
        });

        /** 사전 조건: 확인 칸이 빠진 소스가 있는 내용 파일 */
        it('소스 보관 문구 확인 칸이 하나라도 빠짐 시 문구 없이 UNVERIFIED("확인 안 됨") 반환', async () => {
          const res = await api().get(SAUCE_PATH).query({ method: 'b' }).expect(200);

          const unverified = (res.body.sauces as Array<{ storage: { status: string; text: unknown } }>).filter(
            (s) => s.storage.status === 'UNVERIFIED',
          );
          expect(unverified.length).toBeGreaterThan(0);
          unverified.forEach((s) => expect(s.storage.text).toBeNull());
        });
      });
    });
  });
});
