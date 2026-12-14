# 백킹서비스 설치 결과서

- 단계: /npd:develop Phase 1 / Step 3 (데브-백, 2026-12-12)  
- 가이드: `{NPD_PLUGIN_DIR}/resources/guides/develop/backing-service-setup.md`  
- 근거: `docs/develop/dev-plan.md` 3장·10-2·10-3·10-6, 결정 D-01·D-06·D-22·D-32  
- 비밀 값(DB 사용자 암호, 연결 주소)은 이 문서에 적지 않음. 값은 뿌리 `.env`에만 있음

## 1. 설계서 분석

| 확인 항목 | 확인 위치 | 판단 결과 |
|----------|----------|----------|
| DB 종류·database 이름 | dev-plan 10-2 | PostgreSQL 18 하나. DB `prep`(스키마 `prep`은 Alembic이 만듦) + 시험 DB `prep_test` |
| Cache | dev-plan 10-2, ADR-005 | 안 씀 (메모리 캐시 5분) → redis 없음 |
| MQ | dev-plan 10-2, ADR-007 | 안 씀 (같은 트랜잭션 사건) → rabbitmq·kafka 없음 |
| OpenAPI yaml | `docs/design/api/` | `prep-service-api.yaml`(27경로) · `recipe-service-api.yaml`(6경로) → Prism 2개 (D-22) |
| 진입점 흉내 | dev-plan 10-3, D-01 | nginx, 127.0.0.1:8080 |
| AI | D-28 | v1.0 AI 0개 → ai 프로파일 없음 |

- 가이드 Step 1-1(MySQL·MariaDB·NoSQL 카테고리 가이드)은 해당 없음 (PostgreSQL 기본 제품)

## 2. 구성 환경

- 환경: docker compose (로컬 개발), compose 프로젝트 이름 `mealprep`  
- 기동 일시: 2026-12-12 16:53 KST (Docker Desktop 29.9.3)  
- 활성화 프로파일: (기본) postgres·gateway / `mock` prism-prep·prism-recipe  
- 포트는 모두 `127.0.0.1`에만 엶 (같은 와이파이의 다른 기기에서 접속 안 됨)

| 파일 | 내용 |
|-----|-----|
| `docker-compose.yml` | 서비스 4개, 볼륨 `postgres-data` 하나 |
| `docker/postgres/init/01-create-databases.sql` | 첫 기동 때 `prep_test` DB만 만듦 (표·스키마는 만들지 않음) |
| `docker/gateway/default.conf.template` | 진입점 흉내 nginx 설정 (시작 때 envsubst로 출처·대상 주소만 바꿈) |
| `.env.example` | dev-plan 10-6 키 전부 (백엔드·화면·로그인), 비밀 칸은 빈 값 |
| `.env` | 기존 값 그대로 두고 새 키 62개를 끝에 덧붙임. DB 암호는 무작위 생성 |

## 3. 서비스 연결 정보

### 3-1. PostgreSQL (기본)

| 항목 | 값 |
|------|---|
| 컨테이너 | `mealprep-postgres` (`postgres:18`, 확인 판 18.7) |
| Host·Port | `localhost` · `${POSTGRES_PORT}` (5432) |
| Database | `prep` (`POSTGRES_DB`) · 시험 `prep_test` |
| User | `${POSTGRES_USER}` (= ROOT 값 `mealprep`) |
| Password | `${POSTGRES_PASSWORD}` (`.env`에만, 로컬용 무작위 값) |
| 앱 연결 | `DATABASE_URL` · `TEST_DATABASE_URL` (`.env`, 모양 `postgresql+psycopg://…@localhost:5432/prep`) |
| 시간대 | 컨테이너 `TZ=UTC`, 서버 `timezone=UTC` |
| 볼륨 | `mealprep_postgres-data` → `/var/lib/postgresql` (18 이미지 데이터 폴더 규칙) |

