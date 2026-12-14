"""P04 먹을 날 달력·P05 그날 기록 (UFR-PREP-060, 보기만).

- 기록 있는 날 = 그날(한국 날짜, 누른 시각 기준) 먹음·못 먹음·버림 체크가 하나라도 있는 날 (API 가정)
- 한 통을 같은 날 여러 번 누르면 그날 마지막 상태로 셈. 마지막이 "안 정함"(되돌림)이면 그날 기록에서 뺌
- 기간은 from ~ to (둘 다 포함), 최대 `calendar_max_weeks`주 (설정 값)
"""

from dataclasses import dataclass
from datetime import date, timedelta

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.errors import OutOfRangeError
from mealprep.prep.plan.usecase.interfaces import PlanReadRepository, PlanRulesSource
from mealprep.prep.plan.usecase.read_models import CalendarDayEntry, CalendarSummary
from mealprep.prep.shared.unit_of_work import UnitOfWork

DAYS_PER_WEEK = 7


@dataclass(frozen=True)
class GetCalendarQuery:
    """달력 조회 조건.

    Attributes:
        sub: 사용자 번호
        start: 시작 날 (포함)
        end: 끝 날 (포함)
    """

    sub: str
    start: date
    end: date


@dataclass(frozen=True)
class GetCalendarDayQuery:
    """그날 기록 조회 조건.

    Attributes:
        sub: 사용자 번호
        day: 한국 날짜
    """

    sub: str
    day: date


@dataclass(frozen=True)
class CalendarDayResult:
    """그날 기록.

    Attributes:
        day: 한국 날짜
        containers: 그날 체크한 통
    """

    day: date
    containers: tuple[CalendarDayEntry, ...]


class GetCalendarUseCase:
    """달력과 그날 기록을 읽음.

    Args:
        uow: 트랜잭션
        members: 회원 저장소
        reads: 읽기 저장소
        rules: 판 규칙 숫자 (달력 최대 기간)
    """

    def __init__(
        self, uow: UnitOfWork, members: MemberRepository, reads: PlanReadRepository, rules: PlanRulesSource
    ) -> None:
        self._uow = uow
        self._members = members
        self._reads = reads
        self._rules = rules

    def get_calendar(self, query: GetCalendarQuery) -> CalendarSummary:
        """달력 값.

        Args:
            query: 조회 조건

        Returns:
            첫 판 시작 날·기록 있는 날

        Raises:
            BadRequestError: from이 to보다 늦음 (400 `VALIDATION_ERROR`)
            OutOfRangeError: 기간이 최대 주 수를 넘음 (400 `OUT_OF_RANGE`)
            MemberNotFoundError: 회원 없음
        """
        if query.start > query.end:
            raise BadRequestError(details=[FieldError(field="from", reason="to와 같거나 빨라야 해요")])
        max_weeks = self._rules.current().calendar_max_weeks
        if query.end - query.start >= timedelta(days=max_weeks * DAYS_PER_WEEK):
            raise OutOfRangeError(
                [FieldError(field="to", reason=f"from부터 {max_weeks}주 안이어야 함")],
                f"달력은 한 번에 {max_weeks}주까지 볼 수 있어요",
            )
        with self._uow:
            member = self._members.require_by_sub(query.sub)
            return self._reads.find_calendar(member.id, query.start, query.end)

    def get_day(self, query: GetCalendarDayQuery) -> CalendarDayResult:
        """그날 체크한 통 목록 (기록이 없으면 빈 목록).

        Args:
            query: 조회 조건

        Returns:
            그날 기록

        Raises:
            MemberNotFoundError: 회원 없음
        """
        with self._uow:
            member = self._members.require_by_sub(query.sub)
            entries = self._reads.find_calendar_day(member.id, query.day)
        return CalendarDayResult(day=query.day, containers=tuple(entries))
