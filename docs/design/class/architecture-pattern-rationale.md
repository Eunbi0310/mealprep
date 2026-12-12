# 설계 아키텍처 패턴 근거서

- 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 3-2 (근거 기록) · Step 3-3 1단계 바탕  
- 근거: `docs/design/pattern-definition.md`(D1 FastAPI, CRC·SAS, Phase 로드맵),  
  `docs/design/logical-architecture.md`(P1 ~ P8, T7·T13, SC1·SC7·SC13),  
  `docs/design/api/*.yaml`(x-controller, ErrorResponse, R9·R10), `docs/design/sequence/inner/*.puml` 29개,  
  `docs/plan/design/userstory.md`(NFR-PREP-030·060·065, NFR-RCP-020·030)  
- 결정 상태: 자동 진행 모드에서 아키가 확정. 사용자 팀 확인이 필요한 것은 7장에 따로 둠  
- 함께 보는 파일: `docs/design/class/common-base.puml` (공통 컴포넌트 클래스 설계)

## 읽기 전 용어 풀이

| 용어 | 쉬운 설명 |
|-----|--------|
| Clean 아키텍처 | 업무 규칙을 가운데, 입구·저장소·바깥 서비스를 바깥 껍질로 둠. 안쪽은 바깥을 모름 |
| Layered 아키텍처 | 받기 → 처리 → 읽기 세 층을 위에서 아래로 차례로 부르는 단순한 구조 |
| controller | 요청을 받는 입구. FastAPI 라우터(Router)가 이 몫 |
| usecase | 사용자 행동 하나(예: 판 시작)를 처음부터 끝까지 처리하는 클래스 |
| domain | 판·통·회원 같은 업무 대상과 규칙. 프레임워크·저장소를 모름 |
| gateway | usecase가 정한 약속(추상 클래스)을 실제 저장소·바깥 호출로 채우는 구현 |
| 칸 (바운디드 컨텍스트) | 한 서비스 안의 업무 구역. prep-service는 회원·밀프렙 기록·챌린지 세 칸 |

---

## 1. 결론 요약

| 실행 단위 | 설계 패턴 | 한 줄 까닭 | Python 패키지 |
|--------|--------|---------|------------|
| `prep-service` | **Clean** | 판 규칙이 많고, 같은 규칙을 두 입구가 씀 | `mealprep.prep` |
| `prep-worker` | **Clean (두 번째 입구)** | 같은 UseCase를 정해진 때 부름 (P4) | `mealprep.prep.worker` |
| `recipe-service` | **Layered** | 공개 GET 6개, 저장소 없음, 바깥은 S3 하나 | `mealprep.recipe` |
| 공통 | 공유 라이브러리 | 오류 모양·필드 이름·설정·시각·로그·상태 확인을 한 모양으로 | `mealprep.common` |

- 패키지 규칙: `mealprep.{서비스}` (ORG = ROOT = mealprep이라 한 번만 씀).  
  Java 표준 `com.{ORG}.{ROOT}.{SERVICE}`를 Python 패키지로 옮김  
- 이름 규칙: 모듈·함수·변수는 snake_case, 클래스는 PascalCase (PEP 8).  
  API 밖으로 나가는 필드는 camelCase (`CamelModel`)  
- AI 서비스 0개: 첫 버전에 AI 클래스 없음 (정의서 "AI 도입 조건 충족 때")

## 2. 판단 기준

| 기준 | 무게 | 보는 것 | 근거 |
|-----|-----|-------|-----|
| 규칙 정확성 시험 | 높음 | 저장소 없이 규칙만 단위 시험 가능한가 | NFR-PREP-060·065 |
| 입구 수 | 높음 | 같은 규칙을 부르는 입구가 몇 개인가 | 논리 P4, 정의서 CRC + SAS |
| 일정·인원 | 높음 | 3 ~ 6개월, 백엔드 1 ~ 2명이 만들 클래스 수 | 아키 성향, 유저스토리 164점 |
| 바깥 의존 수 | 중간 | 바깥 의존을 가짜로 바꿔 시험 가능한가 | NFR-PREP-010 |
| 나눌 자리 | 중간 | Phase 2 챌린지 분리 때 옮길 파일이 한곳인가 | 논리 P7, 정의서 Phase 2 |

