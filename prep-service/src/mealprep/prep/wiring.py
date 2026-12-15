"""의존 조립 (요청마다 UnitOfWork 하나 = 트랜잭션 하나, 저장소들은 같은 UnitOfWork를 받음).

앱이 뜰 때 한 번 만드는 것: 세션 공장, 규칙 설정 값 읽기, 시계, 머리글 의존성, 바깥 감싸기(Cognito·FCM).
요청마다 만드는 것: UnitOfWork → 저장소 → UseCase (FastAPI 의존성으로 꺼냄).
바깥 감싸기는 설정으로 고름: 운영 `Boto3CognitoGateway`·`FirebaseFcmGateway`,
로컬 대체(D-10)는 `ENVIRONMENT=local`에서만.
API(prep-service)는 FCM을 부르지 않아 FCM 감싸기를 만들지 않음 (보내기는 prep-worker만).
"""

from mealprep.common.time import Clock
from mealprep.common.web import CurrentUserDependency
from mealprep.prep.challenge.gateway.challenge_repository import (
    SqlAlchemyChallengePlanGateway,
    SqlAlchemyPeriodEndRepository,
)
from mealprep.prep.challenge.usecase.end_challenge_period import EndChallengePeriodUseCase
from mealprep.prep.challenge.usecase.interfaces import PhotoFolderEraser
from mealprep.prep.member.gateway.repositories import SqlAlchemyMemberRepository, SqlAlchemyPendingCleanupRepository
from mealprep.prep.member.gateway.rule_config import RuleConfigCleanupRulesSource
from mealprep.prep.member.usecase.interfaces import CognitoGateway
from mealprep.prep.member.usecase.purge_expired_idempotency_records import PurgeExpiredIdempotencyRecordsUseCase
from mealprep.prep.member.usecase.retry_withdrawal_cleanup import RetryWithdrawalCleanupUseCase
from mealprep.prep.member.usecase.withdraw_member import WithdrawMemberUseCase
from mealprep.prep.plan.domain.container import ContainerStatusPolicy
from mealprep.prep.plan.domain.notification import FcmRetryRules
from mealprep.prep.plan.domain.personal_standard import PersonalStandardPolicy
from mealprep.prep.plan.domain.plan_end_policy import PlanEndPolicy
from mealprep.prep.plan.domain.portion_guide_policy import PortionGuidePolicy
from mealprep.prep.plan.gateway.notification_repository import (
    SqlAlchemyNotificationRecordRepository,
    SqlAlchemyReminderReservationRepository,
)
from mealprep.prep.plan.gateway.plan_repository import SqlAlchemyPlanReadRepository, SqlAlchemyPlanRepository
from mealprep.prep.plan.gateway.plan_result_repository import SqlAlchemyPlanResultRepository
from mealprep.prep.plan.gateway.reflection_repository import (
    SqlAlchemyNextScheduleRepository,
    SqlAlchemyPersonalStandardRepository,
    SqlAlchemyReflectionRepository,
)
from mealprep.prep.plan.gateway.rule_config import RuleConfigNextScheduleRulesSource, RuleConfigPlanRulesSource
from mealprep.prep.plan.usecase.add_my_menu import AddMyMenuUseCase
from mealprep.prep.plan.usecase.adjust_container_count import AdjustContainerCountUseCase
from mealprep.prep.plan.usecase.bulk_change_container_status import BulkChangeContainerStatusUseCase
from mealprep.prep.plan.usecase.change_container_status import ChangeContainerStatusUseCase
from mealprep.prep.plan.usecase.correct_plan_result import CorrectPlanResultUseCase
from mealprep.prep.plan.usecase.end_due_plans import EndDuePlansUseCase, PlanEndScope
from mealprep.prep.plan.usecase.fill_blanks import FillBlanksUseCase
from mealprep.prep.plan.usecase.get_calendar import GetCalendarUseCase
from mealprep.prep.plan.usecase.get_plan_guide import GetPlanGuideUseCase
from mealprep.prep.plan.usecase.get_plan_result import GetPlanResultUseCase
from mealprep.prep.plan.usecase.get_plan_review import GetPlanReviewUseCase
from mealprep.prep.plan.usecase.get_today import GetTodayUseCase
from mealprep.prep.plan.usecase.interfaces import FcmGateway
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.plan.usecase.list_ended_plans import ListEndedPlansUseCase
from mealprep.prep.plan.usecase.record_containers import RecordContainersUseCase
from mealprep.prep.plan.usecase.record_reflection import RecordReflectionUseCase
from mealprep.prep.plan.usecase.send_notifications import SendNotificationsUseCase
from mealprep.prep.plan.usecase.set_next_schedule import SetNextScheduleUseCase
from mealprep.prep.plan.usecase.start_plan import StartPlanUseCase
from mealprep.prep.plan.usecase.update_notification_consent import UpdateNotificationConsentUseCase
from mealprep.prep.settings import PrepSettings, RuleConfigReader
from mealprep.prep.shared.db import DatabaseSessionFactory, SqlAlchemyIdempotencyRepository, SqlAlchemyUnitOfWork
from mealprep.prep.shared.idempotency import IdempotentExecutor
from mealprep.prep.shared.web import IdempotencyKeyDependency


