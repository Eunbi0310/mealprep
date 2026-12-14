"""설정 값 `rule-config` → 판 규칙 숫자 (`PlanRulesSource` 구현)."""

from mealprep.prep.plan.domain.values import RangeLimit
from mealprep.prep.plan.usecase.interfaces import (
    NextScheduleRules,
    NextScheduleRulesSource,
    PlanRules,
    PlanRulesSource,
)
from mealprep.prep.settings import RuleConfigReader, RuleRange


def _limit(value: RuleRange) -> RangeLimit:
    return RangeLimit(min=value.min, max=value.max)


class RuleConfigPlanRulesSource(PlanRulesSource):
    """규칙 설정 값 읽기(캐시 5분 + 마지막 값 유지)를 판 규칙 숫자로 바꿈.

    Args:
        reader: 규칙 설정 값 읽기
    """

    def __init__(self, reader: RuleConfigReader) -> None:
        self._reader = reader

    def current(self) -> PlanRules:
        """지금 판 규칙 숫자."""
        config = self._reader.current()
        return PlanRules(
            rule_version=config.rule_version,
            release_no=config.release_no,
            meal_days=_limit(config.meal_days),
            container_count=_limit(config.container_count),
            guide_rule_no=_limit(config.guide_rule_no),
            my_menu_name_length=_limit(config.my_menu_name_length),
            calendar_max_weeks=config.calendar_max_weeks,
            next_schedule_default_days=config.next_schedule_default_days,
            lunch_price_won=config.lunch_price_won,
            standard_increase_step=config.standard_increase_step,
            standard_decrease_step=config.standard_decrease_step,
        )


class RuleConfigNextScheduleRulesSource(NextScheduleRulesSource):
    """규칙 설정 값 읽기를 다음 판 일정 설정 값으로 바꿈.

    Args:
        reader: 규칙 설정 값 읽기
    """

    def __init__(self, reader: RuleConfigReader) -> None:
        self._reader = reader

    def current(self) -> NextScheduleRules:
        """지금 다음 판 일정 설정 값."""
        config = self._reader.current()
        return NextScheduleRules(
            days=_limit(config.next_schedule_days),
            reminder_days_before=config.next_plan_reminder_days_before,
        )
