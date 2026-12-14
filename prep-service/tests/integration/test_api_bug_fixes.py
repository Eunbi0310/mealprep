"""가디언 API 시험 버그 B-1 ~ B-3 고침 시험 (docs/develop/api-test-result.md 7장, 실제 시험 DB).

- B-1: 확정 값 = 판 마쳐짐 때 값 + 확정 마감 전 늦은 체크 + 빈칸 메우기(확정 쪽에서 빈칸이던 통만).
  확정 마감 뒤 늦은 체크·되돌리기, 돌아보기 "상함이 보임"은 최신 값에만 듦 (D-35·D-39, 데이터 설계 5-3)
- B-2: 사용자 머리글 sub가 DB 칸(64자)보다 길면 500 대신 401 `UNAUTHORIZED`
- B-3: 판 번호 int64·통 번호 int32를 넘으면 500 대신 400 `VALIDATION_ERROR`

판은 12-11 ~ 12-13 (판 끝 12-14 00:00 KST, 확정 마감 12-14 08:00 KST).
"""

from datetime import date, datetime, time

import pytest

from mealprep.common.time import kst_datetime

pytestmark = pytest.mark.integration
DAYS = [date(2026, 12, 11), date(2026, 12, 12), date(2026, 12, 13)]
INT64_MAX = 2**63 - 1
INT32_MAX = 2**31 - 1


def kst(day: int, hour: int, minute: int = 0) -> datetime:
    """2026-12-{day} 한국 시각."""
    return kst_datetime(date(2026, 12, day), time(hour, minute))


def check(api, plan_id, container_id, new_status, key, pressed, sub="sub-a"):
    """P11 그때 체크 (늦게 온 체크 흉내)."""
    body = {"newStatus": new_status, "method": "AT_THE_TIME", "pressedAt": pressed.isoformat()}
    return api.post(f"/api/prep/plans/{plan_id}/containers/{container_id}/status-changes", sub, key, body)


def fill(api, plan_id, fills, key, sub="sub-a"):
    """P18 빈칸 메우기 (fills: 통 번호 → 새 상태)."""
    body = {"fills": [{"containerId": cid, "newStatus": status} for cid, status in fills.items()]}
    return api.post(f"/api/prep/plans/{plan_id}/blank-fills", sub, key, body)


def reflect_spoiled(api, plan_id, container_id, key, sub="sub-a"):
    """P19 "상함이 보임" 답."""
    body = {"containerAnswers": [{"containerId": container_id, "answer": "LOOKED_SPOILED"}]}
    return api.post(f"/api/prep/plans/{plan_id}/reflection", sub, key, body)


def end_plan(api, seed, clock, statuses, at, sub="sub-a") -> int:
    """12-13 마지막 날 판을 만들고 `at` 시각에 오늘 화면을 열어 마침."""
    plan_id = seed.plan(seed.member(sub), "IN_PROGRESS", DAYS, statuses)
    clock.set(at)
    assert api.get("/api/prep/today", sub).status_code == 200
    return plan_id


def numbers(seed, plan_id) -> tuple[dict, dict]:
    """(확정 값, 최신 값) JSONB."""
    row = seed.rows("select confirmed_numbers, latest_numbers from prep.plan_results where plan_id = :p", p=plan_id)[0]
    return row.confirmed_numbers, row.latest_numbers


def counts(value: dict) -> tuple[int, int, int, int, int]:
    """(만든, 먹음, 못 먹음, 상해서 버림, 빈칸)."""
    return (
        value["made_count"],
        value["eaten_count"],
        value["not_eaten_count"],
        value["safe_discard_count"],
        value["blank_count"],
    )


# ================================================================ B-1 확정 값


