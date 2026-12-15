"""P03 판 짜기 안내, P04 달력, P05 그날 기록 시험 (실제 시험 DB).

계약: prep-service-판짜기안내조회.spec.ts (10개 중 v1.1 메뉴 짝 1개 뺌), prep-service-기록달력조회.spec.ts (7개).
"""

import json
from datetime import UTC, date, datetime, time
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from mealprep.common.time import kst_datetime
from mealprep.prep.plan.gateway.plan_repository import SqlAlchemyPlanReadRepository

pytestmark = pytest.mark.integration
GUIDE = "/api/prep/plan-guide"
CAL = "/api/prep/calendar"
ERROR_KEYS = {"code", "message", "details", "context"}
GUIDE_KEYS = {
    "guideRuleNo",
    "baseContainerCount",
    "suggestMenuPairing",
    "splitGuideDays",
    "ranges",
    "ruleVersion",
    "inProgressPlanId",
}


def broken(*_: object, **__: object) -> None:
    """저장소 오류 흉내 (시험용)."""
    raise OperationalError("select", {}, Exception("시험용 연결 끊김"))


# ---------------------------------------------------------------- P03


def test_P03_회원_줄이_없는_sub도_200_규칙_1_회원은_안_만듦_D42(api, seed):
    response = api.get(GUIDE, "sub-before-signup")

    assert response.status_code == 200
    body = response.json()
    assert (body["guideRuleNo"], body["baseContainerCount"], body["inProgressPlanId"]) == (1, None, None)
    assert body["ranges"] == {"mealDays": {"min": 1, "max": 14}, "containerCount": {"min": 1, "max": 28}}
    assert seed.scalar("select count(*) from prep.members") == 0


def test_P03_첫_판이면_규칙_1_기준_통_수_없음(api, seed):
    seed.member("sub-a")

    response = api.get(GUIDE, "sub-a")

    assert response.status_code == 200
    assert response.json() == {
        "guideRuleNo": 1,
        "baseContainerCount": None,
        "suggestMenuPairing": None,
        "splitGuideDays": None,
        "ranges": {"mealDays": {"min": 1, "max": 14}, "containerCount": {"min": 1, "max": 28}},
        "ruleVersion": "2026.12-1",
        "inProgressPlanId": None,
    }


def test_P03_설정_파일을_다시_읽지_못해도_마지막_값으로_200(api, seed, db_settings):
    seed.member("sub-a")
    assert api.get(GUIDE, "sub-a").status_code == 200
    Path(db_settings.rule_config_file).unlink()
    api.client.app.state.config_provider.refresh()  # 5분 지남 (T7): 다시 읽기 실패

    response = api.get(GUIDE, "sub-a")

    assert response.status_code == 200
    assert response.json()["ranges"]["containerCount"] == {"min": 1, "max": 28}


def test_P03_설정_모양이_틀리면_마지막으로_맞은_값을_씀(api, seed, db_settings):
    seed.member("sub-a")
    assert api.get(GUIDE, "sub-a").status_code == 200
    Path(db_settings.rule_config_file).write_text(json.dumps({"rule-config": {"ruleVersion": "x"}}), encoding="utf-8")
    api.client.app.state.config_provider.refresh()

    assert api.get(GUIDE, "sub-a").json()["ruleVersion"] == "2026.12-1"


