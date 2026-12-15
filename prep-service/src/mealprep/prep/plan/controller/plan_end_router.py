"""PlanEndRouter: P17 판 돌아보기, P18 빈칸 메우기, P19 까닭·양 답, P20 판 결과, P21 판 결과 고치기."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import (
    BlankFillRequest,
    BlankFillResponse,
    PlanResultResponse,
    PlanReviewResponse,
    ReflectionRequest,
    ReflectionResponse,
    ResultCorrectionRequest,
    ResultCorrectionResponse,
)
from mealprep.prep.plan.controller.params import PlanIdPath
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.reflection import Reason, ReasonAnswer
from mealprep.prep.plan.domain.values import ContainerStatus
from mealprep.prep.plan.usecase.correct_plan_result import CorrectPlanResultCommand, CorrectPlanResultUseCase
from mealprep.prep.plan.usecase.fill_blanks import FillBlanksCommand, FillBlanksUseCase
from mealprep.prep.plan.usecase.get_plan_result import GetPlanResultUseCase
from mealprep.prep.plan.usecase.get_plan_review import GetPlanReviewUseCase
from mealprep.prep.plan.usecase.record_reflection import RecordReflectionCommand, RecordReflectionUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_plan_end_router(wiring: PrepWiring) -> APIRouter:
    """판 끝 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["PlanEnd"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    key_dep = Annotated[str, Depends(wiring.idempotency_key)]

    @router.get("/plans/{planId}/review", operation_id="getPlanReview", response_model=PlanReviewResponse)
    def get_plan_review(
        plan_id: PlanIdPath,
        user: user_dep,
        use_case: Annotated[GetPlanReviewUseCase, Depends(wiring.get_plan_review)],
    ) -> PlanReviewResponse:
        return PlanReviewResponse.of(use_case.execute(user.sub, plan_id))

    @router.post("/plans/{planId}/blank-fills", operation_id="fillBlanks", response_model=BlankFillResponse)
    def fill_blanks(
        plan_id: PlanIdPath,
        body: BlankFillRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[FillBlanksUseCase, Depends(wiring.fill_blanks)],
    ) -> JSONResponse:
        fills = (
            None if body.fills is None else {item.container_id: ContainerStatus(item.new_status) for item in body.fills}
        )
        outcome = use_case.execute(FillBlanksCommand(sub=user.sub, idempotency_key=key, plan_id=plan_id, fills=fills))
        response = BlankFillResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.post(
        "/plans/{planId}/reflection",
        operation_id="recordReflection",
        status_code=201,
        response_model=ReflectionResponse,
    )
    def record_reflection(
        plan_id: PlanIdPath,
        body: ReflectionRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[RecordReflectionUseCase, Depends(wiring.record_reflection)],
    ) -> JSONResponse:
        command = RecordReflectionCommand(
            sub=user.sub,
            idempotency_key=key,
            plan_id=plan_id,
            container_answers=tuple(
                (item.container_id, ReasonAnswer(item.answer)) for item in body.container_answers or ()
            ),
            same_reason_for_all=Reason(body.same_reason_for_all) if body.same_reason_for_all else None,
            portion_answer=PortionAnswer(body.portion_answer) if body.portion_answer else None,
        )
        outcome = use_case.execute(command)
        response = ReflectionResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.get("/plans/{planId}/result", operation_id="getPlanResult", response_model=PlanResultResponse)
    def get_plan_result(
        plan_id: PlanIdPath,
        user: user_dep,
        use_case: Annotated[GetPlanResultUseCase, Depends(wiring.get_plan_result)],
    ) -> PlanResultResponse:
        return PlanResultResponse.of(use_case.execute(user.sub, plan_id))

    @router.patch("/plans/{planId}/result", operation_id="correctPlanResult", response_model=ResultCorrectionResponse)
    def correct_plan_result(
        plan_id: PlanIdPath,
        body: ResultCorrectionRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[CorrectPlanResultUseCase, Depends(wiring.correct_plan_result)],
    ) -> JSONResponse:
        outcome = use_case.execute(
            CorrectPlanResultCommand(
                sub=user.sub,
                idempotency_key=key,
                plan_id=plan_id,
                container_id=body.container_id,
                new_status=ContainerStatus(body.new_status),
            )
        )
        response = ResultCorrectionResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    return router