def test_B1_재현1_마감_뒤_늦은_먹음_다음_빈칸_메우기는_메운_통만_확정에_듦(api, seed, clock):
    # 1 먹음·2 못 먹음·3·4 빈칸 → 09:00에 3번 늦은 먹음(마감 뒤) → 1 못 먹음(건너뜀)·4 먹음 메우기
    plan_id = end_plan(api, seed, clock, ["EATEN", "NOT_EATEN", "UNDECIDED", "UNDECIDED"], kst(14, 9))
    late = check(api, plan_id, 3, "EATEN", "key-b1-0001", kst(13, 23, 59))
    assert (late.status_code, late.json()["lateCheck"]) == (200, True)

    response = fill(api, plan_id, {1: "NOT_EATEN", 4: "EATEN"}, "key-b1-0002")

    assert response.status_code == 200
    assert response.json()["results"] == [
        {"containerId": 1, "result": "SKIPPED_ALREADY_DECIDED"},
        {"containerId": 4, "result": "FILLED"},
    ]
    confirmed, latest = numbers(seed, plan_id)
    # 손계산: 확정 = 1 먹음·2 못 먹음·3 빈칸(늦은 먹음은 최신만)·4 메움 먹음 → 2 ÷ 4
    assert counts(confirmed) == (4, 2, 1, 0, 1)
    assert confirmed["completion_rate"] == pytest.approx(2 / 4)
    # 최신 = 1 먹음·2 못 먹음·3 늦은 먹음·4 메움 먹음 → 3 ÷ 4 (화면 값)
    assert counts(latest) == (4, 3, 1, 0, 0)
    assert latest["completion_rate"] == pytest.approx(3 / 4)
    screen = api.get(f"/api/prep/plans/{plan_id}/result", "sub-a").json()
    assert screen["numbers"]["completionRate"] == pytest.approx(0.75)


def test_B1_재현2_08시_1분_도착_늦은_먹음_뒤_못_먹음_메우기(api, seed, clock):
    plan_id = end_plan(api, seed, clock, ["UNDECIDED", "UNDECIDED"], kst(14, 0, 30))
    clock.set(kst(14, 8, 1))
    late = check(api, plan_id, 1, "EATEN", "key-b1-0003", kst(13, 22))
    assert late.json()["lateCheck"] is True
    assert counts(numbers(seed, plan_id)[0]) == (2, 0, 0, 0, 2)

    fill(api, plan_id, {2: "NOT_EATEN"}, "key-b1-0004")

    confirmed, latest = numbers(seed, plan_id)
    assert counts(confirmed) == (2, 0, 1, 0, 1)
    assert confirmed["completion_rate"] == 0
    assert counts(latest) == (2, 1, 1, 0, 0)


def test_B1_마감_뒤_되돌리기한_통을_메워도_확정_값은_마감_때_상태(api, seed, clock):
    # 1번은 마감 때 먹음 → 마감 뒤 도착한 되돌리기(23:00 누름)로 최신만 빈칸 → 메우기로 못 먹음
    plan_id = end_plan(api, seed, clock, ["EATEN", "UNDECIDED", "UNDECIDED"], kst(14, 9))
    undo = check(api, plan_id, 1, "UNDECIDED", "key-b1-0005", kst(13, 23))
    assert (undo.status_code, undo.json()["lateCheck"]) == (200, True)

    response = fill(api, plan_id, {1: "NOT_EATEN", 2: "EATEN", 3: "NOT_EATEN"}, "key-b1-0006")

    assert [item["result"] for item in response.json()["results"]] == ["FILLED", "FILLED", "FILLED"]
    confirmed, latest = numbers(seed, plan_id)
    # 확정: 1 먹음(마감 때 값 그대로)·2 메움 먹음·3 메움 못 먹음 → 2 ÷ 3
    assert counts(confirmed) == (3, 2, 1, 0, 0)
    # 최신: 1 못 먹음·2 먹음·3 못 먹음 → 1 ÷ 3
    assert counts(latest) == (3, 1, 2, 0, 0)


def test_B1_상함이_보임_뒤_빈칸_메우기도_상해서_버림은_확정에_안_듦(api, seed, clock):
    plan_id = end_plan(api, seed, clock, ["EATEN", "NOT_EATEN", "UNDECIDED"], kst(14, 9))
    assert reflect_spoiled(api, plan_id, 2, "key-b1-0007").status_code == 201

    fill(api, plan_id, {3: "EATEN"}, "key-b1-0008")

    confirmed, latest = numbers(seed, plan_id)
    # 확정: 1 먹음·2 못 먹음(D-39 상함 답은 최신만)·3 메움 먹음 → 2 ÷ 3
    assert counts(confirmed) == (3, 2, 1, 0, 0)
    assert confirmed["completion_rate"] == pytest.approx(2 / 3)
    assert counts(latest) == (3, 2, 0, 1, 0)


