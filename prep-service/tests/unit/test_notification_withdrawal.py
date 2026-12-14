"""B5·B6 단위 시험: 다음 판 일정·알림 동의·알림 고르기 규칙·탈퇴 뒷정리 도메인과 바깥 감싸기(Firebase·Cognito).

운영 감싸기는 실제 AWS·FCM을 부르지 않고 botocore Stubber·가짜 보내기 함수로 시험함 (크리덴셜 없음).
"""

import json
import logging
from datetime import UTC, date, datetime, timedelta

import boto3
import firebase_admin
import pytest
from botocore.exceptions import ConnectTimeoutError
from botocore.stub import Stubber
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from firebase_admin import exceptions, messaging

from mealprep.common.config import LocalSubstituteNotAllowedError
from mealprep.prep.member.domain.member import ConsentStatus, NotificationConsent
from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult, PendingCleanup
from mealprep.prep.member.gateway.cognito import Boto3CognitoGateway
from mealprep.prep.member.gateway.local_cognito import LocalCognitoGateway
from mealprep.prep.plan.domain.next_schedule import NextSchedule
from mealprep.prep.plan.domain.notification import (
    APP_NOTICE_STATUSES,
    DeliveryStatus,
    FcmOutcome,
    FcmRetryRules,
    NotificationCandidate,
    NotificationDecision,
    NotificationKind,
    NotificationPolicy,
    OutgoingNotification,
    ReservationStatus,
)
from mealprep.prep.plan.gateway.fcm import FIREBASE_APP_NAME, FirebaseFcmGateway, build_message, classify
from mealprep.prep.plan.gateway.logging_fcm import LoggingFcmGateway
from mealprep.prep.wiring import build_cognito_gateway, build_fcm_gateway

NOW = datetime(2026, 12, 12, 0, 0, tzinfo=UTC)
TODAY = date(2026, 12, 12)
POOL = "ap-northeast-2_TESTPOOL"
REGION = "ap-northeast-2"


# ================================================================ 다음 판 일정


def test_다음판_일정_처음_정하면_처음_일수와_지금_일수가_같고_예정일은_마친날_더하기():
    schedule = NextSchedule.blank(1, 10, date(2026, 12, 10))

    changed = schedule.set_days(7)

    assert changed is True
    assert (schedule.first_days, schedule.current_days, schedule.scheduled_date) == (7, 7, date(2026, 12, 17))
    assert schedule.postpone_count == 0


def test_다음판_일정_같은_값은_바뀜_없음_다른_값은_처음_일수_그대로():
    schedule = NextSchedule.blank(1, 10, date(2026, 12, 10))
    schedule.set_days(7)

    same = schedule.set_days(7)
    changed = schedule.set_days(3)

    assert (same, changed) == (False, True)
    assert (schedule.first_days, schedule.current_days, schedule.scheduled_date) == (7, 3, date(2026, 12, 13))


def test_다음판_일정_1보다_작은_일수는_도메인이_막음():
    with pytest.raises(ValueError, match="1 이상"):
        NextSchedule.blank(1, 10, date(2026, 12, 10)).set_days(0)


# ================================================================ 알림 동의


def test_알림_동의_받음은_토큰을_두고_안_받음은_토큰을_지움():
    accepted = NotificationConsent.answer(True, "token-1", NOW)
    declined = NotificationConsent.answer(False, "token-1", NOW)

    assert (accepted.status, accepted.device_token, accepted.asked) == (ConsentStatus.ACCEPTED, "token-1", True)
    assert (declined.status, declined.device_token, declined.asked) == (ConsentStatus.DECLINED, None, True)


@pytest.mark.parametrize("token", [None, "", "  "])
def test_알림_동의_받음인데_토큰이_비면_도메인이_막음(token):
    with pytest.raises(ValueError, match="기기 토큰"):
        NotificationConsent.answer(True, token, NOW)


