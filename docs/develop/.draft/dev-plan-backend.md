# 종합 개발 계획서 — 백엔드 영역 초안

- 작성: 데브-백 (백엔드 개발자) / 2026-12-12 / 개발 Phase 1 / Step 1-1  
- 독자: 아키 (통합 담당), 개발 Phase 2 백엔드 구현 에이전트  
- 담당 범위: 가이드 `dev-plan.md`의 backend-developer 1 ~ 5번 + 섹션 8 백엔드 행 + 섹션 10-1 ~ 10-3  
  + 외부 의존 환경 변수 표 + MVP v1.0 API 범위 판정  
- 개발 범위 (사용자 선택): Phase 1 MVP v1.0 (Sprint 1 ~ 6 Must, 로컬 동작 확인).  
  1-0 준비 몫의 AWS·CDK·PoC 5개, v1.1 이후 기능은 뺌  
- 언어: 백엔드는 Python + FastAPI (ADR-001, 2026-12-11 사용자 결정). 가이드의 Java·Spring·Gradle 용어는 0장 표로 바꿔 씀  
- 표기: "가정" = 설계서에 없거나 숫자가 정해지지 않은 것. 나머지는 설계서 근거(파일·장)를 함께 적음  
- 장 번호: 1 ~ 3·8·10은 가이드 번호 그대로. 4(MQ 판별)는 가이드 10-2 근거, 5(개발 순서)는 가이드 6장 백엔드 줄,  
  6(v1.0 API 판정)은 가이드 0장 범위의 근거, 10-6(환경 변수)과 11(쟁점)은 이번 요청으로 더한 장

---

## 0. 가이드 용어 바꿔 읽기 (Java → Python)

| 가이드 (Java·Spring) | 이 프로젝트 (Python) | 근거 |
|---------------------|--------------------|-----|
| Gradle 멀티 프로젝트 | uv 작업공간 1개 (`common`·`prep-service`·`recipe-service`) + 잠금 파일 1개 | HL 6.1.1 (잠금 도구는 가정) |
| `build.gradle` | 묶음마다 `pyproject.toml` (이름 `mealprep-common`·`-prep`·`-recipe`) | package-structure 3 ~ 5장 |
| `BaseEntity` (JPA 공통 칸) | prep `shared/db.py`의 SQLAlchemy `Base`. 공통 감사 칸 없음 | 데이터 설계 1장 "Row에 없는 칸 안 더함" |
| `GlobalExceptionHandler` | `ExceptionHandlers` + `ErrorPolicy` + `FieldErrorMapper` | common-base.puml web |
| `ApiResponse` 감싸기 | 감싸기 없음. 성공은 DTO(`CamelModel`) 그대로, 오류만 `ErrorResponse` | API yaml 2개 응답 스키마 |
| `SecurityConfig`·JWT 필터 | 없음. 진입점이 토큰 검증, 서비스는 머리글만 읽음 (`CurrentUserDependency`) | HL 6.1.1·8.1.1, ADR-010 |
| Spring Profile·`application.yml` | `pydantic-settings` 환경 변수 (`BaseServiceSettings` 상속) | common-base.puml config |
| Flyway·Liquibase | Alembic (prep만, 배포 앞 일회 작업) | HL 6.1.1, ADR-022 |
| JUnit·Testcontainers | pytest (`-m integration`은 실제 PostgreSQL) | HL 6.3 |
| `@Scheduled` | 같은 이미지 다른 입구 `python -m mealprep.prep.worker morning` | package-structure 1장, ADR-002 |

---

## 1. 마이크로서비스 목록

- 근거: `logical-architecture.md`, HL 4.3.1, `package-structure.md` 1장. 설계서에 없는 서비스는 더하지 않음  
- API 수는 `api/*.yaml`을 스크립트로 셈 (2026-12-12 실행): prep 27 · recipe 6 = 33. `api-path-list.md` 6장과 같음

| 서비스명 | 설명 | API 수 (전체 / v1.0) | 의존 서비스 | 패턴 | 포트 (로컬) |
|---------|-----|-------------------|----------|-----|----------|
| `prep-service` | 회원·판·통·판 끝·알림 설정·탈퇴 | 27 / 16 (+조건부 1) | RDS, Param, Cognito | Clean | 8001 (yaml, 가정) |
| `prep-worker` | 아침 작업 (판 끝·알림·탈퇴 뒷정리·멱등 키 정리) | 0 (경로 없음) | RDS, Param, FCM, Cognito | Clean (같은 코드) | 없음 (일회 실행) |
| `recipe-service` | 레시피·보관·맛 바꾸기 안내 읽기 (공개 GET) | 6 / 1 (+조건부 3) | S3 내용 파일 | Layered | 8000 (yaml) |
| `mealprep.common` | 오류 모양·camelCase·KST 시계·설정·`/health`·요청 로그 | 0 (라이브러리) | 없음 | 라이브러리 | 없음 |

- `mealprep-web`(PWA)은 프론트엔드 영역. 서비스 사이 직접 호출 0건 (HL 4.3.2, 8.1.2)  
- `prep-worker` 저녁 알림 작업(`evening`, UFR-PREP-260)은 v1.1이라 v1.0에서 뺌 (HL 4.3.1, userstory 7장)  
- 챌린지 칸(`mealprep.prep.challenge`)은 v1.1. 다만 탈퇴가 챌린지 참여 저장소를 부르므로 표·저장소는 둠 (11장 쟁점 3)

---

## 2. 서비스 간 의존관계