def test_B1_상함이_보임_뒤_마감_전_늦은_체크도_상해서_버림은_확정에_안_듦(api, seed, clock):
    # 00:30 판 끝 → 돌아보기 "상함이 보임" (최신만) → 07:00 도착한 23:50 누름 (확정·최신)
    plan_id = end_plan(api, seed, clock, ["EATEN", "NOT_EATEN", "UNDECIDED"], kst(14, 0, 30))
    assert reflect_spoiled(api, plan_id, 2, "key-b1-0009").status_code == 201
    clock.set(kst(14, 7))

    late = check(api, plan_id, 3, "EATEN", "key-b1-0010", kst(13, 23, 50))

    assert late.json()["lateCheck"] is False
    confirmed, latest = numbers(seed, plan_id)
    assert counts(confirmed) == (3, 2, 1, 0, 0)
    assert counts(latest) == (3, 2, 0, 1, 0)
    all_checked = seed.scalar("select all_checked_in_time from prep.plan_results where plan_id = :p", p=plan_id)
    assert all_checked is True


def test_B1_마감_전후_체크와_메우기가_섞인_판_확정_최신_손계산(api, seed, clock):
    # 1 ~ 5번 모두 빈칸으로 마침 (00:10)
    plan_id = end_plan(api, seed, clock, ["UNDECIDED"] * 5, kst(14, 0, 10))
    clock.set(kst(14, 7))
    assert check(api, plan_id, 1, "EATEN", "key-b1-0011", kst(13, 21)).json()["lateCheck"] is False
    clock.set(kst(14, 7, 30))
    fill(api, plan_id, {2: "NOT_EATEN"}, "key-b1-0012")  # 마감 전 메우기
    clock.set(kst(14, 9))
    assert check(api, plan_id, 3, "EATEN", "key-b1-0013", kst(13, 22)).json()["lateCheck"] is True
    assert check(api, plan_id, 1, "UNDECIDED", "key-b1-0014", kst(13, 23)).json()["lateCheck"] is True
    clock.set(kst(14, 10))

    response = fill(api, plan_id, {1: "NOT_EATEN", 3: "NOT_EATEN", 4: "EATEN", 5: "DISCARDED_SPOILED"}, "key-b1-0015")

    assert [item["result"] for item in response.json()["results"]] == [
        "FILLED",
        "SKIPPED_ALREADY_DECIDED",
        "FILLED",
        "FILLED",
    ]
    confirmed, latest = numbers(seed, plan_id)
    # 확정: 1 먹음(마감 전 늦은 체크, 뒤 되돌리기는 최신만)·2 못 먹음(마감 전 메움)·3 빈칸(늦은 먹음 최신만,
    #       메우기 건너뜀)·4 메움 먹음·5 메움 상해서 버림 → 2 ÷ 5
    assert counts(confirmed) == (5, 2, 1, 1, 1)
    assert confirmed["completion_rate"] == pytest.approx(2 / 5)
    # 최신: 1 못 먹음·2 못 먹음·3 먹음·4 먹음·5 상해서 버림 → 2 ÷ 5
    assert counts(latest) == (5, 2, 2, 1, 0)


def test_B1_회사_집계_VIEW는_마감_뒤_늦은_체크를_빼고_셈(api, seed, clock):
    plan_id = end_plan(api, seed, clock, ["EATEN", "NOT_EATEN", "UNDECIDED", "UNDECIDED"], kst(14, 9))
    check(api, plan_id, 3, "EATEN", "key-b1-0016", kst(13, 23, 59))
    fill(api, plan_id, {1: "NOT_EATEN", 4: "EATEN"}, "key-b1-0017")

    rows = seed.rows(
        "select made_sum, eaten_sum, blank_sum, completion_rate from prep.company_metrics_monthly"
        " where release_no = 'v1.0' and ended_month = :m",
        m=date(2026, 12, 1),
    )

    assert len(rows) == 1
    assert (rows[0].made_sum, rows[0].eaten_sum, rows[0].blank_sum) == (4, 2, 1)
    assert float(rows[0].completion_rate) == pytest.approx(0.5)


# ================================================================ B-2 sub 길이


