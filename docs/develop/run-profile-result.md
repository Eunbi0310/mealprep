# 실행 프로파일 결과 (Phase 1 / Step 6)

- 작성: 데브-백, 2026-12-12  
- 가이드: `resources/guides/develop/run-profile.md` (IntelliJ Gradle `.run.xml` → Python `uv` 명령 감싸기로 바꿔 적용)  
- 결정: D-08 `run-backend.py` 안 씀(Gradle 전용), D-33 `tools/run-local.py`, D-06 포트, D-34 작업은 `morning`만  
- 독자: 개발 에이전트, 가디언(API 시험), Phase 5 README

## 1. 산출물

| 파일 | 내용 |
|-----|-----|
| `tools/run-local.py` | 실행 도구 (표준 라이브러리만, 시스템 Python 3.11 이상) |
| `prep-service/.run/prep-service.run.md` | prep API·아침 작업·DB 바꾸기 명령, 환경 변수 이름, 포트 |
| `recipe-service/.run/recipe-service.run.md` | recipe API 명령, 환경 변수 이름, 포트 |
| `tools/tests/test_run_local.py` | 시험 46개 (인자 해석·실행 단위 표·환경 덮어쓰기·명령 만들기·PID 기록) |
| 뿌리 `pyproject.toml` | `testpaths`에 `tools/tests` 더함 |

## 2. 사용법 (작업공간 뿌리에서)

| 명령 | 하는 일 |
|-----|-------|
| `python tools/run-local.py start [서비스...]` | 백그라운드로 띄우고 `/health` 200까지 기다림 (기본 60초, `--timeout`) |
| `python tools/run-local.py stop [서비스...]` | PID로 프로세스 묶음(uv → uvicorn)을 끔 |
| `python tools/run-local.py status` | 서비스별 포트·PID 살아 있음·포트 열림·`/health` 상태 |
| `python tools/run-local.py list` | 실행 단위 표 (포트는 변수 이름과 번호만) |
| `python tools/run-local.py migrate` | `alembic upgrade head` (`prep-service/`에서) |
| `python tools/run-local.py worker morning` | 아침 작업 한 번 (`SERVICE_NAME=prep-worker`) |

- 서비스 이름: `prep-service`, `recipe-service` (생략하면 둘 다)  
- 앞 단계: `docker compose up -d` (PostgreSQL·진입점 흉내). prep `/health`는 DB 없이도 200, `/health/ready`가 DB 확인  
- 종료 코드: 0 성공, 1 띄우기·끄기 실패, 2 잘못된 사용(모르는 이름·포트 값 없음·작업 모듈 없음)

## 3. 동작 규칙

- 실행 단위 표 한 곳: `SERVICES`(이름·uv 묶음·앱·포트 변수), `WORKER`(묶음·모듈·작업 이름), `MIGRATION`  
- 포트: 프로세스 환경 → 뿌리 `.env` 차례로 `PREP_SERVICE_PORT`·`RECIPE_SERVICE_PORT`를 읽음 (pydantic-settings와 같은 차례).  
  값이 없거나 정수가 아니면 띄우지 않고 실패 (알림에 값은 안 넣음)  
- 환경: 지금 환경을 물려받고 `SERVICE_NAME`만 실행 단위 이름으로 덮어씀 + `PYTHONUTF8=1`.  
  나머지 값은 서비스가 뿌리 `.env`에서 직접 읽음  
- 띄우기: `--host 127.0.0.1` (진입점 흉내가 `host.docker.internal` → 호스트 127.0.0.1로 넘어옴, backing-service 5-4)  
  - 이미 이 도구로 띄운 것이 있으면 먼저 끄고 다시 띄움  
  - 포트를 다른 프로세스가 쓰면 그 프로세스는 건드리지 않고 실패  
  - 프로세스가 죽거나 시간 안에 200이 아니면 남은 프로세스를 끄고 실패, 로그 경로만 알림 (로그 내용은 안 찍음)  
- Windows: `CREATE_NEW_PROCESS_GROUP`·`CREATE_NO_WINDOW` + 부른 셸의 작업 묶음에서 빠져나옴(허용 안 되면 그냥 띄움).  
  끄기는 `taskkill /T /F`(자식 uvicorn까지). 살아 있는지 확인은 `OpenProcess`(Windows `os.kill(pid, 0)`은 프로세스를 끄므로 안 씀)  
- macOS·Linux: 새 세션으로 띄우고 `killpg` SIGTERM → 10초 뒤 SIGKILL (이번에 실행 확인은 안 함)  
- PID·로그: `.temp/run/{서비스}.pid`(JSON: pid·포트·시작 시각·로그 경로)·`.log` (`.temp/`는 git 제외)

## 4. 실제 확인 결과 (2026-12-12, Windows 11, 시스템 Python 3.13.14, `python -m uv`)

- 앞 상태: `docker compose ps` → postgres·gateway healthy, prism 2개 Up

