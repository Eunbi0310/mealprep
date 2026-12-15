# 백엔드 구현 결과

## R1. recipe-service 공통 보관 안내 (R04)

> 작성: 데브-백(recipe 담당) / 2026-12-12 / develop Phase 2 Step 1 R1 묶음 (dev-plan 6장, D-17: B1과 동시)  
> 독자: 가디언(Phase 3 시험), 데브-프론트(08 만든 통 기록·14 보관 안내 다시 보기)

### R1-1. 범위와 결과

| 항목 | 결과 |
|------|------|
| API | R04 `GET /api/recipes/storage-guides/common` (`getCommonStorageGuide`) 1개. R01·R02·R03·R05·R06은 안 만듦 (D-03) |
| 구조 | Layered: `RecipeRouter` → `StorageGuideService` → `StorageTextRule` → `ContentRepository`(메모리 캐시) |
| 내용 파일 | 로컬 `recipe-service/content/content.local.json` (공통 3줄 모두 출처 세 칸 있음, 레시피·소스 0개) |
| 공급처 | 로컬 파일 `LocalFileContentRepository`(D-10), 운영 S3 `S3ContentRepository`(boto3, 실제 코드) |
| 캐시 | cachetools `TTLCache`, TTL `CONTENT_CACHE_SECONDS`(300), 만료 때 한 요청만 다시 읽음, 실패 때 지난 사본 |
| 준비 상태 | `ContentHealthCheck` → `/health/ready`가 사본 없을 때 503 `{"content": "DOWN"}` |
| 시험 | `python -m uv run pytest recipe-service` 90개 통과, 전체 `pytest` 227개 통과 (2026-12-12) |
| 실제 기동 | 진입점 흉내 8080 경유 200, 직접 8000 200, 응답이 yaml 스키마 검사 오류 0건 |
| 실제 S3 | 자격 증명이 없어 실제 S3 호출은 안 함. botocore `Stubber`로만 시험 |

### R1-2. 만든 파일

| 파일 | 내용 |
|------|------|
| `recipe-service/src/mealprep/recipe/main.py` | 조립(`create_app`), 시작 때 `warm_up()`, 오류 이름표 |
| `.../recipe/settings.py` | `CONTENT_BACKEND=s3`이면 `AWS_REGION`도 필수로 더함 |
| `.../recipe/controller/router.py` | `RecipeRouter` (R04 경로 하나, 공개 GET) |
| `.../recipe/controller/dto.py` | R04 응답 DTO 4개 (`CommonStorageGuideResponse` 등) |
| `.../recipe/service/storage_guide_service.py` | 약속 + `StorageGuideServiceImpl` (늘 3자리) |
| `.../recipe/service/results.py` | `CommonLineDisplay`·`CommonStorageGuideResult` |
| `.../recipe/domain/content.py` | 내용 파일 모델 12개 (`ContentFile.parse`, 형식 오류 F1 ~ F7 판정) |
| `.../recipe/domain/rule.py` | `StorageTextRule.to_verified_text` (문구 + 출처 이름·발행일·확인일 셋 다 있을 때만 VERIFIED) |
| `.../recipe/domain/model/enums.py`·`values.py` | `VerificationStatus`·`SauceMethod`, `VerifiedText` |
| `.../recipe/domain/errors.py` | `ContentUnavailableError`(503 `CONTENT_UNAVAILABLE`)·`ContentFormatError` |
| `.../recipe/repository/content_repository.py` | `ContentRepository`(Cache-Aside)·`ContentCache`·`ContentSnapshot` |
| `.../recipe/repository/local_content_repository.py` | `LocalFileContentRepository` (상대 경로는 작업공간 뿌리 기준) |
| `.../recipe/repository/s3_content_repository.py` | `S3ContentRepository`, `build_s3_client` (시간 제한·다시 보내기 없음) |
| `.../recipe/repository/health.py` | `ContentHealthCheck` |
| `recipe-service/content/content.local.json` | 로컬 내용 파일 (아래 R1-3) |
| `recipe-service/content/content.schema-1.json` | recipe-service-schema.md 2장 JSON Schema 사본 (시험이 설계서와 같은지 매번 비교) |
| `recipe-service/tests/` | 시험 8개 파일 (R1-4) |
| 뿌리 `pyproject.toml`·`uv.lock` | dev 묶음에 `jsonschema[format-nongpl]==4.26.0` 더함 (내용 파일 스키마 검사 시험용) |

### R1-3. 내용 파일과 문구 출처

- 위치: `.env`의 `CONTENT_FILE_PATH=recipe-service/content/content.local.json` 그대로 (새 환경 변수 0개)  
- 형식: schema_version 1. CI 기준 JSON Schema 검사 통과(시험 `test_로컬_내용_파일은_CI_스키마를_통과`),  
  금지어("괜찮아요"·"안전해요"·"먹어도 돼요"·"n일까지") 0건  
- v1.0에 필요한 것만 넣음: 공통 보관 안내 3줄. `recipes`·`sauces`·`sauce_guides`는 빈 목록,  
  `safety_first_line`·`general_flavor`는 `null` (출처 확인 안 된 문구를 만들지 않음)  
- 출처: 기획 문서 시장조사.md [30] (식품의약품안전청 보도자료, 2010-08-25). 데브-백이 2026-12-12에 원문 페이지를  
  `curl`로 받아(.temp/korea-kr-155675770.html) 세 문구가 원문에 글자 그대로 있는지 확인함 → `checked_on` 2026-12-12  
- 문구는 원문에서 글자를 고치지 않고 가져옴 (서비스도 한 글자도 바꾸지 않음)

| 줄 | 문구 (원문 그대로) | 원문 위치 |
|:--:|------|------|
| 1 | 조리한 음식 상온에서 2시간 이상 방치하지 마세요 | 보도자료 부제목 |
| 2 | 조리한 음식은 식힌 후 즉시 냉장고에 보관 | 본문 "우선 조리한 음식은 식힌 후 즉시 냉장고에 보관해야 하며," 의 앞부분 |
| 3 | 국이나 찌개 등의 남은 음식을 다시 섭취할 경우에는 70℃에서 3분 이상 재가열한 후 섭취하세요. | 보도자료 첫 문단 |

- 사람 검수 표시: 스키마에 검수 상태 칸이 없어(`additionalProperties: false`) `authored_by`를  
  `{"kind": "tool", "name": "데브-백 (Claude Code 에이전트)"}`로 둠. 데이터 설계 6장 S5대로 인사이트 검수 뒤에만 S3에 올림

### R1-4. 시험

| 파일 | 수 | 보는 것 |
|------|:--:|------|
| `tests/unit/test_content_file.py` | 24 | 스키마 사본 = 설계서, 로컬 파일 스키마 통과·금지어 0, 형식 오류 F1 ~ F7, 문구 칸 빈 것은 파일을 버리지 않음 |
| `tests/unit/test_storage_text_rule.py` | 11 | 셋 다 있을 때만 VERIFIED(문구 앞뒤 빈칸까지 그대로), 9가지 빠짐은 UNVERIFIED |
| `tests/unit/test_storage_guide_service.py` | 5 | 늘 3자리, 줄 번호 차례, 빠진 줄만 UNVERIFIED, 내용 없음 오류 |
| `tests/unit/test_content_repository.py` | 13 | 캐시 적중·만료·실패 때 지난 사본·실패 뒤 한 TTL 쉬기·동시 요청 한 번만 읽기·로그에 문구 없음 |
| `tests/unit/test_content_sources.py` | 13 | 로컬 파일 3갈래·상대 경로, S3 Stubber 4갈래, 클라이언트 설정, 준비 상태 |
| `tests/unit/test_settings.py` | 6 | s3면 AWS_REGION 필수 (1개 더함) |
| `tests/api/test_storage_guide_api.py` | 15 | 아래 행위 계약 9개 + 로그인 없이·로컬 파일 조립·ready 200/503·없는 경로·405 |
| `tests/api/test_health.py` | 3 | Phase 1 시험 그대로 통과 |

행위 계약 `recipe-service-보관안내조회.spec.ts` 1장(R04) it() 9개 대응 (2장 R05 7개는 조건부라 안 만듦):

| it() | 시험 (`tests/api/test_storage_guide_api.py`) |
|------|------|
| 캐시 적중(5분 안) 같은 내용 버전 200 | `test_캐시_적중이면_같은_내용_버전_200` |
| 캐시 만료 시 다시 읽고 응답 | `test_캐시_만료면_다시_읽고_응답` |
| S3 읽기 성공 시 새 사본 200 | `test_S3_읽기_성공이면_새_사본으로_200` (Stubber) |
| S3 읽기 실패(지난 사본 있음) 200 | `test_S3_읽기_실패_지난_사본_있으면_지난_사본으로_200` (Stubber) |
| S3 읽기 실패(사본 없음) 503 | `test_S3_읽기_실패_사본_없으면_503` (Stubber) |
| 내용 없음 오류 503 CONTENT_UNAVAILABLE | `test_내용_없음이면_503_CONTENT_UNAVAILABLE` |
| 내용 있음 200 {lines, contentVersion} | `test_내용_있으면_200_응답_모양이_명세와_같음` |
| 셋 다 있음 → VERIFIED | `test_줄마다_셋_다_있으면_문구_그대로_VERIFIED` |
| 빠진 칸 있는 줄 → UNVERIFIED, 자리 3 | `test_빠진_칸이_있는_줄은_UNVERIFIED_자리_수_3` |

### R1-5. 실제 실행 확인 (2026-12-12)

| 확인 | 명령·방법 | 결과 |
|------|------|------|
| 기동 | `python tools/run-local.py start recipe-service` | `/health` 200 |
| 진입점 경유 | `curl 127.0.0.1:8080/api/recipes/storage-guides/common` (토큰 머리글 붙여도) | 200, 3줄 VERIFIED |
| 직접 | `curl 127.0.0.1:8000/api/recipes/storage-guides/common` | 200, 8080 응답과 바이트까지 같음 |
| 명세 모양 | yaml → JSON(js-yaml), `CommonStorageGuideResponse`로 jsonschema 검사 | 오류 0, 명세 밖 칸 0 |
| 준비 상태 | `curl http://127.0.0.1:8000/health/ready` | 200 `{"status":"UP","checks":{"content":"UP"}}` |
| 내용 파일 없음 | `CONTENT_FILE_PATH`를 없는 파일로 다시 기동 | ready 503 DOWN, 8080 경유 R04 503 `CONTENT_UNAVAILABLE` |
| 로그 | `.temp/run/recipe-service.log` | "내용 파일 읽기 실패, 사본 없음: local-file:missing.json (읽기 오류 FileNotFoundError)", 문구 없음 |
| 중지 | `python tools/run-local.py stop recipe-service` | 끔, 포트 8000 비어 있음 |

- 하지 않은 것: 실제 AWS S3 읽기 (자격 증명·버킷 없음), 화면 연동 (데브-프론트 몫)

### R1-6. 설계와 다른 점

| 번호 | 내용 | 까닭 |
|:--:|------|------|
| 1 | `ContentCache`·`ContentSnapshot`을 `content_repository.py`에 둠 (설계는 S3 파일) | 로컬도 같은 캐시, import 순환 피함 |
| 2 | `StorageGuideService`를 약속(ABC) + `StorageGuideServiceImpl`로 나눔 | 작업 가이드 Layered 규칙 (서비스 약속 + 구현) |
| 3 | v1.0에 안 쓰는 클래스 안 만듦: `FlavorScope`·`FrozenDisplay`·`RecipeRef`·DTO 12·결과 8·서비스 3 등 | D-03 |
| 4 | 더함: `ContentFormatError`·`ContentReadError`·`build_content_repository`·`build_s3_client` | 오류 구분, 조립 |
| 5 | 오류 이름표: 없는 경로 404 → `RECIPE_NOT_FOUND`, 405 등 → `VALIDATION_ERROR` | 명세 enum 밖 이름 안 씀 (D-13) |
| 6 | S3 다시 보내기 없음 (`total_max_attempts` 1, 가정) | 시간 제한 2초 × 다시 보내기로 요청이 길어지지 않게. 실패면 지난 사본 |
| 7 | 출처 날짜 형식이 틀린 값(예: `2025-13-01`)은 파일 전체 형식 오류로 봄 (빠진 칸만 그 칸 "확인 안 됨") | 데이터 설계 5-1에 없는 경우. CI가 먼저 막음 |
| 8 | `/health/ready`는 다시 읽기가 실패해도 지난 사본이 있으면 UP | 데이터 설계 9장 "사본 없으면 503 + DOWN". 그 사본으로 200을 돌려주므로 |

### R1-7. 확인 필요

| 번호 | 내용 | 누가 |
|:--:|------|------|
| 1 | 공통 3줄 사람 검수: 원문 일치는 에이전트가 확인했으나 `authored_by`가 tool이라 S3 게시 전 인사이트 검수 필요 (S5·S6) | 인사이트 |
| 2 | 2줄은 원문 문장 앞부분만 자름, 3줄은 "국이나 찌개 등의" 범위가 붙음, 자료가 2010년 것 (S4) → 그대로 쓸지 | 인사이트 |
| 3 | 실제 문구가 uiux.md 예시("상온에 2시간 넘게 두지 않기" 등)보다 김 (3줄 49자) → 08·14 화면 줄바꿈 | 데브-프론트 |
| 4 | prep-service `alembic/env.py`의 `fileConfig`가 같은 pytest 프로세스의 기존 로거를 끔. recipe 로그 시험은 로거를 켜서 피함 | prep 담당 데브-백 |

## B1·B2. prep-service 판 짜기·판 시작·만든 통 기록 (P03 ~ P07, P09, P10)

> 작성: 데브-백(prep 담당) / 2026-12-12 / develop Phase 2 Step 1 B1·B2 묶음 (dev-plan 6장)  
> 독자: 가디언(Phase 3 시험), 데브-프론트(02 ~ 08 판 짜기·만든 통 기록 화면), B3 담당 데브-백

### B-1. 범위와 결과

- API 7개  
  - B1: P03 `getPlanGuide`, P04 `getCalendar`, P05 `getCalendarDay`, P06 `startPlan`  
  - B2: P07 `addMyMenu`, P09 `recordContainers`, P10 `adjustContainerCount`  
- 공통 기반: 의존 조립 `wiring.py`, 동기 UnitOfWork(요청 하나 = 트랜잭션 하나),  
  멱등 키 `INSERT ... ON CONFLICT DO NOTHING RETURNING`(ADR-018), 사용자 머리글·회원 자동 생성(P06만), `RuleConfig`  
- 규칙 값: `config/rule-config.local.json` (설정 이름 `rule-config` = Parameter Store `{PARAMETER_PATH}rule-config`).  
  공급처 캐시 5분 + 모양 검사 실패 때 마지막으로 맞은 값  
- 구조: Clean. controller(Router·DTO) → usecase(UseCase·약속) → domain(판 애그리게이트·안내 규칙) ← gateway(SQLAlchemy).  
  usecase·domain의 FastAPI·SQLAlchemy·boto3 import 0개  
- 시험: `python -m uv run pytest` 전체 425개 통과 (prep-service 215개, 2026-12-12). ruff check·format 통과  
- 실제 기동: `tools/run-local.py start` → `/health/ready` 200 (`database`·`ruleConfig` 모두 UP) →  
  진입점 8080 경유 24번 호출 모두 기대 상태 코드, 응답 24개 모두 yaml 스키마 검사 통과  
- 확인용 줄 지우기: 회원 1·판 1·멱등 키 7줄을 지움. 지운 뒤 개발 DB 회원·판·통·내 메뉴·멱등 키·통 수 이력 모두 0줄  
- 안 만든 것: v1.1 갈래(1통 지름길, 챌린지 묶기, 메뉴 짝 안내, P08 판 레시피, 레시피 메뉴 붙이기).  
  D-04대로 기본값이 아닌 값은 400 `VALIDATION_ERROR`

