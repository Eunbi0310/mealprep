"""P07 내 메뉴 적기, P09 만든 통 기록, P10 만든 통 수 고치기 시험 (실제 시험 DB).

계약: prep-service-판메뉴정하기.spec.ts (16개 중 P07 9개, P08 7개는 v1.1),
prep-service-만든통기록.spec.ts (25개: P09 12 + P10 13).
"""

import threading
from datetime import date

import pytest
from sqlalchemy.exc import OperationalError

from mealprep.prep.plan.gateway.plan_repository import SqlAlchemyPlanRepository

pytestmark = pytest.mark.integration
DAYS = [date(2026, 12, 12), date(2026, 12, 13), date(2026, 12, 14)]


def menus(plan_id: int) -> str:
    """P07 경로."""
    return f"/api/prep/plans/{plan_id}/my-menus"


def containers(plan_id: int) -> str:
    """P09·P10 경로."""
    return f"/api/prep/plans/{plan_id}/containers"


def record_body(count: int, day_count: int = 3) -> dict[str, object]:
    """통 count개, 먹을 날 순서는 차례로 돌림."""
    return {
        "containerCount": count,
        "containers": [
            {"containerId": number, "mealDayOrder": (number - 1) % day_count + 1} for number in range(1, count + 1)
        ],
    }


def broken(*_: object, **__: object) -> None:
    """저장소 오류 흉내 (시험용)."""
    raise OperationalError("write", {}, Exception("시험용 연결 끊김"))


@pytest.fixture
def before_record(seed) -> int:
    """sub-a의 통 기록 전 판."""
    return seed.plan(seed.member("sub-a"), "BEFORE_RECORD", DAYS)


def in_progress(seed, statuses: list[str]) -> int:
    """sub-a의 진행 중 판 (통 상태 지정)."""
    return seed.plan(seed.member("sub-a"), "IN_PROGRESS", DAYS, statuses)


# ---------------------------------------------------------------- P07


@pytest.mark.parametrize("name", ["가" * 21, "   ", ""], ids=["21자", "빈칸만", "빈 이름"])
def test_P07_빈_이름이나_21자_이상이면_400(api, before_record, name):
    response = api.post(menus(before_record), "sub-a", "key-menu-0001", {"name": name})

    assert response.status_code == 400
    assert response.json()["code"] == "OUT_OF_RANGE"
    assert response.json()["details"][0]["field"] == "name"


