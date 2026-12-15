"""B5·B6 통합 시험: P22 다음 판 일정, P15 알림 동의, P16 탈퇴, 아침 작업 알림·탈퇴 뒷정리·멱등 키 정리, 집계 VIEW.

계약 명세: prep-service-다음판일정정하기·알림설정·회원탈퇴, prep-worker-아침알림보내기·탈퇴뒷정리다시하기·
아침작업실행, integration/09-다음판이어하기. 바깥(Cognito·FCM)은 결과를 정해 둔 시험용 감싸기로 바꿔 끼움.
"""

import json
import logging
from datetime import date, datetime, time, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from firebase_admin import exceptions
from sqlalchemy import TextClause, text
from sqlalchemy.exc import OperationalError

from mealprep.common.config.local_file import LocalFileConfigProvider
from mealprep.common.time import kst_datetime
from mealprep.prep.main import create_app
from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult
from mealprep.prep.member.gateway.repositories import SqlAlchemyMemberRepository
from mealprep.prep.member.usecase.interfaces import CognitoGateway
from mealprep.prep.plan.domain.notification import FcmOutcome, FcmSendResult, OutgoingNotification
from mealprep.prep.plan.gateway.fcm import FirebaseFcmGateway
from mealprep.prep.plan.usecase.interfaces import FcmGateway
from mealprep.prep.settings import RuleConfigReader
from mealprep.prep.shared.db import DatabaseSessionFactory, build_engine
from mealprep.prep.wiring import fcm_retry_rules
from mealprep.prep.worker.__main__ import build_morning_runner

TODAY = date(2026, 12, 12)
ENDED_ON = date(2026, 12, 10)
TOKEN = "device-token-0001"
DAY_BEFORE = "NEXT_PLAN_DAY_BEFORE"
REST = "REST_3DAYS"


def log_fields(caplog) -> list[dict]:
    """잡은 로그의 구조화 칸."""
    return [getattr(record, "fields", {}) for record in caplog.records]


def kst(day: int, hour: int, minute: int = 0) -> datetime:
    """2026-12-{day} 한국 시각."""
    return kst_datetime(date(2026, 12, day), time(hour, minute))


class ScriptedCognito(CognitoGateway):
    """정해 둔 결과를 차례로 돌려주는 시험용 Cognito (부른 sub를 남김).

    Args:
        results: 돌려줄 결과 차례 (다 쓰면 마지막 값)
    """

    def __init__(self, *results: CognitoDeleteResult) -> None:
        self.results = list(results) or [CognitoDeleteResult.DELETED]
        self.calls: list[str] = []

    def delete_user(self, sub: str) -> CognitoDeleteResult:
        """부른 sub를 남기고 정해 둔 결과."""
        self.calls.append(sub)
        return self.results.pop(0) if len(self.results) > 1 else self.results[0]


class ScriptedFcm(FcmGateway):
    """정해 둔 결과를 돌려주는 시험용 FCM (보낸 알림을 남김).

    Args:
        outcome: 돌려줄 결과
        error: 주면 결과 대신 이 예외를 냄 (예상 밖 실패)
    """

    def __init__(self, outcome: FcmOutcome = FcmOutcome.SENT, error: Exception | None = None) -> None:
        self.outcome = outcome
        self.error = error
        self.sent: list[OutgoingNotification] = []

    def send(self, notification: OutgoingNotification) -> FcmSendResult:
        """보낸 알림을 남기고 정해 둔 결과."""
        self.sent.append(notification)
        if self.error is not None:
            raise self.error
        return FcmSendResult(outcome=self.outcome)


# ---------------------------------------------------------------- 준비


@pytest.fixture
def cognito() -> ScriptedCognito:
    """기본은 "지움"."""
    return ScriptedCognito()


@pytest.fixture
def client(db_settings, clean_db, clock, cognito):
    """시험용 Cognito를 끼운 앱."""
    app = create_app(db_settings, clock=clock, cognito=cognito)
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def reset_jobs(clean_db):
    """작업 기록 줄을 처음 상태로."""
    with clean_db.begin() as connection:
        connection.exec_driver_sql(
            "update prep.job_records set locked_at = null, last_success_date = null, last_success_at = null,"
            " last_failed_steps = '{}', last_counts = '{}'::jsonb"
        )
    return clean_db


@pytest.fixture
def session_factory(db_settings):
    """작업용 세션 공장."""
    factory = DatabaseSessionFactory(build_engine(db_settings))
    yield factory
    factory.dispose()


@pytest.fixture
def fcm() -> ScriptedFcm:
    """기본은 "보냄"."""
    return ScriptedFcm()


@pytest.fixture
def morning(db_settings, session_factory, clock, reset_jobs, cognito, fcm):
    """시험용 바깥 감싸기를 끼운 아침 작업."""
    return build_morning_runner(db_settings, session_factory, clock, cognito=cognito, fcm=fcm)


def ended(seed, sub: str = "sub-a", statuses=("EATEN", "EATEN"), first_days: int | None = None, ended_on=ENDED_ON):
    """끝난 판 하나 (회원 번호, 판 번호)."""
    member_id = seed.member(sub)
    return member_id, seed.ended_plan(member_id, list(statuses), ended_on, first_days=first_days)


def accept(seed, member_id: int, token: str = TOKEN) -> None:
    """알림 받음 회원으로 바꿈."""
    seed.session.execute(
        seed_text(
            "update prep.members set notification_status = 'ACCEPTED', device_token = :t,"
            " notification_asked = true, notification_answered_at = now() where member_id = :m"
        ),
        {"t": token, "m": member_id},
    )
    seed.session.commit()


def seed_text(sql: str) -> TextClause:
    """SQL 글을 SQLAlchemy 글로."""
    return text(sql)


def reservations(seed, plan_id: int) -> list[tuple[str, date, str]]:
    """판의 알림 예약 (종류, 보낼 날, 상태) 번호 차례."""
    rows = seed.rows(
        "select kind, send_date, status from prep.reminder_reservations where plan_id = :p order by reservation_id",
        p=plan_id,
    )
    return [tuple(row) for row in rows]


def put_schedule(api, plan_id: int, days: object, sub: str = "sub-a"):
    """P22."""
    return api.put(f"/api/prep/plans/{plan_id}/next-schedule", sub, {"days": days})