### B-2. 만든·고친 파일 (`prep-service/src/mealprep/prep/` 아래)

| 파일 | 내용 |
|------|------|
| `settings.py` (고침) | `RuleRange`·`RuleConfig`(camelCase, 모양 검사)·`RuleConfigReader`(마지막으로 맞은 값 유지) 더함 |
| `main.py` (고침) | 라우터 3개 붙임, `RuleConfigHealthCheck`가 모양 검사까지 봄, `create_app(settings, clock)` |
| `wiring.py` | `PrepWiring`: 요청마다 UnitOfWork → 저장소 → UseCase 조립 |
| `shared/unit_of_work.py` | `UnitOfWork` 약속 (`with` = 트랜잭션, 확정 없이 나가면 되돌림) |
| `shared/idempotency.py` | 기록·저장소 약속, `IdempotentExecutor` (다시 온 키 200 + `alreadyApplied`) |
| `shared/db.py` (고침) | `SqlAlchemyUnitOfWork`, `IdempotencyRow`, `SqlAlchemyIdempotencyRepository` |
| `shared/web.py` | `IdempotencyKeyDependency` (`Idempotency-Key` 빠짐·형식 틀림 → 400) |
| `member/domain/member.py`·`errors.py` | `Member.sign_up`(동의 확인), 401·400 오류 2개 |
| `member/usecase/interfaces.py` | `MemberRepository` (`require_by_sub`, `add_if_absent`, `lock`) |
| `member/gateway/rows.py`·`repositories.py` | `MemberRow`, `SqlAlchemyMemberRepository` (`ON CONFLICT`, `FOR UPDATE`) |
| `plan/domain/values.py`·`container.py`·`plan.py` | 열거형·`RangeLimit`·`Progress`, `Container`, `Plan`·`MyMenu` |
| `plan/domain/portion_guide_policy.py` | `PortionGuidePolicy`: 규칙 1·2·3·5 고르기 (규칙 4는 화면) |
| `plan/domain/errors.py` | API 오류 이름 그대로 7개 (`OUT_OF_RANGE` ~ `PLAN_ENDED`) |
| `plan/usecase/*.py` | UseCase 6개(P04·P05는 하나), 약속 `interfaces.py`, `rule_checks.py`, 결과·읽기 모델 |
| `plan/gateway/rows.py` | 표 모델 11개 (판·내 메뉴·통·상태 이력·통 수 이력·판 결과·다음 판 일정·돌아보기 2·나만의 기준·알림 예약) |
| `plan/gateway/plan_repository.py` | 쓰기(판 줄 `FOR UPDATE`)·읽기(안내 바탕, 달력 `DISTINCT ON`) 저장소 |
| `plan/gateway/rule_config.py` | `RuleConfigPlanRulesSource` (설정 값 → `PlanRules`) |
| `plan/controller/*.py` | Router 3개(API `x-controller`와 같음), 요청·응답 DTO `dto.py` |
| `prep-service/alembic/env.py` (고침) | `disable_existing_loggers=False`: 시험 중 마이그레이션이 로거를 끄지 않음 (R1-7 4번) |
| `config/rule-config.local.json` | 아래 B-3 |
| `prep-service/tests/` | 단위 4개·통합 4개 파일 더함, `conftest.py` 2개 고침 (B-5) |

### B-3. 규칙 값 (`config/rule-config.local.json`, 값은 설계서 근거만)

| 이름 | 값 | 근거 |
|------|----|------|
| `ruleVersion` | `2026.12-1` | API `PlanGuideResponse.ruleVersion` 예시 |
| `releaseNo` | `v1.0` | 데이터 설계 `plans.release_no` 설명 예시 (NFR-C11) |
| `mealDays` | 1 ~ 14 | UFR-PREP-060, dev-plan 10-6 |
| `containerCount` | 1 ~ 28 | UFR-PREP-100·150·160, dev-plan 10-6 |
| `guideRuleNo` | 1 ~ 5 | API `StartPlanRequest.guideRuleNo` |
| `myMenuNameLength` | 1 ~ 20 | UFR-PREP-130, API `MyMenuCreateRequest.name` (가정 값) |
| `calendarMaxWeeks` | 26 | API P04 설명 (가정) |
| `nextScheduleDefaultDays` | 7 | dev-plan 10-6 다음 판 기본 7일, NFR-C8 |
| `idempotencyRetentionDays` | 30 | 데이터 설계 결정 2 (아침 작업 정리 때 씀, B1·B2는 읽기만) |

- 시험은 이 파일을 복사해 씀 → 파일 모양이 틀리면 시험이 먼저 깨짐  
- 운영은 같은 모양의 JSON을 Parameter Store `{PARAMETER_PATH}rule-config`에 넣음 (공통 `ParameterStoreConfigProvider`)

### B-4. 계약 명세 갈래 대응표

| 계약 명세 (`test/design-contract/prep-service/`) | it() 수 | v1.0 대상 | 구현·시험 | v1.0 밖 (안 만듦) |
|------|:--:|:--:|:--:|------|
| 판짜기안내조회 (P03) | 10 | 9 | 9 | 메뉴 짝 안내 1 |
| 기록달력조회 (P04·P05) | 7 | 7 | 7 | - |
| 판시작 (P06) | 19 | 16 | 16 | 1통 지름길 1, 챌린지 묶기 2 |
| 판메뉴정하기 (P07·P08) | 16 | 9 | 9 | P08 판 레시피 정하기 7 |
| 만든통기록 (P09·P10) | 25 | 25 | 25 | (레시피 메뉴 붙이기 갈래는 400, B-6 1번) |
| 합계 | 77 | 66 | 66 | 11 |

- "구현·시험" = 갈래마다 시험 함수 1개 이상 (대부분 실제 시험 DB 통합 시험). 갈래 이름을 시험 함수 이름에 그대로 씀  
- 저장소 오류 갈래(500)는 저장소 메서드를 오류로 바꿔 끼워 시험: 500 `INTERNAL_ERROR` + 회원·판·통·멱등 키 0줄 확인  
- "같은 키 동시" 갈래는 스레드 2개로 같은 키를 실제로 동시에 보냄: 201 하나·200 하나, 줄 하나만 생김  
- 설정 값 다시 읽기(T7) 갈래는 파일을 바꾸고 공급처 `refresh()`로 5분 지남을 흉내 냄

### B-5. 시험

| 파일 | 수 | 내용 |
|------|:--:|------|
| `tests/unit/test_plan_domain.py` | 37 | 이어 하기 경계(마지막 날·하루 넘음·기본 7일), 통 번호, 통 수 고치기, 안내 규칙 9가지 |
| `tests/unit/test_plan_usecases.py` | 14 | 메모리 가짜 저장소: 범위 밖은 트랜잭션을 열지 않음, 동의, 진행 중 판, 지난 판 예약 취소, 흐름, 달력 기간 |
| `tests/unit/test_idempotency.py` | 5 | 처음·다시 온 키·다른 경로 키·업무 오류 때 확정 안 함·0줄인데 기록 없음 |
| `tests/unit/test_rule_config.py` | 8 | 모양 검사, 틀린 값이 오면 마지막 맞은 값, 한 번도 못 읽으면 오류 |
| `tests/integration/test_start_plan_api.py` | 45 | P06 (형식 9·멱등 키 4·범위 7·경계 1일 1통·14일 28통·이어 하기 5·예약 취소 등) |
| `tests/integration/test_plan_guide_calendar_api.py` | 31 | P03 규칙 1·2·3·5, P04 26주·한국 자정 경계, P05 되돌린 통 빼기 |
| `tests/integration/test_menu_container_api.py` | 53 | P07 1·20·21자, P09 0·28·29통, 두 기기 동시 → 201·409, P10 번호 재사용 안 함 |
| `tests/integration/test_repositories.py` | 5 | 멱등 키 ON CONFLICT·확정 안 하면 안 남음·30일 정리, 회원 sub 한 번만 |

- 통합 시험은 `TEST_DATABASE_URL`(prep_test)을 `alembic upgrade head`로 올린 뒤 시험마다 `members`·`idempotency_records`를  
  `TRUNCATE ... CASCADE`로 비움. 시험 시각은 고정 시계 2026-12-12 09:00 KST  
- 실행: `python -m uv run pytest` → 425 passed (prep-service 215 = 이전 17 + 이번 198)

### B-6. 실제 실행 확인 (2026-12-12, `tools/run-local.py migrate` → `start` → 확인 → `stop`)

- 확인 방법: 진입점 흉내(nginx 8080)에 `Authorization: Bearer dev-{sub}`로 부름. 응답 본문은 yaml을 swagger-cli로 JSON으로  
  바꾼 뒤 jsonschema로 검사 (nullable은 null 허용으로 바꿈). 흐름: 첫 가입 + 판 시작 → 내 메뉴 → 통 기록 → 통 수 고치기  
- `curl` 명령으로 P03 200·P10 200·P04 200·토큰 없음 401도 따로 확인

| 갈래 | 방법 | 경로 | 상태 | code | 스키마 |
|------|------|------|:--:|------|:--:|
| P03 회원 없음 | GET | `/api/prep/plan-guide` | 401 | MEMBER_NOT_FOUND | 통과 |
| P06 동의 없음 | POST | `/api/prep/plans` | 400 | CONSENT_REQUIRED | 통과 |
| P06 29통 | POST | `/api/prep/plans` | 400 | OUT_OF_RANGE | 통과 |
| P06 첫 가입 + 판 시작 | POST | `/api/prep/plans` | 201 | - | 통과 |
| P06 같은 키 다시 | POST | `/api/prep/plans` | 200 | - | 통과 |
| P06 진행 중 판 있음 | POST | `/api/prep/plans` | 409 | PLAN_IN_PROGRESS_EXISTS | 통과 |
| P03 안내 | GET | `/api/prep/plan-guide` | 200 | - | 통과 |
| P07 21자 | POST | `/api/prep/plans/1/my-menus` | 400 | OUT_OF_RANGE | 통과 |
| P07 없는 판 | POST | `/api/prep/plans/999999999/my-menus` | 404 | PLAN_NOT_FOUND | 통과 |
| P07 내 메뉴 | POST | `/api/prep/plans/1/my-menus` | 201 | - | 통과 |
| P10 통 기록 전 | PATCH | `/api/prep/plans/1/containers` | 409 | CONTAINERS_NOT_RECORDED | 통과 |
| P09 번호 빠짐 | POST | `/api/prep/plans/1/containers` | 400 | OUT_OF_RANGE | 통과 |
| P09 멱등 키 없음 | POST | `/api/prep/plans/1/containers` | 400 | VALIDATION_ERROR | 통과 |
| P09 통 기록 | POST | `/api/prep/plans/1/containers` | 201 | - | 통과 |
| P09 이미 기록됨 | POST | `/api/prep/plans/1/containers` | 409 | CONTAINERS_ALREADY_RECORDED | 통과 |
| P10 0통 | PATCH | `/api/prep/plans/1/containers` | 400 | OUT_OF_RANGE | 통과 |
| P10 늘림 3 → 5 | PATCH | `/api/prep/plans/1/containers` | 200 | - | 통과 |
| P10 줄임 5 → 2 | PATCH | `/api/prep/plans/1/containers` | 200 | - | 통과 |
| P10 늘림 2 → 3 | PATCH | `/api/prep/plans/1/containers` | 200 | - (통 번호 [1, 2, 6]) | 통과 |
| P04 from이 늦음 | GET | `/api/prep/calendar?from=2026-12-31&to=2026-12-01` | 400 | VALIDATION_ERROR | 통과 |
| P04 달력 | GET | `/api/prep/calendar?from=2026-12-07&to=2027-01-11` | 200 | - | 통과 |
| P05 날짜 틀림 | GET | `/api/prep/calendar/2026-13-45` | 400 | VALIDATION_ERROR | 통과 |
| P05 그날 기록 | GET | `/api/prep/calendar/2026-12-14` | 200 | - | 통과 |
| P03 다른 sub | GET | `/api/prep/plan-guide` | 401 | MEMBER_NOT_FOUND | 통과 |

### B-7. 설계와 다른 점·가정 (명세는 고치지 않음)

1. 만든통기록 명세 "메뉴를 붙임" 갈래는 레시피 메뉴(번호·버전·이름)로 시험하나, D-04·D-29는 v1.0 레시피 메뉴를  
   400으로 정함 → 내 메뉴 복사만 구현, 레시피 메뉴는 400 `VALIDATION_ERROR`. 명세 갈래와 어긋남 (아키 확인 필요)  
2. TC-008은 먹을 날 0일·15일을 `VALIDATION_ERROR`로, 판시작 명세는 범위 밖을 `OUT_OF_RANGE`로 적음 →  
   설정 값 범위(먹을 날 수·통 수·규칙 번호·이름 길이·달력 주 수)는 `OUT_OF_RANGE`,  
   형식(정수 아님·날짜 아님·겹침·빠짐·모르는 칸)은 `VALIDATION_ERROR`로 나눔  
3. 끝난 판은 있으나 나만의 기준이 없을 때(돌아보기 전, 통 기록 없는 판) 규칙이 명세에 없음 → 규칙 1, 기준 null (가정)  
4. 규칙 5 "모두 건너뜀" = 돌아보기 답이 있고 양 답이 건너뜀·없음, 통별 답이 모두 `SKIPPED`·`NOT_ASKED`.  
   나만의 기준 = 회원의 가장 큰 버전, 돌아보기 답 = 마지막 끝난 판(`ended_at` 늦은 차례)  
5. 이어 하기의 판 끝 날짜: `plan_results.ended_date` → `next_schedules.ended_date` → `ended_at`의 한국 날짜 차례.  
   판 끝 날짜 + 처음 정한 일수(없으면 기본 7일) 날까지 `CONTINUED`  
6. P04 "26주 안": 양 끝 포함 182일까지 받음, 183일부터 400 `OUT_OF_RANGE`. from이 늦으면 400 `VALIDATION_ERROR`  
7. P04·P05 "기록 있는 날": 누른 시각의 한국 날짜 기준. 한 통을 그날 여러 번 누르면 그날 마지막 상태,  
   마지막이 "안 정함"(되돌림)이면 그날 기록에서 뺌  
8. 오늘보다 이른 먹을 날로 판 시작: 명세에 막는 규칙이 없어 받음 (화면이 내일부터 고름)  
9. 같은 멱등 키를 다른 경로에 다시 씀: 400 `VALIDATION_ERROR` (`details.field = Idempotency-Key`)  
10. 운영 Cognito·FCM 구현체(boto3·firebase): B1·B2 경로가 쓰지 않아 만들지 않음 (B5 알림·B6 탈퇴에서 씀).  
    실제 AWS 호출 시험도 안 함

### B-8. B3에 넘길 것

- 쓰기 UseCase는 `IdempotentExecutor.execute(...)`로 감싸고, 응답 요약은 결과 클래스의 `to_summary`·`from_summary`로  
  만듦 (`operation` = API operationId). 오류 응답은 멱등 키 기록과 함께 되돌림  
- 판 쓰기는 `PlanRepository.lock(plan_id, member_id)`(판 줄 `FOR UPDATE`) → 도메인 메서드 → `save_containers`.  
  `save_containers`는 통 상태·메뉴 바뀜도 맞추므로 P11·P12 끼니 체크에서 그대로 쓸 수 있음  
- 상태 이력(`container_status_histories`)을 남기는 저장소 메서드는 아직 없음. P04·P05는 이 표의 `pressed_at`을 읽음  
- 범위 검사는 `rule_checks.RangeChecker` + `PlanRulesSource`(설정 값), 오류 까닭에 입력 값을 넣지 않음  
- 시험 준비 도구: `tests/integration/conftest.py`의 `seed`(회원·판·끝난 판·이력·예약 넣기)·`api`(머리글 붙여 부르기)