| 번호 | 셸 | 명령 | 결과 |
|-----|---|-----|-----|
| 1 | Git Bash | `list` | 실행 단위 4줄 (prep·recipe·prep-worker·migrate), 포트 8001·8000 |
| 2 | Git Bash | `status` (띄우기 전) | 둘 다 pid `-`, listening no |
| 3 | Git Bash | `start bogus` | `모르는 서비스: bogus`, 종료 코드 2, 띄운 것 없음 |
| 4 | Git Bash | `start` | 둘 다 `UP .../health 200`, 약 11초, 종료 코드 0 |
| 5 | Git Bash | 다음 호출에서 `status` | 둘 다 alive·listening yes·200 (셸 호출이 끝나도 살아 있음) |
| 6 | Git Bash | `start recipe-service` (떠 있는 상태) | `끔 (PID …)` → 다시 `UP … 200`, prep는 그대로 |
| 7 | PowerShell | `stop` | 둘 다 `끔`, 종료 코드 0. 이어 `status` 둘 다 no, 8000·8001 듣는 연결 0개 |
| 8 | Git Bash | 자식 uvicorn PID(로그 `Started server process`) `tasklist` | 둘 다 없음 (남은 프로세스 0) |
| 9 | Git Bash | `migrate` | `Context impl PostgresqlImpl` 등, 종료 코드 0. `alembic current` → `20261212_0001 (head)` |
| 10 | Git Bash | `worker morning` | `mealprep.prep.worker 모듈이 아직 없음`, 종료 코드 2 (모듈은 Phase 2) |
| 11 | Git Bash | `worker evening` | argparse `invalid choice`, 종료 코드 2 (D-34) |
| 12 | PowerShell | `start` (도구 고친 뒤 다시) | 둘 다 `UP … 200`, 종료 코드 0 |
| 13 | Git Bash | `status` → `stop` → `status` | alive·200 → 둘 다 `끔` → no, 8000·8001 LISTENING 0줄, 자식 uvicorn 없음 |

**진입점 흉내 8080 경유 (4·12번 뒤, 서비스 떠 있을 때)**

| 요청 | 결과 |
|-----|-----|
| `GET /api/recipes` | 404 `{"code":"ROUTE_NOT_FOUND",…,"details":[],"context":null}` (recipe 서비스가 답함) |
| `GET /api/recipes/x`, `/api/recipes/storage-guides/common` | 404 같은 모양 (업무 API 아직 없음) |
| `GET /api/prep/today` 토큰 없음 | 401 `{"message":"Unauthorized"}` (진입점이 막음) |
| `GET /api/prep/today` `Bearer dev-local-tester-01` | 404 `ROUTE_NOT_FOUND` (prep 서비스까지 감) |
| 끈 뒤 `GET /api/recipes` | 502 `{"message":"Bad Gateway"}` |

**로그 서비스 이름 (JSON 로그 `service` 칸 세기)**

| 로그 파일 | 결과 |
|---------|-----|
| `.temp/run/prep-service.log` | `"service": "prep-service"` 4줄, 다른 이름 0 |
| `.temp/run/recipe-service.log` | `"service": "recipe-service"` 6줄(1차)·3줄(2차), 다른 이름 0 |

- backend-env-result 7장 2번(recipe 로그가 prep-service로 찍힘) 풀림

**시험·검사**

| 명령 | 결과 |
|-----|-----|
| `python -m uv run pytest tools/tests -q` | 46 passed |
| `python -m uv run pytest -q` (전체) | 145 passed (기존 99 + 새 46) |
| `python -m uv run ruff check tools/run-local.py tools/tests/test_run_local.py` | All checks passed |
| `python -m py_compile tools/run-local.py` (시스템 Python 3.13) | 통과 |

- `.env` 값은 화면·문서에 찍지 않음 (키 이름만 확인). 확인 뒤 띄운 서비스 프로세스는 모두 끔

## 5. 가이드 품질 기준 바꿔 읽기

| 가이드 기준 | 이 프로젝트 | 결과 |
|-----------|----------|-----|
| Gradle 실행 프로파일 형식 | `tools/run-local.py` + `.run/{서비스}.run.md` (D-33) | O |
| 백킹서비스 연결 정보 일치 | DB·진입점 값은 뿌리 `.env` 하나를 서비스가 직접 읽음 (복사본 없음) | O |
| 설정의 모든 환경 변수가 프로파일에 있음 | `.run.md` 3장에 설정 클래스 칸 이름 모두 적음 | O |
| JWT_SECRET 동일 | 해당 없음 (서비스는 토큰 안 봄, ADR-010) | - |
| JPA_DDL_AUTO update | 해당 없음 (Alembic, `migrate`) | - |
| 민감 정보 하드코딩 없음 | 도구·문서에 값 0, 포트 번호만 화면에 나옴 | O |

## 6. 남은 것

1. `worker morning`은 모듈 `mealprep.prep.worker`가 Phase 2에서 생긴 뒤 실제 실행 확인 필요 (지금은 없음을 알리고 2로 끝남)  
2. macOS·Linux 끄기 경로(`killpg`)는 이번 Windows 환경에서 실행 확인 안 함  
3. prep `/health/ready`는 규칙 설정 파일이 없어 여전히 503 (backend-env-result 7장 1번, Phase 2 `RuleConfig`)  
4. `tools/`는 뿌리 ruff 설정의 `extend-exclude`라 `ruff format` 대상이 아님. 3.14 형식(괄호 없는 except)은  
   시스템 Python 3.13에서 문법 오류라 일부러 따르지 않음. lint는 파일을 직접 넘겨 확인함  
5. dev-plan 10-5의 기동 명령에는 `--host`가 없음. 도구는 `--host 127.0.0.1`을 넣음(uvicorn 기본값과 같음)
