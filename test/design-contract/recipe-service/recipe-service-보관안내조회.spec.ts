/**
 * 행위 계약: recipe-service 공통 보관 안내와 담은 통 보관 방법 다시 보기 (R04 · R05)
 *
 * - 원본: docs/design/sequence/inner/recipe-service-보관안내조회.puml
 * - API: GET /api/recipes/storage-guides/common (R04 getCommonStorageGuide, v1.0 확정 17개 중 1개, D-03)
 *        GET /api/recipes/storage-guides?refs= (R05 getStorageGuidesByRefs, [조건부] UFR-RCP-050)
 * - 분기 16개(alt 7 + else 9) = it() 16개. 실행하지 않는 참고 자료 (타입 검사만)
 *
 * 설계 규칙 (note)
 * - Layered: RecipeRouter → StorageGuideService → StorageTextRule → ContentRepository(메모리 5분) → S3. 쓰기 0건, 공개 GET
 * - 내용 파일은 레시피마다 현재 버전 하나만 둠. 지난 버전 문구는 읽지 않음 (S3 지난 판은 되돌림 운영용)
 * - 보관 다시 보기 열람 기록은 화면이 prep-service P13 guide-views로 보냄
 * - 요청 버전 != 현재 버전: 늘 가장 최근에 확인된 현재 문구를 보여 줌. 판의 통 이름은 판에 복사된 문구 그대로 (NFR-RCP-010)
 * - 내 메뉴 통은 레시피 번호가 없어 refs에 넣지 않음 → 화면이 "보관 방법 확인 안 됨" + 공통 3줄로 보임 (04 4장)
 * - 날짜 숫자로 경고하지 않고 체크를 막지 않음 (UFR-RCP-050)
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

const COMMON_PATH = '/api/recipes/storage-guides/common';
const REFS_PATH = '/api/recipes/storage-guides';
const RECIPE_ID = fixture('RECIPE_ID_VERIFIED', 'jeyuk-bokkeum');
const CURRENT_VERSION = fixtureInt('RECIPE_CURRENT_VERSION', 3);
const OLD_VERSION = fixtureInt('RECIPE_OLD_VERSION', 2);

/** StorageGuideItem required 필드 */
const ITEM_FIELDS: Record<string, FieldType> = {
  recipeId: 'string',
  requestedVersion: 'number',
  currentVersion: 'number?',
  contentChanged: 'boolean',
  found: 'boolean',
  name: 'string?',
  fridge: 'object',
  freezer: 'object',
};

/** 공통 3줄: 자리 수 3 유지, 줄마다 {lineNo, guide(VerifiedText)} */
function expectCommonLines(lines: unknown): void {
  expect(Array.isArray(lines)).toBe(true);
  const list = lines as Array<{ lineNo: number; guide: unknown }>;
  expect(list).toHaveLength(3);
  list.forEach((line, i) => {
    expectFields(line, { lineNo: 'number', guide: 'object' });
    expect(line.lineNo).toBe(i + 1);
    expectVerifiedTextRule(line.guide);
  });
}