def build_cognito_gateway(settings: PrepSettings) -> CognitoGateway:
    """설정에 맞는 Cognito 계정 지우기를 만듦.

    Args:
        settings: prep 설정 (`COGNITO_BACKEND`)

    Returns:
        운영 `Boto3CognitoGateway` 또는 로컬 대체 `LocalCognitoGateway`
    """
    if settings.cognito_backend == "local":
        from mealprep.prep.member.gateway.local_cognito import LocalCognitoGateway

        return LocalCognitoGateway(settings.environment)
    from mealprep.prep.member.gateway.cognito import Boto3CognitoGateway

    return Boto3CognitoGateway.create(
        settings.aws_region or "", settings.cognito_user_pool_id or "", settings.cognito_timeout_seconds
    )


def build_fcm_gateway(settings: PrepSettings, rule_reader: RuleConfigReader) -> FcmGateway:
    """설정에 맞는 FCM 알림 보내기를 만듦 (prep-worker만).

    Args:
        settings: prep 설정 (`FCM_BACKEND`)
        rule_reader: 규칙 설정 값 읽기 (다시 보내기 횟수·간격)

    Returns:
        운영 `FirebaseFcmGateway` 또는 로컬 대체 `LoggingFcmGateway`
    """
    if settings.fcm_backend == "log":
        from mealprep.prep.plan.gateway.logging_fcm import LoggingFcmGateway

        return LoggingFcmGateway(settings.environment)
    import boto3

    from mealprep.prep.plan.gateway.fcm import FirebaseFcmGateway

    return FirebaseFcmGateway.from_parameter(
        boto3.client("ssm", region_name=settings.aws_region),
        settings.fcm_credentials_parameter or "",
        settings.fcm_timeout_seconds,
        lambda: fcm_retry_rules(rule_reader),
    )


def fcm_retry_rules(rule_reader: RuleConfigReader) -> FcmRetryRules:
    """규칙 설정 값에서 FCM 다시 보내기 설정 값을 꺼냄 (보낼 때마다 불러 설정 바뀜을 반영).

    Args:
        rule_reader: 규칙 설정 값 읽기

    Returns:
        `FcmRetryRules`
    """
    config = rule_reader.current()
    return FcmRetryRules(
        max_retries=config.notification_max_retries,
        wait_seconds=config.notification_retry_wait_seconds,
        max_wait_seconds=config.notification_retry_max_wait_seconds,
    )