def put_consent(api, payload: object, sub: str = "sub-a"):
    """P15."""
    return api.put("/api/prep/members/me/notification-consent", sub, payload)


# ================================================================ P22 다음 판 일정 정하기


def test_P22_처음_정하면_처음_일수_고정_예정일_마친날_더하기_일수(api, seed):
    _, plan_id = ended(seed)

    response = put_schedule(api, plan_id, 7)

    assert response.status_code == 200
    assert response.json() == {
        "scheduledDate": "2026-12-17",
        "firstDays": 7,
        "currentDays": 7,
        "postponeCount": 0,
        "askNotificationConsent": True,
    }
    row = seed.rows(
        "select first_days, current_days, scheduled_date from prep.next_schedules where plan_id = :p", p=plan_id
    )
    assert tuple(row[0]) == (7, 7, date(2026, 12, 17))


def test_P22_바꾸면_처음_일수는_그대로_같은_값은_바뀜_없음(api, seed):
    _, plan_id = ended(seed)
    put_schedule(api, plan_id, 7)

    changed = put_schedule(api, plan_id, 3)
    again = put_schedule(api, plan_id, 3)

    assert changed.json() == again.json()
    assert changed.json()["firstDays"] == 7
    assert changed.json()["currentDays"] == 3
    assert changed.json()["scheduledDate"] == "2026-12-13"
    assert changed.json()["postponeCount"] == 0


