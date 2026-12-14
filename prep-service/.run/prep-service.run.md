# prep-service 실행 프로파일

- 가이드 산출물 `{service}/.run/{service}.run.xml`(IntelliJ Gradle) 자리를 이 파일로 대신함 (dev-plan D-33)  
- 실제 기동은 `tools/run-local.py`가 맡음. 이 파일은 명령·환경 변수 이름·포트만 적음  
- 환경 변수 값은 뿌리 `.env` 하나 (D-16, 목록은 `.env.example`·dev-plan 10-6). 여기에는 이름만 적음  
- 같은 코드의 두 실행 단위: `prep-service`(API, 백그라운드) + `prep-worker`(아침 작업, 앞에서 한 번)

## 1. 명령 (작업공간 뿌리에서)

| 할 일 | 명령 |
|------|------|
| 띄우기 | `python tools/run-local.py start prep-service` |
| 끄기 | `python tools/run-local.py stop prep-service` |
| 상태 | `python tools/run-local.py status` |
| DB 바꾸기 | `python tools/run-local.py migrate` (`alembic upgrade head`, `prep-service/`에서 돎) |
| 아침 작업 | `python tools/run-local.py worker morning` (v1.0은 `morning`만, D-34) |

- 감싸는 명령 (dev-plan 10-5)  
  - API: `uv run --package mealprep-prep uvicorn mealprep.prep.main:app --host 127.0.0.1`  
    `--port $PREP_SERVICE_PORT --no-access-log`  
  - 작업: `uv run --package mealprep-prep python -m mealprep.prep.worker morning`  
  - DB 바꾸기: `uv run --package mealprep-prep alembic upgrade head`  
- PATH에 `uv`가 없으면 `python -m uv`로 부름  
- PID·로그: `.temp/run/prep-service.pid`·`.temp/run/prep-service.log` (실행마다 로그 덮어씀)

## 2. 실행 단위별 덮어쓰는 값

| 실행 단위 | `SERVICE_NAME` (프로세스 환경으로 덮어씀) | 포트 변수 |
|---------|------------------------------------|---------|
| API | `prep-service` | `PREP_SERVICE_PORT` (로컬 8001, D-06) |
| 아침 작업 | `prep-worker` | 없음 |
| DB 바꾸기 | `prep-service` | 없음 |

## 3. 읽는 환경 변수 이름 (`PrepSettings`)

| 묶음 | 이름 |
|-----|-----|
| 공통 | `SERVICE_NAME`, `ENVIRONMENT`, `LOG_LEVEL`, `AWS_REGION` |
| 공통 (설정 값 공급처) | `CONFIG_BACKEND`, `PARAMETER_PATH`, `RULE_CONFIG_FILE`, `CONFIG_REFRESH_SECONDS` |
| 머리글 | `AUTH_SUB_HEADER`, `AUTH_GROUPS_HEADER` |
| DB | `DATABASE_URL` (비밀), `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT_SECONDS` |
| DB (시간 제한) | `DB_STATEMENT_TIMEOUT_MS`, `DB_LOCK_TIMEOUT_MS` |
| 로그인 | `COGNITO_BACKEND`, `COGNITO_USER_POOL_ID` (cognito일 때) |
| 알림 | `FCM_BACKEND`, `FCM_CREDENTIALS_PARAMETER` (firebase일 때) |
| 실행 도구만 | `PREP_SERVICE_PORT` (uvicorn `--port`로 넘김, 앱은 안 읽음) |

- 프로세스 시간대 `TZ`는 셸·컨테이너가 씀 (앱 설정 칸 아님)  
- Alembic은 `DatabaseSettings`(DB 묶음)만 읽음  
- 시험 DB `TEST_DATABASE_URL`은 `pytest -m integration`만 읽음

## 4. 백킹서비스 (backing-service-result.md)

| 서비스 | 주소 | 비고 |
|------|-----|-----|
| PostgreSQL 18 | `127.0.0.1:${POSTGRES_PORT}` DB `${POSTGRES_DB}` | `docker compose up -d`, 연결 값은 `DATABASE_URL` |
| 진입점 흉내 | `http://127.0.0.1:${GATEWAY_PORT}/api/prep/*` | `Authorization: Bearer dev-{sub}` → `X-Mealprep-User-Sub` |
