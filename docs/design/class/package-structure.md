# 패키지 구조도와 클래스 설계 통합 검증

- 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 3-3 3단계 (통합·검증)  
- 근거: `docs/design/class/*.puml` 5개, `architecture-pattern-rationale.md`, `docs/design/api/*.yaml` 2개,  
  `docs/design/sequence/inner/*.puml` 29개, 패키지 표준 `standard_package_structure.md` (Java 예시를 Python으로 옮김)  
- 독자: 데브-백(파일 만들기), 데이터 설계 담당(rows·alembic 자리), 가디언(시험 자리)  
- 검증 스크립트: `.temp/tools/verify-class-integration.py`·`verify-package-layout.py` (어긋남 0이면 종료 코드 0)

## 읽기 전 용어 풀이

| 용어 | 쉬운 설명 |
|-----|--------|
| 배포 단위 (이미지) | 서버에 올리는 한 묶음. 이번 설계는 prep 이미지·recipe 이미지 둘 |
| 모듈 (.py 파일) | Python 코드 파일 하나. 클래스 여러 개를 담을 수 있음 |
| 패키지 (폴더) | `__init__.py`가 있는 폴더. 점(.)으로 이어 부름 (예: `mealprep.prep.plan`) |
| 이름 공간 패키지 | `__init__.py` 없는 바깥 폴더. 따로 설치한 `common`·`prep`·`recipe`가 `mealprep` 이름을 함께 씀 |
| import 순환 | A 파일이 B를, B 파일이 다시 A를 부르는 고리. Python은 시작할 때 오류가 남 |
| 약속 (ABC) | usecase가 정한 추상 클래스. gateway가 실제 저장소·바깥 호출로 채움 |

---

## 1. 배포 단위와 시작 명령

| 배포 단위 | 폴더 | Python 패키지 | 시작 명령 (모양은 가정) | 저장소 |
|--------|-----|------------|------------------|-----|
| prep 이미지 · prep-service | `prep-service/` | `mealprep.prep` | `uvicorn mealprep.prep.main:app` | RDS PostgreSQL |
| prep 이미지 · prep-worker | `prep-service/` (같은 코드) | `mealprep.prep.worker` | `python -m mealprep.prep.worker morning` 또는 `evening` | 같은 저장소 |
| recipe 이미지 | `recipe-service/` | `mealprep.recipe` | `uvicorn mealprep.recipe.main:app` | 없음 (S3 내용 파일) |
| 공통 라이브러리 | `common/` | `mealprep.common` | 없음 (두 이미지가 설치) | 없음 |

- 같은 저장소(모노레포) 안 `common/`을 두 이미지가 경로 의존으로 설치 (근거서 6-3)  
- 세 묶음 모두 `src/mealprep/` 아래에 둠. `src/mealprep/`에는 `__init__.py`를 두지 않음 (이름 공간 패키지)  
- 작업 이름(`morning`·`evening`)·Dockerfile 내용은 물리 설계·데브옵스 단계에서 확정

## 2. 저장소 뿌리

```text
mealprep/                     ← 저장소 뿌리
├── common/                   ← 공통 라이브러리 (3장)
├── prep-service/             ← prep 이미지 (4장)
├── recipe-service/           ← recipe 이미지 (5장)
├── docs/                     ← 기획·설계 문서 (이미 있음)
└── docker-compose.yml        ← 로컬 개발용 저장소 (이미 있음, 남은 확인 3번)
```

## 3. 공통 라이브러리 `mealprep.common`

```text
common/                                 ← 공유 라이브러리 mealprep-common (두 이미지가 경로 의존으로 설치)
├── pyproject.toml                      ← 이름 mealprep-common. 의존: pydantic·pydantic-settings·fastapi·boto3 (가정)
├── src/
│   └── mealprep/                       ← 이름 공간 패키지 (PEP 420, __init__.py 없음)
│       └── common/
│           ├── __init__.py
│           ├── schema.py               ← CamelModel
│           ├── errors.py               ← 9개 (아래 "긴 파일의 클래스 목록")
│           ├── time.py                 ← Clock, SystemClock, FixedClock
│           ├── config/                 ← 설정 (provider.py는 boto3 없음, parameter_store.py만 boto3)
│           │   ├── __init__.py
│           │   ├── provider.py         ← ConfigProvider, ConfigUnavailableError
│           │   ├── settings.py         ← BaseServiceSettings
│           │   └── parameter_store.py  ← ParameterStoreConfigProvider
│           └── web/                    ← FastAPI 의존. controller·main만 import (usecase·domain은 import 0개)
│               ├── __init__.py
│               ├── error_handlers.py   ← ErrorPolicy, FieldErrorMapper, ExceptionHandlers
│               ├── auth.py             ← AuthenticatedUser, CurrentUserDependency
│               ├── request_logging.py  ← RequestLoggingMiddleware, JsonLogFormatter
│               ├── logging_setup.py    ← logging_setup
│               ├── health.py           ← HealthCheck, HealthCheckResult, HealthResponse, HealthRouter
│               └── app_factory.py      ← AppFactory
└── tests/                              ← 공통 시험 (오류 모양·camelCase·KST·설정 캐시)
    ├── test_errors.py
    ├── test_time.py
    ├── test_config.py
    └── test_web.py
```