def test_P22_판_끝_일정_줄이_없던_판도_처음_정하면_줄을_만듦(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(member_id, "ENDED", [ENDED_ON], ["EATEN"], ended_at=kst(10, 21))
    seed.session.execute(seed_text("delete from prep.next_schedules where plan_id = :p"), {"p": plan_id})
    seed.session.commit()

    response = put_schedule(api, plan_id, 2)

    assert response.status_code == 200
    assert response.json()["scheduledDate"] == "2026-12-12"
    assert seed.scalar("select count(*) from prep.next_schedules where plan_id = :p", p=plan_id) == 1


@pytest.mark.parametrize("days", [0, 61, -1])
def test_P22_범위_밖_일수는_400_OUT_OF_RANGE_입력값은_까닭에_넣지_않음(api, seed, days):
    _, plan_id = ended(seed)

    response = put_schedule(api, plan_id, days)

    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "OUT_OF_RANGE"
    assert body["message"] == "60일까지 정할 수 있어요"
    # 까닭 문구는 다른 범위 칸과 같은 모양 (API 명세 예시는 "1 ~ 60 사이 정수여야 함")
    assert body["details"] == [{"field": "days", "reason": "1 ~ 60 사이여야 함"}]
    assert seed.scalar("select count(*) from prep.next_schedules where scheduled_date is not null") == 0


@pytest.mark.parametrize("payload", [{"days": "7"}, {"days": 7.5}, {}, {"days": 7, "postpone": True}])
def test_P22_요청_모양이_틀리면_400_VALIDATION_ERROR(api, seed, payload):
    _, plan_id = ended(seed)

    response = api.put(f"/api/prep/plans/{plan_id}/next-schedule", "sub-a", payload)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_P22_남의_판은_404_진행_중_판은_409_PLAN_IN_PROGRESS(api, seed):
    _, other_plan = ended(seed, sub="sub-b")
    member_id = seed.member("sub-a")
    running = seed.plan(member_id, "IN_PROGRESS", [TODAY, TODAY + timedelta(days=1)], ["UNDECIDED", "UNDECIDED"])

    assert put_schedule(api, other_plan, 7).json()["code"] == "PLAN_NOT_FOUND"
    assert put_schedule(api, other_plan, 7).status_code == 404
    in_progress = put_schedule(api, running, 7)
    assert (in_progress.status_code, in_progress.json()["code"]) == (409, "PLAN_IN_PROGRESS")


def test_P22_다음_판을_이미_시작했으면_409_NEXT_PLAN_STARTED(api, seed):
    member_id, plan_id = ended(seed)
    seed.plan(member_id, "IN_PROGRESS", [TODAY], ["UNDECIDED"])

    response = put_schedule(api, plan_id, 7)

    assert (response.status_code, response.json()["code"]) == (409, "NEXT_PLAN_STARTED")


def test_P22_회원_없음은_401_MEMBER_NOT_FOUND_머리글_없음은_401_UNAUTHORIZED(api, client, seed):
    _, plan_id = ended(seed)

    assert put_schedule(api, plan_id, 7, sub="sub-ghost").json()["code"] == "MEMBER_NOT_FOUND"
    response = client.put(f"/api/prep/plans/{plan_id}/next-schedule", json={"days": 7})
    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHORIZED")


def test_P22_알림_받음_회원이_예정일을_바꾸면_옛_예약_취소_새_하루_전_예약(api, seed):
    member_id, plan_id = ended(seed)
    accept(seed, member_id)
    first = put_schedule(api, plan_id, 7)

    changed = put_schedule(api, plan_id, 10)

    assert first.json()["askNotificationConsent"] is False
    assert changed.json()["scheduledDate"] == "2026-12-20"
    assert reservations(seed, plan_id) == [
        (DAY_BEFORE, date(2026, 12, 16), "CANCELLED"),
        (DAY_BEFORE, date(2026, 12, 19), "RESERVED"),
    ]


def test_P22_같은_값이면_예약도_그대로(api, seed):
    member_id, plan_id = ended(seed)
    accept(seed, member_id)
    put_schedule(api, plan_id, 7)

    put_schedule(api, plan_id, 7)

    assert reservations(seed, plan_id) == [(DAY_BEFORE, date(2026, 12, 16), "RESERVED")]


def test_P22_보낼_날이_오늘보다_앞이면_예약하지_않음(api, seed):
    # 예정일 = 오늘 12-12 (지난 날은 D-45로 400) → 하루 전 12-11은 이미 지남
    member_id, plan_id = ended(seed, ended_on=date(2026, 12, 5))
    accept(seed, member_id)

    response = put_schedule(api, plan_id, 7)

    assert response.json()["scheduledDate"] == "2026-12-12"
    assert reservations(seed, plan_id) == []


def test_P22_알림_안_받음_회원은_예약하지_않고_다시_묻지_않음(api, seed):
    _, plan_id = ended(seed)
    put_consent(api, {"accepted": False})

    response = put_schedule(api, plan_id, 7)

    assert response.json()["askNotificationConsent"] is False
    assert reservations(seed, plan_id) == []


# ================================================================ P15 알림 동의


def test_P15_받음이면_토큰_답한때_물어봄_저장_예정일_하루_전_예약(api, seed, clock):
    member_id, plan_id = ended(seed, first_days=7)

    response = put_consent(api, {"accepted": True, "deviceToken": TOKEN})

    assert response.status_code == 200
    assert response.json() == {"consentStatus": "ACCEPTED", "remindersScheduled": True}
    member = seed.rows(
        "select notification_status, device_token, notification_asked, notification_answered_at"
        " from prep.members where member_id = :m",
        m=member_id,
    )[0]
    assert tuple(member) == ("ACCEPTED", TOKEN, True, clock.now())
    assert reservations(seed, plan_id) == [(DAY_BEFORE, date(2026, 12, 16), "RESERVED")]


def test_P15_받음을_다시_보내면_예약을_더_넣지_않음(api, seed):
    _, plan_id = ended(seed, first_days=7)
    put_consent(api, {"accepted": True, "deviceToken": TOKEN})

    again = put_consent(api, {"accepted": True, "deviceToken": "device-token-0002"})

    assert again.json() == {"consentStatus": "ACCEPTED", "remindersScheduled": False}
    assert len(reservations(seed, plan_id)) == 1
    assert seed.scalar("select device_token from prep.members") == "device-token-0002"


def test_P15_예정일이_없으면_받음이어도_예약_없음(api, seed):
    ended(seed)

    response = put_consent(api, {"accepted": True, "deviceToken": TOKEN})

    assert response.json() == {"consentStatus": "ACCEPTED", "remindersScheduled": False}
    assert seed.scalar("select count(*) from prep.reminder_reservations") == 0


def test_P15_다음_판을_시작했으면_지난_예정일로_예약하지_않음(api, seed):
    member_id, _ = ended(seed, first_days=7)
    seed.plan(member_id, "IN_PROGRESS", [TODAY], ["UNDECIDED"])

    response = put_consent(api, {"accepted": True, "deviceToken": TOKEN})

    assert response.json()["remindersScheduled"] is False


def test_P15_안_받음이면_토큰_지우고_보내기_전_예약_모두_취소(api, seed):
    member_id, plan_id = ended(seed, first_days=7)
    put_consent(api, {"accepted": True, "deviceToken": TOKEN})
    sent = seed.reminder(member_id, plan_id, REST, date(2026, 12, 11), status="SENT")

    response = put_consent(api, {"accepted": False, "deviceToken": TOKEN})

    assert response.json() == {"consentStatus": "DECLINED", "remindersScheduled": False}
    member = seed.rows("select notification_status, device_token, notification_asked from prep.members")[0]
    assert tuple(member) == ("DECLINED", None, True)
    assert seed.scalar("select count(*) from prep.reminder_reservations where status = 'RESERVED'") == 0
    assert seed.scalar("select status from prep.reminder_reservations where reservation_id = :r", r=sent) == "SENT"


@pytest.mark.parametrize(
    "payload",
    [
        {"accepted": True},
        {"accepted": True, "deviceToken": None},
        {"accepted": True, "deviceToken": "   "},
        {"accepted": True, "deviceToken": ""},
        {"accepted": True, "deviceToken": "x" * 4097},
    ],
)
def test_P15_받음인데_토큰이_없거나_틀리면_400_칸_이름_deviceToken(api, seed, payload):
    ended(seed)

    response = put_consent(api, payload)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert [detail["field"] for detail in response.json()["details"]] == ["deviceToken"]
    assert seed.scalar("select notification_status from prep.members") == "NOT_ASKED"


@pytest.mark.parametrize("payload", [{}, {"accepted": "yes"}, {"accepted": False, "extra": 1}])
def test_P15_요청_모양이_틀리면_400_VALIDATION_ERROR(api, seed, payload):
    ended(seed)

    response = put_consent(api, payload)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_P15_회원_없음은_401_MEMBER_NOT_FOUND(api, clean_db):
    response = put_consent(api, {"accepted": False}, sub="sub-ghost")

    assert (response.status_code, response.json()["code"]) == (401, "MEMBER_NOT_FOUND")


def test_P15_뒤_P01_알림_상태가_바뀜(api, seed):
    ended(seed)
    before = api.get("/api/prep/today", "sub-a").json()["notificationStatus"]

    put_consent(api, {"accepted": True, "deviceToken": TOKEN})

    assert (before, api.get("/api/prep/today", "sub-a").json()["notificationStatus"]) == ("NOT_ASKED", "ACCEPTED")


def test_09_다음판_이어하기_P22_P15_P01_흐름(api, seed):
    _, plan_id = ended(seed)

    schedule = put_schedule(api, plan_id, 5)
    consent = put_consent(api, {"accepted": True, "deviceToken": TOKEN})
    today = api.get("/api/prep/today", "sub-a").json()

    assert schedule.json()["askNotificationConsent"] is True
    assert consent.json()["remindersScheduled"] is True
    assert (today["status"], today["nextPlanDate"], today["lastPlanId"]) == ("NO_PLAN", "2026-12-15", plan_id)
    assert today["appNotices"] == []
    assert reservations(seed, plan_id) == [(DAY_BEFORE, date(2026, 12, 14), "RESERVED")]


# ================================================================ P16 탈퇴


def personal_counts(seed) -> dict[str, int]:
    """개인 기록 표마다 줄 수."""
    tables = [
        "members",
        "plans",
        "containers",
        "container_status_histories",
        "plan_results",
        "next_schedules",
        "reflections",
        "personal_standards",
        "reminder_reservations",
        "notification_records",
        "idempotency_records",
    ]
    return {table: seed.scalar(f"select count(*) from prep.{table}") for table in tables}  # noqa: S608 - 고정 표 이름


def fill_member(seed, api, sub: str) -> tuple[int, int]:
    """탈퇴할 회원의 기록을 표마다 채움."""
    member_id = seed.member(sub)
    plan_id = seed.ended_plan(
        member_id,
        ["EATEN", "NOT_EATEN"],
        ENDED_ON,
        first_days=7,
        portion="JUST_RIGHT",
        answers=["SCHEDULE"],
        standard=2,
    )
    accept(seed, member_id)
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst(10, 12))
    reservation = seed.reminder(member_id, plan_id, DAY_BEFORE, date(2026, 12, 11), status="SENT")
    seed.session.execute(
        seed_text(
            "insert into prep.notification_records (member_id, notice_date, kind, reservation_id, status,"
            " created_at, finished_at) values (:m, '2026-12-11', :k, :r, 'SENT', now(), now())"
        ),
        {"m": member_id, "k": DAY_BEFORE, "r": reservation},
    )
    seed.session.execute(
        seed_text(
            "insert into prep.idempotency_records (owner_sub, idempotency_key, operation, status_code, created_at)"
            " values (:s, 'key-0001', 'startPlan', 201, now())"
        ),
        {"s": sub},
    )
    seed.session.commit()
    assert api.get(f"/api/prep/plans/{plan_id}/result", sub).status_code == 200
    return member_id, plan_id