---

## B3·B4. prep-service 끼니 체크·오늘 화면·판 끝 (P01, P11, P17 ~ P20) + prep-worker 아침 작업

> 작성: 데브-백(prep 담당) / 2026-12-12 / develop Phase 2 Step 1 B3·B4 묶음 (dev-plan 6장)  
> 독자: 가디언(Phase 3 시험), 데브-프론트(01 오늘·13 이번 판·16 ~ 18 판 끝 화면), B5·B6 담당 데브-백

### B34-1. 범위와 결과

- API 6개  
  - B3: P01 `getToday`(결정 D-02: `plan` 판 사본·`notificationStatus` 더함), P11 `changeContainerStatus`  
  - B4: P17 `getPlanReview`, P18 `fillBlanks`, P19 `recordReflection`(+ 나만의 기준), P20 `getPlanResult`  
- prep-worker: `python -m mealprep.prep.worker morning` (D-34). 단계는 판 끝 판정(`END_DUE_PLANS`) 하나 +  
  잠금(임대)·작업 기록(`job_records`)·일부 실패 기록 틀. `tools/run-local.py worker morning`이 그대로 부름  
- 판 끝 판정은 한 UseCase(`JudgePlanEndUseCase`)를 앱(P01·P17 ~ P20, P11은 시간 조건만)과 워커가 함께 씀.  
  판 결과는 판 번호 고유 키 `ON CONFLICT DO NOTHING` → 두 번 불러도·앱과 워커가 겹쳐도 1줄  
- 시험: `python -m uv run pytest` 전체 551개 통과 (이번 묶음 새로 126개: 도메인 57 + 통합 69). ruff check·format 통과  
- 실제 기동: `run-local.py migrate` → `start` → 진입점 8080 경유 35번 호출 모두 기대 상태 코드, 응답 35개 모두  
  yaml 스키마 검사 통과 → `run-local.py worker morning` 2번(끝낸 판 2 → 0, 종료 코드 0·0) → 확인용 줄 지우고 `stop`  
- 안 만든 것: v1.1 갈래(도시락 싼 날 수, 몇 판째·돌아옴 대상·맛 바꾸기 링크, 챌린지 완주 판정, P21 판 결과 고치기),  
  사건 `PlanResultRecorded` 보내기(받는 쪽이 v1.1 완주 판정뿐이라 v1.0에서 보낼 곳 없음), 아침 작업의  
  기간 끝(v1.1)·알림 보내기(B5)·탈퇴 뒷정리·멱등 키 정리(B6) 단계, P01 `appNotices`(B5 알림 기록이 있어야 채움)

### B34-2. 만든·고친 파일 (`prep-service/src/mealprep/prep/` 아래)

| 파일 | 내용 |
|------|------|
| `plan/domain/values.py` (고침) | `ChangeMethod` 5개, `StatusDecision` 7개, `DECIDED_STATUSES` |
| `plan/domain/container.py` (고침) | `StatusChange`(걸린 초), `StatusHistory`, `ContainerStatusPolicy`(P11 규칙 차례) |
| `plan/domain/plan.py` (고침) | `change_container_status`·`fill_blanks`·`mark_spoiled`·`end`, 오늘의 통·상태별 통 찾기 |
| `plan/domain/plan_end_policy.py` | `PlanEndPolicy`: 판 끝 시각·마친 날·확정 마감(판 끝 뒤 첫 08:00 KST, ADR-020) |
| `plan/domain/plan_result.py` | `ResultNumbers`(완료율), `PlanResult`(확정·최신 값 다시 셈), 응원 문구 종류·사 먹었다면 금액 |
| `plan/domain/reflection.py` | `Reason`·`ReasonAnswer`, `ReviewSheet`(P17), `Reflection`(P19 답 검사·저장 줄) |
| `plan/domain/personal_standard.py` | `PersonalStandardPolicy`: 규칙 2(너무 많았음 줄임)·3(모자랐음 늘림)·5(모두 건너뜀) |
| `plan/domain/errors.py` (고침) | 오류 코드 6개 (통 없음·모든 통 체크됨·진행 중·다음 판 시작·이미 답함·물을 수 없는 통) |
| `plan/domain/portion_guide_policy.py` (고침) | 안내 규칙 3은 나만의 기준 그대로 (P19가 이미 +1, 아래 B34-7 2번) |
| `plan/usecase/interfaces.py` (고침) | 약속 6개: 판 찾기·상태 이력·판 결과·돌아보기·나만의 기준·다음 판 일정 |
| `plan/usecase/judge_plan_end.py` | `JudgePlanEndUseCase` (`execute`·`execute_by_time`·`require_ended`) |
| `plan/usecase/change_container_status.py` | P11 |
| `plan/usecase/get_today.py` | P01 |
| `plan/usecase/get_plan_review.py`·`fill_blanks.py`·`record_reflection.py`·`get_plan_result.py` | P17 ~ P20 |
| `plan/usecase/end_due_plans.py` | 아침 작업 1단계 (판 하나 = 트랜잭션 하나, 실패 1건 세고 다음 판) |
| `plan/gateway/plan_repository.py` (고침) | 판 찾기·워커용 잠금·상태 이력 넣기·누른 날(`DISTINCT ON`), `save_containers`가 끝 시각도 저장 |
| `plan/gateway/plan_result_repository.py` | 판 결과 (`ON CONFLICT DO NOTHING RETURNING`, 처음 본 시각은 비었을 때만) |
| `plan/gateway/reflection_repository.py` | 돌아보기 답·나만의 기준(판(版)마다 새 줄)·다음 판 일정 읽기 |
| `plan/controller/today_router.py`·`plan_end_router.py` | P01, P17 ~ P20 |
| `plan/controller/container_router.py`·`dto.py` (고침) | P11 경로, 요청·응답 모델 (v1.1 칸은 null·빈 목록) |
| `worker/__main__.py`·`job_runner.py`·`job_record_repository.py` | 입구·`JobRunner`(잠금·단계·기록)·`job_records` 저장소 |
| `wiring.py`·`main.py`·`settings.py` (고침) | UseCase 7개 조립, 라우터 2개 붙임, `RuleConfig` 3칸·`MORNING_JOB_LEASE_MINUTES` |

### B34-3. 규칙 값

| 값 | 위치 | 값 | 근거 |
|----|------|----|------|
| `lunchPriceWon` | `config/rule-config.local.json` | 9500 | API 명세 P20 예시 (사 먹었다면 = 먹은 통 × 점심값) |
| `standardIncreaseStep` | 같은 파일 | 1 | 까닭기록 명세 "모자랐음이면 만든 통 + 1" |
| `standardDecreaseStep` | 같은 파일 | 1 | 같은 명세 "너무 많았음 통마다 1개 줄임" |
| `MORNING_JOB_LEASE_MINUTES` | 환경 변수 (기본 120) | 120분 | 데이터 설계 job_records "임대 시간 지나면 다시 잡음" (값은 가정) |
| 확정 마감 08:00 KST | `plan_end_policy.CONFIRM_DEADLINE_TIME` | 08:00 | ADR-020, 클래스 설계 "설정 값 안 씀" → 도메인 상수 |

### B34-4. 계약 명세 갈래 대응표

| 명세 | it() | 구현·시험 | 안 함 (까닭) |
|------|:--:|:--:|------|
| 끼니체크 (P11) | 16 | 15 | 1 (v1.1 도시락 싼 날 수) |
| 오늘화면조회 (P01) | 14 | 9 | 5 (v1.1 4, 사건 보내기 1) |
| 판돌아보기와빈칸메우기 (P17·P18) | 17 | 15 | 2 (v1.1 완주 1, 사건 보내기 1) |
| 까닭기록과나만의기준 (P19) | 11 | 11 | 0 |
| 판결과보기와고치기 (P20만) | 4 | 3 | 1 (v1.1 완주 여부). P21 11개는 v1.1 |
| 아침작업실행 (워커) | 8 | 3 + 일부 1 | 4 (설정 값 읽기: 이 단계가 설정 값을 안 씀 → B5 알림 단계에서). 단계 차례는 `END_DUE_PLANS`만 |
| 판끝판정과완주판정 (워커 1단계) | 10 | 5 | 5 (v1.1 완주 4, 사건 보내기 1) |

### B34-5. 시험

- 도메인 (`tests/unit/test_plan_end_domain.py`, 57개, DB 없음)  
  - P11 규칙 차례 6갈래 + 더 나중 기록 무시, 늦게 온 체크 경계: 08:00 1초 전(확정에 듦)·08:00 정각(최신만)·  
    끝 시각과 같은 때 누름(받음)·끝 1초 뒤 누름(409)·끝난 판 고침(409), 걸린 초  
  - 판 끝 시각: 마지막 날 23:59:59(진행 중)·다음 날 0시 정각(끝남)·밀린 날·통 기록 없음·모든 통 체크됨, 판 시작보다 이르지 않음  
  - 확정 마감: 0시 끝 → 그날 08:00, 07:59 끝 → 08:00, 08:00 정각 끝 → 다음 날 08:00  
  - 완료율: 통 0개(None)·모두 먹음·빈칸·상해서 버림·섞임, 되돌리기 뒤 늦은 체크(최신만), 빈칸 메우기(둘 다)  
  - 돌아보기 저장 줄·물을 수 없는 답 5갈래, 나만의 기준 규칙 2·3·5·범위·통 기록 없는 판  
- 통합 (`tests/integration/test_meal_check_plan_end_api.py`, 69개, 실제 시험 DB)  
  - 고정 시계를 `clock.set(...)`으로 옮겨 KST 0시·08:00 앞뒤를 만듦 (DB 날짜는 고치지 않음)  
  - P11: 같은 키 두 번(이력 1줄)·다른 작업 같은 키 400·무시 2갈래·되돌리기·고침·409 2종·404 2종·잘못된 본문 6종·  
    미래 누른 시각·08:00 전/뒤 늦은 체크·같은 통 동시 2요청(이력 1줄)  
  - P01: 상태 4종·0시 앞뒤·두 번 불러도 결과 1줄·모든 통 체크됨·통 기록 없음·예정일 있음/없음·lastPlanId  
  - P17 ~ P20: 진행 중 409·끝 조건 넘은 진행 중 판 먼저 마침·같은 키·다음 판 시작 409·상함이 보임 → 버림(최신만)·  
    두 번째 판 버전 2·처음 본 시각은 처음만  
  - 워커: 끝낸 판 2 → 같은 날 다시 0(결과 같음), 앱이 먼저 마친 판, 겹친 실행 건너뜀, 임대 지난 잠금 다시 잡음,  
    판 하나 실패해도 다음 판은 마침 + 일부 실패 기록 + 다음 실행 때 다시, 단계 예외에도 다음 단계 계속, 입구 인자 검사  
  - 작업 기록 표는 `CLEAN_SQL`이 비우지 않아 시험마다 `reset_jobs`로 처음 상태로 돌림  
- 실행: `python -m uv run pytest` → 551 passed (prep-service 341 = 이전 215 + 이번 126)

### B34-6. 실제 실행 확인 (2026-12-12 18:39 ~ 18:43 KST, 컴퓨터 시계 그대로)

- 시계: 시험용 시계를 쓰지 않음. 대신 먹을 날을 판 A 12-11 ~ 12-12(오늘), 판 B 12-09 ~ 12-11(지난 날)로 시작 (B-7 8번:  
  지난 날짜 시작 허용). 판 A는 모든 통 체크됨 조건, 판 B는 시간 조건(다음 날 0시 지남)으로 워커가 마침  
- 확인 방법: 진입점 흉내(nginx 8080)에 `Authorization: Bearer dev-{sub}`. 응답을 yaml 응답 스키마로 jsonschema 검사  
  (nullable은 null 허용으로 바꿈). 워커 앞 단계는 P01을 부르지 않음 (앱이 먼저 판을 마치지 않게)  
- 첫 시도는 확인 스크립트의 경로 이름 실수로 P06 A 201 뒤 멈춤 → 같은 멱등 키로 다시 돌려 P06·P09 A가 200(이미 반영됨)

| 갈래 | 방법 | 경로 | 상태 | code | 스키마 |
|------|------|------|:--:|------|:--:|
| P06 A 판 시작 (같은 키 다시) | POST | `/api/prep/plans` | 200 | - | 통과 |
| P09 A 통 3개 기록 (같은 키 다시) | POST | `/api/prep/plans/2/containers` | 200 | - | 통과 |
| P11 1번 먹음 | POST | `/api/prep/plans/2/containers/1/status-changes` | 200 | - | 통과 |
| P11 같은 키 다시 | POST | 같음 | 200 | - (이미 반영됨) | 통과 |
| P11 다른 키 같은 상태 | POST | 같음 | 200 | - (이미 반영됨) | 통과 |
| P11 2번 못 먹음 | POST | `.../containers/2/status-changes` | 200 | - | 통과 |
| P11 3번 먹음 (마지막 통) | POST | `.../containers/3/status-changes` | 200 | - | 통과 |
| P11 3번 되돌리기 | POST | 같음 | 200 | - | 통과 |
| P11 3번 다시 먹음 | POST | 같음 | 200 | - | 통과 |
| P11 모든 통 체크됨에 새 체크 | POST | `.../containers/2/status-changes` | 409 | ALL_CONTAINERS_CHECKED | 통과 |
| P11 없는 통 | POST | `.../containers/9/status-changes` | 404 | CONTAINER_NOT_FOUND | 통과 |
| P11 바꿔 먹음 (v1.1 칸) | POST | `.../containers/1/status-changes` | 400 | VALIDATION_ERROR | 통과 |
| P11 멱등 키 없음 | POST | 같음 | 400 | VALIDATION_ERROR | 통과 |
| P17 회원 아닌 sub | GET | `/api/prep/plans/2/review` | 401 | MEMBER_NOT_FOUND | 통과 |
| P06 B 판 시작 (지난 날짜) | POST | `/api/prep/plans` | 201 | - | 통과 |
| P09 B 통 4개 기록 | POST | `/api/prep/plans/3/containers` | 201 | - | 통과 |
| **워커 morning 1번째** | - | `run-local.py worker morning` | 종료 0 | ended 2 | - |
| **워커 morning 2번째** | - | 같음 | 종료 0 | ended 0 | - |
| P01 회원 없음 | GET | `/api/prep/today` | 401 | MEMBER_NOT_FOUND | 통과 |
| P01 B 판 끝남 | GET | `/api/prep/today` | 200 | - (ENDED) | 통과 |
| P11 B 판 끝 뒤 고침 | POST | `/api/prep/plans/3/containers/1/status-changes` | 409 | PLAN_ENDED | 통과 |
| P17 B 돌아보기 | GET | `/api/prep/plans/3/review` | 200 | - | 통과 |
| P18 B 목록과 모두 먹음 둘 다 | POST | `/api/prep/plans/3/blank-fills` | 400 | VALIDATION_ERROR | 통과 |
| P18 B 빈칸 메우기 | POST | 같음 | 200 | - | 통과 |
| P18 B 같은 키 다시 | POST | 같음 | 200 | - (이미 반영됨) | 통과 |
| P18 B 없는 통 | POST | 같음 | 404 | CONTAINER_NOT_FOUND | 통과 |
| P19 B 먹음 통에 까닭 | POST | `/api/prep/plans/3/reflection` | 400 | NOT_ASKABLE_CONTAINER | 통과 |
| P19 B 까닭 답 | POST | 같음 | 201 | - | 통과 |
| P19 B 다른 키로 또 | POST | 같음 | 409 | ALREADY_ANSWERED | 통과 |
| P20 B 판 결과 | GET | `/api/prep/plans/3/result` | 200 | - | 통과 |
| P01 A 판 끝남 | GET | `/api/prep/today` | 200 | - (ENDED) | 통과 |
| P17 A 돌아보기 | GET | `/api/prep/plans/2/review` | 200 | - | 통과 |
| P17 A 남의 판 | GET | 같음 | 404 | PLAN_NOT_FOUND | 통과 |
| P19 A 상함이 보임 | POST | `/api/prep/plans/2/reflection` | 201 | - | 통과 |
| P20 A 판 결과 | GET | `/api/prep/plans/2/result` | 200 | - | 통과 |
| P18 A 빈칸 없음 + 모두 먹음 | POST | `/api/prep/plans/2/blank-fills` | 200 | - (남은 빈칸 0) | 통과 |