## 4. prep 이미지 `mealprep.prep` (prep-service + prep-worker)

```text
prep-service/                                            ← prep 이미지 = prep-service(API) + prep-worker(작업). 코드 하나, 시작 명령 둘
├── pyproject.toml                                       ← 이름 mealprep-prep. 의존(가정): mealprep-common(경로 ../common)·sqlalchemy·alembic·PostgreSQL 드라이버·firebase-admin·boto3·uvicorn
├── Dockerfile                                           ← 자리. API: uvicorn mealprep.prep.main:app / 작업: python -m mealprep.prep.worker {작업}
├── alembic.ini                                          ← 저장소 바꾸기 이력 설정 (prep만, recipe는 저장소 없음)
├── alembic/
│   ├── env.py                                           ← target_metadata = shared/db.py의 Base.metadata (모든 rows 모듈을 읽어 둠)
│   └── versions/                                        ← 바꾸기 파일 (데이터 설계 뒤 첫 파일)
├── src/
│   └── mealprep/                                        ← 이름 공간 패키지 (PEP 420, __init__.py 없음)
│       └── prep/
│           ├── __init__.py
│           ├── main.py                                  ← prep_main, DatabaseHealthCheck, RuleConfigHealthCheck
│           ├── settings.py                              ← PrepSettings, RuleConfig
│           ├── wiring.py                                ← wiring
│           ├── shared/                                  ← 칸 여럿이 쓰는 것. unit_of_work·idempotency·events는 프레임워크 없음 → usecase가 import
│           │   ├── __init__.py
│           │   ├── unit_of_work.py                      ← UnitOfWork
│           │   ├── idempotency.py                       ← IdempotencyRecord, IdempotencyRepository, IdempotentResult
│           │   ├── events.py                            ← EventDispatcher, InProcessEventDispatcher
│           │   ├── db.py                                ← DatabaseSessionFactory, SqlAlchemyUnitOfWork, SqlAlchemyIdempotencyRepository, IdempotencyRow
│           │   └── web.py                               ← IdempotencyKeyDependency
│           ├── worker/                                  ← prep-worker 입구 (같은 이미지, 시작 명령만 다름)
│           │   ├── __init__.py
│           │   ├── __main__.py                          ← worker_main
│           │   ├── job_runner.py                        ← JobRunner, StepResult, JobRunResult
│           │   └── job_record.py                        ← JobName, JobLock, JobRecordRepository, SqlAlchemyJobRecordRepository, JobRecordRow
│           ├── member/                                  ← 회원 칸
│           │   ├── __init__.py
│           │   ├── controller/                          ← HTTP 입구 (Router = API x-controller)
│           │   │   ├── __init__.py
│           │   │   └── router.py                        ← MemberRouter
│           │   ├── usecase/                             ← 행동 하나 = 파일 하나. interfaces.py = 저장소·바깥 약속(ABC)
│           │   │   ├── __init__.py
│           │   │   ├── interfaces.py                    ← MemberRepository, PendingCleanupRepository, CognitoGateway
│           │   │   ├── withdraw_member.py               ← WithdrawMemberCommand, WithdrawMemberUseCase
│           │   │   ├── retry_withdrawal_cleanup.py      ← RetryWithdrawalCleanupResult, RetryWithdrawalCleanupUseCase
│           │   │   └── purge_expired_idempotency_records.py ← PurgeExpiredIdempotencyRecordsResult, PurgeExpiredIdempotencyRecordsUseCase (아침 작업 5단계)
│           │   ├── domain/                              ← 업무 대상·규칙. FastAPI·SQLAlchemy·boto3 import 0개
│           │   │   ├── __init__.py
│           │   │   ├── member.py                        ← Member, SignupConsentRecord, NotificationConsent, ConsentStatus
│           │   │   ├── pending_cleanup.py               ← PendingCleanup, CognitoDeleteResult
│           │   │   └── errors.py                        ← MemberNotFoundError, ConsentRequiredError
│           │   └── gateway/                             ← 약속 구현 (SQLAlchemy·boto3 등 바깥 기술은 여기만)
│           │       ├── __init__.py
│           │       ├── repositories.py                  ← SqlAlchemyMemberRepository, SqlAlchemyPendingCleanupRepository
│           │       ├── cognito.py                       ← Boto3CognitoGateway
│           │       └── rows.py                          ← MemberRow, PendingCleanupRow
│           ├── plan/                                    ← 밀프렙 기록 칸 (판·통·판 끝·알림)
│           │   ├── __init__.py
│           │   ├── controller/                          ← HTTP 입구 (Router = API x-controller)
│           │   │   ├── __init__.py
│           │   │   ├── today_router.py                  ← TodayRouter
│           │   │   ├── plan_router.py                   ← PlanRouter
│           │   │   ├── calendar_router.py               ← CalendarRouter
│           │   │   ├── container_router.py              ← ContainerRouter
│           │   │   ├── guide_view_router.py             ← GuideViewRouter
│           │   │   ├── notification_router.py           ← NotificationRouter
│           │   │   ├── plan_end_router.py               ← PlanEndRouter
│           │   │   ├── next_schedule_router.py          ← NextScheduleRouter
│           │   │   └── dto.py                           ← 61개 (아래 "긴 파일의 클래스 목록")
│           │   ├── usecase/                             ← 행동 하나 = 파일 하나. interfaces.py = 저장소·바깥 약속(ABC)
│           │   │   ├── __init__.py
│           │   │   ├── interfaces.py                    ← 11개 (아래 "긴 파일의 클래스 목록")
│           │   │   ├── read_models.py                   ← EndedPlanItem, CalendarDayEntry
│           │   │   ├── get_today.py                     ← GetTodayUseCase, GetTodayQuery, TodayStatus, TodayResult
│           │   │   ├── list_ended_plans.py              ← ListEndedPlansUseCase, ListEndedPlansQuery, EndedPlanListResult
│           │   │   ├── start_plan.py                    ← StartPlanUseCase, StartPlanCommand, StartPlanResult
│           │   │   ├── get_plan_guide.py                ← GetPlanGuideUseCase, GetPlanGuideQuery, PlanGuideResult
│           │   │   ├── get_calendar.py                  ← GetCalendarUseCase, GetCalendarQuery, CalendarResult, GetCalendarDayQuery, CalendarDayResult
│           │   │   ├── add_my_menu.py                   ← AddMyMenuUseCase, AddMyMenuCommand
│           │   │   ├── confirm_plan_recipes.py          ← ConfirmPlanRecipesUseCase, ConfirmPlanRecipesCommand, PlanRecipesResult
│           │   │   ├── record_containers.py             ← RecordContainersUseCase, RecordContainersCommand, ContainersResult
│           │   │   ├── adjust_container_count.py        ← AdjustContainerCountUseCase, AdjustContainerCountCommand
│           │   │   ├── change_container_status.py       ← ChangeContainerStatusUseCase, ChangeContainerStatusCommand, StatusChangeResult
│           │   │   ├── bulk_change_container_status.py  ← BulkChangeContainerStatusUseCase, BulkChangeContainerStatusCommand, BulkChangeItem, BulkChangeItemResult, BulkStatusChangeResult
│           │   │   ├── record_guide_view.py             ← RecordGuideViewUseCase, RecordGuideViewCommand
│           │   │   ├── set_evening_reminder.py          ← SetEveningReminderUseCase, SetEveningReminderCommand, EveningReminderResult
│           │   │   ├── update_notification_consent.py   ← UpdateNotificationConsentUseCase, UpdateNotificationConsentCommand, NotificationConsentResult
│           │   │   ├── get_plan_review.py               ← GetPlanReviewUseCase, GetPlanReviewQuery, PlanReviewResult
│           │   │   ├── fill_blanks.py                   ← FillBlanksUseCase, FillBlanksCommand, BlankFill, BlankFillResult
│           │   │   ├── record_reflection.py             ← RecordReflectionUseCase, RecordReflectionCommand, ReflectionResult
│           │   │   ├── get_plan_result.py               ← GetPlanResultUseCase, GetPlanResultQuery, PlanResultView
│           │   │   ├── correct_plan_result.py           ← CorrectPlanResultUseCase, CorrectPlanResultCommand, ResultCorrectionResult
│           │   │   ├── set_next_schedule.py             ← SetNextScheduleUseCase, SetNextScheduleCommand, NextScheduleResult
│           │   │   ├── postpone_next_schedule.py        ← PostponeNextScheduleUseCase, PostponeNextScheduleCommand, PostponeResult
│           │   │   ├── judge_plan_end.py                ← JudgePlanEndUseCase, PlanEndOutcome, PlanEndJudgement
│           │   │   ├── end_due_plans.py                 ← EndDuePlansUseCase, EndDuePlansCommand, EndDuePlansResult
│           │   │   └── send_notifications.py            ← SendNotificationsUseCase, NotificationJob, SendNotificationsCommand, SendNotificationsResult
│           │   ├── domain/                              ← 업무 대상·규칙. FastAPI·SQLAlchemy·boto3 import 0개
│           │   │   ├── __init__.py
│           │   │   ├── values.py                        ← 10개 (아래 "긴 파일의 클래스 목록")
│           │   │   ├── container.py                     ← 8개 (아래 "긴 파일의 클래스 목록")
│           │   │   ├── plan.py                          ← Plan, MyMenu, PlanRecipe, EveningReminder, ContainerCountChange, ReviewSheet, ReturnGuidePolicy
│           │   │   ├── plan_end_policy.py               ← PlanEndPolicy
│           │   │   ├── portion_guide_policy.py          ← PortionGuidePolicy, PlanGuideDecision
│           │   │   ├── plan_result.py                   ← PlanResult, ResultNumbers, ResultDisplay, PlanEndSummary
│           │   │   ├── next_schedule.py                 ← NextSchedule
│           │   │   ├── reflection.py                    ← Reflection, ContainerReflection, ReasonAnswer, PortionAnswer
│           │   │   ├── personal_standard.py             ← PersonalStandard, StandardRule, StandardChange, PersonalStandardPolicy
│           │   │   ├── guide_view.py                    ← GuideView, GuideKind
│           │   │   ├── notification.py                  ← 9개 (아래 "긴 파일의 클래스 목록")
│           │   │   ├── events.py                        ← PlanStarted, PlanResultRecorded
│           │   │   └── errors.py                        ← 14개 (아래 "긴 파일의 클래스 목록")
│           │   └── gateway/                             ← 약속 구현 (SQLAlchemy·boto3 등 바깥 기술은 여기만)
│           │       ├── __init__.py
│           │       ├── plan_repository.py               ← SqlAlchemyPlanRepository, SqlAlchemyPlanReadRepository
│           │       ├── plan_result_repository.py        ← SqlAlchemyPlanResultRepository
│           │       ├── next_schedule_repository.py      ← SqlAlchemyNextScheduleRepository
│           │       ├── reflection_repository.py         ← SqlAlchemyReflectionRepository, SqlAlchemyPersonalStandardRepository
│           │       ├── guide_view_repository.py         ← SqlAlchemyGuideViewRepository
│           │       ├── notification_repository.py       ← SqlAlchemyReminderReservationRepository, SqlAlchemyNotificationRecordRepository
│           │       ├── fcm.py                           ← FirebaseFcmGateway
│           │       └── rows.py                          ← 14개 (아래 "긴 파일의 클래스 목록")
│           └── challenge/                               ← 챌린지 칸 (v1.1). plan → challenge import 0개
│               ├── __init__.py
│               ├── controller/                          ← HTTP 입구 (Router = API x-controller)
│               │   ├── __init__.py
│               │   ├── router.py                        ← ChallengeRouter
│               │   └── dto.py                           ← ClassProgressDto, MyPlanNumbersDto, ChallengeInviteResponse, JoinChallengeResponse, ChallengeProgressResponse, QuitChallengeResponse
│               ├── usecase/                             ← 행동 하나 = 파일 하나. interfaces.py = 저장소·바깥 약속(ABC)
│               │   ├── __init__.py
│               │   ├── interfaces.py                    ← ChallengeRepository, ChallengeParticipationRepository
│               │   ├── find_challenge_invite.py         ← FindChallengeInviteUseCase, FindChallengeInviteQuery, ChallengeInviteResult
│               │   ├── join_challenge.py                ← JoinChallengeUseCase, JoinChallengeCommand, JoinChallengeResult
│               │   ├── get_challenge_progress.py        ← GetChallengeProgressUseCase, GetChallengeProgressQuery, ChallengeProgressResult
│               │   ├── quit_challenge.py                ← QuitChallengeUseCase, QuitChallengeCommand, QuitChallengeResult
│               │   ├── link_challenge_plan.py           ← LinkChallengePlanUseCase
│               │   ├── judge_challenge_completion.py    ← JudgeChallengeCompletionUseCase, CompletionJudgement
│               │   └── end_challenge_period.py          ← EndChallengePeriodUseCase, EndChallengePeriodCommand, EndChallengePeriodResult
│               ├── domain/                              ← 업무 대상·규칙. FastAPI·SQLAlchemy·boto3 import 0개
│               │   ├── __init__.py
│               │   ├── challenge.py                     ← Challenge, PeriodEndTarget, PeriodEndOutcome
│               │   ├── participation.py                 ← ChallengeParticipation, ParticipationStatus
│               │   ├── progress_policy.py               ← ChallengeProgressPolicy, ClassNumbers
│               │   └── errors.py                        ← ChallengeNotFoundError, ParticipationNotFoundError, ChallengeEndedError
│               └── gateway/                             ← 약속 구현 (SQLAlchemy·boto3 등 바깥 기술은 여기만)
│                   ├── __init__.py
│                   ├── repositories.py                  ← SqlAlchemyChallengeRepository, SqlAlchemyChallengeParticipationRepository
│                   ├── challenge_status_gateway.py      ← SqlAlchemyChallengeStatusGateway
│                   └── rows.py                          ← ChallengeRow, ChallengeParticipationRow, ChallengePeriodEndRow
└── tests/
    ├── conftest.py                                      ← FixedClock·가짜 약속(메모리 저장소)·시험 설정
    ├── unit/                                            ← 저장소 없이 도는 시험 (domain 규칙·usecase + 가짜 약속)
    │   ├── member/
    │   ├── plan/                                        ← Plan·ContainerStatusPolicy·PlanEndPolicy·PlanResult 경계(마지막 날)
    │   ├── challenge/
    │   └── worker/                                      ← JobRunner 밀린 날 몰아 처리·잠금
    ├── integration/                                     ← gateway + 실제 PostgreSQL (rows·잠가 읽기·고유 키)
    └── api/                                             ← FastAPI TestClient로 27개 경로 (400·401 MEMBER_NOT_FOUND·409·멱등 키)
```