- 근거: 외부 시퀀스 9개 참여자, `logical-architecture.md` 통신 표 T1 ~ T16  
- 실선 = 동기 호출, 점선 = 비동기·정해진 때. v1.1 전용(T15 챌린지 사건)은 그리지 않음

```mermaid
graph LR
  web[mealprep-web] -->|T1| gw[API Gateway]
  web -->|T5·T16 로그인·갱신| cog[Cognito]
  gw -->|T2 /api/prep/* + sub 머리글| prep[prep-service]
  gw -->|T3 /api/recipes GET 공개| rcp[recipe-service]
  gw -.->|T4 서명 키| cog
  prep -->|T6| db[(RDS PostgreSQL prep)]
  prep -->|T7 5분 캐시| ssm[(Parameter Store)]
  prep -->|T8 탈퇴 때 계정 지우기| cog
  sch[EventBridge Scheduler] -.->|T9 08:00 KST| wk[prep-worker]
  wk -->|T10| db
  wk -->|T7| ssm
  wk -->|T11 알림| fcm[FCM]
  wk -->|T8 뒷정리 다시| cog
  fcm -.->|T12 푸시| web
  rcp -->|T13 5분 캐시| s3[(S3 내용 파일)]
```

| 관계 | 종류 | 개발 순서에 주는 영향 |
|-----|-----|------------------|
| `prep-service` ↔ `recipe-service` | 호출 없음 (레시피 번호·버전·이름은 화면이 넘겨 값으로 복사, P2) | 두 서비스 병렬 개발 가능 |
| `prep-worker` → `prep-service` 코드 | 같은 코드·같은 저장소, 입구만 다름 (ADR-002) | worker는 판 끝·알림 UseCase가 생긴 뒤 |
| `prep-service`·`prep-worker` → `mealprep.common` | 라이브러리 의존 | common을 가장 먼저 |
| `recipe-service` → `mealprep.common` | 라이브러리 의존 | 같음 |
| `mealprep-web` → 두 서비스 | API 계약 (yaml) | Prism Mock으로 화면이 먼저 출발 가능 |

---

## 3. 백킹서비스 요구사항

- 근거: `database/prep-service.md` 0장, `recipe-service.md`, `cache-db-design.md`, HL 8.2·8.3

| 백킹서비스 | 종류 | 용도 | 사용 서비스 |
|-----------|-----|-----|-----------|
| 데이터베이스 | PostgreSQL 18 (운영 RDS, 로컬 컨테이너) | DB·스키마 `prep`, 표 21·FK 23 | `prep-service`, `prep-worker` |
| 캐시 | 서비스 안 메모리 (cachetools·자체 `ContentCache`) | 규칙 설정 값 `RuleConfig` 5분, 레시피 내용 파일 5분 | 세 서비스 모두. Redis 없음 (ADR-005) |
| MQ | 없음 | 4장 판별 결과 불필요 | - |
| 객체 저장 | S3 버전 관리 버킷 `recipes/content.json` (로컬은 파일) | 레시피 내용 파일 한 벌 | `recipe-service` |
| 설정 값 저장 | Parameter Store (로컬은 환경 변수·파일) | `RuleConfig`, FCM 키(`SecureString`) | `prep-service`, `prep-worker` |
| 바깥 서비스 | Cognito (탈퇴 지우기), FCM (알림) | 로컬은 가짜 구현으로 바꿔 끼움 (10-2) | `prep-service`, `prep-worker` |

- 판·통·통 상태·판 결과는 캐시하지 않음 (강한 일관성, cache-db-design 1-2)  
- 데이터 설계 DDL 머리말은 "PostgreSQL 16 (가정)", HL 8.2.1은 운영·로컬 18로 맞춤 → 18 기준, 첫 Alembic 적용으로 실제 실행 확인

---

## 4. 비동기 통신(MQ) 필요 여부 판별

- **판정: 필요 없음 (v1.0)**

| 외부 시퀀스에서 본 비동기 흐름 | 방식 | MQ 필요? |
|------------------------|-----|--------|
| 기기 보낼 목록 → 서버 재전송 (05 등) | 화면 IndexedDB + 멱등 키 (T1) | 아니오 (기기가 큐 역할) |
| 스케줄러 → `prep-worker` 08:00 (05·07·09) | EventBridge Scheduler → ECS 일회 작업 (T9) | 아니오 |
| `prep-worker` → FCM → 기기 (05·09) | FCM 푸시 (T11·T12) | 아니오 |
| 판 결과 → 챌린지 완주 판정 (08, v1.1) | 같은 프로세스·같은 트랜잭션 사건 이름 호출 (T15, ADR-007) | 아니오 |

- 근거: HL 4.3.2 "메시지 브로커 없음", 8.3.1 "첫 버전 없음, Phase 2 때 SQS", ADR-007  
- v1.0 구현: `InProcessEventDispatcher`에 챌린지 받는 쪽을 등록하지 않음 (`PlanResultRecorded`는 나가되 받는 쪽 0개)

---

## 5. 백엔드 개발 순서 (의존관계 기반)

- 원칙: (1) 공통 → 저장소 → 서비스 (2) 서로 안 부르는 두 서비스는 병렬 (3) prep 안은 userstory 7장 스프린트 차례  
  (분모 만든 통 → 분자 먹음 → 판 끝·완료율 → 나만의 기준·이어 하기 → 보관 안내·탈퇴)  
- Sprint 3 ~ 6은 userstory 기준 "임시". 4주차 관문 결과로 아키가 다시 맞춤

