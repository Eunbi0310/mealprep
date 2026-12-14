"""P06 판 시작 (+ 첫 가입) 시험 (실제 시험 DB, 계약: prep-service-판시작.spec.ts).

계약 it() 19개 중 v1.1 3개(1통 지름길 1, 챌린지 묶기 2)는 만들지 않음 (D-03·D-04).
지름길 true는 400으로 막는지만 봄.
"""

import json
import threading
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy.exc import OperationalError

from mealprep.prep.plan.gateway.plan_repository import SqlAlchemyPlanRepository

pytestmark = pytest.mark.integration
PLANS = "/api/prep/plans"
CONSENT = {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"}
ERROR_KEYS = {"code", "message", "details", "context"}


def body(**overrides: object) -> dict[str, object]:
    """판 시작 본문 (2026-12-13 ~ 12-15, 5통 안내 그대로)."""
    values: dict[str, object] = {
        "mealDates": ["2026-12-13", "2026-12-14", "2026-12-15"],
        "confirmedContainerCount": 5,
        "suggestedContainerCount": 5,
        "guideRuleNo": 1,
    }
    values.update(overrides)
    return values


# ---------------------------------------------------------------- 1. 요청 받기·형식


@pytest.mark.parametrize(
    "payload",
    [
        body(confirmedContainerCount=2.5),
        body(confirmedContainerCount="5"),
        body(mealDates=["2026-12-13", "날짜아님"]),
        body(mealDates=[20261213]),
        body(mealDates=["2026-12-13", "2026-12-13"]),
        body(unknownField=1),
        body(oneContainerShortcut=True),
        body(consent={"over14Confirmed": True}),
        {"mealDates": ["2026-12-13"]},
    ],
    ids=[
        "2.5통",
        "글자 통 수",
        "날짜 아님",
        "숫자 날짜",
        "겹친 날",
        "모르는 칸",
        "1통 지름길 v1.1",
        "동의 칸 빠짐",
        "필수 빠짐",
    ],
)
def test_형식이_틀리면_400_VALIDATION_ERROR(api, seed, payload):
    seed.member("sub-a")

    response = api.post(PLANS, "sub-a", "key-format-0001", payload)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert set(response.json()) == ERROR_KEYS
    assert seed.scalar("select count(*) from prep.plans") == 0


@pytest.mark.parametrize("key", [None, "short", "has space-0001", "x" * 65])
def test_멱등_키가_없거나_형식이_틀리면_400(api, seed, key):
    seed.member("sub-a")

    response = api.post(PLANS, "sub-a", key, body())

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert response.json()["details"][0]["field"] == "Idempotency-Key"


def test_사용자_머리글이_없으면_401_UNAUTHORIZED(client):
    response = client.post(PLANS, json=body(), headers={"Idempotency-Key": "key-noauth-01"})

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


# ---------------------------------------------------------------- 2. 규칙 값 읽기


def test_설정_파일을_다시_읽지_못해도_마지막_값으로_201(api, seed, db_settings):
    seed.member("sub-a")
    assert api.get("/api/prep/plan-guide", "sub-a").status_code == 200  # 처음 읽어 둠
    Path(db_settings.rule_config_file).write_text("{깨진 JSON", encoding="utf-8")
    api.client.app.state.config_provider.refresh()  # 5분 지남 (T7): 다시 읽기 실패 → 마지막 값

    response = api.post(PLANS, "sub-a", "key-reload-fail", body())

    assert response.status_code == 201


def test_새_설정_값_출시_번호_규칙_버전을_판에_남김(api, seed, db_settings):
    seed.member("sub-a")
    assert api.get("/api/prep/plan-guide", "sub-a").json()["ruleVersion"] == "2026.12-1"  # 처음 읽어 둠
    path = Path(db_settings.rule_config_file)
    values = json.loads(path.read_text(encoding="utf-8"))
    values["rule-config"]["ruleVersion"] = "2027.01-1"
    values["rule-config"]["releaseNo"] = "v1.0.1"
    path.write_text(json.dumps(values), encoding="utf-8")
    api.client.app.state.config_provider.refresh()  # 5분 지남 (T7): 다시 읽기 성공

    response = api.post(PLANS, "sub-a", "key-new-config", body())

    assert response.status_code == 201
    row = seed.rows("select release_no, rule_version from prep.plans where plan_id = :p", p=response.json()["planId"])
    assert tuple(row[0]) == ("v1.0.1", "2027.01-1")


# ---------------------------------------------------------------- 3. 범위 (설정 값)


@pytest.mark.parametrize(
    ("payload", "field"),
    [
        (body(confirmedContainerCount=0), "confirmedContainerCount"),
        (body(confirmedContainerCount=29), "confirmedContainerCount"),
        (body(suggestedContainerCount=29), "suggestedContainerCount"),
        (body(mealDates=[]), "mealDates"),
        (body(mealDates=[f"2026-12-{day:02d}" for day in range(13, 28)]), "mealDates"),
        (body(guideRuleNo=0), "guideRuleNo"),
        (body(guideRuleNo=6), "guideRuleNo"),
    ],
    ids=["통 0", "통 29", "안내 29", "먹을 날 0일", "먹을 날 15일", "규칙 0", "규칙 6"],
)
def test_범위_밖이면_400_OUT_OF_RANGE(api, seed, payload, field):
    seed.member("sub-a")

    response = api.post(PLANS, "sub-a", "key-range-0001", payload)

    assert response.status_code == 400
    assert response.json()["code"] == "OUT_OF_RANGE"
    assert response.json()["details"][0]["field"] == field
    assert seed.scalar("select count(*) from prep.idempotency_records") == 0


def test_29통이면_1통부터_28통까지_안내_문구(api, seed):
    seed.member("sub-a")

    response = api.post(PLANS, "sub-a", "key-range-0002", body(confirmedContainerCount=29))

    assert response.json()["message"] == "통 수는 1통부터 28통까지 정할 수 있어요"
    assert response.json()["details"] == [{"field": "confirmedContainerCount", "reason": "1 ~ 28 사이여야 함"}]


@pytest.mark.parametrize(
    ("dates", "count"),
    [(["2026-12-13"], 1), ([f"2026-12-{day:02d}" for day in range(13, 27)], 28)],
    ids=["1일 1통", "14일 28통"],
)
def test_경계값_1일_1통과_14일_28통은_받음(api, seed, dates, count):
    seed.member("sub-a")

    response = api.post(
        PLANS,
        "sub-a",
        "key-edge-0001",
        body(mealDates=dates, confirmedContainerCount=count, suggestedContainerCount=count),
    )

    assert response.status_code == 201


# ---------------------------------------------------------------- 4. 멱등 키


def test_같은_멱등_키로_다시_보내면_새로_만들지_않고_200_이미_반영됨(api, seed):
    seed.member("sub-a")
    first = api.post(PLANS, "sub-a", "key-replay-001", body())

    again = api.post(PLANS, "sub-a", "key-replay-001", body())

    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["planId"] == first.json()["planId"]
    assert (first.json()["alreadyApplied"], again.json()["alreadyApplied"]) == (False, True)
    assert seed.scalar("select count(*) from prep.plans") == 1


def test_처음_넣으면_멱등_키와_응답_요약_201을_남김(api, seed):
    seed.member("sub-a")

    response = api.post(PLANS, "sub-a", "key-summary-01", body())

    row = seed.rows(
        "select operation, status_code, response_summary from prep.idempotency_records "
        "where owner_sub = 'sub-a' and idempotency_key = 'key-summary-01'"
    )[0]
    assert (row.operation, row.status_code) == ("startPlan", 201)
    assert row.response_summary["plan_id"] == response.json()["planId"]
    assert row.response_summary["member_created"] is False
    assert row.response_summary["container_id"] is None


def test_같은_키가_동시에_들어가면_하나만_만들고_뒤는_200(api, seed):
    seed.member("sub-a")
    results: list[int] = []

    def send() -> None:
        results.append(api.post(PLANS, "sub-a", "key-concurrent", body()).status_code)

    threads = [threading.Thread(target=send) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [200, 201]
    assert seed.scalar("select count(*) from prep.plans") == 1


def test_다른_경로에_쓴_멱등_키를_다시_쓰면_400(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(member_id, "BEFORE_RECORD", [date(2026, 12, 13)])
    assert (
        api.post(f"/api/prep/plans/{plan_id}/my-menus", "sub-a", "key-reused-001", {"name": "제육"}).status_code == 201
    )

    response = api.post(PLANS, "sub-a", "key-reused-001", body())

    assert response.status_code == 400
    assert response.json()["details"][0]["field"] == "Idempotency-Key"


# ---------------------------------------------------------------- 5. 회원 (첫 가입)


def test_처음_보는_sub는_동의와_함께_회원을_만들고_memberCreated_true(api, seed):
    response = api.post(PLANS, "sub-new", "key-signup-001", body(consent=CONSENT))

    assert response.status_code == 201
    assert response.json()["memberCreated"] is True
    row = seed.rows("select over14_confirmed, privacy_policy_version from prep.members where sub = 'sub-new'")
    assert tuple(row[0]) == (True, "2026-12-01")


@pytest.mark.parametrize(
    "consent",
    [
        None,
        {"over14Confirmed": False, "privacyPolicyVersion": "2026-12-01"},
        {"over14Confirmed": True, "privacyPolicyVersion": "  "},
    ],
    ids=["동의 없음", "만 14세 확인 안 됨", "판 번호 빈칸"],
)
def test_첫_가입인데_동의가_없거나_14세_확인_안_되면_400_CONSENT_REQUIRED(api, seed, consent):
    response = api.post(PLANS, "sub-new", "key-consent-01", body(consent=consent))

    assert response.status_code == 400
    assert response.json()["code"] == "CONSENT_REQUIRED"
    assert response.json()["details"][0]["field"] == "consent"
    assert seed.scalar("select count(*) from prep.members") == 0
    assert seed.scalar("select count(*) from prep.idempotency_records") == 0


def test_이미_가입한_회원은_동의_값이_와도_처음_기록을_다시_쓰지_않음(api, seed):
    seed.member("sub-a")

    response = api.post(
        PLANS, "sub-a", "key-consent-02", body(consent={"over14Confirmed": True, "privacyPolicyVersion": "2027-01-01"})
    )

    assert response.status_code == 201
    assert response.json()["memberCreated"] is False
    assert seed.scalar("select privacy_policy_version from prep.members where sub = 'sub-a'") == "2026-12-01"


# ---------------------------------------------------------------- 6. 진행 중 판·지난 판


@pytest.mark.parametrize("status", ["BEFORE_RECORD", "IN_PROGRESS"])
def test_진행_중_판이_있으면_409와_진행_중_판_번호(api, seed, status):
    member_id = seed.member("sub-a")
    statuses = ["UNDECIDED"] if status == "IN_PROGRESS" else []
    plan_id = seed.plan(member_id, status, [date(2026, 12, 12)], statuses)

    response = api.post(PLANS, "sub-a", "key-active-001", body())

    assert response.status_code == 409
    assert response.json()["code"] == "PLAN_IN_PROGRESS_EXISTS"
    assert response.json()["context"] == {"inProgressPlanId": plan_id}


@pytest.mark.parametrize(
    ("ended_on", "first_days", "expected"),
    [
        (date(2026, 12, 5), 7, "CONTINUED"),  # 끝 12-05 + 7일 = 12-12 (오늘, 마지막 날)
        (date(2026, 12, 4), 7, "RETURNED_AFTER_REST"),  # 12-11까지였음
        (date(2026, 12, 5), None, "CONTINUED"),  # 일정 없으면 기본 7일
        (date(2026, 12, 3), 8, "RETURNED_AFTER_REST"),
        (date(2026, 12, 3), 9, "CONTINUED"),
    ],
    ids=["처음 정한 일수 마지막 날", "하루 넘음", "일정 없음 기본 7일", "8일 하루 넘음", "9일 안"],
)
def test_다음_판은_지난_판의_처음_정한_일수로_이어_하기를_판정(api, seed, ended_on, first_days, expected):
    member_id = seed.member("sub-a")
    previous = seed.ended_plan(member_id, ["EATEN", "EATEN"], ended_on, first_days=first_days)

    response = api.post(PLANS, "sub-a", "key-next-0001", body())

    assert response.status_code == 201
    assert response.json()["previousPlanId"] == previous
    row = seed.rows(
        "select continuation, previous_plan_id from prep.plans where plan_id = :p", p=response.json()["planId"]
    )[0]
    assert tuple(row) == (expected, previous)
    assert seed.scalar("select next_started from prep.next_schedules where plan_id = :p", p=previous) is True


def test_다음_판을_시작하면_지난_판의_보내기_전_알림_예약만_취소(api, seed):
    member_id = seed.member("sub-a")
    previous = seed.ended_plan(member_id, ["EATEN"], date(2026, 12, 10), first_days=7)
    seed.reminder(member_id, previous, "NEXT_PLAN_DAY_BEFORE", date(2026, 12, 16))
    seed.reminder(member_id, previous, "REST_3DAYS", date(2026, 12, 20))
    seed.reminder(member_id, previous, "REST_3DAYS", date(2026, 12, 11), status="SENT")

    assert api.post(PLANS, "sub-a", "key-cancel-001", body()).status_code == 201

    statuses = [row.status for row in seed.rows("select status from prep.reminder_reservations order by send_date")]
    assert statuses == ["SENT", "CANCELLED", "CANCELLED"]


# ---------------------------------------------------------------- 7. 저장소 오류·정상


def test_저장소_오류면_반쯤_만든_회원_판_없이_500(api, seed, monkeypatch):
    def broken_add(self, plan):
        raise OperationalError("insert", {}, Exception("시험용 연결 끊김"))

    monkeypatch.setattr(SqlAlchemyPlanRepository, "add", broken_add)

    response = api.post(PLANS, "sub-new", "key-failure-01", body(consent=CONSENT))

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert seed.scalar("select count(*) from prep.members") == 0
    assert seed.scalar("select count(*) from prep.idempotency_records") == 0


def test_판이_시작되면_201과_판_번호_시작_날_상태_통_기록_전(api, seed):
    seed.member("sub-a")

    response = api.post(
        PLANS,
        "sub-a",
        "key-started-01",
        body(
            mealDates=["2026-12-15", "2026-12-13"], confirmedContainerCount=4, suggestedContainerCount=5, guideRuleNo=2
        ),
    )

    assert response.status_code == 201
    assert response.json() == {
        "planId": response.json()["planId"],
        "memberCreated": False,
        "startDate": "2026-12-13",
        "containerId": None,
        "previousPlanId": None,
        "alreadyApplied": False,
    }
    row = seed.rows(
        "select status, meal_dates, confirmed_container_count, suggested_container_count, kept_suggestion, "
        "guide_rule_no, release_no, rule_version, continuation, last_container_id from prep.plans"
    )[0]
    assert tuple(row) == (
        "BEFORE_RECORD",
        [date(2026, 12, 13), date(2026, 12, 15)],
        4,
        5,
        False,
        2,
        "v1.0",
        "2026.12-1",
        "FIRST",
        0,
    )