class PrepWiring:
    """prep-service·prep-worker 의존 조립.

    Args:
        session_factory: 세션 공장
        rule_reader: 규칙 설정 값 읽기
        clock: 시계 (시험은 고정 시계)
        current_user: 사용자 머리글 의존성
        cognito: Cognito 계정 지우기 (탈퇴·탈퇴 뒷정리)
        fcm: FCM 알림 보내기 (prep-worker만, API는 None)
        challenge_keep_days: 끝난 챌린지를 오늘 화면에 남기는 일수 (`CHALLENGE_BOARD_KEEP_DAYS`)
        photo_eraser: 탈퇴 때 사진 폴더 지우기 (v1.1, 없으면 폴더를 지우지 않음)
    """

    def __init__(
        self,
        session_factory: DatabaseSessionFactory,
        rule_reader: RuleConfigReader,
        clock: Clock,
        current_user: CurrentUserDependency,
        *,
        cognito: CognitoGateway,
        fcm: FcmGateway | None = None,
        challenge_keep_days: int = 7,
        photo_eraser: PhotoFolderEraser | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._rules = RuleConfigPlanRulesSource(rule_reader)
        self._schedule_rules = RuleConfigNextScheduleRulesSource(rule_reader)
        self._cleanup_rules = RuleConfigCleanupRulesSource(rule_reader)
        self._cognito = cognito
        self._fcm = fcm
        self._challenge_keep_days = challenge_keep_days
        self._photo_eraser = photo_eraser
        self._clock = clock
        self._policy = PortionGuidePolicy()
        self._status_policy = ContainerStatusPolicy()
        self._end_policy = PlanEndPolicy()
        self._standard_policy = PersonalStandardPolicy()
        self.current_user = current_user
        self.idempotency_key = IdempotencyKeyDependency()

    def _uow(self) -> SqlAlchemyUnitOfWork:
        return SqlAlchemyUnitOfWork(self._session_factory)

    def _executor(self, uow: SqlAlchemyUnitOfWork) -> IdempotentExecutor:
        return IdempotentExecutor(uow, SqlAlchemyIdempotencyRepository(uow), self._clock)

    def get_plan_guide(self) -> GetPlanGuideUseCase:
        """P03 UseCase."""
        uow = self._uow()
        return GetPlanGuideUseCase(
            uow, SqlAlchemyMemberRepository(uow), SqlAlchemyPlanReadRepository(uow), self._rules, self._policy
        )

    def get_calendar(self) -> GetCalendarUseCase:
        """P04·P05 UseCase."""
        uow = self._uow()
        return GetCalendarUseCase(uow, SqlAlchemyMemberRepository(uow), SqlAlchemyPlanReadRepository(uow), self._rules)

    def list_ended_plans(self) -> ListEndedPlansUseCase:
        """P02 UseCase."""
        uow = self._uow()
        return ListEndedPlansUseCase(uow, SqlAlchemyMemberRepository(uow), SqlAlchemyPlanReadRepository(uow))

    def start_plan(self) -> StartPlanUseCase:
        """P06 UseCase."""
        uow = self._uow()
        return StartPlanUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            SqlAlchemyPlanRepository(uow),
            self._rules,
            self._clock,
            challenge=self._challenge(uow),
        )

    def add_my_menu(self) -> AddMyMenuUseCase:
        """P07 UseCase."""
        uow = self._uow()
        return AddMyMenuUseCase(
            self._executor(uow), SqlAlchemyMemberRepository(uow), SqlAlchemyPlanRepository(uow), self._rules
        )

    def record_containers(self) -> RecordContainersUseCase:
        """P09 UseCase."""
        uow = self._uow()
        return RecordContainersUseCase(
            self._executor(uow), SqlAlchemyMemberRepository(uow), SqlAlchemyPlanRepository(uow), self._rules
        )

    def adjust_container_count(self) -> AdjustContainerCountUseCase:
        """P10 UseCase."""
        uow = self._uow()
        return AdjustContainerCountUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            SqlAlchemyPlanRepository(uow),
            self._rules,
            self._clock,
        )

    def _challenge(self, uow: SqlAlchemyUnitOfWork) -> SqlAlchemyChallengePlanGateway:
        return SqlAlchemyChallengePlanGateway(uow, self._challenge_keep_days)

    def _judge(self, uow: SqlAlchemyUnitOfWork) -> JudgePlanEndUseCase:
        return JudgePlanEndUseCase(
            SqlAlchemyPlanRepository(uow),
            SqlAlchemyPlanResultRepository(uow),
            self._end_policy,
            completion=self._challenge(uow),
        )

    def get_today(self) -> GetTodayUseCase:
        """P01 UseCase."""
        uow = self._uow()
        plans = SqlAlchemyPlanRepository(uow)
        return GetTodayUseCase(
            uow,
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            plans,
            SqlAlchemyNextScheduleRepository(uow),
            self._judge(uow),
            self._clock,
            SqlAlchemyNotificationRecordRepository(uow),
            challenge=self._challenge(uow),
        )

    def change_container_status(self) -> ChangeContainerStatusUseCase:
        """P11 UseCase."""
        return self.change_container_status_on(self._uow())

    def change_container_status_on(self, uow: SqlAlchemyUnitOfWork) -> ChangeContainerStatusUseCase:
        """P11 UseCase를 주어진 트랜잭션에 만듦 (P32가 같은 트랜잭션에서 씀)."""
        plans = SqlAlchemyPlanRepository(uow)
        return ChangeContainerStatusUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            SqlAlchemyPlanResultRepository(uow),
            self._judge(uow),
            self._status_policy,
            self._end_policy,
            self._clock,
            challenge=self._challenge(uow),
        )

    def bulk_change_container_status(self) -> BulkChangeContainerStatusUseCase:
        """P12 UseCase (통마다 P11 UseCase를 같은 트랜잭션에서 씀)."""
        uow = self._uow()
        return BulkChangeContainerStatusUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            SqlAlchemyPlanRepository(uow),
            self._judge(uow),
            self.change_container_status_on(uow),
            self._clock,
            challenge=self._challenge(uow),
        )

    def correct_plan_result(self) -> CorrectPlanResultUseCase:
        """P21 UseCase."""
        uow = self._uow()
        plans = SqlAlchemyPlanRepository(uow)
        return CorrectPlanResultUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            plans,
            SqlAlchemyPlanResultRepository(uow),
            SqlAlchemyPersonalStandardRepository(uow),
            self._judge(uow),
            self._clock,
            challenge=self._challenge(uow),
        )

    def get_plan_review(self) -> GetPlanReviewUseCase:
        """P17 UseCase."""
        uow = self._uow()
        return GetPlanReviewUseCase(
            uow,
            SqlAlchemyMemberRepository(uow),
            SqlAlchemyPlanRepository(uow),
            SqlAlchemyReflectionRepository(uow),
            self._judge(uow),
            self._clock,
        )

    def fill_blanks(self) -> FillBlanksUseCase:
        """P18 UseCase."""
        uow = self._uow()
        plans = SqlAlchemyPlanRepository(uow)
        return FillBlanksUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            plans,
            SqlAlchemyPlanResultRepository(uow),
            self._judge(uow),
            self._end_policy,
            self._clock,
            challenge=self._challenge(uow),
        )

    def record_reflection(self) -> RecordReflectionUseCase:
        """P19 UseCase."""
        uow = self._uow()
        plans = SqlAlchemyPlanRepository(uow)
        return RecordReflectionUseCase(
            self._executor(uow),
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            SqlAlchemyPlanResultRepository(uow),
            SqlAlchemyReflectionRepository(uow),
            SqlAlchemyPersonalStandardRepository(uow),
            self._judge(uow),
            self._standard_policy,
            self._rules,
            self._clock,
        )

    def get_plan_result(self) -> GetPlanResultUseCase:
        """P20 UseCase."""
        uow = self._uow()
        return GetPlanResultUseCase(
            uow,
            SqlAlchemyMemberRepository(uow),
            SqlAlchemyPlanRepository(uow),
            SqlAlchemyPlanResultRepository(uow),
            SqlAlchemyPersonalStandardRepository(uow),
            SqlAlchemyNextScheduleRepository(uow),
            self._judge(uow),
            self._rules,
            self._clock,
            challenge=self._challenge(uow),
        )

    def end_due_plans(self) -> EndDuePlansUseCase:
        """prep-worker 아침 작업 1단계 UseCase (판마다 새 트랜잭션 묶음)."""

        def scope() -> PlanEndScope:
            uow = self._uow()
            plans = SqlAlchemyPlanRepository(uow)
            return PlanEndScope(uow=uow, plans=plans, lifecycle=plans, judge=self._judge(uow))

        return EndDuePlansUseCase(scope)

    def set_next_schedule(self) -> SetNextScheduleUseCase:
        """P22 UseCase."""
        uow = self._uow()
        plans = SqlAlchemyPlanRepository(uow)
        return SetNextScheduleUseCase(
            uow,
            SqlAlchemyMemberRepository(uow),
            plans,
            plans,
            SqlAlchemyNextScheduleRepository(uow),
            SqlAlchemyReminderReservationRepository(uow),
            self._judge(uow),
            self._schedule_rules,
            self._clock,
        )

    def update_notification_consent(self) -> UpdateNotificationConsentUseCase:
        """P15 UseCase."""
        uow = self._uow()
        members = SqlAlchemyMemberRepository(uow)
        return UpdateNotificationConsentUseCase(
            uow,
            members,
            members,
            SqlAlchemyReminderReservationRepository(uow),
            self._schedule_rules,
            self._clock,
        )

    def withdraw_member(self) -> WithdrawMemberUseCase:
        """P16 UseCase."""
        uow = self._uow()
        members = SqlAlchemyMemberRepository(uow)
        return WithdrawMemberUseCase(
            uow,
            members,
            members,
            SqlAlchemyPendingCleanupRepository(uow),
            self._cognito,
            self._clock,
            photos=self._photo_eraser,
        )

    def end_challenge_period(self) -> EndChallengePeriodUseCase:
        """아침 작업 END_CHALLENGE_PERIOD UseCase."""
        uow = self._uow()
        return EndChallengePeriodUseCase(uow, SqlAlchemyPeriodEndRepository(uow))

    def send_notifications(self) -> SendNotificationsUseCase:
        """아침 작업 SEND_NOTIFICATIONS UseCase.

        Raises:
            RuntimeError: FCM 감싸기 없이 조립했을 때 (API 프로세스)
        """
        if self._fcm is None:
            raise RuntimeError("FCM 감싸기는 prep-worker에서만 조립함")
        uow = self._uow()
        return SendNotificationsUseCase(
            uow,
            SqlAlchemyReminderReservationRepository(uow),
            SqlAlchemyNotificationRecordRepository(uow),
            self._fcm,
            self._clock,
        )

    def retry_withdrawal_cleanup(self) -> RetryWithdrawalCleanupUseCase:
        """아침 작업 RETRY_WITHDRAWAL_CLEANUP UseCase."""
        uow = self._uow()
        return RetryWithdrawalCleanupUseCase(
            uow, SqlAlchemyPendingCleanupRepository(uow), self._cognito, self._cleanup_rules, photos=self._photo_eraser
        )

    def purge_idempotency(self) -> PurgeExpiredIdempotencyRecordsUseCase:
        """아침 작업 PURGE_IDEMPOTENCY UseCase."""
        uow = self._uow()
        return PurgeExpiredIdempotencyRecordsUseCase(uow, SqlAlchemyIdempotencyRepository(uow), self._cleanup_rules)