@pytest.mark.parametrize("length", [65, 128])
def test_B2_sub가_64자를_넘으면_P06은_401_UNAUTHORIZED(api, length):
    body = {
        "mealDates": ["2026-12-12", "2026-12-13", "2026-12-14"],
        "confirmedContainerCount": 3,
        "suggestedContainerCount": 3,
        "guideRuleNo": 1,
        "consent": {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"},
    }

    response = api.post("/api/prep/plans", "q" * length, "key-b2-0001", body)

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_B2_sub가_64자를_넘으면_조회_경로도_401(api):
    response = api.get("/api/prep/today", "q" * 65)

    assert (response.status_code, response.json()["code"]) == (401, "UNAUTHORIZED")


def test_B2_sub_64자는_그대로_받음(api, seed):
    sub = "q" * 64
    seed.member(sub)

    response = api.get("/api/prep/today", sub)

    assert response.status_code == 200


# ================================================================ B-3 번호 넘침


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("post", "/api/prep/plans/{big}/my-menus", {"name": "x"}),
        ("post", "/api/prep/plans/{big}/containers", {"containers": []}),
        ("patch", "/api/prep/plans/{big}/containers", {"targetCount": 2}),
        ("post", "/api/prep/plans/{big}/containers/1/status-changes", {}),
        ("get", "/api/prep/plans/{big}/review", None),
        ("post", "/api/prep/plans/{big}/blank-fills", {"allEaten": True}),
        ("post", "/api/prep/plans/{big}/reflection", {}),
        ("get", "/api/prep/plans/{big}/result", None),
        ("put", "/api/prep/plans/{big}/next-schedule", {"days": 7}),
    ],
)
def test_B3_판_번호가_int64를_넘으면_400_VALIDATION_ERROR(api, seed, method, path, body):
    seed.member("sub-a")
    url = path.format(big=INT64_MAX + 1)

    if method == "get":
        response = api.get(url, "sub-a")
    elif method == "put":
        response = api.put(url, "sub-a", body)
    else:
        response = getattr(api, method)(url, "sub-a", "key-b3-0001", body)

    assert response.status_code == 400
    error = response.json()
    assert error["code"] == "VALIDATION_ERROR"
    assert "planId" in [detail["field"] for detail in error["details"]]


def test_B3_가디언_재현_20자리_판_번호(api, seed):
    seed.member("sub-a")

    response = api.post("/api/prep/plans/99999999999999999999/my-menus", "sub-a", "key-b3-0002", {"name": "x"})

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_B3_판_번호_int64_가장_큰_값은_형식_통과_404(api, seed):
    seed.member("sub-a")

    response = api.get(f"/api/prep/plans/{INT64_MAX}/result", "sub-a")

    assert (response.status_code, response.json()["code"]) == (404, "PLAN_NOT_FOUND")


def test_B3_통_번호가_int32를_넘으면_400_VALIDATION_ERROR(api, seed):
    plan_id = seed.plan(seed.member("sub-a"), "IN_PROGRESS", DAYS, ["UNDECIDED"])
    body = {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": kst(12, 8).isoformat()}

    over = api.post(
        f"/api/prep/plans/{plan_id}/containers/{INT32_MAX + 1}/status-changes", "sub-a", "key-b3-0003", body
    )
    edge = api.post(f"/api/prep/plans/{plan_id}/containers/{INT32_MAX}/status-changes", "sub-a", "key-b3-0004", body)

    assert (over.status_code, over.json()["code"]) == (400, "VALIDATION_ERROR")
    assert [detail["field"] for detail in over.json()["details"]] == ["containerId"]
    assert (edge.status_code, edge.json()["code"]) == (404, "CONTAINER_NOT_FOUND")


@pytest.mark.parametrize(
    ("path", "body", "field"),
    [
        (
            "/containers",
            {"containerCount": 1, "containers": [{"containerId": INT32_MAX + 1, "mealDayOrder": 1}]},
            "containers[0].containerId",
        ),
        (
            "/containers",
            {
                "containerCount": 1,
                "containers": [{"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": INT64_MAX + 1}}],
            },
            "containers[0].menu.MyMenuInput.myMenuId",
        ),
        ("/blank-fills", {"fills": [{"containerId": INT32_MAX + 1, "newStatus": "EATEN"}]}, "fills[0].containerId"),
        (
            "/reflection",
            {"containerAnswers": [{"containerId": INT32_MAX + 1, "answer": "TOO_MUCH"}]},
            "containerAnswers[0].containerId",
        ),
    ],
    ids=["P09 통 번호", "P09 내 메뉴 번호", "P18 통 번호", "P19 통 번호"],
)
def test_B3_본문의_통_메뉴_번호가_넘치면_400_VALIDATION_ERROR(api, seed, path, body, field):
    plan_id = seed.plan(seed.member("sub-a"), "BEFORE_RECORD", DAYS, [])

    response = api.post(f"/api/prep/plans/{plan_id}{path}", "sub-a", "key-b3-0005", body)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")
    assert field in [detail["field"] for detail in response.json()["details"]]