## 5. recipe 이미지 `mealprep.recipe`

```text
recipe-service/                               ← recipe 이미지 (공개 GET 6개, 저장소 없음)
├── pyproject.toml                            ← 이름 mealprep-recipe. 의존: mealprep-common(경로 ../common)·boto3·uvicorn (가정)
├── Dockerfile                                ← 자리. uvicorn mealprep.recipe.main:app
├── src/
│   └── mealprep/                             ← 이름 공간 패키지 (PEP 420, __init__.py 없음)
│       └── recipe/
│           ├── __init__.py
│           ├── main.py                       ← main
│           ├── settings.py                   ← RecipeSettings
│           ├── controller/                   ← HTTP 입구 (Router = API x-controller)
│           │   ├── __init__.py
│           │   ├── router.py                 ← RecipeRouter, QueryValidationError
│           │   └── dto.py                    ← 16개 (아래 "긴 파일의 클래스 목록")
│           ├── service/                      ← 안내 하나 = Service 하나
│           │   ├── __init__.py
│           │   ├── recipe_service.py         ← RecipeService
│           │   ├── sauce_guide_service.py    ← SauceGuideService
│           │   ├── storage_guide_service.py  ← StorageGuideService
│           │   ├── flavor_guide_service.py   ← FlavorGuideService
│           │   └── results.py                ← 10개 (아래 "긴 파일의 클래스 목록")
│           ├── domain/                       ← 업무 대상·규칙. FastAPI·SQLAlchemy·boto3 import 0개
│           │   ├── __init__.py
│           │   ├── content.py                ← 12개 (아래 "긴 파일의 클래스 목록")
│           │   ├── rule.py                   ← StorageTextRule
│           │   ├── model/                    ← 값 객체 (enums.py → content.py → values.py 차례로 import)
│           │   │   ├── __init__.py
│           │   │   ├── enums.py              ← VerificationStatus, SauceMethod, FlavorScope
│           │   │   └── values.py             ← VerifiedText, FrozenDisplay, RecipeRef
│           │   └── errors.py                 ← RecipeNotFoundError, ContentUnavailableError
│           └── repository/                   ← S3 내용 파일 읽기 + 메모리 5분 캐시
│               ├── __init__.py
│               ├── content_repository.py     ← ContentRepository
│               ├── s3_content_repository.py  ← S3ContentRepository, ContentCache, ContentSnapshot
│               └── health.py                 ← ContentHealthCheck
└── tests/
    ├── conftest.py                           ← 가짜 ContentRepository·시험용 내용 파일
    ├── unit/                                 ← StorageTextRule (출처·발행일·확인 날짜 셋 다 있을 때만 보임)·Service 4개
    └── api/                                  ← TestClient로 6개 경로 (질의 검사 400·503 CONTENT_UNAVAILABLE)
```