def test_P03_지난_판이_있으면_돌아보기_답과_나만의_기준을_바탕에_씀(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(
        member_id,
        ["EATEN", "EATEN", "EATEN", "NOT_EATEN"],
        date(2026, 12, 10),
        portion="SKIPPED",
        answers=["TOO_MUCH"],
        standard=3,
    )

    body = api.get(GUIDE, "sub-a").json()

    assert body["guideRuleNo"] != 1
    assert body["baseContainerCount"] == 3


def test_P03_까닭과_양을_모두_건너뛰면_규칙_5_기준은_줄이지_않음(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(
        member_id,
        ["EATEN", "EATEN", "NOT_EATEN", "NOT_EATEN", "EATEN"],
        date(2026, 12, 10),
        portion="SKIPPED",
        answers=["SKIPPED", "SKIPPED", "NOT_ASKED"],
        standard=5,
    )

    body = api.get(GUIDE, "sub-a").json()

    assert (body["guideRuleNo"], body["baseContainerCount"]) == (5, 5)


def test_P03_양_답이_모자랐음이면_규칙_3_이미_늘린_기준_그대로(api, seed):
    # 4통 판 "모자랐음" → P19가 기준을 5통으로 정해 둠 (B4). 안내는 더 늘리지 않음
    member_id = seed.member("sub-a")
    seed.ended_plan(member_id, ["EATEN"] * 4, date(2026, 12, 10), portion="NOT_ENOUGH", answers=[], standard=5)

    body = api.get(GUIDE, "sub-a").json()

    assert (body["guideRuleNo"], body["baseContainerCount"]) == (3, 5)


def test_P03_모자랐음이어도_기준_통_수는_28을_넘지_않음(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(member_id, ["EATEN"] * 2, date(2026, 12, 10), portion="NOT_ENOUGH", answers=[], standard=28)

    body = api.get(GUIDE, "sub-a").json()

    assert (body["guideRuleNo"], body["baseContainerCount"]) == (3, 28)


def test_P03_그_밖이면_규칙_2_기준_통_수_그대로(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(
        member_id,
        ["EATEN"] * 4 + ["NOT_EATEN"],
        date(2026, 12, 10),
        portion="SKIPPED",
        answers=["TOO_MUCH"],
        standard=4,
    )

    body = api.get(GUIDE, "sub-a").json()

    assert (body["guideRuleNo"], body["baseContainerCount"]) == (2, 4)


def test_P03_가장_큰_버전의_나만의_기준과_마지막_끝난_판_답을_씀(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(member_id, ["EATEN"] * 2, date(2026, 12, 1), portion="NOT_ENOUGH", answers=[], standard=2)
    seed.ended_plan(member_id, ["EATEN"] * 3, date(2026, 12, 9), portion="JUST_RIGHT", answers=[], standard=6)

    body = api.get(GUIDE, "sub-a").json()

    assert (body["guideRuleNo"], body["baseContainerCount"]) == (2, 6)


def test_P03_저장소_오류면_500_INTERNAL_ERROR(api, seed, monkeypatch):
    seed.member("sub-a")
    monkeypatch.setattr(SqlAlchemyPlanReadRepository, "find_guide_basis", broken)

    response = api.get(GUIDE, "sub-a")

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"


def test_P03_정상이면_진행_중_판_번호를_함께_줌(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 12)], ["UNDECIDED"])

    body = api.get(GUIDE, "sub-a").json()

    assert set(body) == GUIDE_KEYS
    assert body["inProgressPlanId"] == plan_id


# ---------------------------------------------------------------- P04


@pytest.mark.parametrize(
    ("query", "code"),
    [
        ("from=2026-12-31&to=2026-12-01", "VALIDATION_ERROR"),
        ("from=2026-12-01&to=2027-06-01", "OUT_OF_RANGE"),
        ("from=2026-13-01&to=2026-12-31", "VALIDATION_ERROR"),
        ("from=1700000000&to=2026-12-31", "VALIDATION_ERROR"),
        ("from=2026-12-01", "VALIDATION_ERROR"),
    ],
    ids=["from이 늦음", "26주 넘음", "없는 달", "숫자", "to 빠짐"],
)
def test_P04_날짜_형식_순서_기간이_틀리면_400(api, seed, query, code):
    seed.member("sub-a")

    response = api.get(f"{CAL}?{query}", "sub-a")

    assert response.status_code == 400
    assert response.json()["code"] == code


def test_P04_26주_딱_맞는_기간은_받음(api, seed):
    seed.member("sub-a")

    # 2026-12-01 ~ 2027-05-31 = 182일 = 26주
    assert api.get(f"{CAL}?from=2026-12-01&to=2027-05-31", "sub-a").status_code == 200
    assert api.get(f"{CAL}?from=2026-12-01&to=2027-06-01", "sub-a").status_code == 400


def test_P04_회원이_없으면_401(api, seed):
    response = api.get(f"{CAL}?from=2026-12-07&to=2027-01-11", "sub-withdrawn")

    assert response.status_code == 401
    assert response.json()["code"] == "MEMBER_NOT_FOUND"


def test_P04_저장소_오류면_500(api, seed, monkeypatch):
    seed.member("sub-a")
    monkeypatch.setattr(SqlAlchemyPlanReadRepository, "find_calendar", broken)

    response = api.get(f"{CAL}?from=2026-12-07&to=2027-01-11", "sub-a")

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"


def test_P04_첫_판_시작_날과_기간_안_기록_있는_날(api, seed):
    member_id = seed.member("sub-a")
    seed.ended_plan(member_id, ["EATEN"], date(2026, 12, 2))
    plan_id = seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 14), date(2026, 12, 15)], ["EATEN", "UNDECIDED"])
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst_datetime(date(2026, 12, 14), time(12, 0)))
    # 되돌린 날은 기록 없는 날
    seed.history(plan_id, 2, "UNDECIDED", "NOT_EATEN", kst_datetime(date(2026, 12, 15), time(12, 0)))
    seed.history(plan_id, 2, "NOT_EATEN", "UNDECIDED", kst_datetime(date(2026, 12, 15), time(12, 5)))
    other = seed.member("sub-other")
    other_plan = seed.plan(other, "IN_PROGRESS", [date(2026, 12, 16)], ["EATEN"])
    seed.history(other_plan, 1, "UNDECIDED", "EATEN", kst_datetime(date(2026, 12, 16), time(12, 0)))

    response = api.get(f"{CAL}?from=2026-12-07&to=2027-01-11", "sub-a")

    assert response.status_code == 200
    assert response.json() == {"firstPlanStartDate": "2026-12-02", "recordedDates": ["2026-12-14"]}


