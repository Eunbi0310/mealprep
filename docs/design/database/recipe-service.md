# recipe-service 데이터 설계서 (내용 파일)

> 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 4 데이터 설계  
> 독자: 백엔드 개발자(데브-백), 레시피·보관 내용을 넣는 사용자 팀(내용 담당 인사이트)  
> 관련: [recipe-service-erd.puml](./recipe-service-erd.puml), [recipe-service-schema.md](./recipe-service-schema.md),  
> [cache-db-design.md](./cache-db-design.md), 클래스 `docs/design/class/recipe-service.puml` domain.content 패키지

---

## 데이터설계 요약

| 항목 | 내용 |
|------|------|
| 저장소 | **DB 없음.** S3 JSON 내용 파일 한 개(`recipes/content.json`) + 서비스 안 메모리 사본 |
| 까닭 | 읽기 전용·사람이 하루 몇 번 고침·레시피 20개쯤(가정). 사용자별 기록·쓰기 0건이라 DB가 지킬 것이 없음 |
| 쓰는 쪽 | 내용 저장소 + CI(게시 전 검사) → S3 (T14). recipe-service는 쓰기 0건 |
| 읽는 쪽 | recipe-service만. Cache-Aside 메모리 5분, 만료 때 한 요청만 다시 읽음, 실패 때 지난 사본 (T13) |
| 파일 형식 | JSON, 키 snake_case, `schema_version` 1. 칸 이름 = Pydantic 모델 칸 이름 (별칭 없음) |
| 최상위 칸 | `version`, `recipes`, `common_storage_lines`, `sauce_guides`, `sauces`, `safety_first_line`, `general_flavor` |
| 핵심 규칙 | 보관 문구는 출처 이름·자료 발행일·확인한 날짜가 모두 있을 때만 보임. 하나라도 빠지면 "확인 안 됨" |
| 검사 | 두 겹: CI가 JSON Schema + 스키마 밖 규칙으로 막고, 서비스가 형식 오류면 지난 사본으로 버팀 |
| 목록 `storageVerified` | 나눠 담기·냉장·냉동 세 칸 모두 확인일 때만 참 (7장 결정) |
| 서비스 간 데이터 | prep-service 데이터 참조 0개. 레시피 번호·버전·이름은 화면이 넘겨 판에 복사 (공표된 언어) |
| AI 저장소 | 벡터 DB·프롬프트 저장소·AI 응답 캐시 없음 (첫 버전 AI 0개). `authored_by` 칸 하나만 미리 둠 |

---

## 1. DB를 두지 않는 까닭 (트레이드오프)

| 안 | 좋은 점 | 대가 | 판단 |
|----|---------|------|------|
| A. S3 JSON 파일 한 개 + 메모리 사본 | 관리 화면 없이 내용 담당이 파일로 고침, CI로 빈칸을 막음, S3 버전으로 되돌림, 상시 비용 거의 0 | 고친 내용이 최대 5분 늦음, 인스턴스마다 사본 따로 | **채택** |
| B. PostgreSQL 표 (prep-service와 같은 DB) | 익숙한 SQL, 즉시 반영 | 데이터 독립성 깨짐(공유 DB), 내용 고치기에 관리 화면·이관 필요, 출처 빈칸 막기를 다시 만들어야 함 | 기각 |
| C. recipe-service 전용 DB (DynamoDB 등) | 서비스별 독립 | 읽기 전용 20개쯤에 저장소·권한·백업 하나 더. 내용 고치기 길이 길어짐 | 기각 (YAGNI) |

- 근거: pattern-definition.md External Configuration Store + Cache-Aside, logical-architecture.md T13·T14·F9  
- 다시 볼 신호: 레시피 수백 개(파일 1MB 넘음, 가정) 또는 사용자별 레시피 저장이 요구될 때 → C 다시 평가

---

## 2. 저장 위치와 S3 키 규칙

| S3 키 | 내용 | 쓰는 쪽 | 읽는 쪽 |
|-------|------|---------|---------|
| `recipes/content.json` | 지금 판 한 벌. 서비스가 읽는 유일한 키 (`RecipeSettings.content_key`) | CI | recipe-service |
| `recipes/releases/{version.value}.json` | 게시한 판의 사본. 덮어쓰기 금지 (같은 이름이 있으면 CI 실패) | CI | 운영자(되돌림·추적). 서비스는 읽지 않음 |