- 규칙 정확성 시험은 데브-백 원칙("테스트 없는 코드는 작성하지 않음")과도 이어짐

---

## 3. prep-service: Clean

### 3-1. 고른 근거

- 판 하나의 규칙이 많음: 통 수 = 통 목록 개수, 통 상태 하나, 판 결과 하나, 체크된 통보다 적게 못 줄임.  
  규칙을 domain에 모으면 저장소 없이 단위 시험 가능  
- 판 끝 판정·알림 고르기를 API(앱 열 때)와 prep-worker(아침 8시)가 함께 씀 (P4).  
  내부 시퀀스의 `JudgePlanEndUseCase`·`JudgeChallengeCompletionUseCase`가 "공용"으로 그려짐.  
  UseCase가 FastAPI를 모르면 JobRunner가 같은 UseCase를 그대로 부름  
- 바깥 의존이 넷(저장소, Cognito, FCM, Parameter Store). gateway로 감싸면 시험 때 가짜로 바꿈  
- 내부 시퀀스 24개(prep-service 18 + prep-worker 6)가 이미 Router → UseCase → 엔티티·Repository로 그려짐

### 3-2. 계층별 책임과 모듈 이름

- 패키지는 **칸 먼저, 계층 다음**: `mealprep.prep.{칸}.{계층}`. 칸 = `member`·`plan`·`challenge`

| 계층 | 모듈 | 책임 |
|-----|-----|-----|
| controller | `mealprep.prep.{칸}.controller` | HTTP 받기, 형식 검사, sub 꺼내기, 오늘 KST 넘기기, 응답 모양 |
| usecase | `mealprep.prep.{칸}.usecase` | 행동 하나 = 클래스 하나, 트랜잭션 경계, 멱등 키 확인, 규칙 숫자 읽기 |
| domain | `mealprep.prep.{칸}.domain` | 업무 대상과 규칙. FastAPI·SQLAlchemy·boto3 import 0개 |
| gateway | `mealprep.prep.{칸}.gateway` | usecase 약속의 구현. 저장소 읽고 쓰기, Cognito·FCM 호출 |

- 계층별 클래스 이름 규칙  
  - controller: `{X}Router` (API `x-controller` 이름 그대로).  
    요청·응답 모델은 `controller/dto.py`의 `{X}Request`·`{X}Response` (`CamelModel` 상속)  
  - usecase: `{동사}{명사}UseCase` + `execute()`. 입력 `{X}Command`·`{X}Query`, 출력 `{X}Result` (dataclass).  
    저장소·바깥 약속은 `{X}Repository`·`{X}Gateway` (ABC, 칸마다 `usecase/interfaces.py` 한 파일)  
  - domain: 애그리게이트 `Plan`·`Member`, 엔티티 `Container`, 값 객체는 frozen dataclass,  
    규칙은 `{X}Policy` (예: `PlanEndPolicy`·`ContainerStatusPolicy`·`NotificationPolicy`)  
  - gateway: `SqlAlchemy{X}Repository`, `{기술}{X}Gateway` (예: `Boto3CognitoGateway`·`FirebaseFcmGateway`).  
    테이블 모델은 `{X}Row` (`gateway/rows.py`), gateway 밖으로 나가지 않음  
- `x-controller` 이름 10개: `TodayRouter`·`PlanRouter`·`CalendarRouter`·`ContainerRouter`·`GuideViewRouter`·  
  `NotificationRouter`·`MemberRouter`·`PlanEndRouter`·`NextScheduleRouter`·`ChallengeRouter`  
- 칸 밖 모듈

| 모듈 | 들어가는 것 |
|-----|---------|
| `mealprep.prep.main` | API 입구. `AppFactory.create_app()`에 라우터·상태 확인·`ErrorPolicy`를 넘김 |
| `mealprep.prep.worker` | prep-worker 입구. `JobRunner`, `__main__` (작업 이름을 받아 시작) |
| `mealprep.prep.settings` | `PrepSettings`(`BaseServiceSettings` 상속), 규칙 숫자 모델 `RuleConfig` |
| `mealprep.prep.shared` | 칸 여러 곳이 쓰는 것 (아래 목록) |
| `mealprep.prep.wiring` | 구현을 약속에 끼우는 조립 (`Depends` 공급 함수). 모든 계층을 아는 유일한 곳 |