def test_P04_판이_없으면_첫_판_시작_날_null_빈_목록(api, seed):
    seed.member("sub-a")

    assert api.get(f"{CAL}?from=2026-12-07&to=2026-12-07", "sub-a").json() == {
        "firstPlanStartDate": None,
        "recordedDates": [],
    }


def test_P04_한국_자정_경계로_날을_나눔(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 13), date(2026, 12, 14)], ["EATEN", "EATEN"])
    # 2026-12-13 23:59:59 KST = 14:59:59 UTC, 2026-12-14 00:00:00 KST = 15:00:00 UTC
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", datetime(2026, 12, 13, 14, 59, 59, tzinfo=UTC))
    seed.history(plan_id, 2, "UNDECIDED", "EATEN", datetime(2026, 12, 13, 15, 0, 0, tzinfo=UTC))

    only_13 = api.get(f"{CAL}?from=2026-12-13&to=2026-12-13", "sub-a").json()
    both = api.get(f"{CAL}?from=2026-12-13&to=2026-12-14", "sub-a").json()

    assert only_13["recordedDates"] == ["2026-12-13"]
    assert both["recordedDates"] == ["2026-12-13", "2026-12-14"]


# ---------------------------------------------------------------- P05


@pytest.mark.parametrize("day", ["2026-13-45", "2026-12-1", "20261201"], ids=["없는 날", "자리 모자람", "숫자"])
def test_P05_날짜_형식이_틀리면_400_VALIDATION_ERROR(api, seed, day):
    seed.member("sub-a")

    response = api.get(f"{CAL}/{day}", "sub-a")

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_P05_그날_기록이_없으면_빈_목록(api, seed):
    seed.member("sub-a")

    assert api.get(f"{CAL}/2026-12-01", "sub-a").json() == {"date": "2026-12-01", "containers": []}


def test_P05_회원이_없으면_401(api, seed):
    assert api.get(f"{CAL}/2026-12-01", "sub-withdrawn").status_code == 401