- 버킷 버전 관리 켬: `content.json`을 덮어써도 지난 객체 버전이 남음 (2겹 되돌림 근거)  
- 권한(최소 권한): recipe-service 실행 역할은 `recipes/content.json` 읽기(GetObject)만.  
  CI 역할만 두 키 쓰기. 버킷 공개 접근 막음  
- 버킷 이름·암호화·지난 객체 버전 보관 기간은 물리 설계에서 정함  
- 크기(가정): 레시피 20개 × 문구 칸 5 ~ 6개 → 수십 KB. 메모리 사본·2초 시간 초과(가정) 안에서 부담 없음  
- 금지어 목록·CI 스크립트는 내용 저장소 안에 두고 S3에 올리지 않음 (서비스가 읽지 않음)

---

## 3. 내용 파일 구조 표

- 필수: **CI** = 게시 전 검사에서 키가 있어야 함, **서비스** = 없으면 형식 오류(지난 사본 사용)  
- `null 허용` 칸은 키는 적되 값이 없으면 `null` (빠뜨림과 "아직 없음"을 가르기 위함)  
- 칸 이름은 모두 snake_case. 서비스는 모르는 칸을 읽지 않고 넘김(`extra="ignore"`)

### 3-1. 맨 위 (`ContentFile`)

| 칸 | 형 | CI | 서비스 | 규칙 |
|----|----|:--:|:------:|------|
| `version` | ContentVersion | 필수 | 필수 | 3-2 |
| `recipes` | Recipe[] | 필수 | 필수 | `recipe_id` 겹침 금지. 빈 배열 허용 (목록 0개) |
| `common_storage_lines` | CommonStorageLine[] | 필수 | 필수 | 0 ~ 3줄, `line_no` 1 ~ 3 겹침 금지. 없는 줄 자리는 서비스가 "확인 안 됨"으로 채움 |
| `sauce_guides` | SauceMethodGuide[] | 필수 | 필수 | 0 ~ 2개, `method` a·b 겹침 금지 |
| `sauces` | Sauce[] | 필수 | 필수 | `sauce_id` 겹침 금지 |
| `safety_first_line` | GuideText, null 허용 | 필수 | 선택 | 맛 바꾸기 안내 첫 줄 공식 문구. 확인 안 됨이면 맛 바꾸기 안내 전체를 내놓지 않음 (출시 조건) |
| `general_flavor` | FlavorGuideEntry, null 허용 | 필수 | 선택 | 메뉴와 상관없는 맛 바꾸기 안내 (내 메뉴·번호 없는 통) |

### 3-2. 내용 파일 버전 (`ContentVersion`)

| 칸 | 형 | 필수 | 규칙 |
|----|----|:----:|------|
| `value` | string | 필수 | `YYYY.MM.DD-NN` (예: `2026.12.11-01`). 같은 날 두 번째 게시는 `-02`. 응답 `contentVersion` |
| `schema_version` | integer | 필수 | 지금 `1`. 서비스가 모르는 번호면 형식 오류 |
| `published_at` | string (UTC 시각) | 필수 | `2026-12-11T01:00:00Z` 꼴. CI가 게시 때 적음 |

### 3-3. 레시피 (`Recipe`, `RecipeStorage`)

| 칸 | 형 | CI | 서비스 | 규칙 |
|----|----|:--:|:------:|------|
| `recipe_id` | string | 필수 | 필수 | `^[a-z0-9][a-z0-9-]{0,39}$` (prep-service·API와 같음, **확정**). 한 번 쓴 번호는 다른 메뉴에 다시 쓰지 않음 |
| `version` | integer | 필수 | 필수 | 1 ~ 999999. 고칠 때마다 +1 (8-3) |
| `name` | string | 필수 | 필수 | 1자 이상. 판에 복사되는 이름 |
| `sponsored` | boolean | 필수 | 필수 | 참이면 화면이 "협찬" 표시 |
| `ingredients` | string[] | 필수 | 필수 | 1개 이상, 겹침 금지, 한 값 20자 이하(CI). 재료 단추 값과 글자 그대로 맞춤 |
| `storage` | RecipeStorage | 필수 | 필수 | 아래 세 칸 |
| `storage.portioning` | GuideText, null 허용 | 필수 | 선택 | 나눠 담기 |
| `storage.fridge` | GuideText, null 허용 | 필수 | 선택 | 냉장 |
| `storage.freezer` | GuideText, null 허용 | 필수 | 선택 | 냉동. 얼리면 안 되는 메뉴도 그 취지의 공식 문구를 여기에 (7장) |
| `flavor` | FlavorGuideEntry, null 허용 | 선택 | 선택 | 맛 바꾸기 안내 (v1.1) |