def test_P16_탈퇴하면_개인_기록을_모두_지우고_204_Cognito_지움_뒷정리_대기_없음(api, seed, cognito):
    fill_member(seed, api, "sub-a")
    fill_member(seed, api, "sub-b")
    before = personal_counts(seed)

    response = api.delete("/api/prep/members/me", "sub-a")

    assert (response.status_code, response.content) == (204, b"")
    after = personal_counts(seed)
    assert all(after[table] * 2 == before[table] for table in before), (before, after)
    assert seed.scalar("select count(*) from prep.members where sub = 'sub-a'") == 0
    assert seed.scalar("select count(*) from prep.idempotency_records where owner_sub = 'sub-a'") == 0
    # D-43: Cognito 지움이 성공해도 뒷정리 대기 줄을 탈퇴 표시로 남김 (아침 작업이 1시간 뒤 지움)
    assert seed.rows("select sub from prep.pending_cleanups")[0].sub == "sub-a"
    assert cognito.calls == ["sub-a"]


def test_P16_탈퇴_뒤_같은_토큰은_401_MEMBER_NOT_FOUND(api, seed):
    ended(seed)

    api.delete("/api/prep/members/me", "sub-a")

    assert api.get("/api/prep/today", "sub-a").json()["code"] == "MEMBER_NOT_FOUND"


def test_P16_회원이_없어도_204_Cognito_지우기는_함(api, cognito, clean_db):
    response = api.delete("/api/prep/members/me", "sub-login-only")

    assert response.status_code == 204
    assert cognito.calls == ["sub-login-only"]


@pytest.mark.parametrize("result", [CognitoDeleteResult.NOT_FOUND, CognitoDeleteResult.DELETED])
def test_P16_Cognito_지움이나_이미_없음이어도_탈퇴_표시_1줄_남김_D43(api, seed, cognito, clock, result):
    ended(seed)
    cognito.results = [result]

    api.delete("/api/prep/members/me", "sub-a")

    rows = seed.rows("select sub, created_at, attempt_count from prep.pending_cleanups")
    assert [(row.sub, row.created_at, row.attempt_count) for row in rows] == [("sub-a", clock.now(), 0)]


def test_P16_Cognito_실패면_기록은_지우고_뒷정리_대기_1줄_204(api, seed, cognito, clock, caplog):
    ended(seed)
    cognito.results = [CognitoDeleteResult.FAILED]

    with caplog.at_level(logging.WARNING):
        response = api.delete("/api/prep/members/me", "sub-a")

    assert response.status_code == 204
    assert seed.scalar("select count(*) from prep.members") == 0
    pending = seed.rows("select cleanup_id, sub, attempt_count, last_tried_at from prep.pending_cleanups")
    assert [(row.sub, row.attempt_count, row.last_tried_at) for row in pending] == [("sub-a", 1, clock.now())]
    events = [getattr(r, "fields", {}) for r in caplog.records]
    assert {"event": "withdrawal_cleanup_pending", "cleanupId": pending[0].cleanup_id} in events
    assert "sub-a" not in caplog.text


def test_P16_다시_탈퇴해도_204_뒷정리_대기는_1줄(api, seed, cognito):
    ended(seed)
    cognito.results = [CognitoDeleteResult.FAILED]

    first = api.delete("/api/prep/members/me", "sub-a")
    second = api.delete("/api/prep/members/me", "sub-a")

    assert (first.status_code, second.status_code) == (204, 204)
    assert seed.rows("select sub, attempt_count from prep.pending_cleanups") == [("sub-a", 2)]


def test_P16_저장소_지우기_실패면_500_회원_남음_Cognito_부르지_않음(api, seed, cognito, monkeypatch):
    ended(seed)

    def broken(self, member_id):
        raise OperationalError("DELETE", {}, Exception("statement timeout"))

    monkeypatch.setattr(SqlAlchemyMemberRepository, "erase_member", broken)

    response = api.delete("/api/prep/members/me", "sub-a")

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert seed.scalar("select count(*) from prep.members") == 1
    assert seed.scalar("select count(*) from prep.pending_cleanups") == 0
    assert cognito.calls == []


def test_P16_머리글_없음은_401(client, clean_db):
    response = client.delete("/api/prep/members/me")

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHORIZED")


# ================================================================ 아침 작업 SEND_NOTIFICATIONS


def due_reminder(seed, sub: str = "sub-a", kind: str = DAY_BEFORE, send_date: date = date(2026, 12, 16)):
    """알림 받음 회원 + 끝난 판 + 예약 (회원 번호, 판 번호, 예약 번호)."""
    member_id, plan_id = ended(seed, sub=sub, first_days=7)
    accept(seed, member_id)
    return member_id, plan_id, seed.reminder(member_id, plan_id, kind, send_date)


def records(seed) -> list[tuple]:
    """알림 기록 (회원 번호, 날짜, 종류, 상태) 번호 차례."""
    rows = seed.rows("select member_id, notice_date, kind, status from prep.notification_records order by record_id")
    return [tuple(row) for row in rows]


def reservation_status(seed, reservation_id: int) -> str:
    """예약 상태."""
    return seed.scalar("select status from prep.reminder_reservations where reservation_id = :r", r=reservation_id)