- 워커 결과 (개발 DB): 판 A ENDED·마친 날 12-12·제때 다 체크 참·먹음 2, 판 B ENDED·마친 날 12-11·빈칸 4.  
  `job_records` MORNING: 잠금 풂, 마지막 성공 날짜 2026-12-12, 실패 단계 없음, 건수 JSON. 로그에  
  `job_step_finished`·`morning_job_succeeded`(`metric: morning_job_last_success_at`)  
- 값 확인: P20 B 완료율 0.25(먹음 1 ÷ 만든 4)·사 먹었다면 9,500원·기준 3통(너무 많았음 1통 줄임),  
  P19 A 뒤 판 A 최신 값 상해서 버림 1·확정 값은 못 먹음 1 그대로, 처음 본 시각 두 판 모두 남음  
- 늦게 온 체크는 실제 실행에서 못 만듦 (판 B는 시작 시각이 곧 끝 시각이라 그 전에 누른 체크가 없음) → 통합 시험으로만 확인  
- 확인용 줄 지우기: 회원 2(CASCADE로 판 2·통 7·이력 8·판 결과 2·돌아보기 2 + 통별 4·기준 2)·멱등 키 14줄,  
  `job_records` MORNING은 처음 값(모두 비움)으로 되돌림. 지운 뒤 모든 표 0줄 확인, `run-local.py stop`

### B34-7. 설계와 다른 점·가정 (명세는 고치지 않음)

1. `lateCheck`: API 명세 P11 설명(767 ~ 768줄)은 확정 마감 전 도착 false·뒤 true, 같은 명세 200 응답 설명(809줄)과  
   끼니체크 명세(155줄)는 "늦게 온 체크면 true" → 규칙 설명을 따라 마감 뒤 도착만 true (아키 확인 필요)  
2. 모자랐음 +1이 두 번 들어감: 까닭기록 명세는 P19가 기준을 "만든 통 + 1"로 저장, B1 안내 규칙 3도 "기준 + 1" →  
   P19가 +1 한 값을 저장하고 안내 규칙 3은 기준 그대로 씀. B1 시험 2개를 이에 맞춰 고침 (UFR-075 시나리오 2 문구 확인 필요)  
3. 먹음 통은 `container_reflections` 줄을 남기지 않음, 빈칸 통은 `NOT_ASKED`, 버림 통은 `LOOKED_SPOILED`(미리 정함).  
   "모두 같은 까닭"은 못 먹음 통에만 펼침 (API 명세 "못 먹음·버림 통마다"와 다름, 버림 통은 미리 정한 까닭 유지)  
4. "상함이 보임"으로 버림이 된 통은 최신 값만 다시 셈 (확정 값은 판 끝 값 그대로)  
5. 응원 문구 종류 이름(`ALL_EATEN`·`EATEN_FIRST`·`NEXT_TRY`·`NO_CONTAINER_RECORD`)과 메뉴 짝(통 번호 차례 첫 두 메뉴 이름)은 가정  
6. 누른 시각이 받은 시각보다 미래이거나 판 시작보다 이르면 받은 시각으로 남김 (HL 5.2 해석)  
7. P11은 판 끝 판정을 시간 조건(마지막 날 다음 날 0시)으로만 먼저 함 → 마지막 통 체크 직후 되돌리기가 409가 되지 않음.  
   P01·P17 ~ P20·워커는 모든 통 체크됨 조건으로도 마침  
8. 판 시작보다 이른 끝 시각은 판 시작 시각으로 맞춤 (지난 날짜로 시작한 판, `ck_plans_ended`)  
9. 판 결과 줄이 없는 끝난 판(옛 자료)은 판 끝 판정이 지금 통 상태로 같은 고유 키에 넣어 맞춤  
10. 워커 단계 건수에 `failed` 1 이상이면 그 단계를 실패로 기록 (마지막 성공 날짜 그대로). 종료 코드 0 성공·건너뜀, 1 일부 실패  
11. 판 끝은 `next_schedules` 줄을 만들지 않음 (다음 판 일정 정하기 P22에서 만듦, 설계 시퀀스 기준)

### B34-8. B5·B6에 넘길 것

- 아침 작업 단계는 `worker/__main__.py`의 `build_morning_runner`에서 `JobStep(이름, (오늘, 지금) → 건수)`로 차례대로 붙임.  
  명세 차례: `END_DUE_PLANS` → `END_CHALLENGE_PERIOD`(v1.1) → `SEND_NOTIFICATIONS`(B5) → `RETRY_WITHDRAWAL_CLEANUP`·  
  `PURGE_IDEMPOTENCY`(B6). 단계 예외는 `JobRunner`가 잡아 실패로 기록하고 다음 단계로 넘어감  
- 설정 값 읽기(메모리 5분, 실패 때 마지막 값)는 아침작업실행 명세 4갈래가 기대함 → 설정 값을 쓰는 알림 단계를 붙일 때 같이 시험  
- P01 `appNotices`는 빈 목록으로 둠 → B5에서 오늘 날짜의 못 닿은 알림 기록으로 채움 (`TodayResponse.of`)  
- 판 끝 판정은 `JudgePlanEndUseCase` 하나만 씀. 판 끝은 알림을 보내지 않음  
- 시험: `reset_jobs` 고정물(작업 기록 처음 값), `morning`(고정 시계 실행 틀), `clock.set(...)`으로 시각 옮기기


## B5·B6. prep-service 다음 판·알림 동의·탈퇴 (P15, P16, P22) + prep-worker 알림·탈퇴 뒷정리·멱등 키 정리

> 작성: 데브-백 / 2026-12-12 / develop Phase 2 Step 1 B5·B6 묶음 (dev-plan 6장)  
> 독자: 가디언(Phase 3 시험), 데브-프론트(17·18·19 화면, 10 상태 C, 내 정보 탈퇴), 아키(다른 점 확인)

### B56-1. 범위와 결과

| 항목 | 결과 |
|------|------|
| API | P22 `PUT …/plans/{planId}/next-schedule`·P15 `PUT …/me/notification-consent`·P16 `DELETE …/members/me` |
| P01 | `appNotices` 채움 (오늘 날짜 알림 기록 중 닿지 않은 것), `notificationStatus`는 P15 값 그대로 |
| 워커 | 단계 차례 `END_DUE_PLANS` → `SEND_NOTIFICATIONS` → `RETRY_WITHDRAWAL_CLEANUP` → `PURGE_IDEMPOTENCY` |
| 바깥 감싸기(운영) | `Boto3CognitoGateway`(ListUsers → AdminDeleteUser)·`FirebaseFcmGateway`(SSM 키, tenacity 다시 보내기) |
| 바깥 감싸기(로컬) | `LocalCognitoGateway`·`LoggingFcmGateway` (D-10, `ENVIRONMENT=local`만) |
| 집계 VIEW | `company_metrics_monthly` 시험: 개인 번호 칸 없음, 합·완료율(합 ÷ 합) 맞음 (D-27) |
| 시험 | 새 시험 116개 (단위 50·통합 66), 전체 `pytest` 667개 통과 |
| 실제 기동 | 진입점 흉내 8080 경유 P22·P15·P16 정상·오류 갈래 21건, `run-local.py worker morning` 2번 |
| 실제 AWS·FCM | 크리덴셜이 없어 실제 Cognito·SSM·FCM 호출은 안 함. botocore `Stubber`·가짜 보내기 함수로만 시험 |

### B56-2. 만든·고친 파일 (`prep-service/src/mealprep/prep/` 아래)

| 파일 | 내용 |
|------|------|
| `plan/domain/next_schedule.py` (새) | `NextSchedule`: 처음 정한 일수 고정, 같은 값은 바뀜 없음, 바꾸면 예정일·지금 일수만 |
| `plan/domain/notification.py` (새) | 알림 종류·예약 상태·전달 결과, `NotificationPolicy`(고르기 차례·하루 전 날짜·정해 둔 문구), `FcmRetryRules` |
| `plan/usecase/set_next_schedule.py` (새) | P22 `SetNextScheduleUseCase` (범위 검사는 트랜잭션 전, 받음 회원이면 예약 갈아 끼움) |
| `plan/usecase/update_notification_consent.py` (새) | P15 UseCase (받음 → 하루 전 예약, 안 받음 → 토큰 지움·예약 취소) |
| `plan/usecase/send_notifications.py` (새) | 워커 3단계 `SendNotificationsUseCase` (멈춘 기록 정리 → 예약마다 기록 먼저 → FCM → 결과) |
| `plan/usecase/get_today.py` | `TodayResult.app_notices` 더함 |
| `plan/usecase/interfaces.py`·`read_models.py` | 예약·알림 기록·FCM·다음 판 일정 약속, `PendingSchedule`·`AppNotice` |
| `plan/gateway/notification_repository.py` (새) | 예약·알림 기록 저장소 (부분 고유 색인 `ON CONFLICT`, 예약 줄 `FOR UPDATE`) |
| `plan/gateway/fcm.py`·`logging_fcm.py` (새) | 운영 FCM·로컬 대체 FCM |
| `plan/gateway/reflection_repository.py` | `SqlAlchemyNextScheduleRepository.find_for_update`·`save`(upsert) |
| `plan/gateway/rows.py`·`rule_config.py` | `NotificationRecordRow`, `RuleConfigNextScheduleRulesSource` |
| `plan/controller/next_schedule_router.py`·`notification_router.py` (새) | P22·P15 라우터 |
| `plan/controller/dto.py` | P15·P22 요청·응답 DTO, `AppNoticeDto.of` |
| `member/domain/member.py`·`pending_cleanup.py` (새) | `NotificationConsent`, `PendingCleanup`·`CognitoDeleteResult` |
| `member/usecase/withdraw_member.py` (새) | P16 `WithdrawMemberUseCase` |
| `member/usecase/retry_withdrawal_cleanup.py`·`purge_expired_idempotency_records.py` (새) | 워커 4·5단계 |
| `member/usecase/interfaces.py` | 알림 동의·탈퇴·뒷정리 대기·Cognito·정리 설정 값 약속 |
| `member/gateway/repositories.py`·`rows.py`·`rule_config.py` | 알림 동의·탈퇴 지우기, 뒷정리 대기 저장소·줄 |
| `member/gateway/cognito.py`·`local_cognito.py` (새) | 운영 Cognito·로컬 대체 Cognito |
| `member/controller/router.py` (새) | `MemberRouter`(P16, 204) |
| `wiring.py`·`main.py`·`worker/__main__.py` | 새 UseCase 조립, `build_cognito_gateway`·`build_fcm_gateway`, 워커 단계 3개 |
| `settings.py` | 규칙 칸 6개, `COGNITO_TIMEOUT_SECONDS`·`FCM_TIMEOUT_SECONDS`, 운영 감싸기는 `AWS_REGION` 필수 |
| `common/.../config/provider.py` | 다시 읽기 실패 경고에 `event: config_reload_failed` 칸 (규칙 모양 틀림도 같은 이름) |
| `config/rule-config.local.json`·`.env.example` | 규칙 값 6개, 환경 변수 3개 (`MORNING_JOB_LEASE_MINUTES` 빠져 있던 것 포함) |

### B56-3. 규칙 값 (`config/rule-config.local.json`)

| 이름 | 값 | 근거 |
|------|----|------|
| `nextScheduleDays` | 1 ~ 60 | API P22 `days` 범위 |
| `nextPlanReminderDaysBefore` | 1 | UFR-PREP-425 "예정일 하루 전" |
| `notificationMaxRetries` | 3 | HL 12.3.1 "최대 3번 다시" |
| `notificationRetryWaitSeconds` | 1 | 가정 (지수로 1·2·4초) |
| `notificationRetryMaxWaitSeconds` | 8 | 가정 |
| `withdrawalCleanupStaleDays` | 7 | 탈퇴뒷정리 명세 "7일 넘게 남음 (가정)" |

- 환경 변수 (`.env.example`): `COGNITO_TIMEOUT_SECONDS=5`, `FCM_TIMEOUT_SECONDS=5`(가정), `MORNING_JOB_LEASE_MINUTES=120`  
- 멱등 키 보관은 기존 `idempotencyRetentionDays` 30을 씀

### B56-4. 계약 명세 갈래 대응표

| 명세 | it() | 구현·시험 | 안 함 (까닭) |
|------|:--:|:--:|------|
| 다음판일정정하기 (P22·P23) | 21 | 10 | 11 (P23 미루기 v1.1) |
| 알림설정 (P15·P14) | 16 | 7 | 9 (P14 판 저녁 알림 v1.1) |
| 회원탈퇴 (P16) | 6 | 5 | 1 (v1.1 챌린지 참여 지우기) |
| 아침알림보내기 (워커 3단계) | 9 | 9 | 0 |
| 탈퇴뒷정리다시하기 (워커 4단계) | 6 | 6 | 0 |
| 아침작업실행 (B34-4에서 셈) | 8 | 7 + 일부 1 | 단계 차례에 `END_CHALLENGE_PERIOD`(v1.1) 없음 → 일부 |
| 합계 (아침작업실행 빼고) | 58 | 37 | 21 |

- 아침작업실행은 B34-4에서 "3 + 일부 1"이던 것이 설정 값 읽기 4갈래를 더해 "7 + 일부 1"이 됨  
- 통합 명세 09 다음판이어하기는 서버가 답하는 갈래(P22 200·400, askNotificationConsent, P15 받음·안 받음, 닿지 않은 알림 뒤  
  P01 NO_PLAN + 예정일 + 앱 안내)를 흐름 시험 1개와 위 갈래 시험으로 확인. 화면만·v1.1 갈래는 안 함

### B56-5. 시험

- 단위 (`tests/unit/test_notification_withdrawal.py`, 50개, DB·바깥 호출 없음)  
  - 다음 판 일정 3, 알림 동의 4, 고르기 차례 6갈래 + 동의가 지난 날보다 먼저, 하루 전 날짜·예약 가능 경계, 문구·우선순위  
  - `FirebaseFcmGateway`: 보냄, 일시 실패 3번 뒤 보냄(시도 4번, 대기 1·2·4초), 끝내 실패(대기 상한 8초), 받을 수 없음 3종·  
    응답 없음 3종(시간 초과·응답 없는 Unavailable·Unknown)·그 밖 2종은 1번만 시도, 다시 보내기 0번, 메시지 모양,  
    SSM `Stubber`로 키 읽기 → 시험용 RSA 키로 firebase 앱 생성(이름·`httpTimeout` 5초), 앱 두 번 만들지 않음  
  - `Boto3CognitoGateway`(Stubber): 지움, 찾기 0건 → 이미 없음, 지우는 사이 없어짐 → 이미 없음, 429 두 곳 → 실패(로그에 sub 없음),  
    연결 시간 초과 → 실패, 거르기 글자 따옴표·역슬래시 막기, 클라이언트 시간 제한  
  - 로컬 대체: `ENVIRONMENT`가 local이 아니면 만들 수 없음, 로그에 sub·토큰 원문 없음 (해시 12자만)  
