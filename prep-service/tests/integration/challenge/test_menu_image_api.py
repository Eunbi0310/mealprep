"""메뉴 그림 열쇠 P07·P09·P01·P02·P05·P33·P39 시험 (TC-157 ~ TC-160, 별도 시험 DB)."""

import json
from datetime import date, datetime, timezone

import pytest
from challenge_support import bind, challenge_row, make_jpeg, upload
from sqlalchemy import text

pytestmark = pytest.mark.integration
BASE = "/api/prep"
UTC = timezone.utc  # noqa: UP017
DAYS = [date(2026, 12, 13), date(2026, 12, 14)]


def schema_errors(check, name, body):
    """명세 검사 (allOf 스키마는 검사 도구가 맨 위 칸 목록을 못 읽어 "명세에 없는 칸" 알림은 뺌)."""
    return [error for error in check(name, body) if not error.endswith("명세에 없는 칸")]


def run(seed, sql, **params):
    """표 한 줄 바로 고침 (확정까지)."""
    seed.session.rollback()
    seed.session.execute(text(sql), params)
    seed.session.commit()


def add_menu(api, plan_id, name, key, image_key=..., **extra):
    """P07 부르기 (image_key를 안 주면 칸 없이)."""
    body = {"name": name, **extra}
    if image_key is not ...:
        body["imageKey"] = image_key
    return api.post(f"{BASE}/plans/{plan_id}/my-menus", "host", key, body)


def record(api, plan_id, menu_id, key="key-rec-0001"):
    """P09 부르기: 통 2개 중 첫 통에 메뉴를 붙임."""
    body = {
        "containerCount": 2,
        "containers": [
            {"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": menu_id}},
            {"containerId": 2, "mealDayOrder": 2},
        ],
    }
    return api.post(f"{BASE}/plans/{plan_id}/containers", "host", key, body)


@pytest.fixture
def bound_plan(seed):
    """챌린지(12-13 ~ 12-19)에 묶인 통 기록 전 판. (member_id, challenge_id, plan_id)."""
    member_id = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(member_id, "BEFORE_RECORD", DAYS)
    challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), member_id)
    bind(seed, challenge_id, member_id, plan_id)
    return member_id, challenge_id, plan_id


# ---------------------------------------------------------------- TC-157 같은 그림이 모든 곳에


def test_그림_메뉴를_골라_통에_기록하면_오늘_반_화면_달력_돌아보기에_같은_그림(
    capp, capi, seed, bound_plan, prep_api_schema
):
    _, challenge_id, plan_id = bound_plan

    created = add_menu(capi, plan_id, "제육볶음", "key-menu-0001", "m-jeyuk")
    assert created.status_code == 201 and created.json()["imageKey"] == "m-jeyuk"
    assert schema_errors(prep_api_schema, "MyMenuResponse", created.json()) == []
    menu_id = created.json()["myMenuId"]
    recorded = record(capi, plan_id, menu_id)
    assert recorded.status_code == 201, recorded.text
    assert recorded.json()["containers"][0]["menu"]["imageKey"] == "m-jeyuk"
    assert recorded.json()["containers"][1]["menu"] is None

    today = capi.get(f"{BASE}/today", "host").json()
    assert today["plan"]["containers"][0]["menu"]["imageKey"] == "m-jeyuk"
    assert today["plan"]["myMenus"] == [{"myMenuId": menu_id, "name": "제육볶음", "imageKey": "m-jeyuk"}]
    assert today["challengeBound"] is True and today["challengePhotoRequired"] is True

    assert upload(capp, "host", plan_id, 1, make_jpeg()).status_code == 200
    photos = capi.get(f"{BASE}/challenges/{challenge_id}/photos", "host").json()["photos"]
    assert [(p["menuName"], p["menuImageKey"]) for p in photos] == [("제육볶음", "m-jeyuk")]
    meals = capi.get(f"{BASE}/challenges/{challenge_id}/calendar", "host").json()["days"][0]["people"][0]["meals"]
    assert meals[0]["menuName"] == "제육볶음" and meals[0]["menuImageKey"] == "m-jeyuk"

    day = capi.get(f"{BASE}/calendar/{meals and '2026-12-12'}", "host")
    assert day.status_code == 200
    entry = day.json()["containers"][0]
    assert (entry["menuName"], entry["menuImageKey"]) == ("제육볶음", "m-jeyuk")
    assert prep_api_schema("CalendarDayResponse", day.json()) == []

    # 판이 끝난 뒤 지난 판 목록에도 이름 + 그림 (menuNames와 같은 차례·개수)
    ended = {
        "made_count": 2,
        "eaten_count": 1,
        "not_eaten_count": 0,
        "safe_discard_count": 0,
        "blank_count": 1,
        "completion_rate": 0.5,
    }
    run(seed, "update prep.plans set status = 'ENDED', ended_at = '2026-12-16 00:00+00' where plan_id = :p", p=plan_id)
    run(
        seed,
        "insert into prep.plan_results (plan_id, member_id, ended_date, no_container_record, all_checked_in_time,"
        " includes_fill, confirmed_numbers, latest_numbers)"
        " select :p, member_id, '2026-12-14', false, false, false, cast(:n as jsonb), cast(:n as jsonb)"
        " from prep.plans where plan_id = :p",
        p=plan_id,
        n=json.dumps(ended),
    )
    listed = capi.get(f"{BASE}/plans?status=ended", "host").json()["plans"][0]
    assert listed["menuNames"] == ["제육볶음"]
    assert listed["menus"] == [{"name": "제육볶음", "imageKey": "m-jeyuk"}]
    assert prep_api_schema("EndedPlanListResponse", capi.get(f"{BASE}/plans?status=ended", "host").json()) == []