def test_알림_예정일_하루_전_알림을_보내고_기록_보냄_예약_SENT(morning, seed, clock, fcm):
    member_id, _, reservation = due_reminder(seed)
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.exit_code == 0
    assert run.steps["SEND_NOTIFICATIONS"]["sent"] == 1
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, "SENT")]
    assert reservation_status(seed, reservation) == "SENT"
    [sent] = fcm.sent
    assert (sent.message.text, sent.message.open_screen, sent.device_token) == (
        "내일 새 판을 시작해 볼까요?",
        "TODAY",
        TOKEN,
    )


def test_알림_3일_쉼_문구(morning, seed, clock, fcm):
    due_reminder(seed, kind=REST, send_date=date(2026, 12, 13))
    clock.set(kst(13, 8))

    morning.run()

    assert [item.message.text for item in fcm.sent] == ["쉬어도 기록은 그대로예요. 1통만 기록해 볼까요?"]


def test_알림_두_번_돌아도_기록_1개_보내기_1번(morning, seed, clock, fcm):
    due_reminder(seed)
    clock.set(kst(16, 8))

    first = morning.run()
    second = morning.run()

    assert (first.steps["SEND_NOTIFICATIONS"]["sent"], second.steps["SEND_NOTIFICATIONS"]["sent"]) == (1, 0)
    assert len(records(seed)) == 1
    assert len(fcm.sent) == 1


def test_알림_하루_1회_같은_날_겹치면_예정일_하루_전이_먼저(morning, seed, clock, fcm):
    member_id, plan_id, day_before = due_reminder(seed)
    rest = seed.reminder(member_id, plan_id, REST, date(2026, 12, 16))
    clock.set(kst(16, 8))

    run = morning.run()

    counts = run.steps["SEND_NOTIFICATIONS"]
    assert (counts["sent"], counts["alreadyNotified"]) == (1, 1)
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, "SENT")]
    assert (reservation_status(seed, day_before), reservation_status(seed, rest)) == ("SENT", "SENT")


def test_알림_동의_없음은_보내지_않고_예약_취소(morning, seed, clock, fcm):
    member_id, plan_id = ended(seed, first_days=7)
    reservation = seed.reminder(member_id, plan_id, DAY_BEFORE, date(2026, 12, 16))
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["SEND_NOTIFICATIONS"]["excluded"] == 1
    assert reservation_status(seed, reservation) == "CANCELLED"
    assert (records(seed), fcm.sent) == ([], [])


def test_알림_다음_판을_시작했으면_보내지_않고_예약_취소(morning, seed, clock, fcm):
    member_id, _, reservation = due_reminder(seed)
    seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 16), date(2026, 12, 17)], ["UNDECIDED", "UNDECIDED"])
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["SEND_NOTIFICATIONS"]["nextPlanStarted"] == 1
    assert reservation_status(seed, reservation) == "CANCELLED"
    assert fcm.sent == []


def test_알림_지난_날_예약은_보내지_않고_차례만_씀(morning, seed, clock, fcm):
    _, _, reservation = due_reminder(seed, send_date=date(2026, 12, 14))
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["SEND_NOTIFICATIONS"]["missed"] == 1
    assert reservation_status(seed, reservation) == "SENT"
    assert (records(seed), fcm.sent) == ([], [])


def test_알림_내일_예약은_아직_보내지_않음(morning, seed, clock, fcm):
    _, _, reservation = due_reminder(seed, send_date=date(2026, 12, 17))
    clock.set(kst(16, 8))

    morning.run()

    assert reservation_status(seed, reservation) == "RESERVED"
    assert fcm.sent == []


@pytest.mark.parametrize(
    ("outcome", "status", "count"),
    [
        (FcmOutcome.GAVE_UP, "FAILED", "gaveUp"),
        (FcmOutcome.UNDELIVERABLE, "UNDELIVERABLE", "undeliverable"),
        (FcmOutcome.NO_RESPONSE, "NO_RESPONSE", "noResponse"),
    ],
)
def test_알림_닿지_않으면_기록_상태_남기고_P01_앱_안내(morning, seed, clock, fcm, api, outcome, status, count):
    member_id, _, reservation = due_reminder(seed)
    fcm.outcome = outcome
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.exit_code == 0
    assert run.steps["SEND_NOTIFICATIONS"][count] == 1
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, status)]
    assert reservation_status(seed, reservation) == "SENT"
    today = api.get("/api/prep/today", "sub-a").json()
    assert today["status"] == "NO_PLAN"
    assert today["nextPlanDate"] == "2026-12-17"
    assert today["appNotices"] == [{"kind": DAY_BEFORE, "noticeDate": "2026-12-16"}]


def test_알림_P01_앱_안내는_오늘_날짜만(morning, seed, clock, fcm, api):
    due_reminder(seed)
    fcm.outcome = FcmOutcome.GAVE_UP
    clock.set(kst(16, 8))
    morning.run()

    clock.set(kst(17, 9))

    assert api.get("/api/prep/today", "sub-a").json()["appNotices"] == []


def test_알림_멈춘_보내는_중_기록은_다시_보내지_않고_앱_안내로(morning, seed, clock, fcm, api):
    member_id, _, reservation = due_reminder(seed)
    seed.session.execute(
        seed_text(
            "insert into prep.notification_records (member_id, notice_date, kind, reservation_id, status, created_at)"
            " values (:m, '2026-12-16', :k, :r, 'SENDING', :c)"
        ),
        {"m": member_id, "k": DAY_BEFORE, "r": reservation, "c": kst(16, 7, 59)},
    )
    seed.session.commit()
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["SEND_NOTIFICATIONS"]["staleRecovered"] == 1
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, "APP_NOTICE")]
    assert reservation_status(seed, reservation) == "SENT"
    assert fcm.sent == []
    assert api.get("/api/prep/today", "sub-a").json()["appNotices"] == [
        {"kind": DAY_BEFORE, "noticeDate": "2026-12-16"}
    ]


