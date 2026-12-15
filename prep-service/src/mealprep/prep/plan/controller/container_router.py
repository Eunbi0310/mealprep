"""ContainerRouter: P09 만든 통 기록, P10 만든 통 수 고치기 (B2), P11 통 상태 바꾸기 (B3)."""

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import (
    AdjustContainerCountRequest,
    BulkStatusChangeRequest,
    BulkStatusChangeResponse,
    ContainersResponse,
    MyMenuInput,
    RecordContainersRequest,
    StatusChangeRequest,
    StatusChangeResponse,
    containers_context,
)
from mealprep.prep.plan.controller.params import ContainerIdPath, PlanIdPath
from mealprep.prep.plan.domain.container import ContainerSpec
from mealprep.prep.plan.domain.errors import ContainersAlreadyRecordedError
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus
from mealprep.prep.plan.usecase.adjust_container_count import AdjustContainerCountCommand, AdjustContainerCountUseCase
from mealprep.prep.plan.usecase.bulk_change_container_status import (
    BulkChange,
    BulkChangeCommand,
    BulkChangeContainerStatusUseCase,
)
from mealprep.prep.plan.usecase.change_container_status import (
    ChangeContainerStatusCommand,
    ChangeContainerStatusUseCase,
)
from mealprep.prep.plan.usecase.containers_result import ContainersResult
from mealprep.prep.plan.usecase.record_containers import RecordContainersCommand, RecordContainersUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_container_router(wiring: PrepWiring) -> APIRouter:
    """통 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Container"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    key_dep = Annotated[str, Depends(wiring.idempotency_key)]

    @router.post(
        "/plans/{planId}/containers",
        operation_id="recordContainers",
        status_code=201,
        response_model=ContainersResponse,
    )
    def record_containers(
        plan_id: PlanIdPath,
        body: RecordContainersRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[RecordContainersUseCase, Depends(wiring.record_containers)],
    ) -> JSONResponse:
        specs = tuple(
            ContainerSpec(
                container_id=item.container_id,
                meal_day_order=item.meal_day_order,
                my_menu_id=item.menu.my_menu_id if isinstance(item.menu, MyMenuInput) else None,
            )
            for item in body.containers
        )
        command = RecordContainersCommand(
            sub=user.sub, idempotency_key=key, plan_id=plan_id, container_count=body.container_count, containers=specs
        )
        try:
            outcome = use_case.execute(command)
        except ContainersAlreadyRecordedError as error:
            error.context = containers_context(ContainersResult(error.containers, error.progress))
            raise
        response = ContainersResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.patch("/plans/{planId}/containers", operation_id="adjustContainerCount", response_model=ContainersResponse)
    def adjust_container_count(
        plan_id: PlanIdPath,
        body: AdjustContainerCountRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[AdjustContainerCountUseCase, Depends(wiring.adjust_container_count)],
    ) -> JSONResponse:
        outcome = use_case.execute(
            AdjustContainerCountCommand(
                sub=user.sub, idempotency_key=key, plan_id=plan_id, container_count=body.container_count
            )
        )
        response = ContainersResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.post(
        "/plans/{planId}/containers/{containerId}/status-changes",
        operation_id="changeContainerStatus",
        response_model=StatusChangeResponse,
    )
    def change_container_status(
        plan_id: PlanIdPath,
        container_id: ContainerIdPath,
        body: StatusChangeRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[ChangeContainerStatusUseCase, Depends(wiring.change_container_status)],
    ) -> JSONResponse:
        outcome = use_case.execute(
            ChangeContainerStatusCommand(
                sub=user.sub,
                idempotency_key=key,
                plan_id=plan_id,
                container_id=container_id,
                new_status=body.new_status,
                method=ChangeMethod(body.method),
                pressed_at=body.pressed_at,
                screen_opened_at=body.screen_opened_at,
            )
        )
        response = StatusChangeResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    @router.post(
        "/plans/{planId}/containers/bulk-status-changes",
        operation_id="bulkChangeContainerStatus",
        response_model=BulkStatusChangeResponse,
    )
    def bulk_change_container_status(
        plan_id: PlanIdPath,
        body: BulkStatusChangeRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[BulkChangeContainerStatusUseCase, Depends(wiring.bulk_change_container_status)],
    ) -> JSONResponse:
        changes = tuple(
            BulkChange(
                container_id=item.container_id, new_status=ContainerStatus(item.new_status), pressed_at=item.pressed_at
            )
            for item in body.changes
        )
        outcome = use_case.execute(
            BulkChangeCommand(sub=user.sub, idempotency_key=key, plan_id=plan_id, changes=changes)
        )
        response = BulkStatusChangeResponse.of(outcome.value, outcome.already_applied)
        return JSONResponse(response.model_dump(mode="json"), status_code=outcome.status_code)

    return router