## 6. 긴 파일의 클래스 목록 (클래스 8개 이상)

- `mealprep/common/errors.py` (9개)  
  FieldError, ErrorResponse, ApiError, BadRequestError, UnauthorizedError, NotFoundError, ConflictError,  
  InternalServerError, ServiceUnavailableError  
- `mealprep/prep/plan/controller/dto.py` (61개)  
  IdempotentResultDto, ProgressDto, ContainerMenuDto, ContainerDto, PlanEndSummaryDto, AppNoticeDto,  
  TodayResponse, EndedPlanSummaryDto, EndedPlanListResponse, IntRangeDto, PlanRangesDto, PlanGuideResponse,  
  CalendarResponse, CalendarDayContainerDto, CalendarDayResponse, SignupConsentDto, StartPlanRequest,  
  StartPlanResponse, MyMenuCreateRequest, MyMenuResponse, RecipeRefDto, PlanRecipesRequest,  
  PlanRecipesResponse, RecipeMenuInput, MyMenuInput, ContainerInput, RecordContainersRequest,  
  AdjustContainerCountRequest, ContainersResponse, StatusChangeRequest, StatusChangeResponse,  
  BulkStatusChangeItemDto, BulkStatusChangeRequest, BulkStatusChangeResultDto, BulkStatusChangeResponse,  
  GuideViewRequest, GuideViewResponse, EveningReminderRequest, EveningReminderResponse,  
  NotificationConsentRequest, NotificationConsentResponse, PresetReasonDto, ContainerAnswerDto,  
  ReflectionAnswersDto, PlanReviewResponse, BlankFillItemDto, BlankFillRequest, BlankFillResultDto,  
  BlankFillResponse, ReflectionRequest, PersonalStandardDto, ReflectionResponse, ResultNumbersDto,  
  NextScheduleSummaryDto, PlanResultResponse, ResultCorrectionRequest, ResultCorrectionResponse,  
  NextScheduleRequest, NextScheduleResponse, PostponeRequest, PostponeResponse  