def test_알림_예상_밖_오류는_그_단계만_실패_다음_단계는_계속_다음_실행에_앱_안내로(
    morning, seed, clock, fcm, reset_jobs, caplog
):
    member_id, _, _ = due_reminder(seed)
    fcm.error = RuntimeError("socket closed")
    clock.set(kst(16, 8))

    with caplog.at_level(logging.WARNING):
        run = morning.run()

    assert run.exit_code == 1
    assert run.failed_steps == ("SEND_NOTIFICATIONS",)
    assert list(run.steps) == [
        "END_DUE_PLANS",
        "END_CHALLENGE_PERIOD",
        "SEND_NOTIFICATIONS",
        "RETRY_WITHDRAWAL_CLEANUP",
        "PURGE_IDEMPOTENCY",
    ]
    assert run.steps["RETRY_WITHDRAWAL_CLEANUP"] == {"deleted": 0, "kept": 0, "failed": 0}
    job = seed.rows(
        "select last_success_date, last_failed_steps, locked_at from prep.job_records where job_name = 'MORNING'"
    )
    assert tuple(job[0]) == (None, ["SEND_NOTIFICATIONS"], None)
    assert any(
        r.levelno == logging.WARNING and getattr(r, "fields", {}).get("event") == "morning_job_partially_failed"
        for r in caplog.records
    )
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, "SENDING")]

    fcm.error = None
    clock.set(kst(17, 8))
    retry = morning.run()

    assert retry.exit_code == 0
    assert records(seed) == [(member_id, date(2026, 12, 16), DAY_BEFORE, "APP_NOTICE")]
    assert len(fcm.sent) == 1


# ================================================================ 아침 작업 RETRY_WITHDRAWAL_CLEANUP


def pending(seed, sub: str, created_at: datetime, attempts: int = 1) -> int:
    """탈퇴 뒷정리 대기 줄."""
    cleanup_id = seed.session.execute(
        seed_text(
            "insert into prep.pending_cleanups (sub, created_at, attempt_count, last_tried_at)"
            " values (:s, :c, :a, :c) returning cleanup_id"
        ),
        {"s": sub, "c": created_at, "a": attempts},
    ).scalar_one()
    seed.session.commit()
    return cleanup_id


def test_탈퇴_뒷정리_지움_이미_없음은_줄_지우고_실패는_시도_횟수만(morning, seed, clock, cognito):
    pending(seed, "sub-gone-1", kst(15, 9))
    pending(seed, "sub-gone-2", kst(15, 9))
    kept = pending(seed, "sub-kept", kst(15, 9))
    cognito.results = [CognitoDeleteResult.DELETED, CognitoDeleteResult.NOT_FOUND, CognitoDeleteResult.FAILED]
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["RETRY_WITHDRAWAL_CLEANUP"] == {"deleted": 2, "kept": 1, "failed": 0}
    assert cognito.calls == ["sub-gone-1", "sub-gone-2", "sub-kept"]
    row = seed.rows("select cleanup_id, attempt_count, last_tried_at from prep.pending_cleanups")
    assert [tuple(item) for item in row] == [(kept, 2, clock.now())]


def test_탈퇴_뒷정리_7일_넘게_남으면_경고_로그_sub는_남기지_않음(morning, seed, clock, cognito, caplog):
    stale = pending(seed, "sub-stale", kst(8, 9), attempts=7)
    pending(seed, "sub-fresh", kst(15, 9))
    cognito.results = [CognitoDeleteResult.FAILED]
    clock.set(kst(16, 8))

    with caplog.at_level(logging.WARNING):
        run = morning.run()

    assert run.steps["RETRY_WITHDRAWAL_CLEANUP"]["kept"] == 2
    stale_logs = [fields for fields in log_fields(caplog) if fields.get("event") == "withdrawal_cleanup_stale"]
    assert stale_logs == [{"event": "withdrawal_cleanup_stale", "cleanupId": stale, "attemptCount": 8}]
    assert "sub-stale" not in caplog.text


# ================================================================ 아침 작업 PURGE_IDEMPOTENCY


def idem(seed, sub: str, created_at: datetime) -> None:
    """멱등 키 기록."""
    seed.session.execute(
        seed_text(
            "insert into prep.idempotency_records (owner_sub, idempotency_key, operation, status_code, created_at)"
            " values (:s, 'key-0001', 'startPlan', 201, :c)"
        ),
        {"s": sub, "c": created_at},
    )
    seed.session.commit()


def test_멱등_키_보관_30일_지난_줄만_지움_두_번_돌아도_같음(morning, seed, clock):
    clock.set(kst(17, 8))
    idem(seed, "sub-old", datetime(2026, 11, 1, 1, 0, tzinfo=clock.now().tzinfo))
    idem(seed, "sub-edge", clock.now() - timedelta(days=30, seconds=1))
    idem(seed, "sub-recent", clock.now() - timedelta(days=29))

    first = morning.run()
    second = morning.run()

    assert (first.steps["PURGE_IDEMPOTENCY"], second.steps["PURGE_IDEMPOTENCY"]) == ({"deleted": 2}, {"deleted": 0})
    assert [row.owner_sub for row in seed.rows("select owner_sub from prep.idempotency_records")] == ["sub-recent"]


def test_아침_작업_단계_차례_고정_밀린_날도_한_번에(morning, seed, clock, reset_jobs):
    with reset_jobs.begin() as connection:
        connection.exec_driver_sql(
            "update prep.job_records set last_success_date = '2026-12-15' where job_name = 'MORNING'"
        )
    clock.set(kst(17, 8))
    idem(seed, "sub-old", kst(1, 10) - timedelta(days=30))

    run = morning.run()

    assert run.exit_code == 0
    assert list(run.steps) == [
        "END_DUE_PLANS",
        "END_CHALLENGE_PERIOD",
        "SEND_NOTIFICATIONS",
        "RETRY_WITHDRAWAL_CLEANUP",
        "PURGE_IDEMPOTENCY",
    ]
    assert seed.scalar("select count(*) from prep.idempotency_records where owner_sub = 'sub-old'") == 0
    job = seed.rows("select last_success_date, locked_at from prep.job_records where job_name = 'MORNING'")[0]
    assert tuple(job) == (date(2026, 12, 17), None)


# ================================================================ 설정 값 읽기 4갈래 (메모리 5분)


class FakeMonotonic:
    """시험용 흐른 시간."""

    def __init__(self) -> None:
        self.value = 1000.0

    def __call__(self) -> float:
        return self.value


