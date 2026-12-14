# recipe-service 실행 프로파일

- 가이드 산출물 `{service}/.run/{service}.run.xml`(IntelliJ Gradle) 자리를 이 파일로 대신함 (dev-plan D-33)  
- 실제 기동은 `tools/run-local.py`가 맡음. 이 파일은 명령·환경 변수 이름·포트만 적음  
- 환경 변수 값은 뿌리 `.env` 하나 (D-16, 목록은 `.env.example`·dev-plan 10-6). 여기에는 이름만 적음  
- DB 없음. 레시피·보관 안내 내용 파일만 읽음 (로컬은 `CONTENT_BACKEND=local-file`)

## 1. 명령 (작업공간 뿌리에서)

| 할 일 | 명령 |
|------|------|
| 띄우기 | `python tools/run-local.py start recipe-service` |
| 끄기 | `python tools/run-local.py stop recipe-service` |
| 상태 | `python tools/run-local.py status` |

- 감싸는 명령 (dev-plan 10-5): `uv run --package mealprep-recipe uvicorn mealprep.recipe.main:app --host 127.0.0.1`  
  `--port $RECIPE_SERVICE_PORT --no-access-log`  
- PATH에 `uv`가 없으면 `python -m uv`로 부름  
- PID·로그: `.temp/run/recipe-service.pid`·`.temp/run/recipe-service.log` (실행마다 로그 덮어씀)

## 2. 실행 단위별 덮어쓰는 값

| 실행 단위 | `SERVICE_NAME` (프로세스 환경으로 덮어씀) | 포트 변수 |
|---------|------------------------------------|---------|
| API | `recipe-service` | `RECIPE_SERVICE_PORT` (로컬 8000, D-06) |

- 뿌리 `.env`의 `SERVICE_NAME`은 `prep-service` 하나라, 덮어쓰지 않으면 로그에 `prep-service`로 찍힘  
  (docs/develop/환경구성기록.md 1-7 2번). `tools/run-local.py`가 늘 덮어씀

## 3. 읽는 환경 변수 이름 (`RecipeSettings`)

| 묶음 | 이름 |
|-----|-----|
| 공통 | `SERVICE_NAME`, `ENVIRONMENT`, `LOG_LEVEL`, `AWS_REGION` |
| 공통 (설정 값 공급처) | `CONFIG_BACKEND`, `PARAMETER_PATH`, `RULE_CONFIG_FILE`, `CONFIG_REFRESH_SECONDS` |
| 내용 파일 | `CONTENT_BACKEND`, `CONTENT_BUCKET`·`CONTENT_KEY` (s3일 때), `CONTENT_FILE_PATH` (local-file일 때) |
| 내용 파일 (캐시·시간) | `CONTENT_CACHE_SECONDS`, `S3_TIMEOUT_SECONDS` |
| 실행 도구만 | `RECIPE_SERVICE_PORT` (uvicorn `--port`로 넘김, 앱은 안 읽음) |

## 4. 진입점 흉내 (backing-service-result.md)

- `http://127.0.0.1:${GATEWAY_PORT}/api/recipes/*`: GET·HEAD만, 로그인 없이 통과, 사용자 머리글 둘 지움  
- 지금은 업무 API가 없어 모든 레시피 경로가 404 `ROUTE_NOT_FOUND` (Phase 2 R1에서 붙음)