def test_지난_판_menus는_이름이_같고_그림이_다르면_통_번호가_앞선_통의_그림(capi, seed):
    member_id = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(
        member_id,
        "ENDED",
        DAYS,
        ["EATEN", "EATEN", "EATEN"],
        menu_names=["닭", "닭", "국"],
        ended_at=datetime(2026, 12, 16, tzinfo=UTC),
    )
    run(seed, "update prep.containers set menu_image_key = 'm-a' where plan_id = :p and container_id = 1", p=plan_id)
    run(seed, "update prep.containers set menu_image_key = 'm-b' where plan_id = :p and container_id = 2", p=plan_id)
    numbers = json.dumps(
        {
            "made_count": 3,
            "eaten_count": 3,
            "not_eaten_count": 0,
            "safe_discard_count": 0,
            "blank_count": 0,
            "completion_rate": 1.0,
        }
    )
    run(
        seed,
        "insert into prep.plan_results (plan_id, member_id, ended_date, no_container_record, all_checked_in_time,"
        " includes_fill, confirmed_numbers, latest_numbers) values (:p, :m, '2026-12-14', false, false, false,"
        " cast(:n as jsonb), cast(:n as jsonb))",
        p=plan_id,
        m=member_id,
        n=numbers,
    )

    listed = capi.get(f"{BASE}/plans?status=ended", "host").json()["plans"][0]

    assert listed["menuNames"] == ["닭", "국"]
    assert listed["menus"] == [{"name": "닭", "imageKey": "m-a"}, {"name": "국", "imageKey": None}]


# ---------------------------------------------------------------- TC-158 열쇠 모양


@pytest.mark.parametrize(
    "image_key",
    ["../x", "M-JEYUK", "", "a" * 31, "1abc", 7, "한글"],
    ids=["경로", "대문자", "빈 글자", "31자", "숫자 시작", "숫자", "한글"],
)
def test_P07_열쇠_모양이_틀리면_400_imageKey(capi, seed, bound_plan, image_key):
    _, _, plan_id = bound_plan

    response = add_menu(capi, plan_id, "제육", "key-menu-0002", image_key)

    assert response.status_code == 400 and response.json()["code"] == "VALIDATION_ERROR"
    assert response.json()["details"][0]["field"] == "imageKey"
    assert seed.scalar("select count(*) from prep.my_menus") == 0