class AlwaysUnavailable:
    """늘 503 일시 불가를 내는 FCM 보내기 (시도 횟수를 셈)."""

    def __init__(self) -> None:
        self.attempts = 0

    def __call__(self, message) -> str:
        self.attempts += 1
        raise exceptions.UnavailableError("unavailable", http_response=object())


@pytest.fixture
def config_case(tmp_path: Path, rule_config_file: Path, db_settings, session_factory, clock, reset_jobs, cognito):
    """파일 공급처 + 가짜 흐른 시간 + 다시 보내기 횟수로 설정 값을 보는 아침 작업."""
    path = tmp_path / "rule-config.case.json"
    path.write_text(rule_config_file.read_text(encoding="utf-8"), encoding="utf-8")
    monotonic = FakeMonotonic()
    reader = RuleConfigReader(LocalFileConfigProvider(path, 300, monotonic))
    send = AlwaysUnavailable()
    fcm = FirebaseFcmGateway(send, lambda: fcm_retry_rules(reader), sleep=lambda seconds: None)
    runner = build_morning_runner(db_settings, session_factory, clock, rule_reader=reader, cognito=cognito, fcm=fcm)
    return path, monotonic, send, runner


def set_max_retries(path: Path, value: int) -> None:
    """파일의 다시 보내기 최대 횟수를 바꿈."""
    content = json.loads(path.read_text(encoding="utf-8"))
    content["rule-config"]["notificationMaxRetries"] = value
    path.write_text(json.dumps(content), encoding="utf-8")


def run_with_new_reminder(seed, clock, runner, sub: str):
    """새 회원 예약 하나를 두고 아침 작업을 돌림."""
    due_reminder(seed, sub=sub)
    clock.set(kst(16, 8))
    return runner.run()


def config_logs(caplog) -> list[dict]:
    """설정 값 다시 읽기 실패 로그."""
    return [fields for fields in log_fields(caplog) if fields.get("event") == "config_reload_failed"]


def test_설정_메모리_5분_안이면_메모리_값을_씀(config_case, seed, clock):
    path, monotonic, send, runner = config_case
    run_with_new_reminder(seed, clock, runner, "sub-a")
    set_max_retries(path, 1)
    monotonic.value += 299
    send.attempts = 0

    run = run_with_new_reminder(seed, clock, runner, "sub-b")

    assert run.exit_code == 0
    assert send.attempts == 4  # 메모리 값 3번 다시 + 첫 시도


def test_설정_메모리_만료면_다시_읽고_새_값을_씀_실패_로그_없음(config_case, seed, clock, caplog):
    path, monotonic, send, runner = config_case
    run_with_new_reminder(seed, clock, runner, "sub-a")
    set_max_retries(path, 1)
    monotonic.value += 301
    send.attempts = 0

    with caplog.at_level(logging.WARNING):
        run = run_with_new_reminder(seed, clock, runner, "sub-b")

    assert run.exit_code == 0
    assert send.attempts == 2  # 새 값 1번 다시 + 첫 시도
    assert config_logs(caplog) == []


def test_설정_읽기_실패면_마지막_값으로_계속_종료_0(config_case, seed, clock, caplog):
    path, monotonic, send, runner = config_case
    run_with_new_reminder(seed, clock, runner, "sub-a")
    path.write_text("{ broken", encoding="utf-8")
    monotonic.value += 301
    send.attempts = 0

    with caplog.at_level(logging.WARNING):
        run = run_with_new_reminder(seed, clock, runner, "sub-b")

    assert run.exit_code == 0
    assert run.steps["END_DUE_PLANS"]["failed"] == 0
    assert send.attempts == 4
    assert config_logs(caplog) == [
        {
            "event": "config_reload_failed",
            "source": "local-file:rule-config.case.json",
            "reason": "ConfigUnavailableError",
        }
    ]


def test_설정_모양이_틀리면_마지막_값으로_계속(config_case, seed, clock, caplog):
    path, monotonic, send, runner = config_case
    run_with_new_reminder(seed, clock, runner, "sub-a")
    set_max_retries(path, -1)
    monotonic.value += 301
    send.attempts = 0

    with caplog.at_level(logging.WARNING):
        run = run_with_new_reminder(seed, clock, runner, "sub-b")

    assert run.exit_code == 0
    assert send.attempts == 4
    assert [log["reason"] for log in config_logs(caplog)] == ["shape"]


# ================================================================ 집계 VIEW company_metrics_monthly (D-27)


def test_집계_VIEW는_개인_번호_칸이_없음(seed):
    columns = [
        row.column_name
        for row in seed.rows(
            "select column_name from information_schema.columns"
            " where table_schema = 'prep' and table_name = 'company_metrics_monthly' order by ordinal_position"
        )
    ]

    assert columns == [
        "ended_month",
        "release_no",
        "ended_plan_count",
        "recorded_plan_count",
        "made_sum",
        "eaten_sum",
        "blank_sum",
        "completion_rate",
        "kept_suggestion_plan_count",
        "kept_suggestion_completion_rate",
        "continued_plan_count",
    ]
    assert not {"member_id", "sub", "plan_id", "device_token"} & set(columns)


def test_집계_VIEW_합과_완료율은_합_나누기_합(api, seed):
    a = seed.member("sub-a")
    b = seed.member("sub-b")
    first = seed.ended_plan(a, ["EATEN", "EATEN", "NOT_EATEN"], ENDED_ON)
    second = seed.ended_plan(b, ["EATEN", "UNDECIDED"], date(2026, 12, 11))
    third = seed.ended_plan(b, ["EATEN"], date(2026, 11, 20))
    seed.session.execute(seed_text("update prep.plans set kept_suggestion = false where plan_id = :p"), {"p": second})
    seed.session.execute(
        seed_text("update prep.plans set previous_plan_id = :p, continuation = 'CONTINUED' where plan_id = :n"),
        {"p": third, "n": second},
    )
    seed.session.commit()
    for sub, plan_id in (("sub-a", first), ("sub-b", second), ("sub-b", third)):
        assert api.get(f"/api/prep/plans/{plan_id}/result", sub).status_code == 200

    rows = {
        row.ended_month: row
        for row in seed.rows("select * from prep.company_metrics_monthly where release_no = 'v1.0'")
    }

    december = rows[date(2026, 12, 1)]
    assert (december.ended_plan_count, december.recorded_plan_count) == (2, 2)
    assert (december.made_sum, december.eaten_sum, december.blank_sum) == (5, 3, 1)
    assert float(december.completion_rate) == pytest.approx(3 / 5)
    assert december.kept_suggestion_plan_count == 1
    assert float(december.kept_suggestion_completion_rate) == pytest.approx(2 / 3)
    assert december.continued_plan_count == 0
    november = rows[date(2026, 11, 1)]
    assert (november.ended_plan_count, november.made_sum, november.eaten_sum) == (1, 1, 1)
    assert november.continued_plan_count == 1