- 시간대는 UTC로 둠: 설계가 시각을 `TIMESTAMPTZ`(UTC 저장)로, `DATE` 칸은 앱이 KST로 셈  
  (`prep-service.md`, HL 8장 "컨테이너 TZ=UTC·DB timezone=UTC" 시간대 시험, dev-plan 10-2 `TZ=UTC`).  
  위임 지시의 `Asia/Seoul`과 다름 → 설계를 따름  
- 스키마 `prep`·표 21개·조회 1개는 Alembic 첫 판이 만듦 (D-09). 이 단계에서는 DB만 만듦

### 3-2. 진입점 흉내 gateway (기본, D-01)

| 항목 | 값 |
|------|---|
| 컨테이너 | `mealprep-gateway` (`nginx:1.29-alpine`) |
| 주소 | `http://127.0.0.1:${GATEWAY_PORT}` (8080) |
| `/api/prep/**` | `Authorization: Bearer dev-{sub}` 필수 → `host.docker.internal:${PREP_SERVICE_PORT}`(8001) |
| `/api/recipes`·`/api/recipes/**` | GET·HEAD만, 토큰 없이 → `host.docker.internal:${RECIPE_SERVICE_PORT}`(8000) |
| CORS 허용 출처 | `${GATEWAY_ALLOWED_ORIGIN}` (`http://localhost:3000`), 401·404·502에도 붙음 |
| 상태 확인 | `GET /gateway-health` → 200 (compose healthcheck) |

- 머리글 처리 (prep): `X-Mealprep-User-Sub`는 토큰에서 뽑은 sub로 덮어씀, `X-Mealprep-User-Groups`는 지움,  
  `X-Request-Id`는 nginx `$request_id`로 넣음 (응답에도 같은 값). sub 글자는 `A-Za-z0-9._@:-` 1 ~ 128자  
- 머리글 처리 (recipe): `X-Mealprep-User-Sub`·`X-Mealprep-User-Groups` 둘 다 지움  
- 밑줄 머리글(`X_Mealprep_User_Sub`)은 nginx 기본값으로 버림  
- 거절 응답 본문 (운영 진입점과 같은 `message` 하나, ADR-011 화면 정규화 대상)

| 경우 | 상태 | 본문 |
|-----|-----|-----|
| 토큰 없음·`dev-` 모양 아님·sub 빈 값 | 401 | `{"message":"Unauthorized"}` |
| recipe에 GET·HEAD 말고 다른 방법 | 405 | `{"message":"Method Not Allowed"}` |
| 서비스가 꺼져 있음 | 502 | `{"message":"Bad Gateway"}` |
| 두 경로 밖 | 404 | `{"message":"Not Found"}` |
| 사전 요청 `OPTIONS` | 204 | 없음 (토큰 없이 통과) |

- 401 본문은 dev-plan 10-3 결정("code 없음, 운영 진입점과 같은 모양")을 따름. 위임 지시의  
  `{code, message, details, context}` 모양과 다름 → 화면 API 층이 `UNAUTHORIZED`로 맞춤 (ADR-011)  
- 위임 지시대로 gateway는 프로파일 없이 항상 기동. dev-plan 3장·10-2의 "`gateway` 프로파일" 표기와 다름  
  (`--profile gateway`를 붙여도 동작은 같음)

### 3-3. Prism Mock (`mock` 프로파일, D-22)

| 항목 | prism-prep | prism-recipe |
|-----|-----------|-------------|
| 주소 | `http://127.0.0.1:${MOCK_PORT}` (4010) | `http://127.0.0.1:${MOCK_RECIPE_PORT}` (4011) |
| 명세 | `docs/design/api/prep-service-api.yaml` | `docs/design/api/recipe-service-api.yaml` |
| 인증 | `Authorization: Bearer …` 없으면 401 (명세 `cognitoBearer`) | 없음 (`security: []`) |

- 이미지 `stoplight/prism:5` (2026-04 판). 기본 다중 프로세스 모드가 `isPrimary` 오류로 시작 실패 →  
  `--multiprocess=false`로 띄움  
- Prism CORS는 기본값(켜짐). 화면 `MOCK_MODE=true`면 3000에서 4010·4011을 바로 부름

## 4. 기동 명령어