- `mealprep.prep.shared`에 들어가는 것: `UnitOfWork`, `IdempotencyRepository`(약속 + 구현),  
  저장소 세션 만들기, `Idempotency-Key` 머리글 의존성, 칸 사이 사건 전달 (v1.1)  
- 의존 방향 (안쪽으로만)

| 계층 | import 해도 되는 것 | import 하면 안 되는 것 |
|-----|---------------|-----------------|
| domain | `mealprep.common.errors`·`time` | FastAPI, SQLAlchemy, boto3, 다른 계층 |
| usecase | domain, `common.errors`·`time`, `common.config`의 `ConfigProvider` | FastAPI, SQLAlchemy, boto3, gateway |
| gateway | usecase(약속), domain, SQLAlchemy, boto3, firebase-admin | controller |
| controller | usecase, `mealprep.common.web`·`schema`·`errors` | gateway, SQLAlchemy |

- 칸 사이 규칙  
  - `plan`·`challenge`는 `member.usecase`의 `MemberRepository` 약속만 씀 (회원 → 다른 칸: 사용자 번호만)  
  - `plan`은 `challenge`를 import 하지 않음. v1.1 "통 상태 바뀜·판 결과 기록됨"은  
    `mealprep.prep.shared`의 사건 전달로 이름만 부름 (논리 T15). Phase 2에 Pub-Sub로 바꿀 자리  
  - 사건·전달 클래스의 정확한 이름은 prep-service 클래스 설계에서 정함

### 3-3. 대안과 기각 까닭

| 대안 | 좋은 점 | 기각 까닭 |
|-----|-------|--------|
| Layered (recipe와 같게) | 클래스 수 적음 | 규칙 시험에 저장소가 필요해짐. JobRunner가 같은 규칙을 쓰기 어려움 |
| Hexagonal | 구조는 Clean과 거의 같음 | 가이드가 Port/Adapter 용어 금지. 시퀀스가 이미 UseCase·Gateway 이름 |
| 계층 먼저 패키지 | 계층이 한눈에 보임 | 챌린지 분리 때 네 계층 폴더에서 파일을 골라 뽑아야 함 |
| CQRS (읽기 모델 따로) | 오늘 화면 조회가 빠름 | 1,000명(가정) 규모에 필요 없음. 정의서 Phase 3 검토 대상 |
| Event Sourcing | 모든 변경이 사건으로 남음 | 정의서 5.15점 미적용. 상태 1줄 + 변경 이력 표로 충분 |

- Layered 기각 보충: Service가 저장소 세션에 묶이면 P4(하나의 규칙, 두 입구)와 NFR-PREP-065 시험이 무거워짐  
- 계층 먼저 패키지 예: `mealprep.prep.usecase.plan`. 칸 먼저면 `mealprep.prep.challenge` 한 폴더만 옮김

### 3-4. 대가 (잃는 것)과 줄이는 방법

- 클래스 수가 많음 (UseCase 약 30개, 약속·구현 짝).  
  줄이는 방법: 약속(ABC)은 바깥 경계(저장소·바깥 서비스)에만 둠. domain 규칙과 UseCase는 약속 없이 구체 클래스  
- domain·usecase가 `ApiError` 하위 예외를 바로 던져 HTTP 상태 번호를 앎.  
  오류 이름이 22개라 도메인 예외 → HTTP 예외 바꾸기 표를 따로 두면 짝이 22개 더 생김.  
  `mealprep.common.errors`는 FastAPI를 import 하지 않아 의존 방향은 지켜짐. 첫 버전은 이 대가를 받아들임  
- 트랜잭션 경계가 UseCase에 있어 UseCase가 `UnitOfWork` 약속을 앎 (내부 시퀀스와 같음)

---

## 4. prep-worker: 같은 코드의 두 번째 입구

- 같은 이미지·같은 `mealprep.prep` 패키지를 다른 시작 명령으로 띄움 (정의서 CRC + SAS).  
  명령 모양 예: `python -m mealprep.prep.worker morning` (작업 이름은 가정, 물리 설계에서 확정)  
- `JobRunner` = 작업용 controller. 작업 잠금(`JobRecordRepository`), 처리할 날 목록 셈(오늘 KST),  
  UseCase 차례로 부르기, 작업 기록·구조화 로그 남기기 (내부 시퀀스 prep-worker-아침작업실행)  