# ================================================================ D-43 탈퇴 표시 (뒷정리 대기 줄 겸함)

START_BODY = {
    "mealDates": ["2026-12-12", "2026-12-13", "2026-12-14"],
    "confirmedContainerCount": 3,
    "suggestedContainerCount": 3,
    "guideRuleNo": 1,
    "consent": {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"},
}


def test_D43_탈퇴_뒤_남은_토큰으로_P06이면_401_MEMBER_NOT_FOUND_회원_안_만듦(api, seed, cognito):
    ended(seed)
    assert api.delete("/api/prep/members/me", "sub-a").status_code == 204

    response = api.post("/api/prep/plans", "sub-a", "key-d43-0001", START_BODY)

    assert (response.status_code, response.json()["code"]) == (401, "MEMBER_NOT_FOUND")
    assert seed.scalar("select count(*) from prep.members") == 0
    assert seed.scalar("select count(*) from prep.plans") == 0


def test_D43_탈퇴_표시가_있는_sub로_P06이어도_401(api, seed):
    pending(seed, "sub-gone", kst(12, 8), attempts=0)

    response = api.post("/api/prep/plans", "sub-gone", "key-d43-0002", START_BODY)

    assert (response.status_code, response.json()["code"]) == (401, "MEMBER_NOT_FOUND")


def test_D43_회원이_아닌_새_sub로_P06이면_가입_없이_401(api, seed):
    pending(seed, "sub-other", kst(12, 8), attempts=0)

    response = api.post("/api/prep/plans", "sub-new", "key-d43-0003", START_BODY)

    assert (response.status_code, response.json()["code"]) == (401, "MEMBER_NOT_FOUND")
    assert seed.scalar("select count(*) from prep.members where sub = 'sub-new'") == 0


def test_D43_아침_작업은_Cognito_지움이어도_1시간_안_된_줄은_남김(morning, seed, clock, cognito):
    old = pending(seed, "sub-old", kst(16, 7), attempts=0)
    young = pending(seed, "sub-young", kst(16, 7, 1), attempts=0)
    cognito.results = [CognitoDeleteResult.DELETED, CognitoDeleteResult.NOT_FOUND]
    clock.set(kst(16, 8))

    run = morning.run()

    assert run.steps["RETRY_WITHDRAWAL_CLEANUP"] == {"deleted": 1, "kept": 1, "failed": 0}
    assert cognito.calls == ["sub-old", "sub-young"]
    rows = seed.rows("select cleanup_id from prep.pending_cleanups")
    assert [row.cleanup_id for row in rows] == [young]
    assert old not in [row.cleanup_id for row in rows]


def test_D43_1시간은_설정_값에서_읽음(config_case, seed, clock, cognito):
    path, _, _, runner = config_case
    values = json.loads(path.read_text(encoding="utf-8"))
    values["rule-config"]["withdrawalMarkerHoldMinutes"] = 30
    path.write_text(json.dumps(values), encoding="utf-8")
    pending(seed, "sub-40min", kst(16, 7, 20), attempts=0)
    cognito.results = [CognitoDeleteResult.DELETED]
    clock.set(kst(16, 8))

    run = runner.run()

    assert run.steps["RETRY_WITHDRAWAL_CLEANUP"]["deleted"] == 1
    assert seed.scalar("select count(*) from prep.pending_cleanups") == 0


# ================================================================ D-45 P22 지난 예정일, P20 minDays


def test_D45_P22_예정일이_오늘보다_이르면_400_OUT_OF_RANGE_minDays(api, seed):
    # 마친 날 12-10, 오늘 12-12 → 1일이면 예정일 12-11 (지난 날)
    _, plan_id = ended(seed)

    response = put_schedule(api, plan_id, 1)

    assert response.status_code == 400
    body = response.json()
    assert (body["code"], body["context"]) == ("OUT_OF_RANGE", {"minDays": 2})
    assert body["message"] == "2일부터 정할 수 있어요"
    assert [detail["field"] for detail in body["details"]] == ["days"]
    assert seed.scalar("select first_days from prep.next_schedules where plan_id = :p", p=plan_id) is None


def test_D45_P22_예정일이_오늘이면_받음(api, seed):
    _, plan_id = ended(seed)

    response = put_schedule(api, plan_id, 2)

    assert (response.status_code, response.json()["scheduledDate"]) == (200, "2026-12-12")


def test_D45_P22_같은_값은_지난_날이어도_바뀜_없음_200(api, seed):
    # 처음 1일로 정해 둔 판 (예정일 12-11, 이미 지남) → 같은 1일이 다시 옴
    _, plan_id = ended(seed, first_days=1)

    response = put_schedule(api, plan_id, 1)

    assert response.status_code == 200
    assert (response.json()["scheduledDate"], response.json()["currentDays"]) == ("2026-12-11", 1)


def test_D45_P22_검사_차례는_범위가_먼저(api, seed):
    _, plan_id = ended(seed)

    response = put_schedule(api, plan_id, 0)

    assert response.json()["message"] == "60일까지 정할 수 있어요"
    assert response.json()["context"] is None


@pytest.mark.parametrize(("ended_on", "min_days"), [(date(2026, 12, 11), 1), (date(2026, 12, 8), 4)])
def test_D45_P20_nextSchedule_minDays는_오늘_빼기_마친_날_최소_1(api, seed, ended_on, min_days):
    _, plan_id = ended(seed, ended_on=ended_on)

    response = api.get(f"/api/prep/plans/{plan_id}/result", "sub-a")

    assert response.status_code == 200
    assert response.json()["nextSchedule"]["minDays"] == min_days