### 5-1. Phase 1 환경 구성 (백엔드 몫)

| 차례 | 항목 | 완료 확인 |
|-----|-----|--------|
| E1 | uv 설치 + Python 3.15 (안 되면 3.14) 판정 (10-5 메모) | `uv sync` 성공, `python -V` |
| E2 | uv 작업공간 + `common`·`prep-service`·`recipe-service` 뼈대 (package-structure 2 ~ 5장 폴더) | `uv run pytest` 0건 통과 |
| E3 | 로컬 PostgreSQL 18 컨테이너 (MariaDB 대체, ADR-014. compose 파일 수정은 파이프 몫) | `pg_isready` |
| E4 | Alembic 첫 바꾸기 파일 = `prep-service-schema.md` DDL 93문장 (표 21개 모두) | `alembic upgrade head` 뒤 표 21·부분 색인 5 확인 |
| E5 | `mealprep.common` 구현 + 시험 (10-1) | 오류 모양·camelCase·KST·설정 캐시 시험 통과 |
| E6 | 로컬 대체 구현 4개 + 로컬 진입점 (10-2·10-3) | 머리글 없는 `/api/prep/today` 401, 있으면 통과 |
| E7 | Prism Mock 2개 (화면 병렬 개발용) | 두 yaml 예시 응답 받음 |

### 5-2. Phase 2 서비스 개발 순서

```text
common(E5) ──┬── prep-service S1 → S2 → S3 ─┬─ prep-worker(판 끝) → S4(알림 단계) → S5(뒷정리)
             │                              └─ S4 → S5 → S6
             └── recipe-service (병렬, R04 먼저)
```

| 차례 | 서비스 | 스프린트 | 경로·작업 | 관련 UFR·NFR |
|-----|-------|--------|---------|------------|
| B1 | prep | S1 | P06 판 시작(첫 가입 포함), P03 판 짜기 안내, P04·P05 달력, P09 만든 통 기록, 남의 판 404 | 020·060·070·100·150, NFR-030 |
| B2 | prep | S2 | P01 오늘(기본 칸), P11 먹음·못 먹음·버림, P10 통 수 고치기, 멱등 키·누른 시각 | 160·170·180·190·200·220, NFR-060 |
| B3 | prep+worker | S3 | P11 되돌리기·지난 날, `morning` 판 끝 단계, P17 ~ P20 | 210·221·290·300·310·320, NFR-065 |
| B4 | prep+worker | S4 | 나만의 기준, P22 일수, P15 동의, `morning` 알림 단계(FCM) | 075·340·400·410·420·425, NFR-050·010 |
| B5 | prep+worker | S5 | P07 내 메뉴, P09 통마다 메뉴, P06 다음 판, P16 탈퇴 + 뒷정리 단계 | 040·130·155·430, 025·222 |
| R1 | recipe | S5 (앞당김 가능) | R04 공통 보관 안내 3줄, `StorageTextRule`, 내용 파일 CI 검사 | RCP-030, NFR-RCP-010 |
| B6 | 둘 다 | S6 | 레시피 멈춰도 체크 됨 격리 시험, 문구 점검, 복구 연습 보조 | NFR-RCP-020·030, NFR-020 |

- recipe-service는 prep와 의존이 없고 경로가 작아 B1과 같은 때 시작 가능 (가정: 사람 배치는 아키 판단)  
- worker 단계 순서는 내부 시퀀스 고정: 판 끝 → 기간 끝(v1.1, v1.0은 건너뜀) → 알림 → 탈퇴 뒷정리 → 멱등 키 정리  
- 멱등 키 정리 단계(NFR-065)는 B3에서 `JobRunner`와 함께 넣음 (탈퇴와 무관)  
- PREP-025 구글 가입·010 둘러보기·222 오래 못 보냄은 화면·Cognito 몫이 대부분. 서버는 같은 sub 머리글로 처리 (변경 없음, 가정)

---

## 6. MVP v1.0 API 범위 판정 (33개)

- 판정 기준: userstory 6장 Must 목록(조건부 RCP-010·050은 기본값 v1.1) + 7장 스프린트 + yaml `x-user-story`·버전 표시  
- 결과: **v1.0 확정 17 (prep 16 · recipe 1) / 조건부 4 (prep 1 · recipe 3) / v1.1 이후 12 (prep 10 · recipe 2) = 33**

### 6-1. prep-service (27)