# ================================================================ 알림 고르기 규칙


def candidate(**overrides) -> NotificationCandidate:
    """보낼 수 있는 후보 (칸을 덮어씀)."""
    values = {
        "reservation_id": 1,
        "member_id": 10,
        "plan_id": 100,
        "kind": NotificationKind.NEXT_PLAN_DAY_BEFORE,
        "send_date": TODAY,
        "consent": ConsentStatus.ACCEPTED,
        "device_token": "token-1",
        "next_started": False,
    }
    values.update(overrides)
    return NotificationCandidate(**values)


@pytest.mark.parametrize(
    ("overrides", "decision", "status"),
    [
        ({}, NotificationDecision.SEND, ReservationStatus.SENT),
        ({"consent": ConsentStatus.DECLINED, "device_token": None}, NotificationDecision.EXCLUDED, "CANCELLED"),
        ({"consent": ConsentStatus.NOT_ASKED, "device_token": None}, NotificationDecision.EXCLUDED, "CANCELLED"),
        ({"device_token": None}, NotificationDecision.EXCLUDED, "CANCELLED"),
        ({"next_started": True}, NotificationDecision.NEXT_PLAN_STARTED, "CANCELLED"),
        ({"send_date": TODAY - timedelta(days=1)}, NotificationDecision.MISSED, "SENT"),
    ],
)
def test_알림_고르기_차례_동의_다음판_지난날_보냄(overrides, decision, status):
    result = NotificationPolicy.decide(candidate(**overrides), TODAY)

    assert result is decision
    assert result.reservation_status == status


def test_알림_동의_없음이_지난날보다_먼저_봄():
    result = NotificationPolicy.decide(candidate(consent=ConsentStatus.DECLINED, send_date=date(2026, 12, 1)), TODAY)

    assert result is NotificationDecision.EXCLUDED


def test_알림_하루_전_보낼날과_예약_가능_날짜():
    send_date = NotificationPolicy.day_before_send_date(date(2026, 12, 17), 1)

    assert send_date == date(2026, 12, 16)
    assert NotificationPolicy.can_reserve(TODAY, TODAY) is True
    assert NotificationPolicy.can_reserve(TODAY - timedelta(days=1), TODAY) is False


def test_알림_문구는_정해_둔_권함_문구_저녁_알림은_예약으로_보내지_않음():
    assert NotificationPolicy.message_for(NotificationKind.NEXT_PLAN_DAY_BEFORE).text == "내일 새 판을 시작해 볼까요?"
    assert NotificationPolicy.message_for(NotificationKind.REST_3DAYS).text == (
        "쉬어도 기록은 그대로예요. 1통만 기록해 볼까요?"
    )
    assert NotificationPolicy.message_for(NotificationKind.REST_3DAYS).open_screen == "TODAY"
    with pytest.raises(ValueError, match="EVENING_REMINDER"):
        NotificationPolicy.message_for(NotificationKind.EVENING_REMINDER)


def test_알림_종류_우선순위_하루전_3일쉼_저녁():
    kinds = sorted(NotificationKind, key=lambda kind: kind.priority, reverse=True)

    assert [kind.value for kind in reversed(kinds)] == ["NEXT_PLAN_DAY_BEFORE", "REST_3DAYS", "EVENING_REMINDER"]


def test_FCM_결과는_알림_기록_상태로_닿지_않은_것만_앱_안내():
    statuses = {outcome: DeliveryStatus.from_fcm(outcome) for outcome in FcmOutcome}

    assert statuses == {
        FcmOutcome.SENT: DeliveryStatus.SENT,
        FcmOutcome.GAVE_UP: DeliveryStatus.FAILED,
        FcmOutcome.UNDELIVERABLE: DeliveryStatus.UNDELIVERABLE,
        FcmOutcome.NO_RESPONSE: DeliveryStatus.NO_RESPONSE,
    }
    assert DeliveryStatus.SENT not in APP_NOTICE_STATUSES
    assert DeliveryStatus.SENDING not in APP_NOTICE_STATUSES
    assert DeliveryStatus.APP_NOTICE in APP_NOTICE_STATUSES


