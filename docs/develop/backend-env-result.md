# 백엔드 환경 구성 결과 (develop Phase 1 / Step 2)

- 작성: 데브-백 / 2026-12-12  
- 가이드: `{NPD_PLUGIN_DIR}/resources/guides/develop/backend-env-setup.md` (Java·Gradle 기준 → Python·uv로 바꿔 적용)  
- 입력: `docs/develop/dev-plan.md` (결정 표, 1·10-1·10-5·10-6장), `docs/design/class/package-structure.md`,  
  `docs/design/database/prep-service-schema.md`  
- 독자: Phase 2 백엔드 구현 에이전트, Step 6 실행 프로파일(`tools/run-local.py`) 작성자

## 1. 가이드 용어 바꿔 읽기

| 가이드 (Java) | 이번 결과 (Python) |
|-------------|----------------|
| Gradle Wrapper | uv 0.13.14 (`python -m uv`) + 뿌리 `.python-version` (3.15) |
| `settings.gradle` | 뿌리 `pyproject.toml` `[tool.uv.workspace] members` |
| `libs.versions.toml` | 묶음별 `pyproject.toml`의 `==` 고정 + 뿌리 `uv.lock` 1개 |
| `application.yml` | `pydantic-settings` 설정 클래스 (값은 환경 변수, 로컬은 뿌리 `.env`) |
| common 모듈 | `common/` 묶음 `mealprep-common` → 패키지 `mealprep.common` |
| `./gradlew common:compileJava` | `ruff check` + `python -m compileall` + `pytest` |

## 2. 만든 구조

```text
mealprep/
├── .python-version                 ← 3.15
├── pyproject.toml                  ← 가상 뿌리: 작업공간 members 3개, dev 묶음(pytest·httpx2·ruff), pytest·ruff 설정
├── uv.lock                         ← 잠금 파일 1개 (75 묶음)
├── common/                         ← mealprep-common
│   ├── pyproject.toml
│   ├── src/mealprep/common/
│   │   ├── schema.py               ← CamelModel
│   │   ├── errors.py               ← FieldError, ErrorResponse, ApiError + 갈래 6개
│   │   ├── time.py                 ← Clock, SystemClock, FixedClock, KST 날짜 셈
│   │   ├── config/                 ← provider·settings·parameter_store·local_file(D-10)·factory
│   │   └── web/                    ← error_handlers·auth·request_logging·logging_setup·health·app_factory
│   └── tests/                      ← test_schema·errors·time·config·web
├── prep-service/                   ← mealprep-prep
│   ├── pyproject.toml
│   ├── alembic.ini                 ← ASCII만 (아래 5장 1번)
│   ├── alembic/env.py, script.py.mako
│   ├── alembic/versions/20261212_0001_initial_schema.py
│   ├── src/mealprep/prep/
│   │   ├── main.py                 ← create_app, DatabaseHealthCheck, RuleConfigHealthCheck
│   │   ├── settings.py             ← DatabaseSettings(Alembic용), PrepSettings
│   │   └── shared/db.py            ← Base(스키마 prep), build_engine, DatabaseSessionFactory
│   └── tests/                      ← conftest, unit/test_settings, api/test_health, integration/
└── recipe-service/                 ← mealprep-recipe
    ├── pyproject.toml
    ├── src/mealprep/recipe/        ← main.py(create_app), settings.py(RecipeSettings)
    └── tests/                      ← conftest, unit/test_settings, api/test_health
```

- `src/mealprep/`에는 `__init__.py` 없음 (이름 공간 패키지, package-structure 1장). 빌드 도구는 `uv_build`  
- 패키지 경로는 Java 표준 `com.{ORG}.{ROOT}` 대신 `mealprep.{서비스명}` (AGENTS.md design 진행상황 기록과 같음)

## 3. 고정한 패키지 버전