def test_P07_모양이_맞으면_모르는_열쇠도_저장_열쇠를_안_주거나_null이면_그림_없음(capi, seed, bound_plan):
    _, _, plan_id = bound_plan

    unknown = add_menu(capi, plan_id, "신메뉴", "key-menu-0003", "never-seen-key")
    absent = add_menu(capi, plan_id, "그림없음", "key-menu-0004")
    nulled = add_menu(capi, plan_id, "널", "key-menu-0005", None)

    assert [r.status_code for r in (unknown, absent, nulled)] == [201, 201, 201]
    assert unknown.json()["imageKey"] == "never-seen-key"
    assert absent.json()["imageKey"] is None and nulled.json()["imageKey"] is None
    assert seed.scalar("select image_key from prep.my_menus where name = '신메뉴'") == "never-seen-key"
    assert add_menu(capi, plan_id, "삼십자", "key-menu-0006", "a" * 30).status_code == 201


def test_P07_같은_멱등_키로_다시_보내면_같은_열쇠로_200(capi, seed, bound_plan):
    _, _, plan_id = bound_plan
    first = add_menu(capi, plan_id, "제육", "key-menu-0007", "m-jeyuk").json()

    again = add_menu(capi, plan_id, "제육", "key-menu-0007", "m-jeyuk")

    assert again.status_code == 200 and again.json()["imageKey"] == "m-jeyuk"
    assert again.json()["myMenuId"] == first["myMenuId"] and again.json()["alreadyApplied"] is True


# ---------------------------------------------------------------- TC-159 옛 기록


def test_0004_전에_적은_메뉴와_열쇠_없는_옛_멱등_기록은_null로_읽고_오류가_없음(capi, seed, bound_plan):
    _, _, plan_id = bound_plan
    created = add_menu(capi, plan_id, "옛메뉴", "key-menu-0008").json()
    # 옛 멱등 기록: 응답 요약에서 image_key 칸을 뺌
    run(seed, "update prep.idempotency_records set response_summary = response_summary - 'image_key'")
    run(seed, "update prep.my_menus set image_key = null")
    recorded = record(capi, plan_id, created["myMenuId"], key="key-rec-0009")
    assert recorded.status_code == 201
    run(
        seed,
        "update prep.idempotency_records set response_summary = response_summary #- '{containers,0,menu,image_key}'"
        " where operation = 'recordContainers'",
    )

    menu_replay = add_menu(capi, plan_id, "옛메뉴", "key-menu-0008")
    record_replay = record(capi, plan_id, created["myMenuId"], key="key-rec-0009")

    assert menu_replay.status_code == 200 and menu_replay.json()["imageKey"] is None
    assert record_replay.status_code == 200
    assert record_replay.json()["containers"][0]["menu"]["imageKey"] is None
    today = capi.get(f"{BASE}/today", "host").json()
    assert today["plan"]["containers"][0]["menu"]["imageKey"] is None
    assert today["plan"]["myMenus"][0]["imageKey"] is None


# ---------------------------------------------------------------- TC-160 challengeBound


def test_challengeBound는_묶인_판과_묶인_뒤_그만둔_판은_true_묶이지_않은_판은_false(capi, seed, bound_plan):
    member_id, challenge_id, plan_id = bound_plan

    assert capi.get(f"{BASE}/today", "host").json()["challengeBound"] is True

    capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "host")
    quit_today = capi.get(f"{BASE}/today", "host").json()
    assert quit_today["challengeBound"] is True and quit_today["challengePhotoRequired"] is False

    other = seed.member("solo", login_id="id_solo", nickname="혼자")
    seed.plan(other, "BEFORE_RECORD", DAYS)
    solo = capi.get(f"{BASE}/today", "solo").json()
    assert solo["challengeBound"] is False and solo["challengePhotoRequired"] is False
    assert member_id and plan_id


def test_P01_판이_없으면_challengeBound는_false(capi, seed):
    seed.member("host", login_id="id_host", nickname="한솔")

    body = capi.get(f"{BASE}/today", "host").json()

    assert body["status"] == "NO_PLAN" and body["challengeBound"] is False