# ================================================================ 탈퇴 뒷정리 도메인


def test_탈퇴_뒷정리_지움_이미없음만_끝남():
    assert [result.is_gone for result in CognitoDeleteResult] == [True, True, False]


def test_탈퇴_뒷정리_경고는_정한_일수를_넘을_때만():
    item = PendingCleanup(1, "sub-a", NOW, 3, None)

    assert item.is_stale(NOW + timedelta(days=7), 7) is False
    assert item.is_stale(NOW + timedelta(days=7, seconds=1), 7) is True


# ================================================================ FirebaseFcmGateway


def outgoing(token: str = "device-token-0001") -> OutgoingNotification:  # noqa: S107 - 시험용 가짜 기기 토큰
    """보낼 알림."""
    return OutgoingNotification(
        record_id=7,
        device_token=token,
        kind=NotificationKind.NEXT_PLAN_DAY_BEFORE,
        notice_date=TODAY,
        message=NotificationPolicy.message_for(NotificationKind.NEXT_PLAN_DAY_BEFORE),
    )


class ScriptedSend:
    """정해 둔 예외·결과를 차례로 내는 보내기 함수."""

    def __init__(self, *steps: object) -> None:
        self.steps = list(steps)
        self.messages: list[messaging.Message] = []

    def __call__(self, message: messaging.Message) -> str:
        self.messages.append(message)
        step = self.steps.pop(0) if len(self.steps) > 1 else self.steps[0]
        if isinstance(step, Exception):
            raise step
        return str(step)


RULES = FcmRetryRules(max_retries=3, wait_seconds=1, max_wait_seconds=8)
HTTP_RESPONSE = object()


def gateway(send: ScriptedSend, rules: FcmRetryRules = RULES) -> tuple[FirebaseFcmGateway, list[float]]:
    """가짜 대기를 끼운 감싸기."""
    sleeps: list[float] = []
    return FirebaseFcmGateway(send, lambda: rules, sleep=sleeps.append), sleeps


def unavailable() -> exceptions.UnavailableError:
    """503 일시 불가 (응답 있음)."""
    return exceptions.UnavailableError("unavailable", http_response=HTTP_RESPONSE)


def test_FCM_보냄이면_메시지_번호(caplog):
    send = ScriptedSend("projects/p/messages/1")
    fcm, sleeps = gateway(send)

    result = fcm.send(outgoing())

    assert (result.outcome, result.message_id) == (FcmOutcome.SENT, "projects/p/messages/1")
    assert (len(send.messages), sleeps) == (1, [])


def test_FCM_일시_실패는_간격을_늘리며_다시_보내_4번_안에_보냄():
    send = ScriptedSend(unavailable(), exceptions.ResourceExhaustedError("quota"), unavailable(), "id-4")
    fcm, sleeps = gateway(send)

    result = fcm.send(outgoing())

    assert result.outcome is FcmOutcome.SENT
    assert len(send.messages) == 4
    assert sleeps == [1, 2, 4]


def test_FCM_일시_실패가_끝내_이어지면_끝내_실패_시도_4번_대기_상한(caplog):
    send = ScriptedSend(exceptions.InternalError("internal", http_response=HTTP_RESPONSE))
    fcm, sleeps = gateway(send, FcmRetryRules(max_retries=5, wait_seconds=2, max_wait_seconds=8))

    with caplog.at_level(logging.WARNING):
        result = fcm.send(outgoing())

    assert result.outcome is FcmOutcome.GAVE_UP
    assert len(send.messages) == 6
    assert sleeps == [2, 4, 8, 8, 8]
    fields = [getattr(r, "fields", {}) for r in caplog.records]
    assert fields[-1]["outcome"] == "GAVE_UP"
    assert fields[-1]["attempts"] == 6
    assert "device-token-0001" not in caplog.text