- UseCase는 칸 안에 둠 (규칙 한곳)  
  - 작업 전용: `EndDuePlansUseCase`·`SendNotificationsUseCase`·`EndChallengePeriodUseCase`·  
    `RetryWithdrawalCleanupUseCase`  
  - API와 공용: `JudgePlanEndUseCase`·`JudgeChallengeCompletionUseCase`(v1.1)  
- FastAPI 없이 시작: `AppFactory`는 쓰지 않고 `logging_setup`·`ConfigProvider`·`Clock`만 씀

| 대안 | 기각 까닭 |
|-----|--------|
| 따로 된 작업 서비스 (코드 따로) | 판 끝 규칙이 두 곳 → "앱 열 때와 같은 규칙"(P4, NFR-C12)이 깨짐 |
| Lambda 함수 묶음 | 코드는 같아도 실행 틀·배포 길이 둘. 정의서 D4 권장(Fargate)과 어긋남 |
| API 안 배경 작업 (APScheduler 등) | 여러 개 뜨면 작업이 겹치고 다시 시작 때 놓침. 감독(SAS)을 다 만들어야 함 |

---

## 5. recipe-service: Layered

### 5-1. 고른 근거

- 경로 6개 모두 공개 GET, 쓰기 0건, 저장소 없음, 바깥은 S3 내용 파일 하나 (API 설계서)  
- 가장 중요한 규칙: 출처·발행일·확인 날짜 셋이 다 있을 때만 보관 문구를 보임 (NFR-RCP-030).  
  이 규칙을 domain에 두면 HTTP 없이 단위 시험 가능  
- 내부 시퀀스 5개가 Router → Service → ContentRepository로 그려짐

### 5-2. 계층별 책임과 모듈 이름

| 계층 | 모듈 | 책임 |
|-----|-----|-----|
| controller | `mealprep.recipe.controller` | 질의 문자열 형식 검사, Service 부르기, 응답 모양 |
| service | `mealprep.recipe.service` | 안내 하나 = Service 하나. 내용 꺼내기 + 규칙 적용 |
| domain | `mealprep.recipe.domain` | 내용 파일 모델과 표시 규칙 |
| repository | `mealprep.recipe.repository` | S3 내용 파일 읽기, 메모리 5분 캐시, 지난 사본 지킴 |

- 계층별 클래스 이름 규칙  
  - controller: `RecipeRouter` (API `x-controller` 하나), `controller/dto.py`의 `{X}Response` (`CamelModel` 상속)  
  - service: `RecipeService`·`StorageGuideService`·`SauceGuideService`·`FlavorGuideService` (시퀀스 이름 그대로)  
  - domain: 내용 모델은 Pydantic frozen (예: `Recipe`), 값 객체는 frozen dataclass (예: `VerifiedText`),  
    규칙은 `StorageTextRule` (`PortionGuidePolicy`는 prep `plan.domain`. 3단계 통합 검증에서 고침)  
  - repository: `ContentRepository` (ABC) + `S3ContentRepository`  
- 칸 밖 모듈: `mealprep.recipe.main`(AppFactory 조립), `mealprep.recipe.settings`(`RecipeSettings`)  
- 의존 방향: controller → service → domain·repository, repository → domain. 거꾸로 0개  
- 표준과 다른 점 1: Layered 표준의 `Service` 약속 + `ServiceImpl` 짝을 두지 않음.  
  구현이 하나뿐이고, 시험은 `ContentRepository`를 가짜로 바꾸면 충분함. 약속은 바깥 경계(S3)에만 둠  
- 표준과 다른 점 2: `repository/entity`(저장소 테이블 모델) 없음. 저장소가 없기 때문

### 5-3. 대안과 기각 까닭

| 대안 | 좋은 점 | 기각 까닭 |
|-----|-------|--------|
| Clean (prep과 같은 모양) | 두 서비스 구조가 같음 | 읽기 전용에 UseCase·약속 짝은 얻는 것 없음. 클래스 수 약 2배 |
| 라우터 안에서 바로 처리 | 코드가 가장 짧음 | 보관 문구 안전 규칙 시험이 HTTP에 묶임. 규칙이 라우터 6곳에 흩어짐 |
| prep-service 안 모듈로 합침 | 배포 하나 | 레시피 멈춤이 체크를 막지 않게 나눈 결정(NFR-RCP-020, A3)과 어긋남 |

