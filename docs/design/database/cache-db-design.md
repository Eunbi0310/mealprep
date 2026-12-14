# 캐시 설계서 (전체)

> 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 4 데이터 설계  
> 독자: 백엔드 개발자(데브-백), DevOps(파이프)  
> 근거: logical-architecture.md 캐싱 전략·통신 표 T4·T7·T13, pattern-definition.md Cache-Aside,  
> 클래스 common-base.puml `ParameterStoreConfigProvider`, recipe-service.puml `S3ContentRepository`·`ContentCache`

---

## 데이터설계 요약

| 항목 | 첫 버전 (Phase 1, v1.0 ~ v1.1) | 확장 단계 (Redis를 들일 때) |
|------|------------------------------|---------------------------|
| 캐시 시스템 | **서비스 안 메모리만. Redis 없음** | Redis 7.x (관리형, 가정) |
| 분리 방식 | 프로세스(인스턴스)마다 따로 | Redis database 번호 (0 ~ 15) |
| 사용 수 | 서비스 쪽 캐시 2종 (설정 값, 레시피 내용) + 진입점 관리형 1종 (토큰 서명 키) | DB 0 · 1 · 2 · 3 할당, 4 ~ 15 예비 |
| 키 규칙 | 메모리 사본은 하나라 키 없음. 로그·지표용 이름만 `{service}:{entity}:{id}` | `{service}:{entity}:{id}` |
| 캐시하지 않는 것 | 판·통·통 상태·판 결과·사용자 기록 (강한 일관성) | 같음 |

- **첫 버전에는 Redis를 쓰지 않음.** 3장 할당표는 4장 조건이 생겨 Redis를 들일 때의 기준임  
- 첫 버전 AI 0개 → AI 응답 캐시·프롬프트 캐시 없음

---

## 1. 첫 버전 캐시 목록

| 층·서비스 | 대상 | 이름 (로그·지표) | TTL | 채우기 | 무효화 | 실패 처리 | 근거 |
|-----------|------|------------------|-----|--------|--------|-----------|------|
| 진입점 (API Gateway JWT 인증기) | Cognito 토큰 서명 키 | (관리형) | 관리형 기본값 | 관리형 | Cognito 키 교체를 따름 | 받아 둔 키로 검증 | T4. **우리 코드가 아님** |
| `prep-service` | 규칙 설정 값 `RuleConfig` (통 수 범위, 기본 7일, 점심값 등) | `prep:config:rule` | 300초 (가정) | 시작 때 `warm_up()`, 만료 뒤 `current()` 안에서 다시 읽음 (잠금으로 한 번만) | TTL 만료, 다시 띄우기 | 마지막 값 + 경고 로그. 첫 읽기 실패면 `ConfigUnavailableError`, `/health` 실패 | T7, common-base `ParameterStoreConfigProvider` |
| `prep-worker` | 같음 (`RuleConfig`) | `prep:config:rule` | 실행 한 번 동안 (같은 부품, 300초) | 실행 시작 때 | 실행 끝나면 사라짐 | 같음 | T7 |
| `recipe-service` | 레시피 내용 파일 `ContentFile` 한 벌 | `recipe:content:current` | 300초 (`content_cache_seconds`, 가정) | 시작 때 `warm_up()`, 만료 뒤 첫 요청 하나만 S3를 읽음 (나머지는 지난 사본) | TTL 만료, 다시 띄우기 (되돌림 절차) | 지난 사본으로 200. 사본 없으면 503 `CONTENT_UNAVAILABLE` + `/health` DOWN | T13, recipe-service `S3ContentRepository` |

- 토큰 서명 키는 서비스 안 메모리가 아니라 진입점 관리형 캐시임. 서비스는 진입점이 넘긴 머리글만 읽음  
  (common-base `CurrentUserDependency`)  
- 설정 값 안의 판 규칙은 판 시작 때 판에 남겨 두므로, 판 도중 값이 바뀌어도 그 판에는 영향 없음 (NFR-C11)

### 1-1. 메모리 캐시 공통 규칙