| 번호 | 메서드·경로 | 판정 | 근거 (UFR 우선순위) |
|-----|-----------|-----|-----------------|
| P01 | GET `/api/prep/today` | v1.0 | 170·220·290·420 Must. v1.1 칸(도시락 싼 날 수 등)은 빈 값 |
| P02 | GET `/api/prep/plans?status=ended` | v1.1 | 050 Should (yaml "v1.1") |
| P03 | GET `/api/prep/plan-guide` | v1.0 | 060·070·075·430 Must. 메뉴 짝(080 S)·나눔 일수(090 C) 칸은 빈 값 |
| P04 | GET `/api/prep/calendar` | v1.0 | 060 Must |
| P05 | GET `/api/prep/calendar/{date}` | v1.0 | 060 Must |
| P06 | POST `/api/prep/plans` | v1.0 | 020·100·430 Must. 1통 지름길(120 S) 칸은 v1.1 |
| P07 | POST `.../my-menus` | v1.0 | 130 Must |
| P08 | PUT `.../recipes` | v1.1 | 140 S, RCP-040 S (yaml "v1.1") |
| P09 | POST `.../containers` | v1.0 | 150·155 Must |
| P10 | PATCH `.../containers` | v1.0 | 160·200 Must |
| P11 | POST `.../containers/{containerId}/status-changes` | v1.0 | 180·190·200·210·220·221 Must. 바꿔 먹음(280 S) 칸은 v1.1 |
| P12 | POST `.../containers/bulk-status-changes` | v1.1 | 240 S (yaml "v1.1") |
| P13 | POST `.../guide-views` | **조건부** | RCP-020 C·030(조건부 통과 때만 기록)·050 조건부·070 S. 기본값은 v1.1 |
| P14 | PUT `.../evening-reminder` | v1.1 | 110 S (yaml "v1.1") |
| P15 | PUT `/api/prep/members/me/notification-consent` | v1.0 | 410·425 Must (110 S 몫은 v1.1) |
| P16 | DELETE `/api/prep/members/me` | v1.0 | 040 Must |
| P17 | GET `.../review` | v1.0 | 290·300·310 Must |
| P18 | POST `.../blank-fills` | v1.0 | 300 Must. 완주 판정(380 S) 몫은 v1.1 |
| P19 | POST `.../reflection` | v1.0 | 310·340 Must |
| P20 | GET `.../result` | v1.0 | 320·340·400 Must. 사 먹었다면 든 돈(330 C)·완주(380 S) 칸은 v1.1 이후 |
| P21 | PATCH `.../result` | v1.1 | 350 S (yaml "v1.1") |
| P22 | PUT `.../next-schedule` | v1.0 | 400·410·425 Must |
| P23 | PATCH `.../next-schedule` | v1.1 | 440 S (yaml "v1.1") |
| P24 | GET `/api/prep/challenge-invites/{inviteCode}` | v1.1 | 360·370 S |
| P25 | POST `/api/prep/challenges/{challengeId}/participants` | v1.1 | 360 S |
| P26 | GET `/api/prep/challenges/{challengeId}/progress` | v1.1 | 370 S |
| P27 | DELETE `.../participants/me` | v1.1 | 390 S |

- v1.0 확정 16개: P01·P03 ~ P07·P09 ~ P11·P15 ~ P20·P22 / 조건부 1개: P13 / v1.1: P02·P08·P12·P14·P21·P23 ~ P27  
- v1.1 칸 처리: yaml에서 v1.1 칸은 `returnContainers`(필수, 빈 목록)만 빼고 모두 선택 칸 → v1.0은 null·빈 목록 응답.  
  요청에 v1.1 칸(`oneContainerShortcut`·`swapped` 등)이 오면 어떻게 할지는 쟁점 9  
- 경로 없는 v1.0 작업: worker `morning`의 판 끝(290·221)·알림(420·425)·탈퇴 뒷정리(040)·멱등 키 정리(NFR-065)

### 6-2. recipe-service (6)

| 번호 | 메서드·경로 | 판정 | 근거 |
|-----|-----------|-----|-----|
| R01 | GET `/api/recipes` | **조건부** | RCP-010 조건부 Must(기본값 v1.1), `ingredients`는 v1.2 (yaml) |
| R02 | GET `/api/recipes/{recipeId}` | **조건부** | yaml "v1.0 (표시 규칙) / 경로 사용은 R01과 함께". R01이 없으면 화면이 부를 길 없음 |
| R03 | GET `/api/recipes/sauce-guides` | v1.1 | RCP-040 S |
| R04 | GET `/api/recipes/storage-guides/common` | v1.0 | PREP-155 Must, "조건부와 상관없이 v1.0" (userstory 155) |
| R05 | GET `/api/recipes/storage-guides?refs=` | **조건부** | RCP-050 조건부 Must (기본값 v1.1) |
| R06 | GET `/api/recipes/flavor-guides` | v1.1 | RCP-060·070·080 S |

- RCP-030(보관 방법 표시 규칙, Must)은 경로가 아니라 규칙 `StorageTextRule`. v1.0은 R04 공통 3줄과 내 메뉴 "확인 안 됨"에 씀  
- 솔루션 2 통과(4주차 관문) 때 R01·R02·R05·P13이 함께 v1.0으로 들어옴 → 한 묶음으로 다룸

---

## 8. 서비스별 입력 파일 매핑 (백엔드 행)

- 경로는 `docs/design/` 기준, DB 설계는 `database/` 아래  
- 행위 계약 테스트 열은 가이드 기본값 `test/design-contract/` 아래 폴더 (Python 쪽 위치는 쟁점 12)

| 서비스 | API 명세 | DB 설계 | 패키지 구조 | 행위 계약 테스트 |
|-------|--------|--------|----------|--------------|
| `mealprep.common` | 없음 | 없음 | #3, `common-base.puml` | `common/` |
| `prep-service` | `api/prep-service-api.yaml` | 아래 4개 | #4, `prep-service.puml` | `prep-service/` |
| `prep-worker` | 없음 (내부 시퀀스 6개) | `prep-service.md` 3-4·3-16·3-17·7장 | #4 `worker/` | `prep-worker/` |
| `recipe-service` | `api/recipe-service-api.yaml` | 아래 2개 | #5, `recipe-service.puml` | `recipe-service/` |