describe('recipe-service - 공통 보관 안내와 담은 통 보관 방법 다시 보기 (R04 · R05)', () => {
  describe('1. 공통 보관 안내 3줄 (R04, v1.0 기본)', () => {
    describe('내용 읽기 (Cache-Aside, T13)', () => {
      it('캐시 적중(5분 안) 시 메모리 사본으로 같은 내용 버전의 200 반환', async () => {
        const first = await api().get(COMMON_PATH).expect(200);
        const second = await api().get(COMMON_PATH).expect(200);

        expect(second.body.contentVersion).toBe(first.body.contentVersion);
      });

      describe('캐시 만료', () => {
        it('캐시 만료 시 레시피 내용 파일을 다시 읽고 응답', async () => {
          const res = await api().get(COMMON_PATH);

          expect([200, 503]).toContain(res.status);
        });

        it('S3 읽기 성공 시 새 사본으로 200 반환', async () => {
          const res = await api().get(COMMON_PATH).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_NEW', '2026.12.11-01'));
        });

        it('S3 읽기 실패(지난 사본 있음) 시 지난 사본으로 200 반환', async () => {
          const res = await api().get(COMMON_PATH).expect(200);

          expect(res.body.contentVersion).toBe(fixture('RECIPE_CONTENT_VERSION_STALE', '2026.12.11-01'));
        });

        it('S3 읽기 실패(사본 없음) 시 내용 없음 오류로 이어져 503 반환', async () => {
          const res = await api().get(COMMON_PATH).expect(503);

          expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
        });
      });
    });

    /** 화면은 보관 안내 자리만 "지금은 볼 수 없어요", 통 수 기록은 그대로 [UFR-PREP-155] */
    it('내용 없음 오류 시 503 CONTENT_UNAVAILABLE 반환', async () => {
      const res = await api().get(COMMON_PATH).expect(503);

      expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
    });

    describe('내용 있음', () => {
      /** 로그인 없이 부름 [UFR-PREP-155] */
      it('내용 있음 시 200 OK 공통 보관 안내 {공통 줄들, 내용 버전} 반환', async () => {
        const res = await api().get(COMMON_PATH).expect(200);

        expectFields(res.body, { lines: 'array', contentVersion: 'string' });
        expectCommonLines(res.body.lines);
      });

      /** 사전 조건: 공통 3줄 모두 확인 칸 셋이 다 있는 내용 파일 */
      it('줄마다 출처·발행일·확인 날짜 셋 다 있음 시 그 줄 문구 그대로와 출처를 VERIFIED로 반환', async () => {
        const res = await api().get(COMMON_PATH).expect(200);

        for (const line of res.body.lines as Array<{ guide: { status: string } }>) {
          expect(line.guide.status).toBe('VERIFIED');
        }
      });

      /** 사전 조건: 확인 칸이 빠진 줄이 하나 있는 내용 파일. 그 줄은 문구 없이 "확인 안 됨" */
      it('빠진 칸이 있는 줄 시 그 줄은 문구를 빼고 UNVERIFIED 표시값 반환(자리 수 3 유지)', async () => {
        const res = await api().get(COMMON_PATH).expect(200);

        expectCommonLines(res.body.lines);
        const unverified = (res.body.lines as Array<{ guide: { status: string; text: unknown } }>).filter(
          (l) => l.guide.status === 'UNVERIFIED',
        );
        expect(unverified.length).toBeGreaterThan(0);
        for (const l of unverified) {
          expect(l.guide.text).toBeNull();
        }
      });
    });
  });

  describe('[조건부] 2. 담은 통 메뉴의 보관 방법 다시 보기 (R05, 조건부)', () => {
    /** refs 검사: "번호:버전" 꼴, 1 ~ 28개(판 통 수 범위), 같은 값은 한 번만 */
    it('refs 형식 오류·개수 밖 시 400 VALIDATION_ERROR 반환', async () => {
      const tooMany = Array.from({ length: 29 }, (_, i) => `recipe-${i}:1`).join(',');
      const badShape = await api().get(REFS_PATH).query({ refs: 'jeyuk-bokkeum' }).expect(400);
      const overCount = await api().get(REFS_PATH).query({ refs: tooMany }).expect(400);

      expectErrorShape(badShape.body, 'VALIDATION_ERROR');
      expectErrorShape(overCount.body, 'VALIDATION_ERROR');
    });

    describe('검사 통과', () => {
      /** 캐시 만료·S3 실패 처리는 1장과 같음 [UFR-RCP-050] */
      it('검사 통과 시 보관 방법 다시 보기로 넘어가 같은 "번호:버전"은 한 번만 처리', async () => {
        const ref = `${RECIPE_ID}:${CURRENT_VERSION}`;
        const res = await api().get(REFS_PATH).query({ refs: `${ref},${ref}` }).expect(200);

        expectFields(res.body, { common: 'array', items: 'array', contentVersion: 'string' });
        expect(res.body.items).toHaveLength(1);
      });

      /** 화면은 "지금은 볼 수 없어요" + 통 이름은 판에 남긴 문구, 체크는 그대로 [UFR-RCP-050] */
      it('내용 없음 오류 시 503 CONTENT_UNAVAILABLE 반환', async () => {
        const res = await api().get(REFS_PATH).query({ refs: `${RECIPE_ID}:${CURRENT_VERSION}` }).expect(503);

        expectErrorShape(res.body, 'CONTENT_UNAVAILABLE');
      });

      describe('내용 있음', () => {
        /** 받은 번호·버전마다 찾기(loop) 뒤 공통 3줄 붙이기 (1장과 같은 규칙, 내 메뉴 통 안내용) */
        it('내용 있음 시 200 OK {공통 3줄, 메뉴마다 보관 문구, 내용 버전} 반환', async () => {
          const res = await api()
            .get(REFS_PATH)
            .query({ refs: `${RECIPE_ID}:${CURRENT_VERSION},${fixture('RECIPE_ID_UNVERIFIED', 'gyeran-jangjorim')}:1` })
            .expect(200);

          expectFields(res.body, { common: 'array', items: 'array', contentVersion: 'string' });
          expectCommonLines(res.body.common);
          expect(res.body.items).toHaveLength(2);
          for (const item of res.body.items as Array<{ fridge: unknown; freezer: unknown }>) {
            expectFields(item, ITEM_FIELDS);
            expectVerifiedTextRule(item.fridge);
            expectVerifiedTextRule(item.freezer);
          }
        });

        describe('받은 레시피 번호·버전마다 (loop)', () => {
          /** 내용 파일에서 빠진 레시피: 오류가 아니라 found=false, 보관 문구 "확인 안 됨" [UFR-RCP-050] */
          it('없는 번호 시 그 메뉴만 found=false와 "보관 방법 확인 안 됨"(UNVERIFIED) 반환', async () => {
            const missingId = fixture('RECIPE_ID_MISSING', 'old-recipe');
            const res = await api().get(REFS_PATH).query({ refs: `${missingId}:1` }).expect(200);

            const item = res.body.items[0];
            expectFields(item, ITEM_FIELDS);
            expect(item.found).toBe(false);
            expect(item.fridge.status).toBe('UNVERIFIED');
            expect(item.freezer.status).toBe('UNVERIFIED');
          });

          it('있음 + 요청 버전 = 현재 버전 시 냉장·냉동 문구 그대로(또는 UNVERIFIED)와 contentChanged=false 반환', async () => {
            const res = await api().get(REFS_PATH).query({ refs: `${RECIPE_ID}:${CURRENT_VERSION}` }).expect(200);

            const item = res.body.items[0];
            expectFields(item, ITEM_FIELDS);
            expect(item.found).toBe(true);
            expect(item.contentChanged).toBe(false);
            expect(item.currentVersion).toBe(CURRENT_VERSION);
          });

          /** 판 시작 뒤 내용이 고쳐짐: 현재 버전 문구 + {요청 버전, 현재 버전, "내용이 바뀜"} (8장 4번) */
          it('있음 + 요청 버전 != 현재 버전 시 현재 버전 문구와 contentChanged=true·두 버전 반환', async () => {
            const res = await api().get(REFS_PATH).query({ refs: `${RECIPE_ID}:${OLD_VERSION}` }).expect(200);

            const item = res.body.items[0];
            expectFields(item, ITEM_FIELDS);
            expect(item.found).toBe(true);
            expect(item.contentChanged).toBe(true);
            expect(item.requestedVersion).toBe(OLD_VERSION);
            expect(item.currentVersion).toBe(CURRENT_VERSION);
          });
        });
      });
    });
  });
});