### 3-4. 문구 한 칸 (`GuideText`, `SourceInfo`, `AuthoredBy`)

| 칸 | 형 | CI | 서비스 | 규칙 |
|----|----|:--:|:------:|------|
| `text` | string | 필수 | 선택 | 1자 이상. 서비스는 한 글자도 바꾸지 않고 내보냄 |
| `source` | SourceInfo | 필수 | 선택 | 아래 |
| `source.name` | string | 필수 | 선택 | 출처 이름 |
| `source.url` | string, null 허용 | 선택 | 선택 | `http(s)://` 주소. 있으면 권장 |
| `source.published_on` | date | 필수 | 선택 | 자료 발행일 (자료가 나온 날) `YYYY-MM-DD` |
| `source.checked_on` | date | 필수 | 선택 | 확인한 날짜 (우리가 다시 확인한 날) |
| `authored_by` | AuthoredBy | 필수 | 읽지 않음 | `kind`(person·tool) + `name`(팀 닉네임·도구 이름, 실명 금지) |

- 서비스가 `text`·`source`를 "선택"으로 받는 까닭: 한 칸이 빠져도 파일 전체를 버리지 않고 그 칸만 "확인 안 됨"으로 돌림  
  (클래스 SourceInfo 주석, NFR-RCP-020). CI는 같은 경우를 게시 전에 막음 (NFR-RCP-010 시나리오 2)

### 3-5. 공통 보관 안내·소스·맛 바꾸기

| 객체 | 칸 | 형 | CI | 서비스 | 규칙 |
|------|----|----|:--:|:------:|------|
| CommonStorageLine | `line_no` | integer | 필수 | 필수 | 1 ~ 3, 겹침 금지 |
| | `guide` | GuideText | 필수 | 필수 | 확인된 문구가 없으면 줄 자체를 빼 둠 |
| SauceMethodGuide | `method` | `a` \| `b` | 필수 | 필수 | (가) 따로 담기·(나) 방식 |
| | `how_to` | string[] | 필수 | 필수 | 변주 방법 문장. 출처 칸 없음 (보관 주장이 아님) |
| | `sauce_ids` | string[] | 필수 | 필수 | `sauces`의 번호. 없는 번호는 CI 오류, 서비스는 건너뜀 |
| Sauce | `sauce_id` | string | 필수 | 필수 | 번호 형식 = `recipe_id` 형식 |
| | `name`, `sponsored` | string, boolean | 필수 | 필수 | |
| | `storage` | GuideText, null 허용 | 필수 | 선택 | 소스 보관 문구 |
| FlavorGuideEntry | `same_ingredient_meals` | SameIngredientMeal[] | 필수 | 선택 | 0 ~ 5개 (6개 이상 형식 오류). 레시피 묶음은 3 ~ 5개 채우기가 목표 |
| | `thawing` | GuideText, null 허용 | 필수 | 선택 | 녹이기. 공식 자료 찾기 전까지 `null` (CI 오류), 서비스도 늘 "확인 안 됨" |
| | `reheating` | GuideText, null 허용 | 필수 | 선택 | 다시 데우기 |
| | `sauce_ids` | string[] | 필수 | 선택 | 오늘 소스 후보 번호 |
| SameIngredientMeal | `guide_id` | string | 필수 | 필수 | 묶음 안 겹침 금지 (안내 열람 기록용 번호) |
| | `text` | string | 필수 | 필수 | 같은 재료 다른 한 끼 문장 |
| | `authored_by` | AuthoredBy | 필수 | 읽지 않음 | AI 초안(C5)이 들어와도 같은 검수 길 |

---

## 4. 도메인 모델 ↔ 칸 매핑

| 클래스 (`mealprep.recipe.domain.content`) | 파일 위치 | 비고 |
|------|------|------|
| `ContentFile` | 파일 맨 위 | `_recipe_index`·`_sauce_index`는 읽은 뒤 만드는 색인 (파일 칸 아님) |
| `ContentVersion` | `version` | |
| `Recipe` | `recipes[]` | |
| `RecipeStorage` | `recipes[].storage` | |
| `GuideText` | `storage.*`, `common_storage_lines[].guide`, `sauces[].storage`, `safety_first_line`, `*.thawing`·`reheating` | `authored_by`는 모델 칸 아님 (`extra="ignore"`) |
| `SourceInfo` | `*.source` | |
| `CommonStorageLine` | `common_storage_lines[]` | |
| `SauceMethodGuide` | `sauce_guides[]` | |
| `Sauce` | `sauces[]` | |
| `FlavorGuideEntry` | `recipes[].flavor`, `general_flavor` | |
| `SameIngredientMeal` | `*.same_ingredient_meals[]` | `authored_by`는 모델 칸 아님 |
| (모델 없음) `AuthoredBy` | `*.authored_by` | CI만 읽음. ai-pattern-evaluation 6-3 준비 3 |