- 통합 (`tests/integration/test_next_plan_notification_withdrawal_api.py`, 66개, 실제 시험 DB)  
  - P22: 처음 정함·바꿈·같은 값·일정 줄 없던 판, 0·61·-1 → 400 OUT_OF_RANGE, 형식 4종 → 400, 404·409 두 종·401 두 종,  
    받음 회원 예약 취소 + 새 하루 전 예약, 같은 값이면 예약 그대로, 보낼 날이 지나면 예약 안 함, 안 받음 회원  
  - P15: 받음(토큰·답한 때·물어봄·예약), 다시 받음(예약 안 늘어남·토큰 갈아 끼움), 예정일 없음, 다음 판 시작함, 안 받음(이미  
    보낸 예약은 그대로), 토큰 없음·null·빈칸·빈 문자열·4097자 → 400 칸 `deviceToken`, 형식 3종, 401, P01 상태 바뀜, 09 흐름  
  - P16: 개인 기록 11개 표 지움(다른 회원 그대로), 탈퇴 뒤 401, 회원 없어도 204, 지움·이미 없음 → 대기 0, 실패 → 대기 1줄·  
    시도 1·로그에 cleanupId만, 다시 탈퇴 → 대기 1줄 시도 2, 저장소 실패 → 500·회원 남음·Cognito 안 부름, 머리글 없음 401  
  - 워커 알림: 보냄, 3일 쉼 문구, 두 번 돌아도 1번, 같은 날 겹치면 하루 전만(alreadyNotified), 동의 없음·다음 판 시작 → 취소,  
    지난 날 → 차례만, 내일 예약은 그대로, 닿지 않음 3종 → 기록 상태 + P01 앱 안내(오늘만), 멈춘 보내는 중 → 앱 안내,  
    예상 밖 오류 → 그 단계만 실패·다음 단계 계속·다음 실행 때 앱 안내  
  - 워커 뒷정리: 지움·이미 없음·실패 섞임(deleted 2·kept 1), 7일 넘으면 경고(cleanupId·시도 횟수, sub 없음)  
  - 워커 멱등 키: 30일 1초 지난 줄까지 지움·29일 줄 남김·두 번째 0, 밀린 날 단계 차례·성공 기록  
  - 설정 값 읽기 4갈래: 파일 공급처 + 가짜 흐른 시간 + 늘 503인 FCM의 시도 횟수로 확인. 5분 안(299초) 옛 값 4번,  
    만료(301초) 새 값 2번·실패 로그 없음, 파일 깨짐 → 옛 값 4번·`config_reload_failed`·종료 0, 모양 틀림 → 옛 값 4번  
  - VIEW: 칸 11개에 개인 번호(`member_id`·`sub`·`plan_id`) 없음, 12월 2판 만든 5·먹음 3·빈칸 1·완료율 0.6,  
    제안 지킨 판 1·완료율 2/3, 11월 이어 간 판 1  
- 고친 시험: `CLEAN_SQL`에 `pending_cleanups`, `Api.put`·`Api.delete`, 기존 워커 시험 2개(단계가 늘어 정확 비교 → 칸 비교,  
  JSONB는 키 차례를 지키지 않아 단계 이름 모음 비교), `test_rule_config.py` 값에 새 칸 6개  
- 실행: `pytest`(작업공간 `.venv`) → 667 passed (prep-service 457 = 이전 341 + 이번 116)  
  경고 22건은 모두 firebase-admin `Message.token` 지원 중단 경고

### B56-6. 실제 실행 확인 (2026-12-12 19:15 ~ 19:20 KST, 컴퓨터 시계 그대로)

- 순서: `run-local.py migrate` → `start` → 확인 스크립트 `before`(진입점 8080, `Authorization: Bearer dev-{sub}`, 응답을 yaml  
  스키마로 jsonschema 검사) → `run-local.py worker morning` 2번 → `after` → 확인용 줄 지우기 → `stop`  
- 준비: 회원 A·C 판은 지난 날(12-09 ~ 12-10), B 판은 오늘 ~ 내일. A만 P01로 판 끝 판정, C는 워커가 마침.  
  뒷정리 대기 1줄(8일 전)과 40일 된 멱등 키 1줄은 SQL로 넣음

| 갈래 | 방법 | 경로 | 상태 | code | 스키마 |
|------|------|------|:--:|------|:--:|
| P01 A 판 끝남 | GET | `/api/prep/today` | 200 | - (ENDED) | 통과 |
| P22 A 처음 3일 | PUT | `/api/prep/plans/4/next-schedule` | 200 | - (예정일 12-13, 물을지 true) | 통과 |
| P22 A 같은 값 다시 | PUT | 같음 | 200 | - (같은 응답) | 통과 |
| P22 A 61일 | PUT | 같음 | 400 | OUT_OF_RANGE ("60일까지 정할 수 있어요") | 통과 |
| P22 A 글자 "7" | PUT | 같음 | 400 | VALIDATION_ERROR (칸 days) | 통과 |
| P22 남의 판 | PUT | 같음 | 404 | PLAN_NOT_FOUND | 통과 |
| P22 B 진행 중 판 | PUT | `/api/prep/plans/5/next-schedule` | 409 | PLAN_IN_PROGRESS | 통과 |
| P22 회원 아닌 sub | PUT | `/api/prep/plans/4/next-schedule` | 401 | MEMBER_NOT_FOUND | 통과 |
| P22 머리글 없음 | PUT | 같음 | 401 | (진입점 흉내가 `{"message":"Unauthorized"}`로 답함) | 다름 |
| P15 A 받음인데 토큰 없음 | PUT | `/api/prep/members/me/notification-consent` | 400 | VALIDATION_ERROR (칸 deviceToken) | 통과 |
| P15 A 받음 + 토큰 | PUT | 같음 | 200 | - (remindersScheduled true) | 통과 |
| P15 A 받음 다시 | PUT | 같음 | 200 | - (remindersScheduled false) | 통과 |
| P15 회원 아닌 sub | PUT | 같음 | 401 | MEMBER_NOT_FOUND | 통과 |
| P15 C 안 받음 | PUT | 같음 | 200 | - (DECLINED, false) | 통과 |
| P01 A 예정일·받음 | GET | `/api/prep/today` | 200 | - (NO_PLAN, 예정일 12-13, ACCEPTED) | 통과 |
| **워커 morning 1번째** | - | `run-local.py worker morning` | 종료 0 | 아래 | - |
| **워커 morning 2번째** | - | 같음 | 종료 0 | 모든 단계 0건 | - |
| P01 A 알림 뒤 | GET | `/api/prep/today` | 200 | - (appNotices 빈 목록: 보냄이라) | 통과 |
| P16 C 탈퇴 | DELETE | `/api/prep/members/me` | 204 | - (본문 없음) | 명세대로 |
| P16 C 다시 탈퇴 | DELETE | 같음 | 204 | - | 명세대로 |
| P16 회원 아닌 sub | DELETE | 같음 | 204 | - | 명세대로 |
| P16 머리글 없음 | DELETE | 같음 | 401 | (진입점 흉내 본문) | 다름 |
| P01 C 탈퇴 뒤 | GET | `/api/prep/today` | 401 | MEMBER_NOT_FOUND | 통과 |

- 워커 1번째 건수: `END_DUE_PLANS` ended 1(C 판), `SEND_NOTIFICATIONS` sent 1, `RETRY_WITHDRAWAL_CLEANUP` deleted 1,  
  `PURGE_IDEMPOTENCY` deleted 1, `morning_job_succeeded`(`metric: morning_job_last_success_at`)  
- 알림 로그 (`LoggingFcmGateway`): `fcm_send_local`, kind `NEXT_PLAN_DAY_BEFORE`, noticeDate 2026-12-12,  
  문구 "내일 새 판을 시작해 볼까요?", openScreen `TODAY`, tokenHash 12자. 뒷정리 로그 `cognito_delete_local`(subHash 12자).  
  워커 로그에 sub·기기 토큰 원문 0건 (grep)  
- DB: A 예약 하루 전(12-12) RESERVED → SENT, 알림 기록 1줄 SENT(끝난 때 있음), 뒷정리 대기 0줄, 40일 된 멱등 키 0줄,  
  `job_records` MORNING 잠금 풂·마지막 성공 12-12·실패 단계 없음. C 탈퇴 뒤 회원·판·멱등 키·뒷정리 대기 모두 0줄  
- 진입점을 거치지 않고 8001에 머리글 없이 부르면 앱은 `{"code":"UNAUTHORIZED", ...}` 401로 답함 (curl 확인).  
  "다름" 2건은 로컬 진입점 흉내의 401 본문이 명세 오류 모양이 아닌 것 (앱 코드 밖)  
- 실수 1건: `after`를 두 번 돌려 P16·P01 호출이 한 번씩 더 감 (두 번째도 204·401로 같음)  
- 확인용 줄 지우기: 회원 2(CASCADE로 판·통·결과·일정·예약), 알림 기록 1, 멱등 키 4, `job_records` MORNING 처음 값.  
  지운 뒤 9개 표 0줄 확인, `run-local.py stop`

### B56-7. 설계와 다른 점·가정 (명세는 고치지 않음)

1. 아침 작업 단계 차례에 `END_CHALLENGE_PERIOD`가 없음 (챌린지 v1.1, 명세는 5단계)  
2. 마친 날: `PlanEndPolicy` 규칙(min(끝 시각의 한국 날짜, 마지막 먹을 날))으로 예정일을 셈. 다음판일정 명세 예시  
   (끝 시각 12-17 00:00 → 예정일 12-24)는 끝 시각 날짜 기준이라 하루 다를 수 있음 → 시험은 실제 규칙 기준 (아키 확인 필요)  
3. 알림 누르면 열 화면 값은 `TODAY`(가정, uiux 10 오늘 화면). FCM `data`에 `openScreen`·`kind`·`noticeDate`를 넣음.  
   3일 쉼(v1.1, HL 3장)은 P22·P15가 예약을 넣지 않음. 워커는 예약이 있으면 같은 규칙으로 보내지만 열 화면(1통 지름길)과  
   "3일 이상 지나면 다음 실행에 1번" 규칙은 v1.1에서 맞춤 (지금은 지난 날 예약을 보내지 않고 차례만 씀)  
4. 보낼 때 다시 보니 동의 없음·토큰 없음·다음 판 시작이면 예약을 `CANCELLED`로 바꿈 (보낸 것이 아니므로 SENT 대신)  
5. P22 범위 밖 까닭 문구는 다른 범위 칸과 같은 "1 ~ 60 사이여야 함" (명세 예시 "1 ~ 60 사이 정수여야 함")  
6. P15 `remindersScheduled`는 "이 요청으로 예약을 넣었는지" (명세 설명 그대로) → 이미 예약이 있으면 false  
7. 탈퇴는 알림 기록을 먼저 지우고 회원 줄을 지움 (알림 기록 → 예약 외래 키가 NO ACTION이라 순서를 코드에 드러냄)  
8. 탈퇴 Cognito 실패 때 뒷정리 대기 줄의 시도 횟수를 1로 남김 (명세 "남김"만), 다시 탈퇴하면 같은 줄에 시도 + 1  
9. FCM 건수 이름: `sent`·`gaveUp`·`undeliverable`·`noResponse`·`excluded`·`nextPlanStarted`·`missed`·`alreadyNotified`·  
   `staleRecovered`. `failed`는 처리 예외만 (JobRunner가 `failed` ≥ 1을 단계 실패로 셈)  
10. firebase-admin 7.8.0은 `Message.token`을 지난 방식으로 보고 `fid`를 권함 (DeprecationWarning). 웹 기기 토큰(getToken)은  
    FID가 아니라서 `token`을 그대로 씀 → 데브-프론트·마법사와 FID 전환 여부 확인 필요  
11. `COGNITO_BACKEND=cognito`·`FCM_BACKEND=firebase`면 `AWS_REGION`도 필수로 더함  
12. 실제 Cognito·SSM·FCM 호출은 안 함 (크리덴셜 없음). 운영 감싸기는 Stubber·가짜 함수 시험만

### B56-8. Phase 3에 넘길 것

- 가디언: 바깥 결과는 `create_app(..., cognito=)`·`build_morning_runner(..., cognito=, fcm=, rule_reader=)`로 바꿔 끼워 시험 가능.  
  날짜 경계는 고정 시계 `clock.set(...)`. 로컬 FCM 대체는 늘 "보냄"이라 닿지 않은 알림 갈래는 통합 시험으로만 확인됨  
- 데브-프론트: P15는 기기 토큰이 있을 때만 부름(D-25), 받음인데 토큰이 없으면 400 칸 `deviceToken`. P22 응답의  
  `askNotificationConsent`가 true일 때만 19 화면. P01 `appNotices`는 오늘 날짜만, `kind`는 `NEXT_PLAN_DAY_BEFORE`·`REST_3DAYS`.  
  P16은 204 빈 본문, 회원이 없어도 204. 알림 `data.openScreen`은 `TODAY`  
- 파이프: 로컬 진입점 흉내의 머리글 없음 401 본문이 `{"message":"Unauthorized"}` (명세 `{code, message, details, context}` 아님)  

## Phase 2 백엔드 마무리

> 작성: 데브-백 / 2026-12-12 / R1·B1 ~ B6 묶음을 모은 정리. 독자: 클로니, 가디언·데브-프론트(Phase 3)

### P2-1. v1.0 API 17개 구현 표

| 번호 | operationId | 방법·경로 | 입구 | 묶음 | 실제 기동 확인 |
|------|------|------|------|:--:|------|
| P01 | getToday | GET `/api/prep/today` | TodayRouter | B3 (+B5 appNotices) | B34-6, B56-6 |
| P03 | getPlanGuide | GET `/api/prep/plan-guide` | PlanRouter | B1 | B-6 |
| P04 | getCalendar | GET `/api/prep/calendar` | CalendarRouter | B1 | B-6 |
| P05 | getCalendarDay | GET `/api/prep/calendar/{date}` | CalendarRouter | B1 | B-6 |
| P06 | startPlan | POST `/api/prep/plans` | PlanRouter | B1 | B-6, B34-6 |
| P07 | addMyMenu | POST `/api/prep/plans/{planId}/my-menus` | PlanRouter | B2 | B-6 |
| P09 | recordContainers | POST `/api/prep/plans/{planId}/containers` | ContainerRouter | B2 | B-6, B34-6 |
| P10 | adjustContainerCount | PATCH `/api/prep/plans/{planId}/containers` | ContainerRouter | B2 | B-6 |
| P11 | changeContainerStatus | POST `…/{planId}/containers/{containerId}/status-changes` | Container | B3 | B34-6 |
| P15 | setNotificationConsent | PUT `/api/prep/members/me/notification-consent` | NotificationRouter | B5 | B56-6 |
| P16 | withdrawMember | DELETE `/api/prep/members/me` | MemberRouter | B6 | B56-6 |
| P17 | getPlanReview | GET `/api/prep/plans/{planId}/review` | PlanEndRouter | B4 | B34-6 |
| P18 | fillBlanks | POST `/api/prep/plans/{planId}/blank-fills` | PlanEndRouter | B4 | B34-6 |
| P19 | recordReflection | POST `/api/prep/plans/{planId}/reflection` | PlanEndRouter | B4 | B34-6 |
| P20 | getPlanResult | GET `/api/prep/plans/{planId}/result` | PlanEndRouter | B4 | B34-6 |
| P22 | setNextSchedule | PUT `/api/prep/plans/{planId}/next-schedule` | NextScheduleRouter | B5 | B56-6 |
| R04 | getCommonStorageGuide | GET `/api/recipes/storage-guides/common` | RecipeRouter | R1 | R1-5 |

- prep-worker 아침 작업 단계 4개: `END_DUE_PLANS`(B4) → `SEND_NOTIFICATIONS`(B5) → `RETRY_WITHDRAWAL_CLEANUP`·  
  `PURGE_IDEMPOTENCY`(B6). 저녁 작업은 v1.1 (D-34)  
- 안 만든 API 16개 (v1.1·조건부, D-03·D-04): prep 11개 `listEndedPlans`·`confirmPlanRecipes`·`bulkChangeContainerStatus`·  
  `recordGuideView`·`setEveningReminder`·`correctPlanResult`·`postponeNextSchedule`·챌린지 4개, recipe 5개

