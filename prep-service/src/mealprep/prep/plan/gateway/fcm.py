"""운영 FCM 알림 보내기 (firebase-admin, prep-worker만, HL 12.3.1).

- 분명한 실패(일시 불가 503·요청 많음 429·서버 내부 오류)만 간격을 늘리며 다시 보냄 (설정 값: 최대 3번, 1 ~ 8초)
- 응답 없음(시간 초과·연결 끊김·응답 모름)은 FCM에 닿았을 수 있어 다시 보내지 않음 (중복 0 > 놓침 0)
- 받을 수 없는 기기(토큰 만료·다른 앱 토큰·잘못된 토큰)는 다시 보내지 않음
- 서비스 계정 키는 SSM Parameter Store 보안 문자열에서 읽음 (`FCM_CREDENTIALS_PARAMETER`). 로그에 토큰·키를 남기지 않음
"""

import json
import logging
import time
from collections.abc import Callable
from typing import Any

import firebase_admin
from firebase_admin import credentials, exceptions, messaging
from tenacity import RetryError, Retrying, retry_if_exception_type, stop_after_attempt, wait_exponential

from mealprep.common.web.request_logging import hash_sub
from mealprep.prep.plan.domain.notification import FcmOutcome, FcmRetryRules, FcmSendResult, OutgoingNotification
from mealprep.prep.plan.usecase.interfaces import FcmGateway

logger = logging.getLogger(__name__)

FIREBASE_APP_NAME = "prep-worker-fcm"
DATA_OPEN_SCREEN = "openScreen"
DATA_KIND = "kind"
DATA_NOTICE_DATE = "noticeDate"

# 다시 보내면 닿을 수 있는 분명한 실패
_TRANSIENT_ERRORS = (exceptions.ResourceExhaustedError, exceptions.InternalError, exceptions.UnavailableError)
# 이 기기로는 다시 보내도 닿지 않음
_UNDELIVERABLE_ERRORS = (messaging.UnregisteredError, messaging.SenderIdMismatchError, exceptions.InvalidArgumentError)
# 닿았는지 모름
_NO_RESPONSE_ERRORS = (exceptions.DeadlineExceededError, exceptions.UnknownError)


class _TransientFcmError(Exception):
    """다시 보낼 실패 (tenacity가 이 예외만 다시 함)."""


class _FinalFcmError(Exception):
    """다시 보내지 않을 실패 (결과를 싣고 나감).

    Args:
        outcome: 우리 말 결과
        reason: firebase 오류 코드
    """

    def __init__(self, outcome: FcmOutcome, reason: str) -> None:
        super().__init__(reason)
        self.outcome = outcome
        self.reason = reason


def _no_response(error: exceptions.FirebaseError) -> bool:
    # 연결 실패·끊김은 http 응답 없이 UnavailableError로 옴 → 닿았는지 모름
    return isinstance(error, _NO_RESPONSE_ERRORS) or (
        isinstance(error, exceptions.UnavailableError) and error.http_response is None
    )


def classify(error: exceptions.FirebaseError) -> FcmOutcome | None:
    """firebase-admin 예외를 우리 말 결과로 바꿈.

    Args:
        error: firebase-admin 예외

    Returns:
        결과. 다시 보낼 실패면 None
    """
    if _no_response(error):
        return FcmOutcome.NO_RESPONSE
    if isinstance(error, _UNDELIVERABLE_ERRORS):
        return FcmOutcome.UNDELIVERABLE
    if isinstance(error, _TRANSIENT_ERRORS):
        return None
    return FcmOutcome.GAVE_UP


def build_message(notification: OutgoingNotification) -> messaging.Message:
    """FCM 메시지를 만듦 (문구 + 누르면 열 화면).

    Args:
        notification: 보낼 알림

    Returns:
        firebase-admin 메시지
    """
    return messaging.Message(
        token=notification.device_token,
        notification=messaging.Notification(body=notification.message.text),
        data={
            DATA_OPEN_SCREEN: notification.message.open_screen,
            DATA_KIND: notification.kind.value,
            DATA_NOTICE_DATE: notification.notice_date.isoformat(),
        },
    )