- 모델 칸 추가·삭제 0건 → 클래스 설계(recipe-service.puml) 고칠 것 없음  
- 응답 모델(camelCase)과의 변환은 controller dto 몫. 파일 키 ↔ API 키: `recipe_id` ↔ `recipeId`,  
  `published_on` ↔ `publishedOn`, `checked_on` ↔ `checkedOn` 등

---

## 5. 검사 규칙

### 5-1. 서비스 형식 오류 판정 (읽기 실패 → 지난 사본, 사본 없으면 503 `CONTENT_UNAVAILABLE`)

| 번호 | 형식 오류 | 확인 위치 |
|:----:|-----------|-----------|
| F1 | UTF-8 JSON이 아님, 맨 위가 객체가 아님 | `_parse` |
| F2 | 3-1 ~ 3-5 "서비스 필수" 칸이 없거나 형이 다름 | Pydantic 모델 |
| F3 | `schema_version` ≠ 1 | Pydantic 모델 |
| F4 | `recipe_id`·`sauce_id` 형식 어긋남, 레시피 `version` < 1 | Pydantic 모델 |
| F5 | `recipe_id` 겹침, `sauce_id` 겹침 | `_build_index` |
| F6 | `line_no`가 1 ~ 3 밖이거나 겹침 | `_build_index` |
| F7 | `method`가 a·b 밖, `same_ingredient_meals` 6개 이상 | Pydantic 모델 |

- 판정 뒤: 구조화 로그 "내용 파일 읽기 실패"(내용 버전·오류 칸 경로만, 문구 내용은 남기지 않음), 다음 만료 때 다시 시도  
- 형식 오류가 **아닌** 것: 문구 칸 안 `text`·`source`·출처 세 칸 빠짐(그 칸만 "확인 안 됨"),  
  없는 소스 번호(건너뜀), 모르는 칸(무시), 같은 `method` 두 개(첫 번째 사용, CI가 막음)

### 5-2. CI 게시 전 검사 (어긋나면 올리지 않고 빠진 칸 경로를 알려 줌)

| 번호 | 규칙 | 방법 |
|:----:|------|------|
| C1 | recipe-service-schema.md JSON Schema 통과 (출처 세 칸·넣은 사람·키 이름 오타 포함) | JSON Schema |
| C2 | 5-1 F5·F6 번호 겹침, `method` 겹침, 묶음 안 `guide_id` 겹침 0건 | 스크립트 |
| C3 | `sauce_ids`가 모두 `sauces`에 있음 | 스크립트 |
| C4 | `published_on` ≤ `checked_on` ≤ 게시일 | 스크립트 |
| C5 | 금지어 0건 (예: "괜찮아요", "안전해요", "먹어도 돼요", "n일까지". 목록은 인사이트가 늘려 감, NFR-RCP-030) | 스크립트 |
| C6 | `thawing`은 공식 자료 찾기 전까지 `null` (PRD 8.8 [30]) | 스크립트 |
| C7 | 재료 1 ~ 3개를 골랐을 때 협찬 레시피만 남는 조합 0개 | 스크립트 |
| C8 | 레시피 버전 규칙 (8-3) | 스크립트 (지난 releases와 비교) |
| C9 | `releases/{value}.json` 같은 이름 없음, `value` 날짜 = 게시일(KST) | 스크립트 |

---

## 6. 보관 문구 출처 규칙