@pytest.mark.parametrize("payload", [{"name": 3}, {}, {"name": "제육", "extra": 1}], ids=["숫자", "빠짐", "모르는 칸"])
def test_P07_형식이_틀리면_400_VALIDATION_ERROR(api, before_record, payload):
    assert api.post(menus(before_record), "sub-a", "key-menu-0002", payload).json()["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("name", ["가", "가" * 20, "  " + "가" * 20 + "  "], ids=["1자", "20자", "빈칸 빼면 20자"])
def test_P07_경계_1자_20자는_받음(api, before_record, name):
    response = api.post(menus(before_record), "sub-a", "key-menu-0003", {"name": name})

    assert response.status_code == 201
    assert response.json()["name"] == name.strip()


def test_P07_같은_멱등_키면_200_이미_반영됨_같은_번호(api, before_record, seed):
    first = api.post(menus(before_record), "sub-a", "key-menu-0004", {"name": "엄마표 제육"})
    again = api.post(menus(before_record), "sub-a", "key-menu-0004", {"name": "엄마표 제육"})

    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["myMenuId"] == first.json()["myMenuId"]
    assert again.json()["alreadyApplied"] is True
    assert seed.scalar("select count(*) from prep.my_menus") == 1


def test_P07_남의_판이나_없는_판이면_404(api, seed, before_record):
    other_plan = seed.plan(seed.member("sub-other"), "BEFORE_RECORD", DAYS)

    for plan_id in (other_plan, 999999):
        response = api.post(menus(plan_id), "sub-a", f"key-menu-404-{plan_id}", {"name": "제육"})
        assert response.status_code == 404
        assert response.json()["code"] == "PLAN_NOT_FOUND"
    assert seed.scalar("select count(*) from prep.my_menus") == 0


def test_P07_판_번호가_0이면_400(api, before_record):
    assert api.post(menus(0), "sub-a", "key-menu-0005", {"name": "제육"}).json()["code"] == "VALIDATION_ERROR"


def test_P07_끝난_판이면_409_PLAN_ENDED(api, seed):
    plan_id = seed.ended_plan(seed.member("sub-a"), ["EATEN"], date(2026, 12, 10))

    response = api.post(menus(plan_id), "sub-a", "key-menu-0006", {"name": "제육"})

    assert response.status_code == 409
    assert response.json()["code"] == "PLAN_ENDED"
    assert seed.scalar("select count(*) from prep.idempotency_records") == 0


@pytest.mark.parametrize("status", ["BEFORE_RECORD", "IN_PROGRESS"])
def test_P07_판_끝_전이면_앞뒤_빈칸_뺀_이름으로_확인_안_됨_201(api, seed, status):
    plan_id = seed.plan(seed.member("sub-a"), status, DAYS, ["UNDECIDED"] if status == "IN_PROGRESS" else [])

    response = api.post(menus(plan_id), "sub-a", "key-menu-0007", {"name": "  엄마표 제육  "})

    assert response.status_code == 201
    assert response.json() == {
        "myMenuId": response.json()["myMenuId"],
        "name": "엄마표 제육",
        "imageKey": None,
        "storageInfo": "UNVERIFIED",
        "alreadyApplied": False,
    }
    row = seed.rows("select plan_id, name, storage_info from prep.my_menus")[0]
    assert tuple(row) == (plan_id, "엄마표 제육", "UNVERIFIED")
    summary = seed.scalar("select response_summary from prep.idempotency_records")
    assert summary["my_menu_id"] == response.json()["myMenuId"]


def test_P07_저장소_오류면_500(api, before_record, seed, monkeypatch):
    monkeypatch.setattr(SqlAlchemyPlanRepository, "add_my_menu", broken)

    assert api.post(menus(before_record), "sub-a", "key-menu-0008", {"name": "제육"}).status_code == 500
    assert seed.scalar("select count(*) from prep.idempotency_records") == 0


def test_P07_회원이_없으면_401(api, before_record):
    assert api.post(menus(before_record), "sub-none", "key-menu-0009", {"name": "제육"}).status_code == 401


# ---------------------------------------------------------------- P09


@pytest.mark.parametrize(
    "payload",
    [
        {"containerCount": 0, "containers": []},
        record_body(29, 3),
        {
            "containerCount": 3,
            "containers": [{"containerId": 1, "mealDayOrder": 1}, {"containerId": 2, "mealDayOrder": 1}],
        },
        {
            "containerCount": 2,
            "containers": [{"containerId": 1, "mealDayOrder": 1}, {"containerId": 3, "mealDayOrder": 1}],
        },
        {
            "containerCount": 2,
            "containers": [{"containerId": 1, "mealDayOrder": 1}, {"containerId": 1, "mealDayOrder": 1}],
        },
        {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 4}]},
        {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 0}]},
        {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": 999999}}]},
    ],
    ids=["0통", "29통", "개수 다름", "번호 빠짐", "번호 겹침", "먹을 날 넘음", "먹을 날 0", "남의 내 메뉴"],
)
def test_P09_범위_밖이면_400_OUT_OF_RANGE(api, before_record, seed, payload):
    response = api.post(containers(before_record), "sub-a", "key-rec-0001", payload)

    assert response.status_code == 400
    assert response.json()["code"] == "OUT_OF_RANGE"
    assert seed.scalar("select count(*) from prep.containers") == 0
    assert seed.scalar("select status from prep.plans") == "BEFORE_RECORD"