- `mealprep/prep/plan/usecase/interfaces.py` (11개)  
  PlanRepository, PlanReadRepository, PlanResultRepository, NextScheduleRepository, ReflectionRepository,  
  PersonalStandardRepository, GuideViewRepository, ReminderReservationRepository, NotificationRecordRepository,  
  FcmGateway, ChallengeStatusGateway  
- `mealprep/prep/plan/domain/values.py` (10개)  
  PlanStatus, ContainerStatus, MenuKind, ChangeMethod, StatusDecision, SauceMethod, Continuation, IntRange,  
  Progress, Reason  
- `mealprep/prep/plan/domain/container.py` (8개)  
  Container, ContainerMenu, ContainerSpec, StatusChange, StatusHistory, StatusChangeOutcome, BlankFillOutcome,  
  ContainerStatusPolicy  
- `mealprep/prep/plan/domain/notification.py` (9개)  
  ReminderReservation, ReservationStatus, NotificationKind, NotificationRecord, DeliveryStatus, FcmSendResult,  
  NotificationCandidate, OutgoingNotification, NotificationPolicy  
- `mealprep/prep/plan/domain/errors.py` (14개)  
  PlanNotFoundError, ContainerNotFoundError, OutOfRangeError, NotAskableContainerError,  
  PlanInProgressExistsError, ContainersAlreadyRecordedError, ContainersNotRecordedError,  
  BelowCheckedCountError, AllContainersCheckedError, PlanEndedError, PlanInProgressError, NextPlanStartedError,  
  AlreadyAnsweredError, NotificationConsentRequiredError  