### P2-2. 시험 수

| 범위 | 수 |
|------|:--:|
| 전체 `pytest`(작업공간 `.venv`) | 667 |
| prep-service | 457 |
| 그 밖 (common·recipe-service·tools) | 210 (common 74·recipe-service 90·tools 46) |

- 마지막 실행: 2026-12-12 19:31 KST, 667 passed·실패 0, 500초 (B5·B6 마지막 수정 뒤 두 번째 전체 실행)  
- 통합 시험은 시험 DB(prep_test)에서 실제 SQL로 돎. 바깥(Cognito·SSM·FCM·S3)은 Stubber·가짜 함수만

### P2-3. 계약 명세 it() 대응 합계

| 묶음 | 명세 it() | 구현·시험 | 안 함 (v1.1·조건부·사건 보내기) |
|------|:--:|:--:|:--:|
| R1 (보관안내조회 R04·R05) | 16 | 9 | 7 |
| B1·B2 (B-4) | 77 | 66 | 11 |
| B3·B4 (B34-4, 아침작업실행 포함) | 80 | 65 + 일부 1 | 14 |
| B5·B6 (B56-4) | 58 | 37 | 21 |
| 합계 | 231 | 177 + 일부 1 | 53 |

- B3·B4 줄은 아침작업실행 설정 값 읽기 4갈래가 B5에서 채워져 61 → 65가 됨. 일부 1은 단계 차례에  
  `END_CHALLENGE_PERIOD`(v1.1)가 없음  
- 통합 명세(`test/design-contract/integration/`)는 위 합계에 넣지 않음 (화면·진입점 갈래가 섞임)

### P2-4. 게이트 (마지막 수정 뒤, `prep-service/src`·`recipe-service/src`·`common/src`)

| 게이트 | 결과 |
|------|------|
| `TODO\|FIXME\|HACK` | 0건 |
| `log.info.*\[EVENT\]` | 0건 |
| `MOCK_\|SAMPLE_\|FAKE_` | 0건 |
| `ALLOW:` 주석 | 2줄 (로컬 대체 `LocalCognitoGateway`·`LoggingFcmGateway`의 로그, D-10) |

### P2-5. Phase 3이 알아야 할 것

- 운영 Cognito·FCM·S3는 실제 호출 확인을 하지 않음 (크리덴셜 없음). 배포 단계에서 dev 환경 연결 확인 필요  
- 확인 필요 남은 것: B34-7 1 ~ 3번(아키가 문서로 정하는 중), B56-7 2·5·10번, 로컬 진입점 흉내 401 본문 모양  
- 로컬 실행: `tools/run-local.py migrate` → `start` → 8080에 `Authorization: Bearer dev-{sub}`, 워커는 `worker morning`    
- D-41(P20 `PlanResultResponse`에 `mealDates`·`menus` 추가)은 이번 묶음에서 구현하지 않음. 클로니가 따로 맡김  
- 원본 내부 시퀀스 puml은 3일 쉼(REST_3DAYS) 범위를 찾으려고 grep으로 몇 줄 봄. 3일 쉼은 v1.1이라 구현 안 함  
- 린트: B5·B6 범위 `ruff check`·`format --check` 통과. `tools/run-local.py`(Phase 1 작성)는 ruff가 except 괄호 없애기를  
  제안하나, 표준 라이브러리만 쓰는 실행 도구라 옛 파이썬 호환을 위해 그대로 둠. `tools/render-pptx.py`(기획 단계)는 S603 1건

## D-41. P20 판 결과에 판 기간·이번 판 메뉴 더함 (2026-12-12, 데브-백)

### D41-1. 바뀐 것 (`prep-service/` 아래)

- `src/.../plan/domain/plan.py`: `Plan.distinct_menus()` — 통 번호 차례로 처음 나온 메뉴만, 종류 + 이름 같으면 1번,  
  메뉴 없는 통 뺌, 자르지 않음, 없으면 빈 목록  
- `src/.../plan/usecase/get_plan_result.py`: `PlanResultView`에 `meal_dates`·`menus` (잠글 때 읽은 판·통에서, DB 읽기 늘지 않음)  
- `src/.../plan/controller/dto.py`: `PlanResultResponse`에 `mealDates`·`menus` (둘 다 늘 채움, null 없음),  
  `ContainerMenuDto.of`를 새로 두어 통 응답과 함께 씀  
- `tests/conftest.py`: `prep_api_schema` — `docs/design/api/prep-service-api.yaml` 스키마로 응답 검사  
  (OpenAPI `nullable` → null 허용, 날짜 모양 검사, 명세에 없는 맨 위 칸도 어긋남)  
- 뿌리 `pyproject.toml`·`uv.lock`: 시험 묶음(dev)에 `pyyaml==6.0.4` 더함 (명세 yaml 읽기용, 서비스 실행 묶음은 그대로)

### D41-2. 시험 (새 18개)

- 도메인 6개: 같은 메뉴 겹침, 통 목록 순서와 무관하게 통 번호 차례, 이름 같고 종류 다르면 따로, 메뉴 없는 통 뺌·  
  6개도 자르지 않음, 메뉴 없는 통만·통 기록 없음 → 빈 목록  
- 명세 검사 도구 10개: 맞는 본문 통과, 기간 null·빈 목록·날짜 모양 틀림·메뉴 null·없는 종류·이름 빠짐·없는 칸,  
  `mealDates`·`menus` 빠짐을 잡는지  
- P20 통합 (실제 PostgreSQL `prep_test`): 새 2개(같은 메뉴 겹침 → 첫 통의 `myMenuId`, 메뉴 안 붙인 판 → 빈 목록) +  
  기존 3개에 기간·메뉴·명세 검사 더함(메뉴 없음, 통 기록 없는 판 → 기간은 주고 메뉴 빈 목록, 나만의 기준)  
- RECIPE 메뉴는 v1.0에 붙이는 길이 없어(D-04·D-29) 도메인 시험에서만 확인

### D41-3. 실제 실행 확인

- `python -m uv run pytest` 전체 685개 통과 (667 → 685, 마지막 수정 뒤 한 번, 8분 24초)  
- `ruff check .`·`ruff format --check .` 통과, `prep-service/src` TODO·FIXME·HACK 0건  
- 실행 중인 로컬 서비스(run-local)는 건드리지 않음 → 데브-프론트가 prep-service를 다시 띄워야 응답에 반영됨

## API 시험 버그 수정 (B-1 ~ B-3) + 확인 필요 결정 반영 (D-42 ~ D-46) (2026-12-14, 데브-백)

- 입력: `api-test-result.md` 7장 버그 3건·8장 확인 필요 6건, 아키 결정 `dev-plan.md` D-42 ~ D-47·11-2장  
- 방법: 버그·결정마다 실패하는 pytest를 먼저 쓰고(빨강 실제 확인) → 고침 → 초록. 서비스(run-local)는 띄우지 않음  
- 설계 문서·DB·docker·.env·frontend는 고치지 않음. 클래스 puml도 고치지 않음 (11-2장 "구현 때 반영" 몫은 코드에만)

### BF-1. 버그·원인·고침

- B-1 (중간) P18 빈칸 메우기가 확정 마감 뒤 늦은 체크까지 확정 값에 넣음  
  - 원인: `PlanResult.recount_with_fill()`·`recount_all()`이 지금 통 상태 전체로 확정 값을 다시 셈.  
    최신 값에만 들 바뀜(마감 뒤 늦은 체크·되돌리기, 돌아보기 "상함이 보임")이 확정 값으로 새어 듦  
  - 고침 (`plan/domain/plan_result.py`): 확정 값은 바뀐 통 하나만 옮겨 셈 (`ConfirmedMove`, `ResultNumbers.moved`).  
    옮기기 전 확정 쪽 상태는 그 통의 이력을 받은 차례대로 다시 밟아 구함 (`confirmed_status`):  
    그때 체크·고침은 받은 시각 < 확정 마감일 때만, 메우기는 확정 쪽 빈칸일 때만, REVIEW·RESULT_CORRECTION은 안 듦  
  - 메우기(`apply_fill`)는 확정 쪽 빈칸인 통만 옮기고, 하나라도 옮기면 `includes_fill` 참  
  - 같은 뿌리 하나 더 고침: 마감 전 늦은 체크(`apply_late_confirmed`)도 통 하나만 옮김.  
    전에는 마감 전에 "상함이 보임"을 답한 뒤 늦은 체크가 오면 상해서 버림이 확정 값에 새어 들었음 (D-39 어긋남)  
  - 이력 읽기: `StatusHistoryRepository.find_by_containers` (받은 시각·이력 번호 차례). 새 이력을 넣기 전에 읽음.  
    이력 없이 넣은 통(시험 seed)은 지금 상태를 확정 쪽 상태로 봄  
  - 시험: 도메인 13개 + 통합 7개 (BF-2), 기존 도메인 시험 1개를 새 메서드로 바꿈  
- B-2 (낮음) sub 65 ~ 128자면 P06 500  
  - 원인: 진입점은 128자까지 통과, DB `members.sub`·`idempotency_records.owner_sub`는 64자 → psycopg `DataError`  
  - 고침: `CurrentUserDependency(max_sub_length=...)` (common). sub가 저장 칸 길이를 넘으면 401 `UNAUTHORIZED`.  
    길이는 `shared/db.py` `SUB_MAX_LENGTH = 64` 한 곳 (행 정의 3곳·`main.py`·`worker/__main__.py`가 같은 상수)  
  - 시험: common 2개(넘음 401·딱 맞음 200, 상한 0은 거절) + 통합 4개(P06 65·128자, P01 65자, 64자 200)  
- B-3 (낮음) 판 번호가 int64를 넘으면 500  
  - 원인: `PlanIdPath`가 `ge=1`만 봄 → DB BIGINT 넘침 `DataError`  
  - 고침: `common/schema.py` `INT64_MAX`·`INT32_MAX` (OpenAPI `format` 범위). `plan/controller/params.py`에  
    `PlanIdPath`(≤ int64)·`ContainerIdPath`(≤ int32)를 한 곳에 두고 라우터 4개가 씀 (전에는 4곳에 따로 정의).  
    본문 번호도 같은 검사: `containerId`(P09·P18·P19 ≤ int32), `myMenuId`(P09 ≤ int64) → 400 `VALIDATION_ERROR`  
  - 시험: 통합 16개 (판 번호 받는 경로 9개 모두, 20자리 재현, int64 가장 큰 값은 형식 통과 404, 통 번호 경로,  
    본문 4갈래)  

- B-2 상태 코드 근거: 401 `UNAUTHORIZED`를 고름. (1) yaml `components.responses.Unauthorized` "토큰 없음·틀림" = `UNAUTHORIZED`,  
  (2) dev-plan 10-3장 "`CurrentUserDependency`: sub 머리글 없으면 401", (3) `auth.py`·ADR-010 "사용자 번호(sub)는 경로·본문으로  
  받지 않음" → sub는 사용자가 고치는 요청 칸이 아니라 진입점이 준 신원이라 400 `VALIDATION_ERROR`(요청 칸 형식)는 맞지 않음.  
  저장 칸에 들어갈 수 없는 sub는 Cognito가 준 sub일 수 없음(운영 36자) → "틀린 토큰"  
- B-3: 통 번호 경로 int32 넘음은 전에는 404 `CONTAINER_NOT_FOUND`였으나 명세 `ContainerId` `format: int32`에 맞춰 400으로 바꿈  
  (가디언 M145 기대 바뀜). P09 통 번호 넘침은 전에는 400 `OUT_OF_RANGE`, 내 메뉴 번호 넘침은 500이었음

### BF-2. B-1 손계산 대조 (판 12-11 ~ 12-13, 판 끝 12-14 00:00, 확정 마감 12-14 08:00)

| 시험 | 흐름 | 확정 (만든·먹음·못 먹음·버림·빈칸) | 최신 |
|-----|-----|-----|-----|
| 재현 1 | 1 먹음·2 못 먹음·3·4 빈칸 → 09:00 3 늦은 먹음 → 메우기 1 못 먹음(건너뜀)·4 먹음 | 4·2·1·0·1 = 0.5 | 4·3·1·0·0 = 0.75 (화면 P20도 0.75) |
| 재현 2 | 빈칸 2 → 08:01 1 늦은 먹음 → 메우기 2 못 먹음 | 2·0·1·0·1 = 0 | 2·1·1·0·0 |
| 되돌리기 | 1 먹음·2·3 빈칸 → 마감 뒤 1 되돌리기 → 메우기 1 못 먹음·2 먹음·3 못 먹음 | 3·2·1·0·0 (1은 마감 때 먹음 그대로) | 3·1·2·0·0 |
| 상함 + 메우기 | 1 먹음·2 못 먹음·3 빈칸 → P19 2 상함이 보임 → 메우기 3 먹음 | 3·2·1·0·0 | 3·2·0·1·0 |
| 상함 + 마감 전 늦은 체크 | 00:30 마침 → P19 2 상함 → 07:00 도착 3 먹음 | 3·2·1·0·0, 제때 다 체크 참 | 3·2·0·1·0 |
| 섞임 5통 | 아래 글 | 5·2·1·1·1 = 0.4 | 5·2·2·1·0 = 0.4 |
| 회사 집계 VIEW | 재현 1 판 | `company_metrics_monthly` 12월 v1.0: made 4·eaten 2·blank 1·완료율 0.5 | - |

- 섞임 5통 흐름: 00:10 모두 빈칸으로 마침 → 07:00 1 먹음 (마감 전 도착) → 07:30 메우기 2 못 먹음 →  
  09:00 3 먹음·1 되돌리기 (마감 뒤 도착) → 10:00 메우기 1 못 먹음·3 (건너뜀)·4 먹음·5 상해서 버림.  
  확정: 1 먹음 (뒤 되돌리기는 최신만)·2 못 먹음·3 빈칸·4 먹음·5 버림  

### BF-3. 결정 반영 (D-42 ~ D-46)

- D-42 P03 회원 없음 → 200 규칙 1  
  - `GetPlanGuideUseCase`: `find_by_sub`가 None이면 `GuideBasis(has_ended_plan=False)` → 규칙 1·기준 통 수 null·  
    진행 중 판 null. 회원은 만들지 않음 (읽기만)  
  - 시험: 통합 1개 (옛 401 시험을 200으로 바꿈, 회원 0줄 확인) + 단위 1개  
- D-43 뒷정리 대기 줄 = 탈퇴 표시  
  - `PendingCleanupRepository.exists_by_sub` 더함. `StartPlanUseCase`(새 인자 `cleanups`)는 회원 없음 + 대기 줄 있음이면  
    `MemberNotFoundError` 401 (동의 검사 앞, 회원·판 안 만듦)  
  - P16: Cognito 지움·이미 없음이어도 줄을 남김 (실패 때만 시도 횟수·마지막 시도 때)  
  - 아침 작업 4단계: 지움·이미 없음 + `PendingCleanup.can_release` (처음 남긴 때 ≤ 지금 − 설정 분)일 때만 지움.  
    그 밖에는 시도 횟수만 남기고 다음 날 다시. 오래 남음 경고는 Cognito 실패 때만  
  - 설정 값: `rule-config` `withdrawalMarkerHoldMinutes` 60 (가정, 접근 토큰 유효 시간). `RuleConfig`·`CleanupRules`·  
    `config/rule-config.local.json`·`tests/unit/test_rule_config.py`에 더함  
  - 시험: 통합 5개 새로 (탈퇴 뒤 P06 401, 동의 없어도 401, 다른 sub 가입, 1시간 안 남김, 설정 값 30분) +  
    P16 기존 2개 기대 바꿈 (줄 0 → 1) + 단위 1개  
