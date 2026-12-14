"""NotificationRouter: P15 알림 동의 저장 (P14 판 저녁 알림은 v1.1)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.plan.controller.dto import NotificationConsentRequest, NotificationConsentResponse
from mealprep.prep.plan.usecase.update_notification_consent import (
    UpdateNotificationConsentCommand,
    UpdateNotificationConsentUseCase,
)
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"


def build_notification_router(wiring: PrepWiring) -> APIRouter:
    """알림 동의 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Notification"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]

    @router.put(
        "/members/me/notification-consent",
        operation_id="setNotificationConsent",
        response_model=NotificationConsentResponse,
    )
    def set_notification_consent(
        body: NotificationConsentRequest,
        user: user_dep,
        use_case: Annotated[UpdateNotificationConsentUseCase, Depends(wiring.update_notification_consent)],
    ) -> NotificationConsentResponse:
        command = UpdateNotificationConsentCommand(sub=user.sub, accepted=body.accepted, device_token=body.device_token)
        return NotificationConsentResponse.of(use_case.execute(command))

    return router