| 규칙 | 내용 |
|------|------|
| 사본 수 | 대상마다 사본 하나 (`ContentSnapshot` / `cached` + `loaded_at`). 키별 여러 항목을 두지 않음 |
| 동시성 | `threading.Lock`. 만료 때 다시 읽기는 한 요청만 (몰림 방지, cache stampede 막기) |
| 시간 | `Clock` 주입 → 만료 계산을 시험에서 바꿔 끼움 |
| 불변 | 사본은 frozen 모델. 여러 요청이 같이 읽어도 바뀌지 않음 |
| 인스턴스 간 차이 | 띄운 수만큼 사본이 따로 → 최대 TTL(5분) 차이 허용 (pattern-definition 트레이드오프) |
| 관측 | 다시 읽기 성공·실패를 구조화 로그로 남김 (이름, 내용 버전, 걸린 시간). 문구·사용자 값은 남기지 않음 |

### 1-2. 캐시하지 않는 것

| 데이터 | 까닭 |
|--------|------|
| 판·통·통 상태 이력·판 결과 | 강한 일관성 필요 (통 수 = 통 목록 개수). 저장소 직접 조회로 충분 (100 ~ 1,000명, 가정) |
| 반 진행 숫자·도시락 싼 날 수 | 읽을 때 계산. 느려지면 Phase 3 요약 표 또는 3장 DB 1 |
| recipe-service 응답 (서버 쪽 HTTP 캐시) | 메모리 사본 응답이 이미 빠름 (p95 200ms 이하 목표, 가정) |

- 기기 쪽 캐시(Service Worker 미리 받아 두기, IndexedDB 오늘 판 사본, 레시피 응답 연결 먼저)는  
  프론트엔드 설계 몫. logical-architecture.md 캐싱 전략 표 참조

---

## 2. 첫 버전에 Redis를 들이지 않는 까닭

| 안 | 좋은 점 | 대가 | 판단 |
|----|---------|------|------|
| A. 서비스 안 메모리 | 상시 비용 0, 부품 0, 장애 지점 0. 대상이 작고(설정 값·수십 KB 파일) 드물게 바뀜 | 인스턴스마다 최대 5분 차이, 되돌림 때 다시 띄우기 필요 | **채택** |
| B. Redis (관리형) | 인스턴스 간 같은 사본, 비우기 한 번으로 즉시 반영 | 상시 비용·보안 그룹·연결 관리·장애 지점 하나 더. 100 ~ 1,000명 규모에 얻는 것 적음 | 기각 (4장 조건 때 다시) |

- 근거: logical-architecture.md "별도 캐시 서버는 두지 않음", NFR-PREP-040 "캐시 서버·브로커 없음", YAGNI

---

## 3. 확장 단계 Redis database 할당표 (첫 버전 사용 안 함)

| Database | 서비스 | 용도 (후보) | 비고 |
|:--------:|--------|-------------|------|
| **DB 0** | 공통 영역 | 여러 서비스가 함께 읽는 설정 값 사본 (`common:config:{name}`) | 변경 때 영향도 분석 필수 |
| **DB 1** | prep-service | 반 진행 숫자 계산 결과, `prep-worker` 여러 개일 때 작업 잠금 | prep-service·prep-worker 전용 |
| **DB 2** | recipe-service | 내용 파일 공유 사본·현재 내용 버전 | recipe-service 전용 |
| **DB 3** | AI 예비 | AI 응답 캐시, 프롬프트 캐시 | AI 기능 도입 때만 (C3·C5) |
| **DB 4 ~ 14** | 예비 | Phase 3 서비스 분리(서비스 4개) 때 새 서비스용 | 미사용 |
| **DB 15** | 예비 | 긴급 백업·옮기기 | 미사용 |

### 3-1. 서비스별 키 후보 (Redis를 들일 때)