- `mealprep/prep/plan/gateway/rows.py` (14개)  
  PlanRow, ContainerRow, ContainerStatusHistoryRow, ContainerCountChangeRow, MyMenuRow, PlanRecipeRow,  
  PlanResultRow, NextScheduleRow, ReflectionRow, ContainerReflectionRow, PersonalStandardRow, GuideViewRow,  
  ReminderReservationRow, NotificationRecordRow  
- `mealprep/recipe/controller/dto.py` (16개)  
  SourceInfoResponse, VerifiedTextResponse, RecipeSummaryResponse, RecipeListResponse, RecipeStorageResponse,  
  RecipeDetailResponse, SauceItemResponse, SauceGuideResponse, CommonStorageLineResponse,  
  CommonStorageGuideResponse, StorageGuideItemResponse, StorageGuidesResponse, SameIngredientMealResponse,  
  FrozenGuideResponse, FlavorSauceResponse, FlavorGuideResponse  
- `mealprep/recipe/service/results.py` (10개)  
  RecipeListItem, RecipeListResult, RecipeDetailResult, SauceDisplay, SauceGuideResult, CommonLineDisplay,  
  CommonStorageGuideResult, StorageGuideItemResult, StorageGuidesResult, FlavorGuideResult  
- `mealprep/recipe/domain/content.py` (12개)  
  ContentModel, ContentFile, ContentVersion, Recipe, RecipeStorage, GuideText, SourceInfo, CommonStorageLine,  
  SauceMethodGuide, Sauce, FlavorGuideEntry, SameIngredientMeal

## 7. 파일 나눔 규칙

### 7-1. 기본 규칙

- 클래스 설계의 패키지 = Python 패키지(폴더). 클래스 설계 안 하위 묶음(`dto`·`results`·`content` 등)은 모듈(.py) 하나  
- usecase는 행동 하나 = 파일 하나. 그 행동의 Command·Query·Result를 같은 파일에 둠  
- 저장소·바깥 약속(ABC)은 칸마다 `usecase/interfaces.py` 한 파일 (근거서 3-2)  
- 테이블 모델 `{X}Row`는 칸마다 `gateway/rows.py`. 테이블 모델의 바탕 클래스(`Base`)는 `shared/db.py` 한곳  
  - `Base`는 ORM 설정이라 클래스 설계에 적지 않음. alembic `env.py`가 이 `Base.metadata`를 씀  
- 클래스 432개(prep 342·recipe 60·common 30)를 파일 124개에 모두 한 번씩 배치함 (빠짐 0, 겹침 0, 패키지 다름 0)  
  - 2026-12-11 멱등 키 정리 UseCase·Result 2개 더함 (데이터 설계 남은 확인 1)

### 7-2. 프레임워크를 안쪽에 들이지 않는 나눔

| 파일 | 담는 것 | 까닭 |
|-----|-------|-----|
| `prep/shared/unit_of_work.py`·`idempotency.py`·`events.py` | 약속·사건 전달 (프레임워크 없음) | usecase가 import 함 |
| `prep/shared/db.py` | SQLAlchemy 세션·UnitOfWork 구현·멱등 저장소 구현 | SQLAlchemy는 여기·gateway만 |
| `prep/shared/web.py` | `IdempotencyKeyDependency` | FastAPI는 controller 쪽만 |
| `common/config/provider.py` | `ConfigProvider` 약속 | usecase가 import, boto3 없음 |
| `common/config/parameter_store.py` | `ParameterStoreConfigProvider` | boto3는 조립(main·worker·wiring)만 |

### 7-3. import 순환을 없애려고 고른 배치

- 처음 배치(클래스 설계 묶음 그대로)에서 모듈 import 순환 11건이 나옴 → 아래처럼 나눠 0건

| 순환 | 원인 | 고른 배치 |
|-----|-----|--------|
| `plan.py` ↔ `container.py` ↔ 규칙 | 값(상태·범위)을 여러 파일이 서로 씀 | 값·열거형을 `plan/domain/values.py`로 모음 |
| `plan.py` ↔ 규칙 모음 | `Plan`이 `ContainerStatusPolicy`·`ReturnGuidePolicy`를 부르고 규칙이 `Plan`을 받음 | `ContainerStatusPolicy`는 `container.py`, `ReturnGuidePolicy`는 `plan.py` |
| `plan.py` ↔ `reflection.py` | `ReviewSheet`가 `Reason`을 씀 | `Reason`을 `values.py`로 |
| `usecase/interfaces.py` ↔ 조회 usecase | `PlanReadRepository`가 `EndedPlanItem`·`CalendarDayEntry`를 돌려줌 | 두 읽기 모델을 `usecase/read_models.py`로 |
| `worker/job_runner.py` ↔ `job_record.py` | `JobRecordRepository`가 `JobName`·`JobLock`을 씀 | 둘을 `job_record.py`로 |
| recipe `domain/model` ↔ `domain/content` | `VerifiedText`가 `SourceInfo`, `Sauce`가 `SauceMethod`를 씀 | `model/enums.py`·`model/values.py`로 나눔 |