| 묶음 | 의존 (모두 `==` 고정) |
|-----|------------------|
| mealprep-common | fastapi 0.168.0, pydantic 2.14.4, pydantic-settings 2.16.4, boto3 1.44.23, tzdata 2026.6 |
| mealprep-prep | uvicorn 0.56.0, sqlalchemy 2.1.10, alembic 1.20.1, psycopg[binary] 3.3.10, |
|  | firebase-admin 7.8.0, tenacity 9.2.1 |
| mealprep-recipe | uvicorn 0.56.0, cachetools 8.0.5 |
| 뿌리 dev | pytest 9.2.0, httpx2 2.18.1, ruff 0.17.7 |

- dev-plan 10-5 확인 버전 그대로. HL 값이던 boto3 1.44·tenacity 9.2·cachetools 8.0·pydantic-settings 2.16은  
  실제 설치된 판(위 표)으로 고정  
- `tzdata`: Windows에는 시간대 자료가 없어 `ZoneInfo("Asia/Seoul")`에 필요  
- `httpx2`: Starlette 1.10이 시험 도구에서 `httpx` 사용을 더 이상 권하지 않는다는 경고를 내서 바꿈 (경고 0건 확인)

## 4. 공통 모듈 `mealprep.common` 요약

- `CamelModel`: 받기는 camelCase·snake_case 둘 다, 내보내기는 늘 camelCase  
- `ErrorResponse`·`ApiError` 갈래: 본문 늘 `{code, message, details, context}`  
  - 400 VALIDATION_ERROR · 401 UNAUTHORIZED · 404·409(이름은 던질 때 정함) · 500 INTERNAL_ERROR · 503  
- `ExceptionHandlers`·`ErrorPolicy`·`FieldErrorMapper`  
  - 요청 검사 실패 → 400 + 칸별 까닭 (`items[0].menuName`, 입력 값 넣지 않음)  
  - 없는 경로 404·안 받는 메서드 405도 같은 네 칸 모양  
  - 그 밖 예외 → 500. 로그에는 예외 종류·호출 위치만 (예외 문구에 SQL 값이 섞일 수 있어 안 남김)  
- `Clock`·`SystemClock`·`FixedClock`·KST 셈: 시각은 UTC 시간대 붙은 값, 날짜는 늘 Asia/Seoul.  
  시간대 없는 값 거절, 시험에서 시각 고정·`advance`·`set`  
- `BaseServiceSettings`: 환경 변수 이름 = 칸 이름 대문자 (dev-plan 10-6). `ENVIRONMENT`·`CONFIG_BACKEND` 필수.  
  뿌리 `.env`는 `uv.lock`이 있는 폴더에서 찾음 (서비스 폴더에서 실행해도 같은 파일)  
- `ConfigProvider`: 메모리 캐시 `CONFIG_REFRESH_SECONDS`, 다시 읽기 실패면 마지막 값, 한 번도 못 읽으면  
  `ConfigUnavailableError`  
- `LocalFileConfigProvider`(로컬 JSON 파일) / `ParameterStoreConfigProvider`(`PARAMETER_PATH` 아래 값 모두,  
  이름 = 경로 뒤, JSON이면 풂). 고르기는 `build_config_provider(settings)`  
- 로컬 대체 막기 (D-10): `ENVIRONMENT`가 local이 아닌데 아래 중 하나면 설정 만들기에서 실패 → 앱 시작 실패  
  - `CONFIG_BACKEND=local-file`, `COGNITO_BACKEND=local`, `FCM_BACKEND=log`, `CONTENT_BACKEND=local-file`  
  - 공급처 고르기(`build_config_provider`)에서 한 번 더 막음  
- `CurrentUserDependency`: `AUTH_SUB_HEADER`가 없거나 비면 401 UNAUTHORIZED.  
  회원 없음 401 MEMBER_NOT_FOUND는 Phase 2 회원 저장소 몫  