- 패키지 구조 열의 #3 ~ #5는 `class/package-structure.md` 장 번호, puml은 `class/` 아래  
- recipe DB 설계 2개: `recipe-service.md`, `recipe-service-schema.md`(내용 파일 JSON Schema)  
- prep DB 설계 4개: `prep-service.md`, `prep-service-schema.md`(DDL), `prep-service-erd.puml`, `cache-db-design.md`  
- API 명세 안 v1.0 범위는 6장 (prep 16 + 조건부 1, recipe 1 + 조건부 3)  
- 내부 시퀀스 (서비스별): prep-service 18개, prep-worker 6개 (`챌린지기간끝처리`·`저녁알림보내기`는 v1.1),  
  recipe-service 5개 (`보관안내조회`만 v1.0 확정)  
- 경계 표: `database/prep-service.md` 5-3 (가디언 점검 대상), HL 6.3 시험 규칙

---

## 10. 환경 구성 정보 (Step 2 가이드용, 백엔드 몫)

### 10-1. 공통 모듈 구성 (`mealprep.common`, common-base.puml 기준)

| 컴포넌트 | 클래스명 (파일) | 설명 |
|---------|--------------|-----|
| 공통 DTO 바탕 | `CamelModel` (`schema.py`) | 밖은 camelCase·안은 snake_case, `populate_by_name=True` |
| 공통 오류 응답 | `ErrorResponse`, `FieldError` (`errors.py`) | `{code, message, details, context}` 두 API 공통 모양 |
| 예외 바탕 | `ApiError` + 상태별 6개 (`errors.py`) | 400·401·404·409·500·503. 오류 이름(code)은 서비스가 상속해 정함 |
| 전역 예외 처리 | `ExceptionHandlers`·`ErrorPolicy`·`FieldErrorMapper` | `web/error_handlers.py`. 422 대신 400, 그 밖 500 |
| 시계 | `Clock`(ABC), `SystemClock`, `FixedClock` (`time.py`) | 저장 UTC, 날짜 경계 KST. `FixedClock`은 시험 전용 |
| 실행 환경 설정 | `BaseServiceSettings` (`config/settings.py`) | 환경 변수 한 번 읽기. 서비스가 상속 (`PrepSettings`·`RecipeSettings`) |
| 바뀌는 규칙 값 | `ConfigProvider[T]`(ABC)·`ParameterStoreConfigProvider` | `config/`. 5분 캐시, 실패 땐 마지막 값 |
| 사용자 머리글 | `AuthenticatedUser`, `CurrentUserDependency` (`web/auth.py`) | sub 머리글 없으면 401 `UNAUTHORIZED` |
| 요청 로그 | `RequestLoggingMiddleware`·`JsonLogFormatter`·`logging_setup` | `web/`. 경로 틀·상태·지연·sub 해시 12자 |
| 상태 확인 | `HealthCheck`(ABC)·`HealthRouter`·`HealthResponse` | `web/health.py`. `GET /health` 200 UP / 503 DOWN |
| 앱 조립 | `AppFactory` (`web/app_factory.py`) | 로그 → 미들웨어 → 오류 처리 → `/health` → 라우터 차례 |

- 상태별 6개: `BadRequestError`·`UnauthorizedError`·`NotFoundError`·`ConflictError`·`InternalServerError`·  
  `ServiceUnavailableError`. 설정 첫 읽기 실패는 `ConfigUnavailableError`, 확인 결과 한 줄은 `HealthCheckResult`  
- prep 안 공통(`mealprep.prep.shared`, common 아님): `UnitOfWork`·`SqlAlchemyUnitOfWork`,  
  `IdempotencyRepository`·`IdempotencyKeyDependency`, `EventDispatcher`·`InProcessEventDispatcher`,  
  `DatabaseSessionFactory`, `Base`(SQLAlchemy)  
- `ErrorPolicy` 값은 yaml 기준: 두 서비스 모두 `VALIDATION_ERROR`·`INTERNAL_ERROR`, context 없으면 null  
  (common-base 메모의 recipe `INVALID_REQUEST`·`{}`는 API 맞춤 전 내용, 쟁점 8)  
- HL 6.5 5번의 `/health/ready`(DB·설정 값까지)는 common-base `HealthRouter`에 없음 (쟁점 7)

### 10-2. 백킹서비스 요구사항

| 백킹서비스 | 필요 여부 | 판단 근거 | 설정 정보 (로컬, 숫자는 가정) |
|-----------|--------|--------|------------------------|
| PostgreSQL | O | prep 표 21개 (데이터 설계 0장), ADR-014 | `postgres:18` 컨테이너, 5432, DB `prep`·스키마 `prep`, 시험 DB `prep_test` |
| Redis | X | ADR-005, cache-db-design "첫 버전 Redis 없음" | 없음 (확장 때 DB 1·2 할당표만 있음) |
| MQ (RabbitMQ·Kafka) | X | 4장 판별, HL 8.3.1 | 없음 |
| Prism Mock | O | 화면이 API 계약으로 먼저 개발 (가이드 Phase 2) | `stoplight/prism` 2개: prep yaml 4010, recipe yaml 4011 |
| 로컬 진입점 흉내 | O (제안) | 서비스는 진입점 머리글을 믿음 (8.1.1). 로컬에 진입점 없음 | nginx 1개, 127.0.0.1:8080 (10-3) |
| S3 내용 파일 | 대체 | HL 6.4 "로컬 내용 파일 경로로 바꿔 끼움" | `recipe-service/tests/fixtures/content.json` 같은 로컬 파일 (가정) |
| Parameter Store | 대체 | HL 6.4 "`ConfigProvider` 약속으로 바꿔 끼움" | 로컬 JSON 파일 또는 환경 변수 (가정) |
| Cognito (탈퇴 지우기) | 대체 | 크리덴셜 "나중에 설정". `CognitoGateway` ABC 있음 | 가짜 구현: 지우기 요청을 로그로만 남기고 "지움" 결과 반환 (가정) |
| FCM (알림) | 대체 | 크리덴셜 "나중에 설정". `FcmGateway` ABC 있음 | 로그 구현: 토큰 없이 "보냄" 로그 (가정) |
| EventBridge Scheduler | 대체 | 로컬 스케줄러 불필요 | 손으로 `uv run python -m mealprep.prep.worker morning` |

