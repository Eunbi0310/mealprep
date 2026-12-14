"""CalendarRouter: P04 먹을 날 달력, P05 그날 기록 (보기만)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import CalendarDayResponse, CalendarResponse, IsoDate
from mealprep.prep.plan.usecase.get_calendar import GetCalendarDayQuery, GetCalendarQuery, GetCalendarUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_calendar_router(wiring: PrepWiring) -> APIRouter:
    """달력 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Plan"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    calendar_dep = Annotated[GetCalendarUseCase, Depends(wiring.get_calendar)]

    @router.get("/calendar", operation_id="getCalendar", response_model=CalendarResponse)
    def get_calendar(
        start: Annotated[IsoDate, Query(alias="from")],
        end: Annotated[IsoDate, Query(alias="to")],
        user: user_dep,
        use_case: calendar_dep,
    ) -> CalendarResponse:
        return CalendarResponse.of(use_case.get_calendar(GetCalendarQuery(sub=user.sub, start=start, end=end)))

    @router.get("/calendar/{date}", operation_id="getCalendarDay", response_model=CalendarDayResponse)
    def get_calendar_day(
        day: Annotated[IsoDate, Path(alias="date")],
        user: user_dep,
        use_case: calendar_dep,
    ) -> CalendarDayResponse:
        return CalendarDayResponse.of(use_case.get_day(GetCalendarDayQuery(sub=user.sub, day=day)))

    return router