@pytest.mark.parametrize(
    ("error", "outcome"),
    [
        (messaging.UnregisteredError("unregistered", http_response=HTTP_RESPONSE), FcmOutcome.UNDELIVERABLE),
        (messaging.SenderIdMismatchError("mismatch", http_response=HTTP_RESPONSE), FcmOutcome.UNDELIVERABLE),
        (exceptions.InvalidArgumentError("bad token", http_response=HTTP_RESPONSE), FcmOutcome.UNDELIVERABLE),
        (exceptions.DeadlineExceededError("timeout"), FcmOutcome.NO_RESPONSE),
        (exceptions.UnavailableError("connection reset"), FcmOutcome.NO_RESPONSE),
        (exceptions.UnknownError("no response"), FcmOutcome.NO_RESPONSE),
        (exceptions.PermissionDeniedError("denied", http_response=HTTP_RESPONSE), FcmOutcome.GAVE_UP),
        (messaging.ThirdPartyAuthError("apns", http_response=HTTP_RESPONSE), FcmOutcome.GAVE_UP),
    ],
)
def test_FCM_받을_수_없음_응답_없음_그밖은_1번만_시도(error, outcome):
    send = ScriptedSend(error)
    fcm, sleeps = gateway(send)

    result = fcm.send(outgoing())

    assert result.outcome is outcome
    assert (len(send.messages), sleeps) == (1, [])


def test_FCM_다시_보낼_실패_분류():
    assert classify(unavailable()) is None
    assert classify(messaging.QuotaExceededError("quota", http_response=HTTP_RESPONSE)) is None
    assert classify(exceptions.InternalError("internal")) is None


def test_FCM_다시_보내기_0번이면_1번만_시도():
    send = ScriptedSend(unavailable())
    fcm, _ = gateway(send, FcmRetryRules(max_retries=0, wait_seconds=1, max_wait_seconds=8))

    assert fcm.send(outgoing()).outcome is FcmOutcome.GAVE_UP
    assert len(send.messages) == 1


def test_FCM_메시지는_문구와_열_화면_종류_날짜만():
    message = build_message(outgoing())

    assert message.token == "device-token-0001"
    assert message.notification.body == "내일 새 판을 시작해 볼까요?"
    assert message.data == {"openScreen": "TODAY", "kind": "NEXT_PLAN_DAY_BEFORE", "noticeDate": "2026-12-12"}