- D-45 P22 지난 예정일, P20 `minDays`  
  - `NextSchedule.min_days`(max(1, 오늘 − 마친 날))·`is_same_days`·`is_past`  
  - `SetNextScheduleUseCase` 차례: 범위 → 같은 값(200 바뀜 없음) → 지난 날 400 `OUT_OF_RANGE` `context.minDays`,  
    문구 "n일부터 정할 수 있어요"·까닭 "예정일이 오늘 이후가 되게 n일 이상이어야 함" (명세 예시). 오늘은 받음  
  - `OutOfRangeError`에 `context` 인자 더함. P20 `NextScheduleSummary.min_days`·`NextScheduleSummaryDto.min_days`  
  - 시험: 통합 6개 (지난 날 400 `minDays` 2, 오늘 200, 같은 값 지난 날도 200, 범위가 먼저, P20 1·4) +  
    명세 검사 도구 시험 본문에 `minDays` 더함 (yaml이 required로 바뀌어 빨강이던 것)  
- D-46 달력은 판 안에서 누른 바꿈만  
  - `find_calendar`·`find_calendar_day`에 `method IN (AT_THE_TIME, CORRECTION)` (`CALENDAR_METHODS`)  
  - 시험: 통합 1개 (메우기·상함·결과 고치기 날 빠짐, 판 안 고침 날은 남음)  
- D-44·D-47: 코드 변경 없음  

- 가디언 다시 시험 때 기대가 바뀌는 줄: M70·M273(P03 200), M145(통 번호 int32 넘음 400), M286·M287(P06 탈퇴 뒤 401),  
  M268 뒤 `pending_cleanups` 1줄, M241(P22 지난 날 400), M261(메운 날 빠짐)

### BF-4. 실제 실행 확인

- `python -m uv run pytest` 전체 741개 통과 (685 → 741, 마지막 수정 뒤 한 번, 9분 29초)  
  - 중간 전체 실행(2 실패)에서 D-45로 기대가 바뀐 기존 시험 2개를 고침: P20 `nextSchedule`에 `minDays` 1,  
    P22 "보낼 날이 오늘보다 앞" 시험은 지난 예정일(1일 → 12-06) 대신 오늘 예정일(7일 → 12-12)로 같은 갈래를 봄  
- 빨강 확인: 새 시험을 고치기 전에 실제로 돌려 실패를 봄. B-1 확정 값 7개 (예: 재현 1 확정 4·3·1·0·0 ≠ 기대 4·2·1·0·1),  
  B-2 500·`MEMBER_NOT_FOUND`, B-3 500·`planId` 오류 빠짐, D-42 401, D-43 `CONSENT_REQUIRED`·줄 0·`deleted` 2,  
  D-45 200·`minDays` 없음, D-46 메운 날 포함. P09 본문 2갈래는 제한을 잠시 뺀 상태에서 `OUT_OF_RANGE`·500으로 빨강 확인  
- `ruff check .`·`ruff format --check .` 통과, `prep-service/src`·`common/src` TODO·FIXME·HACK 0건  
- 서비스는 띄우지 않음 (run-local 안 건드림). 8080 경유 확인은 가디언 다시 시험 몫. TestClient 통합 시험으로 상태 코드만 확인  
- 함께 알릴 것: `tests/unit/test_api_schema_check.py`의 맞는 본문에 `minDays`를 더함 (아키가 yaml에 required로 더해  
  고치기 전부터 빨강이었음). 가디언 시험 도구(`tests/data/`)의 기대 값은 고치지 않음

## v1.1 백B (2026-12-15)

반 챌린지·사진·완주 판정 (dev-plan 15-5 백B 6개 항목). 코드는 `prep-service/src/mealprep/prep/challenge/`  
(controller·usecase·domain·gateway 4층, 판 칸과 같은 방식)이고 판 칸은 지정된 줄만 고침.  

### 한 일

- B-1 0003 마이그레이션·표 모델·저장소·도메인  
  - `alembic/versions/20261215_0003_challenge_photos.py`: 설계 9-2 문장 그대로 + 아래 "설계와 다른 점" 1건  
  - 도메인: 초대 번호(31자 · 6자리 · `secrets`), 챌린지 만들기 규칙(1 ~ 14일, 시작일 오늘 ~ +30일), 순위(곱셈 비교, 같으면 같은 순위),  
    완주 판정(만든 통 > 0 이고 빈칸 0), 사진 규칙(`PhotoRule`)  
- B-2 P30 만들기 · P24 초대 번호 찾기 · P25 참여 · P31 내 목록 · P27 그만두기  
- B-3 P26 반 화면(참여 중인 사람만, 완료율 → 먹은 통 순, 판 없음은 맨 아래)  
- B-4 P06 묶기(참여 뒤 첫 판, 첫 먹을 날이 기간 안일 때만) · P01 `challengeId`·`challengePhotoRequired` · 판 끝 완주 남기기  
  - P06은 회원을 만들지 않음(없으면 401 `MEMBER_NOT_FOUND`), `memberCreated`는 늘 false, 본문 `consent`는 받아도 무시  
- B-5 P32 먹음 + 사진 · P33 사진 목록 · P34 사진 한 장 · P11·P18 사진 규칙(없으면 409 `PHOTO_REQUIRED` + `containerIds`)  
  - 사진: JPEG만, 1MB, 긴 쪽 1080 이하, Pillow로 다시 저장(EXIF 없음), `{해시 32자}/{uuid}.jpg`, 폴더는 `PHOTO_STORAGE_DIR`  
- B-6 탈퇴 때 사진 폴더 지우기(실패해도 204, 아침 작업 뒷정리 단계가 같은 폴더를 다시 지움) +  
  아침 작업 새 단계 `END_CHALLENGE_PERIOD`(끝날이 지난 참가마다 끝남 기록 1줄, 판 끝 판정 다음 차례)  

### 바꾼 파일

- 새로: `prep/challenge/` 전체, `alembic/versions/20261215_0003_challenge_photos.py`,  
  시험 `tests/unit/test_challenge_domain.py`·`test_challenge_photo.py`, `tests/integration/challenge/`(conftest·support·  
  `test_challenge_api.py`·`test_photo_api.py`·`test_migration_0003.py`)  
- 판 칸(내 줄만): `change_container_status.py`(사진 규칙·`apply_change` 공개)·`fill_blanks.py`·`get_today.py`·`judge_plan_end.py`·  
  `start_plan.py`(회원 안 만듦 + 묶기)·`plan_router.py`·`dto.py`(`challengeId`·`challengePhotoRequired`, 동의 값 선택)  
- 공유: `settings.py`(사진·챌린지 설정), `wiring.py`·`main.py`(라우터·조립), `worker/__main__.py`(새 단계),  
  `member/usecase/withdraw_member.py`·`retry_withdrawal_cleanup.py`(사진 폴더), `config/rule-config.local.json`,  
  `.env.example`(끝에 챌린지 사진 블록), `tests/unit/test_plan_usecases.py`(P06 기대: 회원 안 만듦)  

### 설계와 다른 점·알릴 것

- 0003이 멱등 키 `operation` 허용 목록에 `createChallenge`를 더함(P30이 같은 틀을 쓰는데 목록에 없어 INSERT가 막힘).  
  0002의 `convertTrialToMember`는 지키며 내림 때는 `createChallenge` 줄을 먼저 지우고 0002 목록으로 되돌림(시험으로 확인)  
- `python-multipart`가 설치돼 있지 않아 P32는 표준 라이브러리 `email`로 multipart를 읽음. 본문이 설정 크기 + 64KB를 넘으면  
  읽기 전에 413. 외부 묶음을 더하면 `Form`·`UploadFile`로 바꿀 수 있음  
- 명세 검사 도구(`prep_api_schema`)는 `allOf` 스키마의 맨 위 칸 목록을 못 읽어 `CreateChallengeResponse`·`JoinChallengeResponse`·  
  `EatenPhotoResponse`는 "명세에 없는 칸" 알림만 빼고 검사함  
- 참여한 챌린지가 끝나도 반 화면은 계속 보임(명세: JOINED 본인). 몇 일 남기는지는 `CHALLENGE_BOARD_KEEP_DAYS`가 오늘 화면(`challengeId`)에만 씀  
- `tests/integration/test_initial_migration.py`의 표 수·HEAD 기대는 0002·0003이 더해져 백A·메인이 고침(이번에 건드리지 않음)  

### 안 한 것

- P12·P21(명세에 있지만 이 저장소에 없음)의 사진 규칙, P20 `challengeCompleted`(여전히 None), 서비스 띄워 curl 한 바퀴(통합 시험으로 대신)  
- 사진 폴더 용량·정리(운영 볼륨), nginx 업로드 한도(배포 칸)  

## v1.1 백A (2026-12-15, 데브-백)

dev-plan 15-5 백A 작업 A-1 ~ A-4. 입력: dev-plan 15장, prep-service-api.yaml(A01 ~ A06·P28·P29), DB 설계 9-1,  
v1.1-사용자팀결정-20261215.md

### 한 일

- A-1 DB·의존성  
  - `20261215_0002_auth_accounts.py` (down_revision `20261212_0001`): 14세 확인 칸·제약 빼기, 계정 칸 8개와 제약 더하기,  
    `trial-{UUID}` 옛 행에 `legacy_claimable` 표시, `auth_sessions` 표 만들기. 되돌리기 있음  
  - 설계 빈틈 보정: `ck_idempotency_records_operation`에 `convertTrialToMember` 더함 (P28이 멱등 키를 쓰는데 허용 목록에 없어  
    500이 났음). 백B 0003 목록에도 들어간 것을 확인함  
  - `pyproject.toml`·`uv.lock`: PyJWT 2.15.1, argon2-cffi 25.1.0, pillow 13.0.0 (`==` 고정). argon2id가 Python 3.15에서 돌아  
    scrypt 대체는 안 씀  
  - 회원 Row·도메인: `over14_confirmed` 삭제, `AccountType`·`account_type` 더함
- A-2 API  
  - `prep/auth/` (Clean 4겹): A01 가입, A02 로그인(5회 연속 실패 시 10분 잠금 429 `LOGIN_LOCKED`), A03 체험판, A04 토큰 갱신  
    (갱신 토큰은 돌려쓰기, DB엔 SHA-256만), A05 로그아웃, A06 v1.0 체험 번호 옮기기, P28 체험 → 회원 변환(멱등), P29 내 계정  
  - 접근 토큰 JWT HS256 30분(iss·aud·typ 포함), 갱신 토큰은 HttpOnly 쿠키 `mr_refresh` (Path `/api/auth`, SameSite Strict, 90일)  
  - P16 탈퇴가 갱신 쿠키를 지움. 서명 키는 `AUTH_TOKEN_SECRET`(32바이트 이상)으로만 받음, 코드에 값 없음  
  - P28·P29는 설계상 member 쪽이지만 같은 계정 모듈이라 `build_auth_router` 한 곳에 둠 (경로·응답은 명세 그대로)
- A-3 auth-verifier  
  - `local_token.py`(`LocalTokenVerifier`): 머리글 모양 → HS256만 → 서명 → 만료·발급 시각(오차 60초) → iss·aud → `typ=access` → sub 모양  
  - `AUTH_VERIFIER_MODE=local-token`(기본)·`cognito` 둘 다 지원. 모드별 필수 설정 검사. 로컬 실행 땐 뿌리 `.env`를 읽고 시험에선 끔
- A-4 진입점·로컬 기동  
  - 배포 게이트웨이(`deployment/compose`): `auth_request` 방식 켬, `dev_sub` 길 없앰, `/api/auth/` 요청 수 제한(분당 30·버스트 20),  
    초대 경로 제한(분당 30·버스트 10), 사진 올리기 경로만 본문 2m, auth-verifier 서비스·`photo-data` 볼륨(prep-service·worker),  
    env 예시 갱신. 공통 부분은 `snippets/prep-protected.conf`로 뺌  
  - 로컬 게이트웨이(`docker/gateway/default.conf.template`·`docker-compose.yml`): 같은 규칙, CORS `Allow-Credentials: true`  
  - `tools/run-local.py`: `auth-verifier`(`AUTH_VERIFIER_PORT`) 추가  
  - 뿌리 `.env`(git 미추적)를 v1.1 값으로 맞춤: `AUTH_MODE=token`, 처리방침 `2026-12-15`, 서명 키 새로 만듦(값은 적지 않음),  
    `COGNITO_*`·`DEV_LOGIN_PROVIDER`·`OAUTH_REDIRECT_URI` 줄 지움. `.env.example`도 같은 방향으로 고침

### 바뀐 파일

- 새로: `prep-service/src/mealprep/prep/auth/**`, `prep-service/alembic/versions/20261215_0002_auth_accounts.py`,  
  `auth-verifier/src/mealprep/auth_verifier/local_token.py`, `deployment/compose/snippets/prep-protected.conf`,  
  시험 `prep-service/tests/unit/test_auth_{domain,gateway,usecases,settings}.py`,  
  `tests/integration/test_{auth_api,migration_0002}.py`, `auth-verifier/tests/test_local_token.py`
- 고침: `prep/main.py`·`settings.py`, `prep/member/**`(over14 삭제·`account_type`·P16 쿠키 지움), `tests/conftest.py`·`integration/conftest.py`·  
  `data/seed.sql`·`test_initial_migration.py`(0001 고정 + 끝나면 head로), auth-verifier `main.py`·`settings.py`·시험,  
  `deployment/compose/**`, `deployment/container/Dockerfile-backend`(`/data/photos`), `docker/gateway/`, `docker-compose.yml`,  
  `tools/run-local.py`·`tools/tests/test_run_local.py`, `.env.example`
- 다른 사람 파일에 닿은 것: 백B의 `20261215_0003_challenge_photos.py`에 `ruff format`이 줄 모양만 바꿨을 수 있음 (내용 변경 없음)

### 시험 (실제로 돌린 것)

| 명령 | 결과 |
|------|------|
| `pytest prep-service/tests/unit/test_auth_*.py` | 통과 (도메인 23·게이트웨이 5·유스케이스 33·설정 6) |
| `pytest prep-service/tests/integration/test_auth_api.py` | 46 통과 |
| `pytest prep-service/tests/integration/test_migration_0002.py test_initial_migration.py` | 12 통과 |
| `pytest auth-verifier/tests` | 97 통과 |
| `pytest tools/tests` | 46 통과 |
| `pytest prep-service/tests` 전체 (14분 15초) | 711 통과, 13 실패 (아래, 모두 백B 영역) |
| `ruff check`·`ruff format` (auth-verifier·auth·member·0002) | 통과 |
| TODO·FIXME·HACK (내 파일) | 0건 |