- `RequestLoggingMiddleware`·`JsonLogFormatter`: 요청 하나에 JSON 한 줄  
  - 남김: 메서드·경로 틀·상태·지연·요청 번호·앱 버전·sub 해시 앞 12자. 응답 머리글에 `X-Request-Id`  
  - 맞는 경로가 없으면 실제 경로 대신 고정 표시 (경로 안 값이 로그에 남지 않게)  
- `HealthRouter` (D-12): `/health` 늘 200 UP, `/health/ready`는 확인 하나라도 실패면 503 DOWN. OpenAPI 문서에 안 넣음  
- `AppFactory`: 로그 설정 → 앱(문서 경로는 local만) → 요청 로그 → 예외 처리기 → `/health` → 업무 라우터

- 서비스 쪽 설정 클래스  
  - `DatabaseSettings`: `DATABASE_URL`(필수, 비밀) + 연결 풀 5·넘침 5·풀 대기 3초·문장 5초·잠금 3초 (D-11, HL 6.5 4번).  
    `postgresql://` 주소는 psycopg 3 드라이버로 바꿔 씀. Alembic은 이 클래스만 읽음 (로그인·알림 설정 없이 돎)  
  - `PrepSettings`: 공통 + 저장소 + `AUTH_*_HEADER`·`COGNITO_*`·`FCM_*`  
  - `RecipeSettings`: 공통 + `CONTENT_*`·`S3_TIMEOUT_SECONDS`  
- 기본값: 시크릿·주소 없음. 비밀 아닌 조정 값(로그 수준·캐시 초·풀 크기·머리글 이름)만 dev-plan 10-6 로컬 값과 같게 둠  
- `app`은 처음 꺼낼 때 만듦(PEP 562 `__getattr__`) → 모듈 import만으로는 환경 변수를 읽지 않음, 시험은 `create_app(settings)`

## 5. Alembic 첫 리비전

- `20261212_0001`: `prep-service-schema.md` sql 블록 1 ~ 7을 문장 95개로 나눠 그대로 옮김 (블록 0·8 BEGIN·COMMIT은  
  Alembic 트랜잭션이 맡음). 원문과 공백 빼고 같은지 스크립트로 비교 → `identical_to_ddl True`  
- 문장은 `exec_driver_sql`로 보냄: 설명 문구 안 `08:00`을 SQLAlchemy `text()`가 묶음 값 자리(`:00`)로 읽는 문제를  
  실제로 겪어 피함 (검사 스크립트에서 같은 오류 재현됨)  
- 버전 표는 스키마 `prep` 안 (`version_table_schema`). `env.py`가 스키마를 먼저 만들고, 칸별 `gateway/rows.py`를 모두 읽음  
- 내리기: 조회 → 표 21개(CASCADE) → 함수 차례로 지움. 스키마·버전 표는 남김  
- 지켜야 할 것  
  1. `alembic.ini`는 ASCII만: Windows 한국어 환경에서 configparser가 cp949로 읽어 한글 주석이면 `UnicodeDecodeError` (실제 발생)  
  2. `--sql`(DB 없이 SQL 찍기)은 이 리비전에서 못 씀 (`exec_driver_sql`은 DB 연결이 있어야 함)

## 6. 실행한 명령과 결과

- 위치: 작업공간 뿌리 (Alembic은 `prep-service/`). `uv`는 `python -m uv`로 부름  
1. `uv sync` → `Resolved 75 packages`, mealprep-common·prep·recipe 3개 설치  
2. `uv lock --check` → `Resolved 75 packages in 3ms` (잠금 파일 최신)  
3. `uv run ruff check common prep-service recipe-service` → `All checks passed!`  
4. `uv run ruff format common prep-service recipe-service` → 5개 고침, 나머지 35개 그대로  
5. `uv run python -m compileall -q common/src prep-service/src prep-service/alembic recipe-service/src` → 오류 0  
6. `uv run pytest` → `99 passed in 19.68s`, 경고 0  
   - common 74 · prep 15 + 저장소 시험 2 · recipe 8  
