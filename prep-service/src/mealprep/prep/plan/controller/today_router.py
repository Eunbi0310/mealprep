"""TodayRouter: P01 오늘 화면 값 (앱 열 때 판 끝 판정 포함)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import TodayResponse
from mealprep.prep.plan.usecase.get_today import GetTodayUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_today_router(wiring: PrepWiring) -> APIRouter:
    """오늘 화면 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Today"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]

    @router.get("/today", operation_id="getToday", response_model=TodayResponse)
    def get_today(
        user: user_dep,
        use_case: Annotated[GetTodayUseCase, Depends(wiring.get_today)],
    ) -> TodayResponse:
        return TodayResponse.of(use_case.execute(user.sub))

    return router