```bash
docker compose up -d                       # postgres + gateway
docker compose --profile mock up -d        # + Prism 2개
docker compose --profile mock ps           # 상태
docker compose --profile mock down         # 멈춤 (볼륨 유지)
```

- `docker compose down -v`는 `postgres-data`까지 지움 (DB 처음부터). 필요할 때만 씀  
- 백엔드는 호스트에서 `uv run`으로 띄움 (D-08). gateway는 그 포트(8001·8000)로 넘김

## 5. 연결 확인 결과 (2026-12-12 실제 실행)

### 5-1. 기동·DB

| 확인 | 명령 | 결과 |
|-----|-----|-----|
| compose 문법 | `docker compose config --quiet` | 통과 |
| 기동 | `docker compose up -d --remove-orphans` | postgres·gateway 시작, 예전 mariadb 컨테이너 지움 |
| 상태 | `docker compose --profile mock ps` | postgres healthy, gateway healthy, prism 2개 Up |
| pg_isready | `docker compose exec postgres pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` | accepting connections |
| psql | `docker compose exec postgres psql … -c 'select version()'` | PostgreSQL 18.7, `show timezone` = UTC |
| DB 목록 | `psql … pg_database` | `prep`, `prep_test` 있음, `current_user` = mealprep |
| 앱 연결 주소 | 임시 `postgres:18` 컨테이너 psql로 `.env`의 두 URL 접속 (호스트 5432 경유) | `prep`·`prep_test` 접속, TimeZone UTC |
| nginx 설정 | `docker compose exec gateway nginx -t` | syntax is ok, test is successful |
| 볼륨 보존 | `docker volume ls` | `mealprep_mariadb-data` 그대로, `mealprep_postgres-data` 새로 |

### 5-2. Prism

| 요청 | 상태 | 응답 요약 |
|-----|-----|---------|
| `GET :4011/api/recipes` | 200 | `recipes[]` (제육볶음 등 명세 예시) |
| `GET :4011/api/recipes/storage-guides/common` | 200 | `lines[]` |
| `GET :4010/api/prep/today` (토큰 없음) | 401 | `{"code":"UNAUTHORIZED",…}` |
| `GET :4010/api/prep/today` (`Bearer dev-local-tester-01`) | 200 | `status: IN_PROGRESS`, `planId: 1042` |
| `GET :4010/api/prep/plan-guide` (토큰) | 200 | `ranges.mealDays 1 ~ 14` |
| `GET :4011/api/recipes` + `Origin: http://localhost:3000` | 200 | `Access-Control-Allow-Origin` 있음 |

### 5-3. 진입점 흉내 (서비스 꺼진 상태)

| 번호 | 요청 | 상태 |
|-----|-----|-----|
| a1 | `GET /api/prep/today` 토큰 없음 | 401 `{"message":"Unauthorized"}` |
| a2 | `Bearer eyJ…`(JWT 모양, dev- 아님) | 401 |
| a3 | `Bearer dev-` (sub 빈 값) | 401 |
| a4 | 토큰 없이 `X-Mealprep-User-Sub: victim`만 | 401 |
| a5 | `Bearer dev-local-tester-01` | 502 `{"message":"Bad Gateway"}` (prep 꺼짐, 정상) |
| c1 | `GET /api/recipes` 토큰 없음 | 502 (recipe 꺼짐, 인증 거절 없이 통과) |
| c2 | `POST /api/recipes` | 405 |
| x | `GET /foo` | 404 |
| CORS1 | `OPTIONS /api/prep/plans` + Origin 3000 | 204, 허용 출처·허용 머리글 있음 |
| CORS2 | 401 응답 + Origin 3000 | `Access-Control-Allow-Origin: http://localhost:3000` 있음 |
| CORS3 | Origin `http://evil.example` | 허용 출처 머리글 0개 |

### 5-4. 진입점 흉내 머리글 처리 (임시 echo 대상)