- 로컬 대체 구현 4개(로컬 설정 공급자·로컬 내용 저장소·가짜 Cognito·로그 FCM)는 **클래스 설계에 없는 새 클래스**.  
  약속(ABC)이 이미 있어 `wiring`에서 바꿔 끼우기만 함. 이름·자리는 아키 승인 필요 (쟁점 4)  
- 가짜 구현은 `wiring`이 환경 변수(10-6 표 `*_BACKEND`)로 고름. 운영 값이 아니면 시작 로그에 경고 한 줄 (가정)

### 10-3. 보안 구성

| 항목 | 설정 | 근거 |
|-----|-----|-----|
| 인증 방식 | OAuth2 인가 코드 + PKCE → Cognito JWT. 진입점 JWT 인증기가 검증, 서비스는 토큰 안 봄 | HL 11.2.1, ADR-010 |
| 사용자 전달 | 진입점이 `X-Mealprep-User-Sub` = `claims.sub` 덮어쓰기, `X-Mealprep-User-Groups` 지움, `X-Request-Id` 넣음 | HL 8.1.1 |
| Security 클래스 | `CurrentUserDependency`·`AuthenticatedUser`·`IdempotencyKeyDependency` | common-base, 패키지 4장 |
| 보호 대상 API | `/api/prep/**` 전부 (yaml 전역 `security: cognitoBearer`, 공개 0개) | prep yaml, api-path-list 4장 |
| 공개 API | `/api/recipes`·`/api/recipes/**` GET 6개 (`security: []`), 진입점 요청 상한 초당 20 | recipe yaml, SC7 |
| 운영 경로 | `/health` (두 서비스, 토큰 없음. 진입점 경로에 넣지 않음, 가정) | common-base `HealthRouter` |
| 본인 판만 | 남의 판·없는 판은 같은 404 (`PLAN_NOT_FOUND`), sub는 경로·본문으로 받지 않음 | NFR-PREP-030, R5 |
| 로그 | sub 해시 앞 12자만, 본문·토큰·질의 문자열 0, Uvicorn 접근 로그 끔 | HL 6.5 6번, 11.2.2 |

**로컬 개발용 로그인 대체안 (제안, 아키 결정 필요)**

| 안 | 방식 | 좋은 점 | 대가 |
|---|-----|-------|-----|
| A (권장) | 로컬 진입점 흉내 nginx (아래 규칙) | 서비스 코드 바뀜 0, 화면은 운영처럼 토큰을 보냄 | 설정 파일 1 + 컨테이너 1 |
| B | 화면 개발 서버(Vite) 프록시가 고정 sub 머리글을 붙임 | 부품 0개 | 401·머리글 지우기 흉내 안 됨 |
| C | 서비스에 "개발 모드" 인증 코드를 넣음 | 설정 하나 | 운영 이미지에 개발 길이 남음 → 기각 |

- A의 규칙 (가정): `Authorization: Bearer dev-{sub}`를 `X-Mealprep-User-Sub`로 덮어씀, 그룹 머리글 지움,  
  `X-Request-Id` = nginx `$request_id`. 덮어쓰기라 화면이 sub 머리글을 보내도 바뀜 (운영과 같은 위조 막기)  
- 경로: `/api/prep/` → `host.docker.internal:8001`, `dev-` 토큰 없으면 401 (본문 `code` 없음 = 진입점과 같음).  
  `/api/recipes` → 8000, GET만, 두 사용자 머리글 지움. 허용 출처 `http://localhost:5173`(가정), 허용 머리글 4개(8.1.1)  
- 개발용 sub는 Cognito sub 모양(UUID, `members.sub` VARCHAR(64))으로 고정 2개 이상 (남의 판 404 시험용, 가정)  
- 8080 포트는 127.0.0.1에만 엶. 실제 Cognito 연결(나중에 설정) 뒤에도 로컬 시험용으로 남김  
- 시험(pytest)은 진입점 없이 `TestClient`가 머리글을 직접 넣음 (package-structure 4장 `tests/api`)

### 10-5. 기술스택 정보 (백엔드 행 초안)

| 영역 | 항목 | 값 | 근거 |
|-----|-----|---|-----|
| 백엔드 | Python | 3.15 (안 되면 3.14) | HL 6.1.1 결정 규칙 |
| 백엔드 | 프레임워크 | FastAPI 0.167 + Uvicorn 0.56, Pydantic 2.14 | HL 6.1.1 |
| 백엔드 | 저장소 | SQLAlchemy 2.1 (동기 `Session`, `def` 경로 함수) + Alembic 1.20, psycopg 3.3 | HL 6.1.1, ADR-018 |
| 백엔드 | 바깥 | boto3 1.44, firebase-admin 7.8, tenacity 9.2, cachetools 8.0, pydantic-settings 2.16 | HL 6.1.1 |
| 백엔드 | 빌드·잠금 | uv 작업공간 + 잠금 파일 1개 | HL 6.1.1 (가정, Sprint 1 확정) |
| 백엔드 | 시험·검사 | pytest 9.2, ruff·mypy (가정, Sprint 1 확정) | HL 6.3 |