def test_P05_그날_체크한_통을_판_번호_통_번호_메뉴_이름_상태로_줌(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(
        member_id,
        "IN_PROGRESS",
        [date(2026, 12, 14), date(2026, 12, 15)],
        ["EATEN", "NOT_EATEN", "UNDECIDED"],
        menu_names=["닭가슴살 카레", None, None],
    )
    seed.history(plan_id, 1, "UNDECIDED", "NOT_EATEN", kst_datetime(date(2026, 12, 14), time(12, 0)))
    seed.history(plan_id, 1, "NOT_EATEN", "EATEN", kst_datetime(date(2026, 12, 14), time(12, 1)))
    seed.history(plan_id, 2, "UNDECIDED", "NOT_EATEN", kst_datetime(date(2026, 12, 14), time(19, 0)))
    seed.history(plan_id, 3, "UNDECIDED", "EATEN", kst_datetime(date(2026, 12, 14), time(20, 0)))
    seed.history(plan_id, 3, "EATEN", "UNDECIDED", kst_datetime(date(2026, 12, 14), time(20, 1)))

    response = api.get(f"{CAL}/2026-12-14", "sub-a")

    assert response.status_code == 200
    assert response.json() == {
        "date": "2026-12-14",
        "containers": [
            {"planId": plan_id, "containerId": 1, "menuName": "닭가슴살 카레", "menuImageKey": None, "status": "EATEN"},
            {"planId": plan_id, "containerId": 2, "menuName": None, "menuImageKey": None, "status": "NOT_EATEN"},
        ],
    }


def test_P05_남의_기록은_보이지_않음(api, seed):
    seed.member("sub-a")
    other = seed.member("sub-other")
    other_plan = seed.plan(other, "IN_PROGRESS", [date(2026, 12, 14)], ["EATEN"])
    seed.history(other_plan, 1, "UNDECIDED", "EATEN", kst_datetime(date(2026, 12, 14), time(12, 0)))

    assert api.get(f"{CAL}/2026-12-14", "sub-a").json()["containers"] == []


def test_P05_저장소_오류면_500(api, seed, monkeypatch):
    seed.member("sub-a")
    monkeypatch.setattr(SqlAlchemyPlanReadRepository, "find_calendar_day", broken)

    assert api.get(f"{CAL}/2026-12-14", "sub-a").status_code == 500


# ================================================================ D-46 달력은 판 안에서 누른 바꿈만


def method_history(seed, plan_id, container_id, before, after, method, at) -> None:
    """방법을 정한 이력 한 줄 (누른 시각 = 받은 시각)."""
    seed.session.execute(
        text(
            "insert into prep.container_status_histories"
            " (plan_id, container_id, before_status, after_status, method, pressed_at, received_at)"
            " values (:p, :c, :b, :a, :m, :t, :t)"
        ),
        {"p": plan_id, "c": container_id, "b": before, "a": after, "m": method, "t": at},
    )
    seed.session.commit()


def test_D46_판_끝_메우기_상함이_보임_결과_고치기는_달력에_안_잡힘(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.ended_plan(member_id, ["EATEN", "EATEN", "DISCARDED_SPOILED", "NOT_EATEN"], date(2026, 12, 13))
    noon = time(12, 0)
    method_history(seed, plan_id, 1, "UNDECIDED", "EATEN", "AT_THE_TIME", kst_datetime(date(2026, 12, 12), noon))
    method_history(seed, plan_id, 4, "UNDECIDED", "NOT_EATEN", "CORRECTION", kst_datetime(date(2026, 12, 13), noon))
    method_history(seed, plan_id, 2, "UNDECIDED", "EATEN", "PLAN_END_FILL", kst_datetime(date(2026, 12, 15), noon))
    method_history(seed, plan_id, 3, "NOT_EATEN", "DISCARDED_SPOILED", "REVIEW", kst_datetime(date(2026, 12, 16), noon))
    method_history(seed, plan_id, 4, "NOT_EATEN", "EATEN", "RESULT_CORRECTION", kst_datetime(date(2026, 12, 17), noon))

    calendar = api.get(f"{CAL}?from=2026-12-07&to=2026-12-20", "sub-a").json()
    filled_day = api.get(f"{CAL}/2026-12-15", "sub-a").json()
    corrected_day = api.get(f"{CAL}/2026-12-13", "sub-a").json()

    assert calendar["recordedDates"] == ["2026-12-12", "2026-12-13"]
    assert filled_day["containers"] == []
    assert [(c["containerId"], c["status"]) for c in corrected_day["containers"]] == [(4, "NOT_EATEN")]