- 호스트 `127.0.0.1:8001`·`8000`에 받은 머리글을 그대로 돌려주는 임시 Python 서버를 띄워 확인한 뒤 바로 끔  
  (스크립트는 세션 임시 폴더에만 둠, 저장소에 안 넣음). 끈 뒤 다시 `a5` = 502 확인

| 번호 | 요청 | 상태 | 서비스가 받은 머리글 |
|-----|-----|-----|-----------------|
| b1 | `Bearer dev-local-tester-01` | 200 (8001) | Sub = `local-tester-01`, Groups 없음, X-Request-Id 있음 |
| b2 | b1 + 위조 머리글 4개 (아래) | 200 (8001) | Sub = `local-tester-01` 하나, Groups 없음, `victim` 글자 0개 |
| b3 | `POST /api/prep/plans` `Bearer dev-alice` + 위조 Sub | 200 (8001) | Sub = `alice` |
| c3 | `GET /api/recipes/storage-guides/common` 토큰 없음 + 위조 Sub·Groups | 200 (8000) | Sub·Groups·Authorization 모두 없음 |
| c4 | `GET /api/recipes` | 200 (8000) | 경로 그대로 `/api/recipes` |

- b2 위조 머리글: `X-Mealprep-User-Sub: victim-sub`, `x-mealprep-user-sub: victim2`, `X-Mealprep-User-Groups: admin`,  
  `X_Mealprep_User_Sub: victim3`  
- 컨테이너 → `host.docker.internal` → 호스트 `127.0.0.1`에만 열린 포트로 넘어가는 것도 이 시험으로 확인  
  (uvicorn을 `127.0.0.1`로 띄워도 됨)  
- 서비스가 CORS 머리글을 붙여도 gateway가 숨기고 한 번만 내보냄 (echo가 `*`를 붙였는데 응답은 3000 하나)

## 6. 품질 기준 점검

| 기준 | 결과 |
|-----|-----|
| 설정값 환경 변수 처리 | O. 포트·출처·DB 이름·사용자·암호 모두 `${…}` |
| 비밀 값 하드코딩 없음 | O. 사용자·암호는 값이 없으면 compose가 멈춤 (`:?`) |
| `.env.example` 작성, `.env` gitignore | O (`.gitignore` 33줄) |
| 서비스별 database 분리 | O. prep만 DB 사용 (recipe는 DB 없음), 시험 DB 따로 |
| MQ는 필요할 때만 | O. 없음 |
| 기본 서비스 healthy | O. postgres·gateway |
| Prism 명세 기반 응답 | O. 두 개 200·401 |
| 결과서 작성 | O. 이 문서 |

- 가이드 기본값과 다른 점: DB 암호 `P@ssw0rd$` 통일 대신 무작위 값(위임 지시), 키 이름은 dev-plan 10-6  
  (`DB_USER` 대신 `POSTGRES_USER` 등, D-16), Prism 2개(D-22)

## 7. 남은 것·주의

- 실제 서비스(prep 8001·recipe 8000)를 거친 끝까지 확인은 Step 2 코드가 뜬 뒤 다시 함 (지금은 echo 대상까지)  
- Alembic 첫 판 실제 실행(표 21개)은 아직 안 함 → Step 2·데이터 담당 몫  
- 진입점 흉내는 이름이 정해진 두 머리글(Sub·Groups)만 지움. 다른 `X-Mealprep-User-*` 이름은 그대로 넘어감  
  (서비스는 `AUTH_SUB_HEADER`·`AUTH_GROUPS_HEADER` 두 개만 읽음)  
- `.env`의 `MARIADB_*` 5개와 `SUPABASE_DB_PASSWORD`는 그대로 둠. MariaDB 컨테이너는 지웠고 볼륨은 남김  
  (다시 쓰려면 이전 커밋의 compose로 띄우면 같은 볼륨을 붙임)  
- `.env`의 `SERVICE_NAME`은 `prep-service` 하나. recipe·worker는 실행할 때 덮어씀 (`tools/run-local.py`, D-33)  
- `stoplight/prism:5` 다중 프로세스 오류가 고쳐진 판이 나오면 `--multiprocess=false`를 뺄 수 있음