**로컬 Python 버전 판단 근거 (결정은 아키)**

- 사실 (2026-12-12 실행 확인): 로컬 `python --version` = 3.13.14, `uv` 없음, Docker 29.9.3, Node 22.18.0, C 드라이브 여유 206GB  
- 설계 규칙: 3.15로 시작, Sprint 1 준비 몫에서 의존 패키지 설치·시험이 안 되면 3.14로 내림 (HL 6.1.1). 3.13은 규칙에 없음  
- 판단: 시스템 3.13은 쓰지 않음. uv 설치 뒤 `uv python install 3.15`로 uv 관리 인터프리터를 따로 두면 시스템 Python과  
  무관하게 맞출 수 있음 (가정: uv의 3.15 배포본 제공 여부는 설치 때 확인)  
- 내림 판정 시험 (제안): 3.15로 `uv sync` → `pytest` 0건 실행. 실패 신호 = 미리 빌드된 휠이 없어 소스 빌드로 떨어지는  
  패키지(pydantic-core, psycopg binary, firebase-admin이 끌어오는 grpcio, cryptography 후보, 확인 안 함).  
  Windows에서 소스 빌드는 컴파일러가 필요해 실패 가능 → 하나라도 실패하면 3.14로 내리고 Docker 이미지도 같은 버전  
- 로컬·CI·Docker 세 곳이 같은 주 버전이어야 함 (`.python-version` 파일 1개, 가정)

---

### 10-6. 외부 의존 환경 변수 표 (백엔드)

- 이름 규칙 (가정): `pydantic-settings` 기본(접두어 없음, 칸 이름 대문자). `.env.example`의 `COGNITO_USER_POOL_ID`와 같은 이름  
- 값은 `.env`(로컬, 커밋 안 함) · ECS 작업 정의 환경 변수(운영, deploy 단계)에서 넣음. 비밀 값은 이름만 적음  
- "클래스 칸" 열이 비어 있으면 설계 클래스에 없는 새 칸 (쟁점 4·6)

| 변수 | 쓰는 서비스 | 용도 | 클래스 칸 | 로컬 값 (예, 가정) |
|-----|----------|-----|---------|---------------|
| `SERVICE_NAME` | 셋 다 | 로그·`/health`의 서비스 이름 | `BaseServiceSettings.service_name` | `prep-service` / `recipe-service` |
| `ENVIRONMENT` | 셋 다 | 실행 환경 구분 | `environment` | `local` |
| `LOG_LEVEL` | 셋 다 | 로그 단계 | `log_level` | `INFO` |
| `AWS_REGION` | 셋 다 (boto3) | Parameter Store·S3·Cognito 지역 | `aws_region` | `ap-northeast-2` |
| `PARAMETER_PATH` | prep, worker | `RuleConfig` Parameter Store 경로 | `parameter_path` | `/mealprep/local/prep/rule` |
| `CONFIG_REFRESH_SECONDS` | prep, worker | 규칙 값 캐시 시간 | `config_refresh_seconds` | `300` |
| `AUTH_SUB_HEADER` | prep | 진입점 sub 머리글 이름 | `auth_sub_header` | `X-Mealprep-User-Sub` |
| `AUTH_GROUPS_HEADER` | prep | 그룹 머리글 이름 (첫 버전 안 씀) | `auth_groups_header` | `X-Mealprep-User-Groups` |
| `DATABASE_URL` | prep, worker | PostgreSQL 연결 (비밀) | `database_url` | `postgresql+psycopg://…/prep` |
| `DB_POOL_SIZE` | prep, worker | 연결 풀 크기 | `db_pool_size` | `5` |
| `DB_STATEMENT_TIMEOUT_MS` | prep, worker | 문장 시간 제한 | `db_statement_timeout_ms` | `5000` |
| `DB_MAX_OVERFLOW` | prep, worker | 풀 넘침 상한 (HL 6.5 4번) | (없음) | `5` |
| `DB_POOL_TIMEOUT_SECONDS` | prep, worker | 풀 대기 (HL 6.5 4번) | (없음) | `3` |
| `DB_LOCK_TIMEOUT_MS` | prep, worker | 잠금 대기 (HL 6.5 4번) | (없음) | `3000` |
| `TEST_DATABASE_URL` | prep 시험 | `-m integration` 시험 전용 DB | (시험 설정) | `…/prep_test` |
| `COGNITO_USER_POOL_ID` | prep, worker | 탈퇴 때 계정 지우기 대상 풀 | `PrepSettings.cognito_user_pool_id` | (나중에 설정) |
| `FCM_CREDENTIALS_PARAMETER` | worker | FCM 키 `SecureString` 이름 | `fcm_credentials_parameter` | (나중에 설정) |
| `CONTENT_BUCKET` | recipe | 레시피 내용 파일 S3 버킷 | `RecipeSettings.content_bucket` | (로컬 파일 모드면 안 씀) |
| `CONTENT_KEY` | recipe | 내용 파일 키 | `content_key` | `recipes/content.json` |
| `CONTENT_CACHE_SECONDS` | recipe | 내용 파일 캐시 시간 | `content_cache_seconds` | `300` |
| `S3_TIMEOUT_SECONDS` | recipe | S3 읽기 시간 제한 | `s3_timeout_seconds` | `2.0` |
| `CONFIG_BACKEND` | prep, worker | `parameter-store` / `local-file` 고르기 | (없음) | `local-file` |
| `RULE_CONFIG_FILE` | prep, worker | 로컬 `RuleConfig` JSON 경로 | (없음) | `prep-service/config/rule.local.json` |
| `CONTENT_BACKEND` | recipe | `s3` / `local-file` 고르기 | (없음) | `local-file` |
| `CONTENT_FILE_PATH` | recipe | 로컬 내용 파일 경로 | (없음) | `recipe-service/tests/fixtures/content.json` |
| `COGNITO_BACKEND` | prep, worker | `boto3` / `fake` 고르기 | (없음) | `fake` |
| `FCM_BACKEND` | worker | `firebase` / `log` 고르기 | (없음) | `log` |
| `POSTGRES_DB`·`_USER`·`_PASSWORD` | 로컬 DB 컨테이너 | 컨테이너 시작 값 (비밀 포함) | (compose) | `prep` / `.env` |
| `POSTGRES_PORT` | 로컬 DB 컨테이너 | 열 포트 | (compose) | `5432` |
| `TZ` | 시험 컨테이너 | 시간대 시험은 `UTC`로 돌림 (HL 6.3) | (실행 환경) | `UTC` |