- 남긴 예외 1건: `plan_result.py` → `plan.py` (`PlanResult.from_plan(plan)`의 형 표시만)  
  - `from __future__ import annotations` + `if TYPE_CHECKING:` 안에서만 import (실행 때 import 없음)  
  - 반대 방향 `plan.py` → `plan_result.py` (`Plan.end()`가 `PlanResult`를 만듦)는 실제 import

### 7-4. 칸 사이 import (prep, 관계·형 참조 기준)

| 방향 | 수 | 내용 | 판단 |
|-----|---|-----|-----|
| plan → member | 23 | UseCase가 `MemberRepository`로 sub → 회원 번호, `StartPlanUseCase`가 `Member.sign_up` | 근거서 3-2 그대로 |
| challenge → member | 4 | 같은 `MemberRepository` | 그대로 |
| challenge → plan | 7 | `PlanRepository` 읽기, 사건 `PlanStarted`·`PlanResultRecorded` 받음, `ChallengeStatusGateway` 구현 | 그대로 (한 방향) |
| member → plan | 4 | 탈퇴 때 판·안내 열람·알림 예약·알림 기록 지우기 | 남은 확인 1번 |
| member → challenge | 1 | 탈퇴 때 챌린지 참가 지우기 | 남은 확인 1번 |
| **plan → challenge** | **0** | 사건 전달·`ChallengeStatusGateway`로만 이어짐 | 목표 달성 |

---

## 8. 통합 검증 결과

- 방법: `python .temp/tools/verify-class-integration.py` (상세는 `--detail`)  
  - 클래스 파일을 읽어 패키지·클래스·관계를 뽑고, 칸·메서드의 형(type)에 나온 클래스 이름도 의존으로 셈  
  - 시퀀스 호출은 클래스 관계가 있거나, 약속(Repository·Gateway)이 돌려준 도메인 객체를 부르거나,  
    wiring이 등록한 사건 받는 쪽일 때 맞음으로 봄  
- 파일 배치·import 순환: `python .temp/tools/verify-package-layout.py` (7장, 클래스 432개·모듈 124개·import 479개)  
- PlantUML 검사: `bash .temp/tools/check-puml.sh` 클래스 5개·내부 시퀀스 29개 모두 PASS (고친 뒤 실행)

### 8-1. 결과 표

| 항목 | 대상 | 검사 수 | 고치기 전 어긋남 | 고친 뒤 어긋남 |
|-----|-----|------|-----------|-----------|
| 1. 인터페이스 일치 | prep API operationId ↔ Router 공개 메서드 (Router 10개) | 27 | 0 | 0 |
| 1. 인터페이스 일치 | recipe API operationId ↔ `RecipeRouter` 공개 메서드 | 6 | 0 | 0 |
| 1. 인터페이스 일치 | API에 없는 공개 메서드·x-controller에 없는 Router | 11 Router | 0 | 0 |
| 2. 명명 규칙 | 클래스 PascalCase·칸·메서드 snake_case·계층별 끝말 | 430 클래스 | 0 | 0 |
| 2. 명명 규칙 | 약속(ABC) 하나에 구현 하나·`{기술}{X}` 이름·gateway 위치 | prep 약속 18 | 0 | 0 |
| 2. 명명 규칙 | 간단 클래스도에만 있는 이름 | prep 131·recipe 69 | 0 | 0 |
| 3. 의존 방향 | prep 관계·형 참조 (controller→usecase→domain, gateway→usecase 약속) | 831 | 1 | 0 |
| 3. 의존 방향 | recipe 관계·형 참조 (controller→service→domain·repository) | 167 | 0 | 0 |
| 3. 의존 방향 | common이 서비스 클래스를 앎 | 39 | 0 | 0 |
| 3. 의존 방향 | plan → challenge import | 칸 사이 39 | 0 | 0 |
| 3. 의존 방향 | 모듈 import 순환 (7-3) | 모듈 123 | 11 | 0 (형 표시 예외 1) |
| 3. 의존 방향 | usecase·domain·service 파일이 바깥 기술 파일을 import | 모듈 123 | 0 | 0 |
| 4. 크로스 서비스 참조 | prep ↔ recipe 관계·패키지 섞임·시퀀스 참여·공통 이름 | 두 서비스 전체 | 0 | 0 |
| 5. 시퀀스 ↔ 클래스 | 참여자 이름 = 클래스 이름 (바깥 (E) 뺌) | 236 | 23 | 0 |
| 5. 시퀀스 ↔ 클래스 | 클래스 사이 호출에 클래스 관계가 있음 | 315 | 7 | 0 |
| 5. 시퀀스 ↔ 클래스 | prep 입구마다 sub → `find_by_sub` 회원 찾기 | 27 입구 | 16 | 0 |

- 고치기 전 숫자 출처: 고치기 전 스크립트 실행(참여자 23·호출 7·의존 1), 순환 11은 배치 검사 첫 실행,  
  sub 회원 찾기 16은 파일을 읽어 셈 (검사 항목은 고친 뒤에 스크립트에 더함)  
- 2026-12-11 데이터 설계 남은 확인 1 ~ 3 반영 뒤 다시 실행: 어긋남 0 (prep 클래스 342·관계 838,  
  시퀀스 참여자 238·호출 317, 배치 클래스 432·모듈 124·순환 0). 표의 검사 수는 처음 검증 때 값  