@pytest.mark.parametrize(
    "payload",
    [
        {"containerCount": 2.5, "containers": []},
        {"containerCount": 1, "containers": [{"containerId": 1}]},
        {
            "containerCount": 1,
            "containers": [
                {
                    "containerId": 1,
                    "mealDayOrder": 1,
                    "menu": {"recipeId": "rcp-012", "recipeVersion": 3, "recipeName": "카레"},
                }
            ],
        },
    ],
    ids=["2.5통", "먹을 날 빠짐", "레시피 메뉴 v1.1"],
)
def test_P09_형식이_틀리거나_v1_1_레시피_메뉴면_400_VALIDATION_ERROR(api, before_record, payload):
    response = api.post(containers(before_record), "sub-a", "key-rec-0002", payload)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_P09_통_수_경계_1통과_28통은_받음(api, seed):
    member_id = seed.member("sub-a")
    plan_id = seed.plan(member_id, "BEFORE_RECORD", [date(2026, 12, 12 + n) for n in range(14)])

    response = api.post(containers(plan_id), "sub-a", "key-rec-0003", record_body(28, 14))

    assert response.status_code == 201
    assert response.json()["progress"] == {"madeCount": 28, "eatenCount": 0, "remainingCount": 28}
    assert seed.scalar("select last_container_id from prep.plans where plan_id = :p", p=plan_id) == 28


def test_P09_같은_멱등_키면_200_이미_반영됨_같은_통_목록(api, before_record, seed):
    first = api.post(containers(before_record), "sub-a", "key-rec-0004", record_body(3))
    again = api.post(containers(before_record), "sub-a", "key-rec-0004", record_body(3))

    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["containers"] == first.json()["containers"]
    assert again.json()["alreadyApplied"] is True
    assert seed.scalar("select count(*) from prep.containers") == 3


def test_P09_남의_판_없는_판이면_404(api, seed, before_record):
    other_plan = seed.plan(seed.member("sub-other"), "BEFORE_RECORD", DAYS)

    response = api.post(containers(other_plan), "sub-a", "key-rec-0005", record_body(2))

    assert response.status_code == 404
    assert response.json()["code"] == "PLAN_NOT_FOUND"


def test_P09_끝난_판이면_409_PLAN_ENDED(api, seed):
    plan_id = seed.ended_plan(seed.member("sub-a"), ["EATEN"], date(2026, 12, 10))

    assert api.post(containers(plan_id), "sub-a", "key-rec-0006", record_body(1)).json()["code"] == "PLAN_ENDED"


def test_P09_이미_통이_기록됐으면_409와_지금_통_목록(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "EATEN"])

    response = api.post(containers(plan_id), "sub-a", "key-rec-0007", record_body(3))

    assert response.status_code == 409
    assert response.json()["code"] == "CONTAINERS_ALREADY_RECORDED"
    assert response.json()["context"] == {
        "containers": [
            {"containerId": 1, "mealDayOrder": 1, "status": "UNDECIDED", "menu": None},
            {"containerId": 2, "mealDayOrder": 2, "status": "EATEN", "menu": None},
        ],
        "progress": {"madeCount": 2, "eatenCount": 1, "remainingCount": 1},
    }


def test_P09_통_기록_전이면_안_정함_통을_만들고_진행_중으로(api, before_record, seed):
    response = api.post(containers(before_record), "sub-a", "key-rec-0008", record_body(5))

    assert response.status_code == 201
    assert response.json()["progress"] == {"madeCount": 5, "eatenCount": 0, "remainingCount": 5}
    assert response.json()["alreadyApplied"] is False
    assert [c["containerId"] for c in response.json()["containers"]] == [1, 2, 3, 4, 5]
    assert {c["status"] for c in response.json()["containers"]} == {"UNDECIDED"}
    row = seed.rows("select status, last_container_id from prep.plans where plan_id = :p", p=before_record)[0]
    assert tuple(row) == ("IN_PROGRESS", 5)
    summary = seed.scalar("select response_summary from prep.idempotency_records")
    assert len(summary["containers"]) == 5


def test_P09_내_메뉴를_붙이면_번호와_이름을_통에_복사(api, before_record, seed):
    my_menu_id = api.post(menus(before_record), "sub-a", "key-rec-menu1", {"name": "엄마표 제육"}).json()["myMenuId"]
    payload = record_body(2)
    payload["containers"][0]["menu"] = {"myMenuId": my_menu_id}

    response = api.post(containers(before_record), "sub-a", "key-rec-0009", payload)

    assert response.json()["containers"][0]["menu"] == {
        "kind": "MY_MENU",
        "recipeId": None,
        "recipeVersion": None,
        "name": "엄마표 제육",
        "myMenuId": my_menu_id,
        "imageKey": None,
    }
    assert response.json()["containers"][1]["menu"] is None
    row = seed.rows("select menu_kind, menu_name, my_menu_id from prep.containers where container_id = 1")[0]
    assert tuple(row) == ("MY_MENU", "엄마표 제육", my_menu_id)