class FirebaseFcmGateway(FcmGateway):
    """firebase-admin으로 알림을 보냄.

    Args:
        send: 메시지 하나를 보내는 함수 (`messaging.send`에 앱을 묶은 것). 성공하면 메시지 번호
        retry_rules: 보낼 때마다 지금 다시 보내기 설정 값을 주는 함수 (설정 값 바뀜 반영)
        sleep: 대기 함수 (시험에서 바꿔 끼움)
    """

    def __init__(
        self,
        send: Callable[[messaging.Message], str],
        retry_rules: Callable[[], FcmRetryRules],
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._send = send
        self._retry_rules = retry_rules
        self._sleep = sleep

    @classmethod
    def from_parameter(
        cls,
        ssm_client: Any,
        parameter_name: str,
        timeout_seconds: float,
        retry_rules: Callable[[], FcmRetryRules],
    ) -> FirebaseFcmGateway:
        """SSM 보안 문자열의 서비스 계정 키로 firebase 앱을 엶.

        Args:
            ssm_client: boto3 `ssm` 클라이언트
            parameter_name: 서비스 계정 키 JSON이 든 파라미터 이름
            timeout_seconds: FCM 호출 시간 제한 초
            retry_rules: 다시 보내기 설정 값 함수

        Returns:
            FCM 감싸기

        Raises:
            ValueError: 파라미터 이름이 비었을 때
        """
        if not parameter_name:
            raise ValueError("FCM_CREDENTIALS_PARAMETER가 비어 있음")
        response = ssm_client.get_parameter(Name=parameter_name, WithDecryption=True)
        key = json.loads(response["Parameter"]["Value"])
        try:
            app = firebase_admin.get_app(FIREBASE_APP_NAME)
        except ValueError:
            app = firebase_admin.initialize_app(
                credentials.Certificate(key),
                options={"httpTimeout": timeout_seconds},
                name=FIREBASE_APP_NAME,
            )
        return cls(lambda message: messaging.send(message, app=app), retry_rules)

    def send(self, notification: OutgoingNotification) -> FcmSendResult:
        """보내고 결과를 우리 말로 돌려줌 (분명한 실패만 다시 보냄)."""
        rules = self._retry_rules()
        message = build_message(notification)
        retrying = Retrying(
            stop=stop_after_attempt(rules.max_retries + 1),
            wait=wait_exponential(multiplier=rules.wait_seconds, max=rules.max_wait_seconds),
            retry=retry_if_exception_type(_TransientFcmError),
            sleep=self._sleep,
        )
        attempts = 0
        try:
            for attempt in retrying:
                with attempt:
                    attempts = attempt.retry_state.attempt_number
                    message_id = self._send_once(message)
        except RetryError:
            return self._result(notification, FcmOutcome.GAVE_UP, attempts, "transient_exhausted")
        except _FinalFcmError as error:
            return self._result(notification, error.outcome, attempts, error.reason)
        return FcmSendResult(outcome=FcmOutcome.SENT, message_id=message_id)

    def _send_once(self, message: messaging.Message) -> str:
        try:
            return self._send(message)
        except exceptions.FirebaseError as error:
            outcome = classify(error)
            if outcome is None:
                raise _TransientFcmError(error.code) from error
            raise _FinalFcmError(outcome, error.code) from error

    @staticmethod
    def _result(notification: OutgoingNotification, outcome: FcmOutcome, attempts: int, reason: str) -> FcmSendResult:
        logger.warning(
            "FCM 알림 닿지 않음",
            extra={
                "fields": {
                    "event": "fcm_send_not_delivered",
                    "recordId": notification.record_id,
                    "outcome": outcome.value,
                    "reason": reason,
                    "attempts": attempts,
                    "tokenHash": hash_sub(notification.device_token),
                }
            },
        )
        return FcmSendResult(outcome=outcome)