---

## 6. 공통 모듈 `mealprep.common`

### 6-1. 담는 기준

- 두 서비스가 **같은 모양으로** 쓰고, API·유저스토리·내부 시퀀스·논리 아키텍처에 근거가 있는 것만  
- 업무 단어(판·통·레시피) 0개. 오류 이름(code) 값도 서비스가 정함  
- 한 서비스만 쓰는 것은 그 서비스에 둠

| 하위 모듈 | 클래스 | 근거 | 프레임워크 |
|--------|------|-----|--------|
| `schema` | `CamelModel` | 두 API "필드 이름은 camelCase" | Pydantic만 |
| `errors` | `FieldError`, `ErrorResponse`, `ApiError`, 상태별 6개 | 두 API 공통 오류 모양, R10 | Pydantic만 |
| `time` | `Clock`, `SystemClock`, `FixedClock`(시험용) | NFR-PREP-060 C9, 시퀀스 "오늘 KST" | 없음 |
| `config` | `BaseServiceSettings`, `ConfigProvider` 외 2개 | 논리 P6·T7, SC10 | pydantic-settings, boto3 |
| `web` | `ErrorPolicy`, `FieldErrorMapper`, `ExceptionHandlers` | R10 "422 대신 400" | FastAPI |
| `web` | `AuthenticatedUser`, `CurrentUserDependency` | SC1·P8·R5, 시퀀스 "sub 꺼내기" | FastAPI |
| `web` | `RequestLoggingMiddleware`, `JsonLogFormatter` 외 1개 | NFR-PREP-030, 시퀀스 "구조화 로그" | FastAPI, logging |
| `web` | `HealthRouter` 외 3개 | 논리 "/health"(두 서비스), 정의서 HEM, T13 | FastAPI |
| `web` | `AppFactory` | 두 서비스 `main`의 조립 순서를 하나로 | FastAPI |

- 상태별 예외 6개: `BadRequestError`(400)·`UnauthorizedError`(401)·`NotFoundError`(404)·`ConflictError`(409)·  
  `InternalServerError`(500)·`ServiceUnavailableError`(503, recipe `CONTENT_UNAVAILABLE`)  
- `config` 외 2개: `ParameterStoreConfigProvider`, `ConfigUnavailableError`  
- 로그 외 1개: `logging_setup` 모듈 (`configure_logging()`)  
- 상태 확인 외 3개: `HealthCheck`, `HealthCheckResult`, `HealthResponse`  
- `FixedClock` 근거: 판 끝 경계·마지막 날 시험 (유저스토리 남은 확인 6번, 가디언 집중 점검 대상)  
- `RequestLoggingMiddleware` 근거: NFR-PREP-030 "막힌 요청은 따로 남겨 되풀이되는지 봄".  
  sub 원문·본문·토큰은 남기지 않고 sub 해시 앞 12자만 남김 (SC2)  
- `CurrentUserDependency`는 지금 prep-service만 씀 (recipe는 공개 GET, SC7). 그래도 공통에 둔 까닭:  
  sub를 넘기는 방법은 서비스가 아니라 진입 계층의 약속이고, Phase 2에 챌린지 서비스가 나뉘면  
  같은 모양으로 씀. 바꿀 곳을 한곳으로 둠

### 6-2. 넣지 않은 것과 까닭

| 후보 | 넣지 않은 까닭 |
|-----|-----------|
| 요청 상한 (요청 수·본문 크기) | 진입점(API Gateway) 몫 (P8, SC7). 서비스에도 두면 같은 일을 두 번 함 |
| 멱등 키 묶음 | prep-service만 씀 (recipe 쓰기 0건) |
| `UnitOfWork`, 저장소 세션, Repository 바탕 | prep-service만 저장소가 있음 |
| `JobRunner`, `JobRecordRepository` | prep-worker만 씀 |
| 메모리 캐시 감싸기 (TTLCache) | recipe-service만 씀 |
| 요청 번호 응답 머리글 | API 설계에 없음. 요청 번호는 로그 안에만 둠 |
| 회원 없음 오류 (`MEMBER_NOT_FOUND`) | prep-service 업무 오류 |