- 진입점 curl (http://127.0.0.1:8080, run-local 3개 서비스 + 게이트웨이 컨테이너)  
  - 가입 201 + `Set-Cookie: mr_refresh; HttpOnly; Path=/api/auth; SameSite=strict`, `Cache-Control: no-store`, 응답에 `Allow-Credentials`  
  - 가입·로그인으로 받은 토큰 → `GET /api/prep/members/me/profile` 200 (A·B 각자 자기 계정), `GET /api/prep/today` 200  
  - 토큰 없음 401, `Bearer dev-...` 401, 서명 변조 401 (모두 `{"message":"Unauthorized"}`)  
  - 토큰 A + 위조 `X-Mealprep-User-Sub: someone-else` → 여전히 A 계정 (덮어쓰기 확인)  
  - 갱신 쿠키로 `POST /api/auth/token/refresh` 200 두 번 연속 (돌려쓰기)  
  - `/api/auth/token/refresh` 60번 연타 → 401 25 + 429 35 (요청 수 제한 켜짐)  
  - 배포 설정은 `nginx -t`(upstreams + gateway-locations) 문법 통과만 확인. 배포 VM에는 올리지 않음

### 전체 시험 실패 13개 (내 영역 아님, 고치지 않고 알림)

- `challenge/test_challenge_api.py` 4개, `test_meal_check_plan_end_api` 1·`test_next_plan_notification_withdrawal_api` 2개:  
  백B가 아침 작업에 `END_CHALLENGE_PERIOD` 단계를 더해 기존 단계 차례 기대와 어긋남, 챌린지 시험은 백B 진행 중  
- `test_start_plan_api` 5개·`test_..._withdrawal_api::test_D43_...` 1개: P06 첫 가입 경로가 401을 돌려줌 (14세 확인 · 첫 가입 폐지, D-60 백B 몫).  
  기대를 새 규칙(401 또는 P28 가입 뒤 호출)으로 고쳐야 함

### 하지 않은 것

- 배포 VM 반영·인증서·EKS/Fargate: 이번 범위 아님
- 가입 화면 연동 확인: 프론트A 몫 (A-4 알림 보냄)
- P06의 옛 첫 가입 코드 (`Member.sign_up`, `SignupConsentRecord`)는 백B가 지울 때까지 남김
- 사진 저장 폴더 `PHOTO_STORAGE_DIR` 설정 값 읽기는 백B 쪽 (compose 볼륨·env 예시만 준비함)

### 실제 실행 확인 (2026-12-15)

- 시험 DB: 별도 `prep_test_b` (`TEST_DATABASE_URL`을 이 DB로 지정, 사진 폴더는 시험마다 임시 폴더)  
- `python -m pytest prep-service` 전체 762개 통과·0 실패 (15분 1초, 마지막 코드 수정 뒤 한 번)  
  - 새 시험: 단위 61개(`test_challenge_domain.py` 42 + `test_challenge_photo.py` 19), 통합 `tests/integration/challenge/` 36개  
    (`test_challenge_api.py` 35개 중 P30·P24·P25·P31·P06 묶기·P11/P18 사진 규칙·P26·P27·한 바퀴, `test_photo_api.py` 19개,  
    `test_migration_0003.py` 1개: 내림 → 올림 + 허용 목록에 `convertTrialToMember`·`createChallenge` 둘 다 있음)  
  - 기대를 바꾼 기존 시험: `test_start_plan_api.py`(첫 가입 5개 → 회원 안 만듦 401 등), `test_next_plan_notification_withdrawal_api.py`
    (단계 차례에 `END_CHALLENGE_PERIOD`, D43 2개), `test_meal_check_plan_end_api.py`(기록 단계 이름 모음), `test_plan_usecases.py`  
  - 호환 껍데기 정리: `Member.sign_up`·`SignupConsentRecord`·`ConsentRequiredError` 지움 (`test_repositories.py`는 `Member(...)`로 직접 만듦)  
- `ruff check`·`ruff format --check` 통과, `prep-service` src·tests·alembic TODO·FIXME·HACK 0건  
- 게이트웨이(8080) 경유 한 바퀴 (prep-service만 다시 띄움, 가입 토큰 사용, 스크립트는 scratchpad의 `flow.py`):  
  가입 2명 → P30 201(초대 번호) → P24 200 → P25 201 → P06 201 `memberCreated=false`(둘 다 챌린지에 묶임) → P05 통 기록 →  
  P01 `challengeId`·`challengePhotoRequired=true` → P11 사진 없이 먹음 409 `PHOTO_REQUIRED` → P32 200(`photoId`, 통 EATEN) →  
  P26 200(반 화면) → P33 200(사진 1장) → P34 200 `image/jpeg`·`private, max-age=3600` → P31 200  
  - 로컬 개발 DB에 시험 챌린지·회원이 남음 (챌린지 3개, 이름 `host`·`mate` 숫자 닉네임)  

### 추가 (2026-12-15): P20 완주 표시 · P02 지난 판 목록

- P20 `challengeCompleted`: 참여 중 챌린지에 묶인 판이면 지금 통 상태로 셈(`judge_completion`, 빈칸 메우기 뒤에도 최신 값),  
  묶이지 않았거나 그만둔 참가의 판은 null (`get_plan_result.py`·`dto.py`·`wiring.py`)  
  - 시험: 통합 3개 (`test_challenge_api.py` P20: 상해서 버림 포함 완주 true, 빈칸 false → 메운 뒤 true, 안 묶임·그만둠 null)  
- 화면: `frontend/src/pages/review/ReviewResultPage.tsx`에 완주 카드 (true "챌린지 완주", false + 빈칸 남음 "이번 챌린지는  
  완주로 세지 못했어요 / 체크하지 못한 칸이 남았어요. 다음 챌린지에서 다시 해 봐요", false + 통 기록 없음 "다음 판은 만든 통 수부터  
  적어 봐요", null이면 안 보임). vitest 해당 파일 21개 통과(새 4개). 전체 vitest 319개 중 318 통과·1 실패  
  (`PlanPage.challenge.test.tsx` 1개, 전체 병렬 때만 실패하고 그 파일만 돌리면 2개 통과 = 부하 흔들림, 프론트B 파일이라 안 고침)  
- P02 `GET /api/prep/plans?status=ended` (F-3): 본인의 끝난 판만, 시작 날 최근 순(같으면 판 번호 큰 쪽), 개수 제한 없음.  
  `status`가 `ended`가 아니거나 빠지면 400, 회원 없음 401. 응답 `{plans:[{planId, startDate, endDate, menuNames, madeCount,  
  eatenCount}]}` (`endDate` = 판 결과의 끝난 날, yaml `EndedPlanSummary`에 필수로 더함, swagger-cli validate 통과)  
  - 시험: 통합 2개 (`test_photo_api.py` P02: 정렬·본인만·진행 중 제외·메뉴 겹침 없음·숫자·endDate / 빈 목록·400·401)  
- 바꾼 뒤 확인: 단위 전체 + `test_plan_guide_calendar_api`·`test_meal_check_plan_end_api` 포함 437개 통과, ruff 통과.  
  prep-service 재시작 2회(P20 한 번 + P02 한 번), 게이트웨이 경유 P02 200 확인  

### 가디언 e2e 결함 2건 고침 (2026-12-15, 고치기 1회)

- D-1 큰 사진이 진입점에서 HTML 500 (1MB 넘는 사진)  
  - 까닭: `auth_request` 하위 요청이 원래 요청의 본문 크기(`Content-Length`)를 `/_auth_verify` location의 기본 1m 제한으로 따로 검사함  
  - 고침: `/_auth_verify`에 `client_max_body_size 0;` (본문은 원래 안 넘김. 실제 제한은 받는 location이 정함).  
    로컬 `docker/gateway/default.conf.template`·배포 `deployment/compose/snippets/gateway-locations.conf` 양쪽  
  - 덤: 진입점 413이 nginx HTML로 나가 `error_page 413 = @too_large` (`{"message":"Payload Too Large"}` JSON) 더함  
  - 확인(curl, 게이트웨이 1회 재시작): `meal-big.jpg`(1.18MB) → 413 `PHOTO_TOO_LARGE` JSON(prep-service),  
    2.3MB → 진입점 413 JSON, 토큰 없음 + 큰 사진 → 401. 배포 설정은 `nginx -t` 통과
- D-3 P30 `name`이 빈 글자·공백만이면 201  
  - 고침: `CreateChallengeRequest.name`에 `min_length=1` + 공백만 거절 검사. 빠짐·null만 기본 이름 (명세 minLength 1)  
  - 시험: `test_challenge_api.py`에 입력 범위 밖 400 2갈래(빈·공백만)와 빠짐·null 기본 이름 2개 더함 → 파일 42개 통과  
  - 확인(curl, prep-service 1회 재시작): `""`·`"  "` 모두 400 `VALIDATION_ERROR`

## v1.1 두 번째 피드백: 메뉴 그림 열쇠·프로필 사진·챌린지 달력 (2026-12-15, 데브-백)

- 입력: `dev-plan.md` 15-11 (D-71 ~ D-85, BG-1 ~ BG-4, TC-141 ~ TC-161), `prep-service-api.yaml` 1.2.0 (P35 ~ P39),  
  `prep-service-schema.md` 9-3. 차례: BG-1 → BG-2 → BG-4 → BG-3, 시험을 함께 씀  
- BG-1 `alembic/versions/20261215_0004_profile_menu_images.py`: 9-3 올리기 7문장·되돌리기 6문장을 원문 그대로 옮김  
  (`members.profile_avatar_key`, 표 `profile_photos`, `my_menus.image_key`, `containers.menu_image_key`).  
  `MemberRow`·`ProfilePhotoRow`·`MyMenuRow`·`ContainerRow`에 칸을 더함. 줄 채우기 없음 (옛 메뉴·회원은 NULL)  
- BG-2 메뉴 그림 (D-82 ~ D-84): 열쇠는 모양(`^[a-z][a-z0-9-]{0,29}$`)만 검사 (`mealprep.common.schema.IMAGE_KEY_PATTERN`,  
  DTO `ImageKey`). `MyMenu`·`ContainerMenu`에 `image_key`, 통을 기록할 때 내 메뉴의 열쇠를 통에 복사.  
  P07 요청·응답, P09·P10 등 `ContainerMenu` 응답 전부, P01 `plan.myMenus[].imageKey`·`challengeBound`, P02 `menus`(`menuNames`와 같은  
  차례·개수, 이름이 같으면 앞선 통의 그림), P05 `menuImageKey`. 멱등 기록에서 되살릴 때 `image_key`가 없으면 null  
  - `challengeBound`(D-85): `ChallengePlanQuery.is_bound(plan_id)` 새 약속, 참가 줄에 판이 묶여 있으면 JOINED·QUIT 모두 true  
- BG-4 달력 (D-77 ~ D-81): `challenge/usecase/get_challenge_calendar.py`, 저장소 한 문장 2개(참여자·먹은 통).  
  먹은 통 문장은 참가의 `plan_id`에서만 시작함(9-3 문장 그대로) → 묶이지 않은 판의 메뉴 이름은 조인에 들어올 길이 없음.  
  P26 `participationId`·`profile`, P33 `participationId`·`profile`·`menuImageKey`도 같은 저장소에서 채움 (회원 번호는 안 나감)  
- BG-3 프로필 (D-71 ~ D-75): 새 묶음 `prep/profile/` (domain·usecase·gateway·controller·`wiring.py`).  
  P35 그림 고르기(사진 줄·파일도 같이 지움), P36 사진 올리기(올릴 때마다 새 번호), P37 지우기(체험판도 200), P38 보기.  
  사진 검사·저장은 챌린지 사진의 `PillowPhotoChecker`·`LocalPhotoStorage`를 상한만 프로필 값으로 다시 씀 (폴더도 같음 →  
  탈퇴 때 폴더째 지우는 코드 그대로). 회원 줄을 `FOR UPDATE`로 잠가 같은 사람의 동시 올리기를 차례로 처리.  
  P29 `profile` 추가 (`GetMyAccountUseCase`에 `ProfileReader`), 로그인 응답(A01 ~ A06)에는 안 넣음  
- 설정: `PROFILE_PHOTO_MAX_BYTES=524288`·`PROFILE_PHOTO_MAX_EDGE_PX=512` → `settings.py`·`.env.example`·  
  `deployment/compose/env.example/prep-service.env`·로컬 `.env`. 진입점은 고치지 않음 (본문 512KB + 여유 64KB가 전체 1m 안,  
  새 경로는 `/api/prep/` 보호 location을 그대로 지남)  

### 시험·확인 결과 (실제 실행)

- 새 시험 71개: 단위 `test_profile_usecases.py` 16·`test_challenge_calendar.py` 5, 통합 `profile/test_profile_api.py` 22·  
  `challenge/test_calendar_api.py` 12·`test_menu_image_api.py` 14·`test_migration_0004.py` 2 (TC-141 ~ TC-161 대응, 이름에 번호 없음)  
- 기대를 바꾼 기존 시험 9개: 응답에 새 칸이 더해져 정확히 같은 본문을 비교하던 곳 (`test_auth_api.py` 2·P28 본문 1,  
  `test_menu_container_api.py` 3, `test_meal_check_plan_end_api.py` 1, `test_plan_guide_calendar_api.py` 1, `test_auth_usecases.py` 가짜 환경)  
- 전체 `pytest` 1회: 1151개 중 1146 통과 · 5 실패 (전부 위 정확 비교 시험), 고친 뒤 그 5개만 다시 돌려 통과.  
  고친 뒤 전체를 한 번 더 돌리지는 않음. `ruff check`·`ruff format --check` 통과  
- 로컬 DB `migrate`(0003 → 0004) + prep-service 1회 재시작. 8080 경유 curl(스크립트 `bg_flow.py`):  
  P35 200 · P36 200(`photoId`) · P38 본인·같은 반 200 `image/jpeg`, 다른 사람 404 `PHOTO_NOT_FOUND` · 512KB 넘음 413 ·  
  P29 `profile` · P30/P25 · P06 · P07 201(`imageKey: m-jeyuk`) · P09 `menu.imageKey` · P32 200 · P39 먹은 날·사람·통 · P26·P33 새 칸  
- 못 본 것: 8080 경유 P38의 `Cache-Control` 머리글(앱 안 시험에서는 확인, 진입점 응답에서는 안 보였음), 화면 연결,  
  배포용 compose 재빌드, 동시 올리기 경합 시험(잠금만 둠)  

## H-1 진행 중 판 바로 연결 (2026-12-15, 데브-백)

- 바뀐 규칙 (D-63 → D-86 ~ D-90): P30 만들기·P25 참여(다시 참여 포함)에서 진행 중 판의 먹을 날이 챌린지 기간과 하루라도 겹치면  
  같은 트랜잭션에서 묶음. 겹치지 않으면 안 묶고 `countsFromNextPlan` true(진행 중 판이 있을 때만). 판 시작(P06) 길은 그대로  
- 코드: `ParticipationRepository.link_active_plan`(새)·`Challenge.overlaps`(새), `create_challenge.py`·`join_challenge.py`가 부름.  
  그만둔 참가에 묶인 판은 옛 줄 `plan_id`를 비우고 옮김 (참여 중인 다른 참가에 묶인 판은 안 옮김)  
- P01: 통마다 `challengePhotoId`(`ChallengePlanQuery.photo_ids`), 챌린지 밖 판은 null. yaml 반영, swagger-cli 4.0.4 검사 통과  
- P11: 이미 EATEN인 통의 "먹음"은 사진 검사 없이 무시(연결 전에 먹은 통). P32의 이미 EATEN 통은 사진만 바뀌고 날짜·이력 그대로
- 새 시험 `tests/integration/challenge/test_plan_link_api.py`


### H-1 시험·확인 결과 (실제 실행)

- 새 시험 14개 `test_plan_link_api.py` (통합): 만들기·참여 연결, 겹치지 않음, 진행 중 판 없음, 끝난 판 안 묶음, 앞서 먹은 통 셈(반 화면·달력),  
  연결 뒤 새 먹음 사진 필수, 이미 먹은 통에 사진 올려도 날짜·이력 그대로, P01 `challengePhotoId`, 그만둔 챌린지 → 새 챌린지 옮김,  
  JOINED에 묶인 판은 안 옮김, 연결 안 된 판 이름·사진 안 샘. 기존 시험 기대값은 바꿀 곳 없이 통과(173개 관련 묶음 통과)  
- 전체 `pytest` 1회: 856 통과 · 0 실패 (18분 50초), `ruff check`·`ruff format --check` 통과, swagger-cli 4.0.4 yaml 통과  
- prep-service 1회 재시작(PID 4952, health 200). 로컬 DB 일회용 연결 스크립트(저장소에 안 남김): 참가 362(챌린지 201, 회원 1012)가  
  판 619(IN_PROGRESS, 12-15 ~ 12-18)에 연결됨을 DB 조회로 확인. 사용자 기록은 지우거나 바꾸지 않음  
- 못 본 것: 화면 연결(실제 브라우저), 배포 환경, 동시에 만들기·판 시작이 겹치는 경합 시험(회원 줄 잠금만 의존)