- 참여자·호출 수가 늘어난 까닭: 고친 시퀀스에 `MemberRepository`·`EventDispatcher`·`ChallengeStatusGateway`·  
  `LinkChallengePlanUseCase` 참여자와 그 호출이 들어감 (고치기 전 참여자 219·호출 289)

### 8-2. 고친 것

| 어긋남 | 고친 곳 | 고친 내용 |
|------|------|--------|
| 달라진 것 1: 판 시작 챌린지 묶기 | 시퀀스 `prep-service-판시작` | `StartPlanUseCase` → `EventDispatcher.dispatch(PlanStarted)` → `LinkChallengePlanUseCase` → 참가 저장소 |
| 달라진 것 2: 완주 판정 | 시퀀스 `오늘화면조회`·`판돌아보기와빈칸메우기`·`판결과보기와고치기`·`prep-worker-판끝판정과완주판정` | 직접 호출 → 사건 `PlanResultRecorded` → `JudgeChallengeCompletionUseCase` |
| 달라진 것 3: 챌린지 값 읽기 | 시퀀스 `오늘화면조회`·`판결과보기와고치기` | 참가 저장소 직접 → `ChallengeStatusGateway.find_active_challenge_id`·`find_completion` |
| 달라진 것 4: sub → 회원 번호 | 시퀀스 10개 (아래 목록) | 입구마다 `find_by_sub`, 없으면 401 `MEMBER_NOT_FOUND`. 저장소 설명의 "사용자 번호" → "회원 번호" |
| 알림 동의 회원 없음 404 | 시퀀스 `알림설정` | API 설계(401만 있음)에 맞춰 401 `MEMBER_NOT_FOUND` |
| 트랜잭션 주인 | 시퀀스 `오늘화면조회`·`prep-worker-판끝판정과완주판정` | "JudgePlanEndUseCase가 시작·커밋" → 부른 쪽 UnitOfWork (클래스 설명과 같게) |
| 참여자 이름 `Router` | 시퀀스 23개 | API x-controller 이름으로 (`TodayRouter`·`PlanRouter` 등, recipe는 `RecipeRouter`) |
| Port·Adapter 용어 | 시퀀스 10개 머리말·참여자 | "약속"·"감싸기(FcmGateway)"로 바꿈 (가이드: Clean에서 Port/Adapter 용어 안 씀) |
| domain → usecase 의존 | 클래스 `prep-service.puml` | `PlanEndSummary`를 plan.usecase → plan.domain으로 옮김 (`PlanResult.summary()`가 돌려줌) |
| 401 오류 이름 통일 | 시퀀스 1조 6개 | 회원 없음 401에 `MEMBER_NOT_FOUND`를 붙임 |
| 근거서 오기 | `architecture-pattern-rationale.md` 5-2 | recipe 규칙에서 `PortionGuidePolicy` 뺌 (prep plan.domain 소속) |

- 달라진 것 4를 고친 시퀀스 10개: 까닭기록과나만의기준, 끼니체크, 지난통몰아체크, 반진행조회와챌린지그만두기,  
  챌린지참여, 오늘화면조회, 판결과보기와고치기, 판돌아보기와빈칸메우기, 다음판일정정하기, 알림설정  
- 흐름의 뜻·API 경로·UFR 범위·외부 시퀀스는 바꾸지 않음. 참여자·호출 이름과 사건 전달 단계만 더함

### 8-3. 남은 확인

| 번호 | 내용 | 지금 처리 | 정할 곳 |
|-----|-----|--------|------|
| 1 | 탈퇴(`WithdrawMemberUseCase`)가 plan 약속 4개·`ChallengeParticipationRepository`를 바로 부름 (member → plan·challenge) | 첫 버전은 한 트랜잭션 지우기라 그대로 둠 | Phase 2 챌린지 분리 때 사건 "회원 탈퇴됨"으로 바꿀지 |
| 2 | prep-worker는 판마다 UnitOfWork를 엶. 사건 받는 쪽 저장소도 같은 UnitOfWork를 써야 같은 트랜잭션이 됨 | `wiring.build_job_runner`가 같은 `SqlAlchemyUnitOfWork` 객체를 넘기는 것으로 가정 | 데브-백 구현 때 시험으로 확인 |
| 3 | 로컬 `docker-compose.yml`은 MariaDB, 설계는 RDS PostgreSQL | 구조도는 PostgreSQL 기준 | 데이터 설계·데브옵스 |
| 4 | `SauceMethod` 이름이 두 서비스에 있음 (prep A·B·NONE, recipe a·b) | 서로 import 없어 충돌 없음 | 데브-백 (이름 바꿀지, 낮음) |
| 5 | pyproject 의존 이름(PostgreSQL 드라이버 등)·Dockerfile 시작 명령·작업 이름 | 가정으로 적음 | 물리 설계·데브옵스 |
| 6 | 형 표시 전용 import 1건 (`plan_result.py` → `plan.py`) | `TYPE_CHECKING` 규칙으로 둠 | 데브-백 (린트 규칙에 넣을지) |

- 근거서 7장 남은 확인 1 ~ 6(오류 모양 통일, `/health` 등)은 이 단계에서 바꾸지 않음