def service_account_json() -> str:
    """시험용 서비스 계정 키 (실제 프로젝트 아님, 이 시험에서 만든 RSA 키)."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ).decode("ascii")
    return json.dumps(
        {
            "type": "service_account",
            "project_id": "mealprep-test",
            "private_key_id": "test-key",
            "private_key": pem,
            "client_email": "worker@mealprep-test.iam.gserviceaccount.com",
            "client_id": "1",
            "token_uri": "https://oauth2.googleapis.com/token",
        }
    )


@pytest.fixture
def ssm_client():
    """SSM 클라이언트 (Stubber로 막아 실제 호출 없음)."""
    client = boto3.client("ssm", region_name=REGION, aws_access_key_id="test", aws_secret_access_key="test")
    with Stubber(client) as stubber:
        yield client, stubber


@pytest.fixture
def clean_firebase_app():
    """시험이 만든 firebase 앱을 지움."""
    yield
    try:
        firebase_admin.delete_app(firebase_admin.get_app(FIREBASE_APP_NAME))
    except ValueError:
        pass


def test_FCM_서비스_계정_키는_SSM_보안_문자열에서_읽고_시간_제한을_검(ssm_client, clean_firebase_app, monkeypatch):
    client, stubber = ssm_client
    stubber.add_response(
        "get_parameter",
        {"Parameter": {"Name": "/mealprep/dev/fcm", "Type": "SecureString", "Value": service_account_json()}},
        {"Name": "/mealprep/dev/fcm", "WithDecryption": True},
    )
    calls = []
    monkeypatch.setattr(messaging, "send", lambda message, app=None: calls.append((message, app)) or "id-1")

    fcm = FirebaseFcmGateway.from_parameter(client, "/mealprep/dev/fcm", 5, lambda: RULES)
    result = fcm.send(outgoing())

    app = firebase_admin.get_app(FIREBASE_APP_NAME)
    assert app.project_id == "mealprep-test"
    assert app.options.get("httpTimeout") == 5
    assert result.outcome is FcmOutcome.SENT
    assert calls[0][1] is app
    stubber.assert_no_pending_responses()


def test_FCM_앱이_이미_있으면_다시_만들지_않음(ssm_client, clean_firebase_app):
    client, stubber = ssm_client
    for _ in range(2):
        stubber.add_response(
            "get_parameter", {"Parameter": {"Name": "p", "Type": "SecureString", "Value": service_account_json()}}
        )

    FirebaseFcmGateway.from_parameter(client, "p", 5, lambda: RULES)
    FirebaseFcmGateway.from_parameter(client, "p", 5, lambda: RULES)

    assert [app.name for app in firebase_admin._apps.values()].count(FIREBASE_APP_NAME) == 1


def test_FCM_파라미터_이름이_비면_시작_실패():
    with pytest.raises(ValueError, match="FCM_CREDENTIALS_PARAMETER"):
        FirebaseFcmGateway.from_parameter(object(), "", 5, lambda: RULES)


# ================================================================ Boto3CognitoGateway


@pytest.fixture
def cognito_client():
    """Cognito 클라이언트 (Stubber로 막아 실제 호출 없음)."""
    client = boto3.client("cognito-idp", region_name=REGION, aws_access_key_id="test", aws_secret_access_key="test")
    with Stubber(client) as stubber:
        yield client, stubber


def list_users_params(sub: str) -> dict:
    """ListUsers 기대 인자."""
    return {"UserPoolId": POOL, "Filter": f'sub = "{sub}"', "Limit": 1}


def test_Cognito_sub로_사용자_이름을_찾아_지움(cognito_client):
    client, stubber = cognito_client
    stubber.add_response("list_users", {"Users": [{"Username": "kakao_1234"}]}, list_users_params("sub-a"))
    stubber.add_response("admin_delete_user", {}, {"UserPoolId": POOL, "Username": "kakao_1234"})

    result = Boto3CognitoGateway(client, POOL).delete_user("sub-a")

    assert result is CognitoDeleteResult.DELETED
    stubber.assert_no_pending_responses()


def test_Cognito_찾기_0건이면_이미_없음(cognito_client):
    client, stubber = cognito_client
    stubber.add_response("list_users", {"Users": []}, list_users_params("sub-a"))

    assert Boto3CognitoGateway(client, POOL).delete_user("sub-a") is CognitoDeleteResult.NOT_FOUND


def test_Cognito_지우는_사이_없어졌으면_이미_없음(cognito_client):
    client, stubber = cognito_client
    stubber.add_response("list_users", {"Users": [{"Username": "google_1"}]}, list_users_params("sub-a"))
    stubber.add_client_error("admin_delete_user", service_error_code="UserNotFoundException", http_status_code=400)

    assert Boto3CognitoGateway(client, POOL).delete_user("sub-a") is CognitoDeleteResult.NOT_FOUND


@pytest.mark.parametrize("operation", ["list_users", "admin_delete_user"])
def test_Cognito_바깥_오류는_실패로_돌려주고_sub를_로그에_남기지_않음(cognito_client, operation, caplog):
    client, stubber = cognito_client
    if operation == "admin_delete_user":
        stubber.add_response("list_users", {"Users": [{"Username": "kakao_1"}]}, list_users_params("sub-secret"))
    stubber.add_client_error(operation, service_error_code="TooManyRequestsException", http_status_code=429)

    with caplog.at_level(logging.WARNING):
        result = Boto3CognitoGateway(client, POOL).delete_user("sub-secret")

    assert result is CognitoDeleteResult.FAILED
    assert getattr(caplog.records[-1], "fields", {}) == {
        "event": "cognito_delete_failed",
        "call": operation,
        "reason": "TooManyRequestsException",
    }
    assert "sub-secret" not in caplog.text


def test_Cognito_연결_시간_초과도_실패():
    class TimeoutClient:
        def list_users(self, **kwargs):
            raise ConnectTimeoutError(endpoint_url="https://cognito-idp")

    assert Boto3CognitoGateway(TimeoutClient(), POOL).delete_user("sub-a") is CognitoDeleteResult.FAILED


def test_Cognito_거르기_글자의_따옴표와_역슬래시를_막음(cognito_client):
    client, stubber = cognito_client
    stubber.add_response("list_users", {"Users": []}, {"UserPoolId": POOL, "Filter": 'sub = "a\\"b\\\\c"', "Limit": 1})

    assert Boto3CognitoGateway(client, POOL).delete_user('a"b\\c') is CognitoDeleteResult.NOT_FOUND


def test_Cognito_클라이언트는_시간_제한을_검():
    created = Boto3CognitoGateway.create(REGION, POOL, 3)

    config = created._client.meta.config
    assert (config.connect_timeout, config.read_timeout) == (3, 3)
    with pytest.raises(ValueError, match="user_pool_id"):
        Boto3CognitoGateway(created._client, "")


# ================================================================ 로컬 대체 (D-10)


def test_로컬_대체는_local이_아니면_만들_수_없음():
    with pytest.raises(LocalSubstituteNotAllowedError):
        LocalCognitoGateway("prod")
    with pytest.raises(LocalSubstituteNotAllowedError):
        LoggingFcmGateway("dev")


def test_로컬_Cognito는_지우기_요청을_해시로_로그에_남기고_지움(caplog):
    with caplog.at_level(logging.INFO):
        result = LocalCognitoGateway("local").delete_user("sub-secret")

    assert result is CognitoDeleteResult.DELETED
    assert "delete" in caplog.records[-1].getMessage()
    fields = caplog.records[-1].fields
    assert fields["event"] == "cognito_delete_local"
    assert len(fields["subHash"]) == 12
    assert "sub-secret" not in caplog.text


def test_로컬_FCM은_보낼_내용을_로그에_남기고_보냄_토큰은_해시만(caplog):
    with caplog.at_level(logging.INFO):
        result = LoggingFcmGateway("local").send(outgoing("device-token-secret"))

    assert result.outcome is FcmOutcome.SENT
    fields = caplog.records[-1].fields
    assert (fields["event"], fields["text"], fields["openScreen"]) == (
        "fcm_send_local",
        "내일 새 판을 시작해 볼까요?",
        "TODAY",
    )
    assert "device-token-secret" not in caplog.text


def test_설정으로_로컬_대체를_고름(make_prep_settings):
    settings = make_prep_settings()

    assert isinstance(build_cognito_gateway(settings), LocalCognitoGateway)
    assert isinstance(build_fcm_gateway(settings, None), LoggingFcmGateway)


def test_설정으로_운영_Cognito를_고름(make_prep_settings):
    settings = make_prep_settings(
        environment="dev",
        config_backend="parameter-store",
        parameter_path="/mealprep/dev/",
        rule_config_file=None,
        aws_region=REGION,
        cognito_backend="cognito",
        cognito_user_pool_id=POOL,
        fcm_backend="firebase",
        fcm_credentials_parameter="/mealprep/dev/fcm",
    )

    assert isinstance(build_cognito_gateway(settings), Boto3CognitoGateway)