def test_P09_같은_키가_동시에_들어가면_하나만_반영(api, before_record, seed):
    results: list[int] = []

    def send() -> None:
        results.append(api.post(containers(before_record), "sub-a", "key-rec-concur", record_body(3)).status_code)

    threads = [threading.Thread(target=send) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [200, 201]
    assert seed.scalar("select count(*) from prep.containers") == 3


def test_P09_다른_키_두_기기가_동시에_기록하면_하나는_409(api, before_record, seed):
    results: list[int] = []

    def send(key: str) -> None:
        results.append(api.post(containers(before_record), "sub-a", key, record_body(3)).status_code)

    threads = [threading.Thread(target=send, args=(key,)) for key in ("key-device-001", "key-device-002")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [201, 409]
    assert seed.scalar("select count(*) from prep.containers") == 3


def test_P09_저장소_오류면_500이고_통_0개(api, before_record, seed, monkeypatch):
    monkeypatch.setattr(SqlAlchemyPlanRepository, "save_containers", broken)

    response = api.post(containers(before_record), "sub-a", "key-rec-0010", record_body(3))

    assert response.status_code == 500
    assert response.json()["code"] == "INTERNAL_ERROR"
    assert seed.scalar("select count(*) from prep.containers") == 0
    assert seed.scalar("select status from prep.plans") == "BEFORE_RECORD"


# ---------------------------------------------------------------- P10


@pytest.mark.parametrize("count", [0, 29], ids=["0통", "29통"])
def test_P10_범위_밖이면_400_1통부터_28통까지(api, seed, count):
    plan_id = in_progress(seed, ["UNDECIDED"])

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0001", {"containerCount": count})

    assert response.status_code == 400
    assert response.json()["code"] == "OUT_OF_RANGE"
    assert response.json()["message"] == "통 수는 1통부터 28통까지 정할 수 있어요"


def test_P10_같은_멱등_키면_200_이미_반영됨(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    first = api.patch(containers(plan_id), "sub-a", "key-adj-0002", {"containerCount": 4})
    again = api.patch(containers(plan_id), "sub-a", "key-adj-0002", {"containerCount": 4})

    assert (first.status_code, again.status_code) == (200, 200)
    assert (first.json()["alreadyApplied"], again.json()["alreadyApplied"]) == (False, True)
    assert again.json()["containers"] == first.json()["containers"]
    assert seed.scalar("select count(*) from prep.container_count_changes") == 1


def test_P10_남의_판이면_404(api, seed):
    seed.member("sub-a")
    other_plan = seed.plan(seed.member("sub-other"), "IN_PROGRESS", DAYS, ["UNDECIDED"])

    assert api.patch(containers(other_plan), "sub-a", "key-adj-0003", {"containerCount": 2}).status_code == 404


def test_P10_끝난_판이면_409_PLAN_ENDED(api, seed):
    plan_id = seed.ended_plan(seed.member("sub-a"), ["EATEN"], date(2026, 12, 10))

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0004", {"containerCount": 2})

    assert response.json()["code"] == "PLAN_ENDED"


def test_P10_통_기록_전이면_409_CONTAINERS_NOT_RECORDED(api, before_record):
    response = api.patch(containers(before_record), "sub-a", "key-adj-0005", {"containerCount": 2})

    assert response.status_code == 409
    assert response.json()["code"] == "CONTAINERS_NOT_RECORDED"


def test_P10_체크된_통보다_적으면_409와_체크된_통_수(api, seed):
    plan_id = in_progress(seed, ["EATEN", "NOT_EATEN", "DISCARDED_SPOILED", "UNDECIDED"])

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0006", {"containerCount": 2})

    assert response.status_code == 409
    assert response.json()["code"] == "BELOW_CHECKED_COUNT"
    assert response.json()["context"] == {"checkedCount": 3}
    assert response.json()["message"] == "이미 체크한 3통보다 적게는 못 줄여요"
    assert seed.scalar("select count(*) from prep.containers") == 4


def test_P10_같은_통_수면_바뀜_없고_이력도_없음(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0007", {"containerCount": 2})

    assert response.status_code == 200
    assert response.json()["progress"] == {"madeCount": 2, "eatenCount": 1, "remainingCount": 1}
    assert seed.scalar("select count(*) from prep.container_count_changes") == 0


def test_P10_늘리면_가장_큰_번호_더하기_1부터_마지막_먹을_날로_붙이고_이력(api, seed):
    plan_id = in_progress(seed, ["EATEN"] * 5)

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0008", {"containerCount": 6})

    assert response.json()["progress"] == {"madeCount": 6, "eatenCount": 5, "remainingCount": 1}
    assert response.json()["containers"][-1] == {
        "containerId": 6,
        "mealDayOrder": 3,
        "status": "UNDECIDED",
        "menu": None,
    }
    row = seed.rows("select before_count, after_count from prep.container_count_changes")[0]
    assert tuple(row) == (5, 6)
    assert seed.scalar("select last_container_id from prep.plans") == 6


def test_P10_줄이면_안_정함_중_큰_번호부터_지우고_지운_번호는_다시_안_씀(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED", "UNDECIDED"])

    shrunk = api.patch(containers(plan_id), "sub-a", "key-adj-0009", {"containerCount": 2})
    grown = api.patch(containers(plan_id), "sub-a", "key-adj-0010", {"containerCount": 3})

    assert [c["containerId"] for c in shrunk.json()["containers"]] == [1, 2]
    assert [c["containerId"] for c in grown.json()["containers"]] == [1, 2, 5]
    assert seed.scalar("select last_container_id from prep.plans") == 5
    changes = [
        tuple(r)
        for r in seed.rows("select before_count, after_count from prep.container_count_changes order by change_id")
    ]
    assert changes == [(4, 2), (2, 3)]


def test_P10_체크된_통_수까지는_줄일_수_있음(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "EATEN", "UNDECIDED", "NOT_EATEN"])

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0011", {"containerCount": 2})

    assert [(c["containerId"], c["status"]) for c in response.json()["containers"]] == [(2, "EATEN"), (4, "NOT_EATEN")]


def test_P10_같은_키가_동시에_들어가면_하나만_반영(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])
    results: list[tuple[int, bool]] = []

    def send() -> None:
        response = api.patch(containers(plan_id), "sub-a", "key-adj-concur", {"containerCount": 3})
        results.append((response.status_code, response.json()["alreadyApplied"]))

    threads = [threading.Thread(target=send) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert sorted(results) == [(200, False), (200, True)]
    assert seed.scalar("select count(*) from prep.containers") == 3


def test_P10_처음_넣으면_응답_요약_200과_통_목록을_남김(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])

    api.patch(containers(plan_id), "sub-a", "key-adj-0012", {"containerCount": 2})

    row = seed.rows("select operation, status_code, response_summary from prep.idempotency_records")[0]
    assert (row.operation, row.status_code, len(row.response_summary["containers"])) == ("adjustContainerCount", 200, 2)


def test_P10_저장소_오류면_500이고_바뀜_없음(api, seed, monkeypatch):
    plan_id = in_progress(seed, ["UNDECIDED"])
    monkeypatch.setattr(SqlAlchemyPlanRepository, "add_count_change", broken)

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0013", {"containerCount": 3})

    assert response.status_code == 500
    assert seed.scalar("select count(*) from prep.containers") == 1


def test_P10_고쳐지면_200과_새_통_목록_진행_현황(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED"])

    response = api.patch(containers(plan_id), "sub-a", "key-adj-0014", {"containerCount": 2})

    assert response.status_code == 200
    assert response.json() == {
        "containers": [
            {"containerId": 1, "mealDayOrder": 1, "status": "EATEN", "menu": None},
            {"containerId": 2, "mealDayOrder": 2, "status": "UNDECIDED", "menu": None},
        ],
        "progress": {"madeCount": 2, "eatenCount": 1, "remainingCount": 1},
        "alreadyApplied": False,
    }
