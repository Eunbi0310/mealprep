"""PlanRouter: P03 판 짜기 안내, P06 판 시작, P07 내 메뉴 적기 (B1·B2 범위)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.member.domain.member import SignupConsentRecord
from mealprep.prep.plan.controller.dto import (
    MyMenuCreateRequest,
    MyMenuResponse,
    PlanGuideResponse,
    StartPlanRequest,
    StartPlanResponse,
)
from mealprep.prep.plan.controller.params import PlanIdPath
from mealprep.prep.plan.usecase.add_my_menu import AddMyMenuCommand, AddMyMenuUseCase
from mealprep.prep.plan.usecase.get_plan_guide import GetPlanGuideUseCase
from mealprep.prep.plan.usecase.start_plan import StartPlanCommand, StartPlanUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_plan_router(wiring: PrepWiring) -> APIRouter:
    """판 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Plan"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    key_dep = Annotated[str, Depends(wiring.idempotency_key)]

    @router.get("/plan-guide", operation_id="getPlanGuide", response_model=PlanGuideResponse)
    def get_plan_guide(
        user: user_dep, use_case: Annotated[GetPlanGuideUseCase, Depends(wiring.get_plan_guide)]
    ) -> PlanGuideResponse:
        return PlanGuideResponse.of(use_case.execute(user.sub))

    @router.post("/plans", operation_id="startPlan", status_code=201, response_model=StartPlanResponse)
    def start_plan(
        body: StartPlanRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[StartPlanUseCase, Depends(wiring.start_plan)],
    ) -> JSONResponse:
        consent = (
            SignupConsentRecord(
                over14_confirmed=body.consent.over14_confirmed,
                privacy_policy_version=body.consent.privacy_policy_version,
            )
            if body.consent is not None
            else None
        )
        outcome = use_case.execute(
            StartPlanCommand(
                sub=user.sub,
                idempotency_key=key,
                meal_dates=tuple(body.meal_dates),
                confirmed_container_count=body.confirmed_container_count,
                suggested_container_count=body.suggested_container_count,
                guide_rule_no=body.guide_rule_no,
                consent=consent,
            )
        )
        result = outcome.value
        response = StartPlanResponse(
            plan_id=result.plan_id,
            member_created=result.member_created,
            start_date=result.start_date,
            container_id=result.container_id,
            previous_plan_id=result.previous_plan_id,
            already_applied=outcome.already_applied,
        )
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.post("/plans/{planId}/my-menus", operation_id="addMyMenu", status_code=201, response_model=MyMenuResponse)
    def add_my_menu(
        plan_id: PlanIdPath,
        body: MyMenuCreateRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[AddMyMenuUseCase, Depends(wiring.add_my_menu)],
    ) -> JSONResponse:
        outcome = use_case.execute(AddMyMenuCommand(sub=user.sub, idempotency_key=key, plan_id=plan_id, name=body.name))
        result = outcome.value
        response = MyMenuResponse(
            my_menu_id=result.my_menu_id,
            name=result.name,
            storage_info="UNVERIFIED",
            already_applied=outcome.already_applied,
        )
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    return router