7. `uv run --package mealprep-prep alembic upgrade head` (DB `prep`, Step 3 PostgreSQL 18.7)  
   - `Running upgrade  -> 20261212_0001`, 이어서 `alembic current` → `20261212_0001 (head)`  
8. DB 살펴보기 스크립트 (DB `prep`)  
   - 스키마 prep 표 22 (업무 21 + 버전 표), 조회 1, 함수 1, 색인 48 (부분 색인 8), 외래 키 23  
   - `job_records` 2줄 (MORNING·EVENING)  
   - 함수 검사: 맞는 값 True, 만든 통 0인데 완료율 0 → False  
9. `uv run pytest prep-service/tests/integration` (DB `prep_test`) → 2 passed  
   - 내리기(base) → 업무 표 0 → 올리기 → 표 21·조회 1·외래 키 23·처음 값 2줄  
10. `uv run --package mealprep-prep uvicorn mealprep.prep.main:app --port 8001 --no-access-log`  
    - `GET /health` → `{"status":"UP","checks":{}}` 200  
    - `GET /health/ready` → `{"status":"DOWN","checks":{"database":"UP","ruleConfig":"DOWN"}}` 503 (7장 1번)  
11. `uv run --package mealprep-recipe uvicorn mealprep.recipe.main:app --port 8000 --no-access-log`  
    - `GET /health` 200 UP, `GET /health/ready` 200 UP (확인 0개, 7장 4번)  
    - `GET /api/recipes/x` → 404 `{"code":"ROUTE_NOT_FOUND",...,"details":[],"context":null}`  

- 포트는 뿌리 `.env`의 `PREP_SERVICE_PORT`(8001)·`RECIPE_SERVICE_PORT`(8000)에서 읽어 넘김 (D-06)  
- 확인 뒤 띄운 서비스 프로세스는 모두 끔 (8000·8001 비었음 확인)  
- `.env` 값은 화면·문서에 찍지 않음 (키 이름만 확인)

## 7. 남은 것 (다음 단계·다른 팀원)

1. 규칙 설정 파일 없음: `RULE_CONFIG_FILE`(`config/rule-config.local.json`)이 없어 prep `/health/ready`가 503  
   (`ruleConfig` DOWN, DB는 UP) → Phase 2 `RuleConfig` 구현 때 파일과 모양을 함께 만듦  
2. 서비스 이름 겹침: 뿌리 `.env`의 `SERVICE_NAME`이 하나라 recipe를 그대로 띄우면 로그에 `prep-service`로 찍힘  
   (실제 확인, `SERVICE_NAME=recipe-service`를 주면 바르게 찍힘) → Step 6 `tools/run-local.py`가 실행 단위마다  
   `SERVICE_NAME`을 넣음 (파이프·Step 3과 맞춤)  
3. 오류 이름 명세 밖: 없는 경로 404 `ROUTE_NOT_FOUND`·안 받는 메서드 405 `METHOD_NOT_ALLOWED`가 두 명세 enum에 없음  
   (HL 부채 6번과 같은 쟁점) → 아키가 enum에 더할지 정함. `ErrorPolicy` 값만 바꾸면 됨  
4. recipe `/health/ready` 확인 0개라 늘 UP → Phase 2 R1에서 `ContentHealthCheck`를 `create_app(health_checks=...)`에 넣음  
5. 이번에 안 만든 것: package-structure의 `wiring.py`, `shared/`의 unit_of_work·idempotency·events·web,  
   `worker/`, 칸별 폴더, `Dockerfile` → Phase 2 묶음 B1 ~ B6·R1, Dockerfile은 배포 단계  
6. `/health/ready` DB 첫 확인 약 2.1초 (첫 연결, 1회 관찰) → 관찰만. 반복되면 연결 시간 제한 설정을 따로 둘지 검토