| DB | 키 패턴 | 설명 | TTL (가정) | 형 | 무효화 |
|:--:|---------|------|-----------|----|--------|
| 0 | `common:config:{name}` | 공유 설정 값 사본 | 5분 | Hash | 설정 값 바꾼 뒤 지움 |
| 1 | `prep:class-progress:{challengeId}` | 반 진행 숫자 (5명 미만 숨김은 읽는 쪽에서 그대로) | 1분 | Hash | 통 상태 바뀜 때 지움 |
| 1 | `prep:job-lock:{jobName}:{runDate}` | `prep-worker` 정해진 때 작업 잠금 | 작업 최대 시간 | String (SET NX) | 작업 끝날 때 지움 |
| 2 | `recipe:content:current` | 내용 파일 한 벌 (JSON) | 5분 | String | 게시·되돌림 CI가 지움 |
| 2 | `recipe:content:version` | 현재 `contentVersion` 값 | 5분 | String | 위와 같음 |
| 3 | `ai:response:{기능}:{해시}` | AI 응답 캐시 (입력 해시) | 기능별로 그때 정함 | String | 프롬프트 버전 바뀔 때 접두어째 지움 |
| 3 | `ai:prompt:{name}:{version}` | 프롬프트 템플릿 사본 | 1시간 | String | 버전 올릴 때 |

- 판·통 기록은 Redis를 들여도 캐시하지 않음 (1-2)  
- Redis를 들여도 메모리 사본을 앞에 두는 2단(메모리 → Redis → S3·저장소)으로 하고,  
  Redis가 멈추면 메모리 사본·원천으로 계속 (Redis를 필수 의존으로 만들지 않음)

### 3-2. 설정 예시 (Python, pydantic-settings)

```bash
# 서비스별 환경 변수 (확장 단계). 각 서비스는 자기 DB 번호만 씀
REDIS_URL=redis://${REDIS_HOST}:6379/2   # recipe-service → DB 2
REDIS_URL=redis://${REDIS_HOST}:6379/1   # prep-service, prep-worker → DB 1
```

- 격리: 각 서비스는 자기 DB만 접근. 공통 DB 0은 공유 설정 값이 필요할 때만  
- Redis Cluster 모드에서는 DB 0만 쓸 수 있음 → 키 앞에 `{prep}:`·`{recipe}:`·`{ai}:` 해시 태그를 붙이는 방식으로 바꿈

---

## 4. Redis를 들이는 조건 (신호)

| 번호 | 신호 (숫자는 가정) | 들일 DB | 확인 방법 |
|:----:|--------------------|---------|-----------|
| R1 | recipe-service 인스턴스 2개 이상이 늘 떠 있고, 내용 되돌림이 한 달 2번 넘음 (다시 띄우기 부담) | DB 2 | 운영 기록 |
| R2 | 활동 3,000명 신호 + 반 진행 숫자 조회 p95가 300ms 넘음 | DB 1 | 응답 시간 지표 |
| R3 | `prep-worker`를 여러 개로 나눠 돌림 (Phase 2 큐 분리 등)에서 DB 잠금으로 부족 | DB 1 | 작업 기록 |
| R4 | 사용자 화면 AI(C3 등) 도입 결정, 같은 입력 반복이 많아 응답 캐시로 비용이 줄 때 | DB 3 | ai-service-design 1.4 가중치로 재평가 |

- 신호가 없으면 들이지 않음. 들일 때는 이 문서 3장 할당표를 그대로 씀

---

## 5. 키 이름 규칙

| 서비스 | 접두어 | 예 |
|--------|--------|----|
| 공통 | `common` | `common:config:release` |
| prep-service·prep-worker | `prep` | `prep:config:rule` (첫 버전 로그 이름) |
| recipe-service | `recipe` | `recipe:content:current` (첫 버전 로그 이름) |
| AI 예비 | `ai` | `ai:response:{기능}:{해시}` |

- 형식 `{service}:{entity}:{id}`. 사용자 번호를 키에 넣을 때는 내부 번호만 (로그인 고유 번호·재료 값 같은 입력값 금지)

---

## 6. 관련 문서

- recipe-service 데이터 설계서: [recipe-service.md](./recipe-service.md) (9장 캐시)  
- recipe-service 내용 파일 스키마: [recipe-service-schema.md](./recipe-service-schema.md)  
- prep-service 데이터 설계서: `prep-service.md` (다른 아키가 작성 중, 이 문서는 캐시 쓰는 곳만 클래스에서 확인)  
- 논리 아키텍처: [../logical-architecture.md](../logical-architecture.md) 캐싱 전략