| 번호 | 규칙 |
|:----:|------|
| S1 | 보관 문구(나눠 담기·냉장·냉동·소스 보관·공통 3줄·안전 첫 줄·다시 데우기)는 **공식 자료에서 확인한 것만** 넣음 |
| S2 | 문구 한 칸마다 출처 이름·자료 발행일·확인한 날짜 셋을 적음. 셋 중 하나라도 모르면 칸을 `null`로 둠 → "확인 안 됨" |
| S3 | 자료에 없는 숫자(며칠·몇 도)나 판정하는 말을 보태지 않음. 서비스·AI가 문구를 만들거나 다듬는 일 0건 |
| S4 | 자료 발행일과 확인한 날짜는 따로 적음. 오래된 자료가 최신처럼 보이지 않게 함 (인사이트9) |
| S5 | `authored_by`에 넣은 사람(팀 닉네임) 또는 도구 이름. 도구(tool) 글은 사람 검수 뒤에만 게시 |
| S6 | 공식 자료로 인정하는 범위·다시 확인 주기는 내용 담당(인사이트)이 정함 (12장 확인 필요) |

- 이 문서와 스키마 예시의 문구·출처는 모두 "(예시)" 자리표시 글임. 실제 문구는 공식 자료 확인 뒤 내용 담당이 넣음

---

## 7. 목록 `storageVerified` 결정

**결정: 나눠 담기·냉장·냉동 세 칸이 모두 VERIFIED일 때만 참** (클래스 `StorageTextRule.is_storage_verified` 그대로)

| 안 | 내용 | 대가 | 판단 |
|----|------|------|------|
| A | 세 칸 모두 확인일 때만 참 | 확인 안 된 칸이 하나라도 있으면 거짓 (보수적) | **채택** |
| B | 냉장·냉동만 봄 (나눠 담기 뺌) | 상세 화면은 나눠 담기도 같은 규칙으로 보여 주는데 목록과 어긋남 | 기각 |
| C | 한 칸이라도 확인이면 참 | 목록은 "확인됨"인데 상세 냉동은 "확인 안 됨" → 오해. 안전 문구 선(PRD 8.8 R1)에 어긋날 수 있음 | 기각 |
| D | `freezable: false` 같은 칸을 새로 둠 | 출처 없는 판단 칸이 생겨 출처 규칙을 우회. 모델·API 칸 추가 | 기각 |

- "얼리면 안 되는 메뉴는 늘 거짓" 문제 풀이: "얼리지 않음"도 보관 방법 안내의 하나임.  
  공식 자료에 그 취지가 있으면 `freezer`에 그 문구·출처를 넣어 VERIFIED → 참이 될 수 있음  
- 공식 자료에 그런 내용이 없으면 `freezer`는 `null` → 거짓. 확인 못 한 것을 확인된 것처럼 보이지 않게 하는 쪽을 택함  
- 근거: UFR-RCP-030·NFR-RCP-030 "출처가 빠진 보관 문구 0건", 시퀀스 R01 "보관 확인 여부 = 출처·발행일·확인 날짜가 모두 있음"  
- @도그냥 확인 필요: 목록에서 거짓일 때 표시 문구 (예: 표시 없음 또는 "보관 방법 일부 확인 중"). 데이터 설계는 참·거짓만 정함

---

## 8. 버전·게시 절차

### 8-1. 게시 (F9, NFR-RCP-010)

1. 내용 담당이 내용 저장소에서 파일을 고침 (개발자 손을 거치지 않음)  
2. CI가 5-2 C1 ~ C9 검사. 하나라도 어긋나면 올리지 않고 칸 경로를 알려 줌  
3. CI가 `version.value`(오늘 날짜 + 순번)·`published_at`을 적음  
4. `recipes/releases/{value}.json`을 먼저 올림 (덮어쓰기 금지)  
5. `recipes/content.json`을 덮어씀 (S3 객체 버전 하나 늘어남)  
6. 5분(TTL) 안에 모든 인스턴스가 새 판을 읽음. `GET /api/recipes` 응답 `contentVersion`으로 확인

### 8-2. 되돌림

| 길 | 방법 | 좋은 점 | 대가 | 쓰는 때 |
|----|------|---------|------|---------|
| 긴급 되돌림 | `releases/{이전 value}.json`을 `content.json`으로 복사 → recipe-service 다시 띄우기(무중단 교체) | 이미 검사 통과한 파일, 몇 분 안 | 레시피 `version`이 잠시 내려감 (판에 복사된 버전과 다르면 "내용이 바뀌었어요") | 잘못된 보관 문구가 나갔을 때 |
| 앞으로 고침 | 옛 문구로 다시 고쳐 새 판으로 게시 (레시피 `version` +1) | 버전이 늘 올라감 | CI 한 번 더 | 급하지 않은 수정 |

- 다시 띄우지 않으면 메모리 사본 때문에 최대 5분 옛 문구가 보임 (logical-architecture.md 캐싱 전략)  
- 되돌린 뒤 `contentVersion`이 되돌린 값인지 여러 번 불러 확인 (인스턴스마다 사본이 따로이므로)

