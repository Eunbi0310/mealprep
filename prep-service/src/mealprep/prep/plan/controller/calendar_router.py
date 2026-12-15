"""CalendarRouter: P04 먹을 날 달력, P05 그날 기록 (보기만), P02 지난 판 목록 (v1.1)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import (
    CalendarDayResponse,
    CalendarResponse,
    EndedPlanListResponse,
    IsoDate,
)
from mealprep.prep.plan.usecase.get_calendar import GetCalendarDayQuery, GetCalendarQuery, GetCalendarUseCase
from mealprep.prep.plan.usecase.list_ended_plans import ListEndedPlansUseCase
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

    @router.get("/plans", operation_id="listEndedPlans", response_model=EndedPlanListResponse)
    def list_ended_plans(
        user: user_dep,
        use_case: Annotated[ListEndedPlansUseCase, Depends(wiring.list_ended_plans)],
        status: Annotated[str | None, Query()] = None,
    ) -> EndedPlanListResponse:
        if status != "ended":
            raise BadRequestError(details=[FieldError(field="status", reason="ended만 받아요")])
        return EndedPlanListResponse.of(use_case.execute(user.sub))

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
