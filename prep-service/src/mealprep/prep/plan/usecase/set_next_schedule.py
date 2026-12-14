"""P22 다음 판 일정 정하기 (UFR-PREP-400, 이어 하기 날 정하기).

- 끝난 판·다음 판 시작 전만. 일수 범위(설정 값 1 ~ 60) 밖이면 400 `OUT_OF_RANGE` (트랜잭션 전)
- 검사 차례: 범위 → 같은 값(바뀜 없음 200) → 지난 날. 예정일이 오늘보다 이르면 400 `OUT_OF_RANGE`
  `context.minDays` (오늘은 됨, D-45)
- 처음 정한 일수는 고정, 같은 값은 바뀜 없음 (PUT 멱등, 멱등 키 없음). 바꾸면 예정일·지금 일수만 새 값
- 알림 받음 회원이고 예정일이 바뀌었으면 그 판의 보내기 전 예약을 취소하고 새 예정일 하루 전 예약을 넣음
  (보낼 날이 오늘보다 앞이면 예약하지 않음 → 앱 오늘 화면 예정일 안내로 대신)
- 알림을 한 번도 묻지 않은 회원이면 `askNotificationConsent` = True (화면 19 알림 동의 묻기)
"""

from dataclasses import dataclass
from datetime import date

from mealprep.common.errors import FieldError
from mealprep.common.time import Clock, kst_date
from mealprep.prep.member.domain.member import ConsentStatus
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.errors import NextPlanStartedError, OutOfRangeError
from mealprep.prep.plan.domain.next_schedule import NextSchedule
from mealprep.prep.plan.domain.notification import NotificationKind, NotificationPolicy
from mealprep.prep.plan.usecase.interfaces import (
    NextScheduleRepository,
    NextScheduleRulesSource,
    PlanLifecycleRepository,
    PlanRepository,
    ReminderReservationRepository,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.plan.usecase.rule_checks import RangeChecker
from mealprep.prep.shared.unit_of_work import UnitOfWork


def past_date_message(min_days: int) -> str:
    """지난 예정일 안내 문구 (API 명세 P22 예시 "4일부터 정할 수 있어요")."""
    return f"{min_days}일부터 정할 수 있어요"


def past_date_reason(min_days: int) -> str:
    """지난 예정일 칸 까닭 (API 명세 P22 예시)."""
    return f"예정일이 오늘 이후가 되게 {min_days}일 이상이어야 함"


def next_schedule_days_message(maximum: int) -> str:
    """다음 판 일수 범위 안내 문구 (API 명세 예시 "60일까지 정할 수 있어요")."""
    return f"{maximum}일까지 정할 수 있어요"


@dataclass(frozen=True)
class SetNextScheduleCommand:
    """다음 판 일정 정하기 요청.

    Attributes:
        sub: 사용자 번호
        plan_id: 지난 판 번호
        days: 다음 판까지 일수
    """

    sub: str
    plan_id: int
    days: int


@dataclass(frozen=True)
class NextScheduleResult:
    """정한 일정.

    Attributes:
        scheduled_date: 예정일
        first_days: 처음 정한 일수
        current_days: 지금 일수
        postpone_count: 미룬 횟수
        ask_notification_consent: 알림 동의를 물어야 하는지
    """

    scheduled_date: date
    first_days: int
    current_days: int
    postpone_count: int
    ask_notification_consent: bool


class SetNextScheduleUseCase:
    """지난 판 뒤 다음 판까지 일수를 정함.

    Args:
        uow: 트랜잭션
        members: 회원 저장소
        plans: 판 저장소 (잠금)
        lifecycle: 판 찾기 저장소 (다음 판 시작 여부)
        schedules: 다음 판 일정 저장소
        reservations: 알림 예약 저장소
        judge: 판 끝 판정
        rules: 다음 판 일정 설정 값
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        plans: PlanRepository,
        lifecycle: PlanLifecycleRepository,
        schedules: NextScheduleRepository,
        reservations: ReminderReservationRepository,
        judge: JudgePlanEndUseCase,
        rules: NextScheduleRulesSource,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._plans = plans
        self._lifecycle = lifecycle
        self._schedules = schedules
        self._reservations = reservations
        self._judge = judge
        self._rules = rules
        self._clock = clock

    def execute(self, command: SetNextScheduleCommand) -> NextScheduleResult:
        """다음 판 일정을 정함.

        Args:
            command: 요청

        Returns:
            정한 일정

        Raises:
            OutOfRangeError: 일수가 범위 밖
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 판이 아직 진행 중
            NextPlanStartedError: 이 판 뒤에 다음 판을 시작함
            OutOfRangeError: 같은 값이 아닌데 예정일이 오늘보다 이름 (`context.minDays`, D-45)
        """
        rules = self._rules.current()
        RangeChecker().check(
            "days", command.days, rules.days, next_schedule_days_message(rules.days.max)
        ).raise_if_any()
        with self._uow:
            member = self._members.require_by_sub(command.sub)
            plan = self._plans.lock(command.plan_id, member.id)
            now = self._clock.now()
            result = self._judge.require_ended(plan, now)
            schedule = self._schedules.find_for_update(plan.id) or NextSchedule.blank(
                plan.id, member.id, result.ended_date
            )
            if schedule.next_started or self._lifecycle.has_later_plan(plan.id, member.id):
                raise NextPlanStartedError()
            today = kst_date(now)
            if not schedule.is_same_days(command.days) and schedule.is_past(command.days, today):
                min_days = NextSchedule.min_days(schedule.ended_date, today)
                raise OutOfRangeError(
                    [FieldError(field="days", reason=past_date_reason(min_days))],
                    past_date_message(min_days),
                    context={"minDays": min_days},
                )
            changed = schedule.set_days(command.days)
            if changed:
                self._schedules.save(schedule)
                if member.notification_status is ConsentStatus.ACCEPTED:
                    self._reserve_day_before(schedule, member.id, kst_date(now), rules.reminder_days_before)
            self._uow.commit()
        return NextScheduleResult(
            scheduled_date=schedule.scheduled_date,
            first_days=schedule.first_days,
            current_days=schedule.current_days,
            postpone_count=schedule.postpone_count,
            ask_notification_consent=member.notification_status is ConsentStatus.NOT_ASKED,
        )

    def _reserve_day_before(self, schedule: NextSchedule, member_id: int, today: date, days_before: int) -> None:
        self._reservations.cancel_reserved_by_plan(schedule.plan_id)
        send_date = NotificationPolicy.day_before_send_date(schedule.scheduled_date, days_before)
        if NotificationPolicy.can_reserve(send_date, today):
            self._reservations.reserve_if_absent(
                member_id, schedule.plan_id, NotificationKind.NEXT_PLAN_DAY_BEFORE, send_date
            )
