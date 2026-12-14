"""NextScheduleRouter: P22 다음 판 일정 정하기 (P23 미루기는 v1.1)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import NextScheduleRequest, NextScheduleResponse
from mealprep.prep.plan.controller.params import PlanIdPath
from mealprep.prep.plan.usecase.set_next_schedule import SetNextScheduleCommand, SetNextScheduleUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_next_schedule_router(wiring: PrepWiring) -> APIRouter:
    """다음 판 일정 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["NextSchedule"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]

    @router.put("/plans/{planId}/next-schedule", operation_id="setNextSchedule", response_model=NextScheduleResponse)
    def set_next_schedule(
        plan_id: PlanIdPath,
        body: NextScheduleRequest,
        user: user_dep,
        use_case: Annotated[SetNextScheduleUseCase, Depends(wiring.set_next_schedule)],
    ) -> NextScheduleResponse:
        command = SetNextScheduleCommand(sub=user.sub, plan_id=plan_id, days=body.days)
        return NextScheduleResponse.of(use_case.execute(command))

    return router