- AWS 자격 증명은 boto3 표준(`AWS_PROFILE` 또는 작업 역할)을 따르고 앱 설정 칸으로 두지 않음 (가정). 로컬 `*_BACKEND`가  
  모두 가짜면 자격 증명 없이 뜸  
- 백엔드가 쓰지 않는 것: `KAKAO_*`·`GOOGLE_*`·`COGNITO_APP_CLIENT_ID`·`COGNITO_DOMAIN`(Cognito·화면 설정 몫),  
  `GEMINI_API_KEY`(그림 생성). `COGNITO_REGION`은 백엔드에서는 `AWS_REGION`과 같은 값으로 씀  
- `.env.example`은 아직 MariaDB 변수 → PostgreSQL 변수로 바꾸는 일은 파이프 몫(ADR-014). 값 없이 이름만 더함

---

## 11. 아키가 결정할 쟁점

| 번호 | 쟁점 | 데브-백 제안 | 근거 |
|-----|-----|-----------|-----|
| 1 | P13 안내 열람 기록 v1.0 포함 여부 | 조건부 묶음(R01·R02·R05)과 함께 4주차 관문에서 결정 | 6-1, RCP-030 "조건부 통과 때 기록" |
| 2 | R02 레시피 상세 v1.0 포함 여부 | 조건부. 단 `StorageTextRule`은 R04에 쓰므로 R1에서 먼저 만듦 | 6-2, recipe yaml x-release |
| 3 | 첫 Alembic에 챌린지 표 3개 포함 | 21개 모두. 탈퇴가 부르는 참여 저장소만 v1.0 구현 | package-structure 8-3 1번 |
| 4 | 설계에 없는 로컬 대체 클래스 4개 + `*_BACKEND` 변수 | 각 `gateway`·`repository`·`config` 폴더에 `local_*.py`로 둠 | 10-2 |
| 5 | 로컬 진입점 흉내(nginx, 안 A) 채택·포트 8080 | 안 A | 10-3 |
| 6 | `PrepSettings`에 풀 넘침·풀 대기·잠금 대기 칸 3개 더함 | 더함 | HL 6.5 4번 vs prep-service.puml |
| 7 | `/health/ready` 를 common `HealthRouter`에 더할지 | 더함 (`/health` 프로세스만, `/ready`는 확인 항목) | HL 6.5 5번 vs common-base |
| 8 | common-base `ErrorPolicy` 메모의 recipe 값 낡음 | yaml(`VALIDATION_ERROR`, context null) 기준 구현 | recipe yaml 496행 |
| 9 | v1.0이 v1.1 요청 칸(`oneContainerShortcut` 등)을 받을 때 | 400 `VALIDATION_ERROR` 권장 | HL 6.5 3·9번 |
| 10 | Python 3.15 / 3.14 | E1 시험 결과로 결정 | 10-5 |
| 11 | 범위 점수 문구 | HL 14.1 "164점"이 낡음 → userstory 7장 (가) 177 / (나) 172 | userstory 7장 |
| 12 | 행위 계약 테스트 위치 | 서비스별 `tests/design-contract/` (pytest 수집 범위 안) | 가이드 섹션 8 |
| 13 | 환경 변수 접두어 | 접두어 없음 (`.env.example`과 같은 이름) | 10-6 |
| 14 | recipe-service 착수 시점 | S5가 아닌 B1과 같은 때 (의존 없음, 경로 작음) | 5-2 |

---

## 확인 기록

| 항목 | 방법 | 결과 |
|-----|-----|-----|
| API 수 | 두 yaml을 `yaml.safe_load`로 읽어 메서드 5종 셈 (2026-12-12) | prep 27 · recipe 6 = 33 (`api-path-list.md` 6장과 같음) |
| v1.0 판정 합 | 6장 표 | 확정 17 + 조건부 4 + v1.1 이후 12 = 33 |
| v1.1 칸 필수 여부 | prep yaml 스키마 `required` 검사 | `TodayResponse.returnContainers`만 필수, 나머지 선택 |
| 로컬 도구 | `python --version`, `uv --version`, `docker --version`, `node --version` | 3.13.14 / 없음 / 29.9.3 / 22.18.0 |
| 코드·설계 문서 수정 | 하지 않음 | 이 초안 파일 1개만 만듦 |