- 요청 상한 보충: `TOO_MANY_REQUESTS`(recipe API)도 진입점이 돌려줌  
- 멱등 키 묶음: `IdempotencyRepository`, `Idempotency-Key` 머리글 의존성, `IdempotentResult`  
- 설정 값 5분 캐시는 `ParameterStoreConfigProvider` 안쪽 일이라 따로 캐시 클래스를 두지 않음

### 6-3. 공통 모듈을 나눠 주는 방법

- 고른 안: 한 저장소(모노레포) 안 `common/` 파이썬 패키지를 두 서비스가 경로 의존으로 설치.  
  이미지 틀 하나 (CRC)  
- 바꿀 때 규칙: `mealprep.common`을 고치면 두 서비스 시험을 모두 돌림 (CI 몫, 데브옵스 단계에서 정함)

| 대안 | 기각 까닭 |
|-----|--------|
| 서비스마다 복사 | 오류 모양이 벌써 두 API 설계서에서 갈림 (7장 1번). 복사하면 더 벌어짐 |
| 사설 패키지 저장소 + 버전 | 서비스 2개·3 ~ 6개월에 버전 올리기·저장소 운영 부담만 늘어남 |

### 6-4. Clean 의존 방향과 공통 모듈

- `common.schema`·`errors`·`time`과 `common.config`의 `ConfigProvider`(추상)은 FastAPI·boto3를 import 하지 않음.  
  usecase·domain에서 import 가능  
- `ParameterStoreConfigProvider`(boto3)는 `main`·`worker`·`wiring`(조립)에서만 만들고,  
  usecase에는 `ConfigProvider` 약속으로 넘김  
- `common.web`은 FastAPI를 import 함. controller·`main`에서만 씀  
- `ConfigProvider.current()`는 동기 함수. 만료 때 5분에 한 번 Parameter Store를 부르며 수십 ms(가정) 막힘을  
  받아들임. 문제가 보이면 배경 다시 읽기로 바꿈 (공통 한곳만 고침)

---

## 7. 다음 단계로 넘길 것과 확인 필요

1. 두 API 오류 모양이 다름 (API 설계 담당 아키 결정)  
   - 형식 오류 이름: prep `VALIDATION_ERROR` / recipe `INVALID_REQUEST`  
   - 빈 context: prep null / recipe `{}`. recipe는 `details`·`context`가 필수 칸 아님  
   - 지금 처리: `ErrorPolicy` 값으로 둘 다 받게 설계  
   - 권장: 하나로 맞춤 (`VALIDATION_ERROR`, null, 네 칸 모두 필수)  
2. 오류 이름 빠짐 (API 설계 담당 아키)  
   - recipe API 목록에 500 내부 오류 이름 없음. 두 API 모두 알 수 없는 경로·메서드(404·405) 이름 없음  
   - 지금 처리: `ErrorPolicy.internal_code`·`route_not_found_code`로 자리만 둠  
   - 권장: `INTERNAL_ERROR`·`ROUTE_NOT_FOUND`를 두 목록에 더함  
3. `/health`가 두 API 설계서에 없음 (API 설계 담당 아키)  
   - 지금 처리: `HealthRouter`로 설계. 권장: API 설계서에 운영 경로로 더함  
4. 진입점이 sub·그룹을 서비스로 넘기는 방법과 진입점 우회 막기 SC13 (물리 아키텍처)  
   - 지금 처리: 머리글 이름을 설정 값(`auth_sub_header`·`auth_groups_header`)으로 둠  
5. (닫음, 2026-12-12) 운영자 열람 API(NFR-PREP-035)가 API 설계에 없음  
   - 사용자 팀 확정: 열람 API 대신 기록 남는 열람 계정 + DB 감사 로그 (HighLevel 11.2.2). 클래스 더할 것 없음  
   - 지금 처리: `AuthenticatedUser.groups`만 준비 (그대로)  
6. 규칙 숫자 모델의 칸과 Parameter Store 키 이름 (서비스별 클래스 설계)  
   - 지금 처리: `ConfigProvider<T>`의 T로 받음. prep `RuleConfig` 등은 서비스별 설계에서 정함

- 서비스별 클래스 설계 담당에게: `!include` 금지라 공통 클래스는 `common-base.puml`의 이름·칸·메서드를  
  그대로 다시 적음. 공통 후보가 새로 생기면 6-1 기준(두 서비스가 같은 모양으로 씀)으로 따짐
