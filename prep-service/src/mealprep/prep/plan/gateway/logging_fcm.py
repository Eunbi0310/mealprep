"""로컬 FCM 대체 (D-10, `FCM_BACKEND=log`, `ENVIRONMENT=local` 전용).

로컬에는 FCM 서비스 계정 키가 없으므로 보낼 내용(종류·날짜·문구·열 화면)을 구조화 로그로 남기고 "보냄"을 돌려줌.
기기 토큰은 해시 앞 12자만 남김. 운영 구현은 `FirebaseFcmGateway`.
"""

import logging

from mealprep.common.config import ensure_local_substitute_allowed
from mealprep.common.web.request_logging import hash_sub
from mealprep.prep.plan.domain.notification import FcmOutcome, FcmSendResult, OutgoingNotification
from mealprep.prep.plan.usecase.interfaces import FcmGateway

logger = logging.getLogger(__name__)


class LoggingFcmGateway(FcmGateway):
    """보낼 알림을 로그에 남기는 로컬 대체.

    Args:
        environment: `ENVIRONMENT` 값 (local이 아니면 만들 때 실패)

    Raises:
        LocalSubstituteNotAllowedError: 로컬 환경이 아닐 때
    """

    def __init__(self, environment: str) -> None:
        ensure_local_substitute_allowed(environment, "FCM_BACKEND", "log")

    def send(self, notification: OutgoingNotification) -> FcmSendResult:
        """로그만 남기고 보냄으로 돌려줌."""
        logger.info(  # ALLOW: 로컬 대체(D-10) - 로컬에 FCM 키가 없어 보낼 알림을 로그로 남김
            "FCM 알림 보냄 (로컬 대체)",
            extra={
                "fields": {
                    "event": "fcm_send_local",
                    "recordId": notification.record_id,
                    "kind": notification.kind.value,
                    "noticeDate": notification.notice_date.isoformat(),
                    "text": notification.message.text,
                    "openScreen": notification.message.open_screen,
                    "tokenHash": hash_sub(notification.device_token),
                }
            },
        )
        return FcmSendResult(outcome=FcmOutcome.SENT, message_id=f"local-{notification.record_id}")