### 8-3. 레시피 버전 규칙 (CI C8)

- 새 레시피: `version` 1  
- 레시피 객체의 칸이 하나라도 바뀜(`authored_by`만 바뀐 것은 제외): 그 번호로 **지금까지 게시된 가장 큰 버전 + 1**  
  (긴급 되돌림 뒤 같은 버전 번호가 다른 문구로 다시 쓰이는 것을 막음. `releases/` 전체와 비교)  
- 안 바뀜: 그대로. 레시피를 뺌: 경고만 (판에 복사된 번호는 `found=false`, 보관 "확인 안 됨")  
- 이름이 크게 바뀌면 경고: 번호는 같은 메뉴에만 씀

---

## 9. 캐시 (서비스 안 메모리)

| 항목 | 내용 |
|------|------|
| 대상 | 내용 파일 한 벌 (`ContentFile`, 메모리 사본 하나) |
| 이름 (로그·지표용) | `recipe:content:current` (Redis 키 규칙과 같은 꼴, cache-db-design.md 4장) |
| TTL | 300초 (`RecipeSettings.content_cache_seconds`, 가정) |
| 채우기 | 시작 때 `warm_up()`, 만료 뒤 첫 요청 한 개만 S3를 읽음 (나머지는 지난 사본) |
| 무효화 | TTL 만료 또는 recipe-service 다시 띄우기. 따로 비우는 API는 없음 |
| 실패 | 지난 사본으로 200. 사본이 없으면 503 `CONTENT_UNAVAILABLE` + `/health` DOWN |

- 자세한 표와 확장 단계 Redis 할당은 [cache-db-design.md](./cache-db-design.md)

---

## 10. AI 관련 데이터 저장소

| 저장소 | 첫 버전 | 까닭 |
|--------|---------|------|
| 벡터 DB | 없음 | RAG 없음. 레시피 거르기는 재료 글자 맞춤 (AI 0개) |
| 프롬프트 저장소 | 없음 | AI 호출 0건 |
| AI 응답 캐시 | 없음 | 위와 같음. 확장 때 Redis DB 3 예비 (cache-db-design.md) |
| `authored_by` 칸 | **있음** | AI 초안(C5)이 들어와도 사람 검수 길을 같이 타게 하는 준비 (추가 비용 칸 1개) |

---

## 11. 품질 기준 점검

| 기준 | 결과 |
|------|------|
| 클래스 설계 Entity와 일치 | 충족. 4장 매핑, 모델 칸 추가·삭제 0건 |
| 서비스별 독립 저장소 | 충족. recipe-service 전용 S3 키, prep-service DB와 공유 0 |
| PlantUML 문법 검사 | `recipe-service-erd.puml` check-puml.sh PASS (2026-12-11) |
| 서비스 간 FK 없음 | 충족. 파일 안 번호 참조(`sauce_ids`)만 |
| 유저스토리에 없는 표 추가 없음 | 충족. 표 0개, 칸은 클래스 모델 + `authored_by`(6-3 준비)뿐 |
| AI 저장소 설계 | 해당 없음 명시 (10장) |
| 스키마 예시 검사 | recipe-service-schema.md 4장: 예시 오류 0건, 음성 시험 15 / 15 거름 |

---

## 12. 가정과 확인 필요

| 번호 | 내용 | 누가 | 언제 |
|:----:|------|------|------|
| 1 | TTL 5분·S3 시간 초과 2초·파일 수십 KB는 가정 | 아키 | 물리 설계 |
| 2 | 버킷 이름·암호화·지난 객체 버전 보관 기간 | 아키·파이프 | 물리 설계 |
| 3 | 공식 자료로 인정하는 범위, 다시 확인 주기 | 인사이트 | 첫 내용 게시 전 |
| 4 | 금지어 목록 첫 판 | 인사이트 | 첫 내용 게시 전 |
| 5 | `storageVerified` 거짓일 때 목록 표시 문구 | 도그냥 | 화면 설계 반영 |
| 6 | 내용 저장소 위치(같은 Git 저장소 폴더 또는 따로)와 CI 도구 | 파이프 | 배포 설계 |
| 7 | 클래스 `Recipe` 주석의 번호 형식 "(가정)" → 이 문서에서 확정. 클래스 주석 문구 정리는 다음 개정 때 | 아키 | 다음 클래스 개정 |
