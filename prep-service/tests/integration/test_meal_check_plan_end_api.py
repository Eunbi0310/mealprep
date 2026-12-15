"""B3·B4 시험 (실제 시험 DB): P11 통 상태 바꾸기, P01 오늘 화면, P17 ~ P20 판 끝, prep-worker 아침 작업.

계약: prep-service-끼니체크.spec.ts(16), prep-service-오늘화면조회.spec.ts(14),
prep-service-판돌아보기와빈칸메우기.spec.ts(17), prep-service-까닭기록.spec.ts(11), prep-service-판결과.spec.ts(P20 4),
prep-worker-아침작업실행.spec.ts(8), prep-worker-판끝판정과완주판정.spec.ts(10, v1.1 4 뺌).
시계는 고정 시계(기본 2026-12-12 09:00 KST)를 `clock.set(...)`으로 옮김. DB 날짜는 고치지 않음.
"""

import json
import logging
import threading
from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import text

from mealprep.common.time import kst_datetime
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.db import DatabaseSessionFactory, build_engine
from mealprep.prep.worker.__main__ import build_morning_runner
from mealprep.prep.worker.job_record_repository import SqlAlchemyJobRecordRepository
from mealprep.prep.worker.job_runner import JobName, JobRunner, JobStep

pytestmark = pytest.mark.integration
DAYS = [date(2026, 12, 11), date(2026, 12, 12), date(2026, 12, 13)]
LAST_MIDNIGHT = kst_datetime(date(2026, 12, 14), time(0, 0))


def kst(day: int, hour: int, minute: int = 0, second: int = 0) -> datetime:
    """2026-12-{day} 한국 시각."""
    return kst_datetime(date(2026, 12, day), time(hour, minute, second))


def iso(value: datetime) -> str:
    """요청 본문 시각."""
    return value.isoformat()


def status_path(plan_id: int, container_id: int) -> str:
    """P11 경로."""
    return f"/api/prep/plans/{plan_id}/containers/{container_id}/status-changes"


def check(api, plan_id, container_id, new_status, key, pressed, method="AT_THE_TIME", sub="sub-a", **extra):
    """P11 부르기."""
    body = {"newStatus": new_status, "method": method, "pressedAt": iso(pressed), **extra}
    return api.post(status_path(plan_id, container_id), sub, key, body)


def in_progress(seed, statuses, sub="sub-a", menus=()) -> int:
    """sub의 진행 중 판 (12-11 ~ 12-13)."""
    return seed.plan(seed.member(sub), "IN_PROGRESS", DAYS, statuses, menu_names=menus)


def result_row(seed, plan_id):
    """판 결과 한 줄."""
    rows = seed.rows(
        "select confirmed_numbers, latest_numbers, all_checked_in_time, includes_fill, no_container_record,"
        " ended_date, first_viewed_at from prep.plan_results where plan_id = :p",
        p=plan_id,
    )
    return rows[0] if rows else None


@pytest.fixture
def reset_jobs(clean_db):
    """작업 기록 줄을 처음 상태로 (CLEAN_SQL은 job_records를 비우지 않음)."""
    with clean_db.begin() as connection:
        connection.execute(
            text(
                "update prep.job_records set locked_at = null, last_success_date = null, last_success_at = null,"
                " last_failed_steps = '{}', last_counts = '{}'::jsonb"
            )
        )
    return clean_db


@pytest.fixture
def session_factory(db_settings):
    """작업용 세션 공장 (앱과 따로)."""
    factory = DatabaseSessionFactory(build_engine(db_settings))
    yield factory
    factory.dispose()


@pytest.fixture
def morning(db_settings, session_factory, clock, reset_jobs):
    """아침 작업 실행 틀 (고정 시계)."""
    return build_morning_runner(db_settings, session_factory, clock)


# ================================================================ P11 통 상태 바꾸기


def test_P11_안_정함_통을_먹음으로_바꾸면_200_이력_한_줄(api, seed, clock):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])

    response = check(api, plan_id, 1, "EATEN", "key-chk-0001", kst(12, 8, 59), screenOpenedAt=iso(kst(12, 8, 58, 56)))

    assert response.status_code == 200
    body = response.json()
    assert body["container"]["status"] == "EATEN"
    assert body["progress"] == {"madeCount": 3, "eatenCount": 1, "remainingCount": 2}
    assert (body["lateCheck"], body["alreadyApplied"], body["lunchboxDays"]) == (False, False, None)
    history = seed.rows(
        "select before_status, after_status, method, elapsed_seconds from prep.container_status_histories"
        " where plan_id = :p",
        p=plan_id,
    )
    assert [tuple(row) for row in history] == [("UNDECIDED", "EATEN", "AT_THE_TIME", 4)]


def test_P11_같은_멱등_키_두_번이면_같은_응답_이미_반영됨_이력_한_줄(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])

    first = check(api, plan_id, 1, "EATEN", "key-chk-0002", kst(12, 8))
    second = check(api, plan_id, 1, "EATEN", "key-chk-0002", kst(12, 8))

    assert (first.status_code, second.status_code) == (200, 200)
    assert second.json()["alreadyApplied"] is True
    assert second.json()["container"] == first.json()["container"]
    assert seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id) == 1


def test_P11_같은_키_다른_작업이면_400(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])
    check(api, plan_id, 1, "EATEN", "key-chk-0003", kst(12, 8))

    response = api.post(
        f"/api/prep/plans/{plan_id}/containers",
        "sub-a",
        "key-chk-0003",
        {
            "containerCount": 1,
            "containers": [{"containerId": 1, "mealDayOrder": 1}],
        },
    )

    assert response.status_code == 400
    assert response.json()["details"][0]["field"] == "Idempotency-Key"


def test_P11_다른_키로_같은_상태가_오면_무시_200_이미_반영됨(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    response = check(api, plan_id, 1, "EATEN", "key-chk-0004", kst(12, 8))

    assert response.status_code == 200
    assert response.json()["alreadyApplied"] is True
    assert seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id) == 0


def test_P11_더_나중에_누른_기록이_있으면_무시(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst(12, 8, 30))

    response = check(api, plan_id, 1, "NOT_EATEN", "key-chk-0005", kst(12, 8, 0), method="CORRECTION")

    assert response.status_code == 200
    assert response.json()["container"]["status"] == "EATEN"
    assert response.json()["alreadyApplied"] is True


def test_P11_되돌리기_마지막_통_체크_직후에도_받음(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    last = check(api, plan_id, 2, "EATEN", "key-chk-0006", kst(12, 8, 0))
    undo = check(api, plan_id, 2, "UNDECIDED", "key-chk-0007", kst(12, 8, 1))

    assert (last.status_code, undo.status_code) == (200, 200)
    assert undo.json()["progress"]["remainingCount"] == 1
    assert seed.scalar("select status from prep.plans where plan_id = :p", p=plan_id) == "IN_PROGRESS"


def test_P11_지난_날_고치기는_모든_통_체크됨이어도_받음(api, seed):
    plan_id = in_progress(seed, ["EATEN", "EATEN"])

    response = check(api, plan_id, 1, "NOT_EATEN", "key-chk-0008", kst(12, 8), method="CORRECTION")

    assert response.status_code == 200
    method = seed.scalar("select method from prep.container_status_histories where plan_id = :p", p=plan_id)
    assert method == "CORRECTION"


def test_P11_모든_통_체크됨에_새_그때_체크는_409_진행_현황(api, seed):
    plan_id = in_progress(seed, ["EATEN", "NOT_EATEN"])

    response = check(api, plan_id, 2, "EATEN", "key-chk-0009", kst(12, 8))

    assert response.status_code == 409
    assert response.json()["code"] == "ALL_CONTAINERS_CHECKED"
    assert response.json()["context"]["progress"] == {"madeCount": 2, "eatenCount": 1, "remainingCount": 0}


def test_P11_없는_통_404_통_기록_전_판도_404(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])
    before = seed.plan(seed.member("sub-b"), "BEFORE_RECORD", DAYS)

    missing = check(api, plan_id, 9, "EATEN", "key-chk-0010", kst(12, 8))
    not_recorded = check(api, before, 1, "EATEN", "key-chk-0011", kst(12, 8), sub="sub-b")

    assert (missing.status_code, missing.json()["code"]) == (404, "CONTAINER_NOT_FOUND")
    assert missing.json()["context"] == {"containerIds": [9]}
    assert (not_recorded.status_code, not_recorded.json()["code"]) == (404, "CONTAINER_NOT_FOUND")


def test_P11_남의_판은_404_PLAN_NOT_FOUND(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])
    seed.member("sub-b")

    response = check(api, plan_id, 1, "EATEN", "key-chk-0012", kst(12, 8), sub="sub-b")

    assert (response.status_code, response.json()["code"]) == (404, "PLAN_NOT_FOUND")


@pytest.mark.parametrize(
    ("extra", "field"),
    [
        ({"swapped": True}, "swapped"),
        ({"openedGuideId": "guide-1"}, "openedGuideId"),
        ({"pressedAt": "2026-12-12T08:00:00"}, "pressedAt"),  # 시간대 없음
        ({"method": "REVIEW"}, "method"),
        ({"newStatus": "EATEN_LATER"}, "newStatus"),
        ({"memo": "x"}, "memo"),
    ],
    ids=["바꿔먹음 v1.1", "연 안내 v1.1", "시간대 없음", "받지 않는 방법", "없는 상태", "모르는 칸"],
)
def test_P11_잘못된_본문은_400(api, seed, extra, field):
    plan_id = in_progress(seed, ["UNDECIDED"])
    body = {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso(kst(12, 8)), **extra}

    response = api.post(status_path(plan_id, 1), "sub-a", "key-chk-0013", body)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert field in {item["field"] for item in response.json()["details"]}


def test_P11_누른_시각이_미래면_받은_시각으로_남김(api, seed, clock):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])

    check(api, plan_id, 1, "EATEN", "key-chk-0014", kst(20, 8))

    pressed = seed.scalar("select pressed_at from prep.container_status_histories where plan_id = :p", p=plan_id)
    assert pressed == clock.now()


def test_P11_마지막_날_다음_날_0시_뒤_08시_전_도착한_늦은_체크는_확정_값에도_듦(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED"])
    clock.set(kst(14, 7, 59, 59))

    response = check(api, plan_id, 2, "EATEN", "key-chk-0015", kst(13, 23, 59))

    assert response.status_code == 200
    assert response.json()["lateCheck"] is False
    row = result_row(seed, plan_id)
    assert (row.confirmed_numbers["eaten_count"], row.latest_numbers["eaten_count"]) == (2, 2)
    assert seed.scalar("select ended_at from prep.plans where plan_id = :p", p=plan_id) == LAST_MIDNIGHT


def test_P11_확정_마감_08시_뒤_도착한_늦은_체크는_최신_값만_lateCheck(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED"])
    clock.set(kst(14, 8, 0))

    response = check(api, plan_id, 2, "EATEN", "key-chk-0016", kst(13, 23, 59))

    assert response.status_code == 200
    assert response.json()["lateCheck"] is True
    row = result_row(seed, plan_id)
    assert (row.confirmed_numbers["eaten_count"], row.latest_numbers["eaten_count"]) == (1, 2)


def test_P11_판_끝_뒤에_누른_체크나_고침은_409_PLAN_ENDED(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])
    clock.set(kst(14, 9, 0))

    after_end = check(api, plan_id, 2, "EATEN", "key-chk-0017", kst(14, 0, 0, 1))
    correction = check(api, plan_id, 1, "NOT_EATEN", "key-chk-0018", kst(13, 22), method="CORRECTION")

    assert (after_end.status_code, after_end.json()["code"]) == (409, "PLAN_ENDED")
    assert (correction.status_code, correction.json()["code"]) == (409, "PLAN_ENDED")


def test_P11_같은_통에_동시에_두_요청이면_줄_잠금으로_차례대로(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])
    results: list[int] = []

    def press(number: int) -> None:
        response = check(api, plan_id, 1, "EATEN", f"key-chk-con{number}", kst(12, 8))
        results.append(response.status_code)

    threads = [threading.Thread(target=press, args=(n,)) for n in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert results == [200, 200]
    assert seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id) == 1


# ================================================================ P01 오늘 화면


def test_P01_판이_없으면_NO_PLAN(api, seed):
    seed.member("sub-a")

    response = api.get("/api/prep/today", "sub-a")

    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["planId"], body["plan"], body["lastPlanId"]) == ("NO_PLAN", None, None, None)
    assert (body["appNotices"], body["returnContainers"], body["notificationStatus"]) == ([], [], "NOT_ASKED")


def test_P01_회원이_없으면_401(api):
    response = api.get("/api/prep/today", "sub-nobody")

    assert (response.status_code, response.json()["code"]) == (401, "MEMBER_NOT_FOUND")


def test_P01_통_기록_전이면_BEFORE_RECORD_판_사본(api, seed):
    plan_id = seed.plan(seed.member("sub-a"), "BEFORE_RECORD", DAYS)

    body = api.get("/api/prep/today", "sub-a").json()

    assert (body["status"], body["planId"], body["progress"], body["todayContainer"]) == (
        "BEFORE_RECORD",
        plan_id,
        None,
        None,
    )
    assert body["plan"]["containers"] == []
    assert body["plan"]["mealDates"] == ["2026-12-11", "2026-12-12", "2026-12-13"]


def test_P01_진행_중이면_오늘의_통_진행_현황_판_사본_누른_날(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED"], menus=["카레", None, None])
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst(11, 23, 30))

    body = api.get("/api/prep/today", "sub-a").json()

    assert body["status"] == "IN_PROGRESS"
    assert body["todayContainer"]["containerId"] == 2
    assert body["progress"] == {"madeCount": 3, "eatenCount": 1, "remainingCount": 2}
    snapshot = body["plan"]
    assert [c["checkedDate"] for c in snapshot["containers"]] == ["2026-12-11", None, None]
    assert snapshot["myMenus"][0]["name"] == "카레"


def test_P01_마지막_날_23시_59분은_아직_진행_중(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])
    clock.set(kst(13, 23, 59, 59))

    body = api.get("/api/prep/today", "sub-a").json()

    assert body["status"] == "IN_PROGRESS"
    assert result_row(seed, plan_id) is None


def test_P01_다음_날_0시_정각이면_판을_마치고_ENDED_판_끝_요약(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "NOT_EATEN"])
    clock.set(kst(14, 0, 0))

    body = api.get("/api/prep/today", "sub-a").json()

    assert body["status"] == "ENDED"
    assert body["planEndSummary"] == {"endedDate": "2026-12-13", "madeCount": 3, "blankCount": 1}
    assert body["progress"]["remainingCount"] == 1
    assert body["lastPlanId"] == plan_id
    row = result_row(seed, plan_id)
    assert (row.no_container_record, row.all_checked_in_time, row.ended_date) == (False, False, date(2026, 12, 13))


def test_P01_두_번_불러도_판_결과는_한_줄(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN"])
    clock.set(kst(14, 9, 0))

    api.get("/api/prep/today", "sub-a")
    api.get("/api/prep/today", "sub-a")

    assert seed.scalar("select count(*) from prep.plan_results where plan_id = :p", p=plan_id) == 1


def test_P01_모든_통_체크됨이면_앱_열_때_판을_마침(api, seed):
    plan_id = in_progress(seed, ["EATEN", "NOT_EATEN"])

    body = api.get("/api/prep/today", "sub-a").json()

    assert body["status"] == "ENDED"
    row = result_row(seed, plan_id)
    assert (row.all_checked_in_time, row.ended_date) == (True, date(2026, 12, 12))


def test_P01_통_기록_없는_판도_마치고_통_기록_없음(api, seed, clock):
    plan_id = seed.plan(seed.member("sub-a"), "BEFORE_RECORD", DAYS)
    clock.set(kst(14, 9, 0))

    body = api.get("/api/prep/today", "sub-a").json()

    assert body["status"] == "ENDED"
    assert body["planEndSummary"]["madeCount"] == 0
    assert result_row(seed, plan_id).no_container_record is True


def test_P01_판_끝남에_다음_판_예정일이_있으면_NO_PLAN_예정일(api, seed):
    member = seed.member("sub-a")
    plan_id = seed.ended_plan(member, ["EATEN", "EATEN"], date(2026, 12, 10), first_days=3)

    body = api.get("/api/prep/today", "sub-a").json()

    assert (body["status"], body["nextPlanDate"], body["lastPlanId"], body["plan"]) == (
        "NO_PLAN",
        "2026-12-13",
        plan_id,
        None,
    )


def test_P01_판_끝남에_예정일이_없으면_ENDED(api, seed):
    member = seed.member("sub-a")
    plan_id = seed.ended_plan(member, ["EATEN", "UNDECIDED"], date(2026, 12, 10))

    body = api.get("/api/prep/today", "sub-a").json()

    assert (body["status"], body["planId"], body["lastPlanId"]) == ("ENDED", plan_id, plan_id)
    assert body["planEndSummary"]["blankCount"] == 1
    assert body["plan"]["status"] == "ENDED"


def test_P01_새_판이_진행_중이어도_lastPlanId는_가장_최근_끝난_판(api, seed):
    member = seed.member("sub-a")
    ended = seed.ended_plan(member, ["EATEN"], date(2026, 12, 10))
    current = seed.plan(member, "IN_PROGRESS", DAYS, ["UNDECIDED"])
    seed.session.execute(
        text("update prep.plans set started_at = started_at + interval '1 day' where plan_id = :p"), {"p": current}
    )
    seed.session.commit()

    body = api.get("/api/prep/today", "sub-a").json()

    assert (body["status"], body["planId"], body["lastPlanId"]) == ("IN_PROGRESS", current, ended)


# ================================================================ P17 판 돌아보기


def ended_by_time(api, seed, clock, statuses, sub="sub-a", menus=()) -> int:
    """12-13 마지막 날 판을 만들고 다음 날 09:00 오늘 화면으로 마침."""
    plan_id = in_progress(seed, statuses, sub=sub, menus=menus)
    clock.set(kst(14, 9, 0))
    api.get("/api/prep/today", sub)
    return plan_id


def test_P17_진행_중이면_409_PLAN_IN_PROGRESS(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    response = api.get(f"/api/prep/plans/{plan_id}/review", "sub-a")

    assert (response.status_code, response.json()["code"]) == (409, "PLAN_IN_PROGRESS")


def test_P17_진행_중으로_남은_판도_끝_조건을_넘었으면_먼저_마치고_200(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "NOT_EATEN", "DISCARDED_SPOILED", "UNDECIDED"])
    clock.set(kst(14, 9, 0))

    response = api.get(f"/api/prep/plans/{plan_id}/review", "sub-a")

    assert response.status_code == 200
    body = response.json()
    assert [c["containerId"] for c in body["blankContainers"]] == [4]
    assert [c["containerId"] for c in body["reasonTargets"]] == [2]
    assert body["presetReasons"] == [{"containerId": 3, "reason": "LOOKED_SPOILED"}]
    assert (body["askPortion"], body["existingAnswers"], body["noContainerRecord"]) == (False, None, False)
    assert seed.scalar("select status from prep.plans where plan_id = :p", p=plan_id) == "ENDED"


def test_P17_마지막_통_체크_직후_바로_열어도_같은_규칙으로_마침(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])
    check(api, plan_id, 2, "EATEN", "key-rev-0001", kst(12, 8, 50))

    response = api.get(f"/api/prep/plans/{plan_id}/review", "sub-a")

    assert response.status_code == 200
    assert response.json()["askPortion"] is True


def test_P17_남의_판은_404(api, seed, clock):
    plan_id = ended_by_time(api, seed, clock, ["EATEN"])
    seed.member("sub-b")

    response = api.get(f"/api/prep/plans/{plan_id}/review", "sub-b")

    assert (response.status_code, response.json()["code"]) == (404, "PLAN_NOT_FOUND")


# ================================================================ P18 빈칸 메우기


def fill_path(plan_id: int) -> str:
    """P18 경로."""
    return f"/api/prep/plans/{plan_id}/blank-fills"


def test_P18_빈칸만_메우고_정해진_통은_건너뜀_확정_최신_다시_셈(api, seed, clock):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "UNDECIDED", "UNDECIDED"])

    body = {"fills": [{"containerId": 1, "newStatus": "NOT_EATEN"}, {"containerId": 2, "newStatus": "EATEN"}]}
    response = api.post(fill_path(plan_id), "sub-a", "key-fill-0001", body)

    assert response.status_code == 200
    assert response.json()["results"] == [
        {"containerId": 1, "result": "SKIPPED_ALREADY_DECIDED"},
        {"containerId": 2, "result": "FILLED"},
    ]
    assert response.json()["remainingBlankCount"] == 1
    row = result_row(seed, plan_id)
    assert (row.confirmed_numbers["eaten_count"], row.latest_numbers["eaten_count"]) == (2, 2)
    assert (row.includes_fill, row.all_checked_in_time) == (True, False)
    method = seed.scalar(
        "select method from prep.container_status_histories where plan_id = :p and container_id = 2", p=plan_id
    )
    assert method == "PLAN_END_FILL"


def test_P18_모두_먹음은_빈칸_전부_먹음_같은_키_다시면_이미_반영됨(api, seed, clock):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "UNDECIDED", "UNDECIDED"])

    first = api.post(fill_path(plan_id), "sub-a", "key-fill-0002", {"allEaten": True})
    second = api.post(fill_path(plan_id), "sub-a", "key-fill-0002", {"allEaten": True})

    assert (first.status_code, second.status_code) == (200, 200)
    assert first.json()["remainingBlankCount"] == 0
    assert (first.json()["alreadyApplied"], second.json()["alreadyApplied"]) == (False, True)
    assert result_row(seed, plan_id).latest_numbers["completion_rate"] == 1.0


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"fills": [{"containerId": 1, "newStatus": "EATEN"}], "allEaten": True},
        {"fills": [{"containerId": 1, "newStatus": "UNDECIDED"}]},
        {"fills": [{"containerId": 1, "newStatus": "EATEN"}, {"containerId": 1, "newStatus": "NOT_EATEN"}]},
        {"allEaten": False},
    ],
    ids=["둘 다 없음", "둘 다 옴", "안 정함으로", "통 번호 겹침", "allEaten false"],
)
def test_P18_잘못된_본문은_400(api, seed, clock, body):
    plan_id = ended_by_time(api, seed, clock, ["UNDECIDED"])

    response = api.post(fill_path(plan_id), "sub-a", "key-fill-0003", body)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_P18_진행_중_판은_409_없는_통은_404(api, seed, clock):
    running = in_progress(seed, ["EATEN", "UNDECIDED"])
    response = api.post(fill_path(running), "sub-a", "key-fill-0004", {"allEaten": True})
    assert (response.status_code, response.json()["code"]) == (409, "PLAN_IN_PROGRESS")

    plan_id = ended_by_time(api, seed, clock, ["UNDECIDED"], sub="sub-b")
    body = {"fills": [{"containerId": 9, "newStatus": "EATEN"}]}
    missing = api.post(fill_path(plan_id), "sub-b", "key-fill-0005", body)
    assert (missing.status_code, missing.json()["code"]) == (404, "CONTAINER_NOT_FOUND")


def test_P18_다음_판을_시작했으면_409_NEXT_PLAN_STARTED(api, seed):
    member = seed.member("sub-a")
    ended = seed.ended_plan(member, ["EATEN", "UNDECIDED"], date(2026, 12, 10))
    later = seed.plan(member, "BEFORE_RECORD", DAYS)
    seed.session.execute(
        text("update prep.plans set started_at = started_at + interval '1 day' where plan_id = :p"), {"p": later}
    )
    seed.session.commit()

    response = api.post(fill_path(ended), "sub-a", "key-fill-0006", {"allEaten": True})

    assert (response.status_code, response.json()["code"]) == (409, "NEXT_PLAN_STARTED")


# ================================================================ P19 까닭·양 답 + 나만의 기준


def reflect_path(plan_id: int) -> str:
    """P19 경로."""
    return f"/api/prep/plans/{plan_id}/reflection"


def test_P19_첫_답이면_201_정해짐_상함이_보임은_버림으로_최신_값만(api, seed, clock):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "NOT_EATEN", "NOT_EATEN", "UNDECIDED"])
    body = {
        "containerAnswers": [
            {"containerId": 2, "answer": "LOOKED_SPOILED"},
            {"containerId": 3, "answer": "TOO_MUCH"},
        ]
    }

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0001", body)

    assert response.status_code == 201
    standard = response.json()["personalStandard"]
    assert response.json()["standardChange"] == "SET"
    # 만든 통 4 - 너무 많았음 1통 × 1 = 3 (규칙 2)
    assert (standard["nextContainerCount"], standard["ruleNo"], standard["basePlanId"]) == (3, 2, plan_id)
    assert set(standard["changedReasons"]) == {"TOO_MUCH", "LOOKED_SPOILED"}
    assert (
        seed.scalar("select status from prep.containers where plan_id = :p and container_id = 2", p=plan_id)
        == "DISCARDED_SPOILED"
    )
    row = result_row(seed, plan_id)
    assert (row.confirmed_numbers["safe_discard_count"], row.latest_numbers["safe_discard_count"]) == (0, 1)
    answers = seed.rows(
        "select container_id, answer from prep.container_reflections where plan_id = :p order by 1", p=plan_id
    )
    assert [tuple(item) for item in answers] == [(2, "LOOKED_SPOILED"), (3, "TOO_MUCH"), (4, "NOT_ASKED")]


def test_P19_같은_키_두_번이면_이미_반영됨_다른_키면_409_ALREADY_ANSWERED(api, seed, clock):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "EATEN"])
    body = {"portionAnswer": "NOT_ENOUGH"}

    first = api.post(reflect_path(plan_id), "sub-a", "key-ref-0002", body)
    replay = api.post(reflect_path(plan_id), "sub-a", "key-ref-0002", body)
    other = api.post(reflect_path(plan_id), "sub-a", "key-ref-0003", body)

    assert (first.status_code, replay.status_code) == (201, 200)
    assert replay.json()["alreadyApplied"] is True
    assert first.json()["personalStandard"]["nextContainerCount"] == 3  # 만든 통 2 + 1 (규칙 3)
    assert (other.status_code, other.json()["code"]) == (409, "ALREADY_ANSWERED")
    assert seed.scalar("select count(*) from prep.personal_standards") == 1


def test_P19_두_번째_판이면_고쳐짐_버전_2(api, seed, clock):
    member = seed.member("sub-a")
    seed.ended_plan(member, ["EATEN"], date(2026, 12, 1), standard=4)
    plan_id = seed.plan(member, "IN_PROGRESS", DAYS, ["EATEN", "NOT_EATEN"])
    clock.set(kst(14, 9, 0))

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0004", {"sameReasonForAll": "SCHEDULE"})

    assert response.status_code == 201
    assert response.json()["standardChange"] == "UPDATED"
    version = seed.scalar("select max(version) from prep.personal_standards where member_id = :m", m=member)
    assert version == 2


def test_P19_모두_건너뛰면_지난_기준_그대로_규칙_5(api, seed, clock):
    member = seed.member("sub-a")
    seed.ended_plan(member, ["EATEN"], date(2026, 12, 1), standard=6)
    plan_id = seed.plan(member, "IN_PROGRESS", DAYS, ["NOT_EATEN", "NOT_EATEN"])
    clock.set(kst(14, 9, 0))

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0005", {})

    standard = response.json()["personalStandard"]
    assert (standard["nextContainerCount"], standard["ruleNo"], standard["menuPair"]) == (6, 5, None)
    assert standard["changedReasons"] == ["ALL_SKIPPED"]


@pytest.mark.parametrize(
    ("body", "field"),
    [
        ({"containerAnswers": [{"containerId": 1, "answer": "TOO_MUCH"}]}, "containerAnswers[0].containerId"),
        ({"portionAnswer": "JUST_RIGHT"}, "portionAnswer"),
    ],
    ids=["먹음 통에 까닭", "모두 먹지 않은 판에 양"],
)
def test_P19_물을_수_없는_통_400_NOT_ASKABLE(api, seed, clock, body, field):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "NOT_EATEN"])

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0006", body)

    assert (response.status_code, response.json()["code"]) == (400, "NOT_ASKABLE_CONTAINER")
    assert response.json()["details"][0]["field"] == field
    assert seed.scalar("select count(*) from prep.reflections where plan_id = :p", p=plan_id) == 0


@pytest.mark.parametrize(
    "body",
    [
        {"containerAnswers": [{"containerId": 2, "answer": "BORED"}], "sameReasonForAll": "BORED"},
        {"containerAnswers": [{"containerId": 2, "answer": "NOT_ASKED"}]},
        {"containerAnswers": [{"containerId": 2, "answer": "BORED"}, {"containerId": 2, "answer": "OTHER"}]},
        {"memo": "글 칸 없음"},
    ],
    ids=["둘 다 옴", "안 물음 보냄", "통 번호 겹침", "글 칸"],
)
def test_P19_잘못된_본문은_400_VALIDATION(api, seed, clock, body):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "NOT_EATEN"])

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0007", body)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_P19_진행_중이면_409(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    response = api.post(reflect_path(plan_id), "sub-a", "key-ref-0008", {})

    assert (response.status_code, response.json()["code"]) == (409, "PLAN_IN_PROGRESS")


# ================================================================ P20 판 결과


def result_path(plan_id: int) -> str:
    """P20 경로."""
    return f"/api/prep/plans/{plan_id}/result"


DAY_TEXTS = [day.isoformat() for day in DAYS]


def test_P20_최신_값_완료율_사_먹었다면_금액_처음_본_시각(api, seed, clock, prep_api_schema):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "EATEN", "NOT_EATEN", "UNDECIDED"])
    clock.set(kst(14, 10, 0))

    first = api.get(result_path(plan_id), "sub-a")
    clock.set(kst(14, 11, 0))
    api.get(result_path(plan_id), "sub-a")

    assert first.status_code == 200
    body = first.json()
    assert prep_api_schema("PlanResultResponse", body) == []
    assert (body["mealDates"], body["menus"]) == (DAY_TEXTS, [])
    assert body["numbers"] == {
        "madeCount": 4,
        "eatenCount": 2,
        "notEatenCount": 1,
        "safeDiscardCount": 0,
        "blankCount": 1,
        "completionRate": 0.5,
    }
    assert (body["eatOutCostWon"], body["lunchPriceWon"], body["cheerMessageType"]) == (19000, 9500, "EATEN_FIRST")
    assert (body["personalStandard"], body["challengeCompleted"]) == (None, None)
    # minDays = max(1, 오늘 12-14 − 마친 날 12-13) (D-45)
    assert body["nextSchedule"] == {"defaultDays": 7, "minDays": 1, "scheduledDate": None, "firstDays": None}
    assert result_row(seed, plan_id).first_viewed_at == kst(14, 10, 0)


def test_P20_통_기록_없는_판은_완료율_없음_기간은_주고_메뉴는_빈_목록(api, seed, clock, prep_api_schema):
    plan_id = seed.plan(seed.member("sub-a"), "BEFORE_RECORD", DAYS)
    clock.set(kst(14, 9, 0))

    body = api.get(result_path(plan_id), "sub-a").json()

    assert prep_api_schema("PlanResultResponse", body) == []
    assert (body["mealDates"], body["menus"]) == (DAY_TEXTS, [])

    assert (body["noContainerRecord"], body["numbers"]["completionRate"], body["eatOutCostWon"]) == (True, None, None)
    assert body["cheerMessageType"] == "NO_CONTAINER_RECORD"


def test_P20_답한_뒤면_나만의_기준을_함께_줌(api, seed, clock, prep_api_schema):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "EATEN"])
    api.post(reflect_path(plan_id), "sub-a", "key-res-0001", {"portionAnswer": "JUST_RIGHT"})

    body = api.get(result_path(plan_id), "sub-a").json()

    assert prep_api_schema("PlanResultResponse", body) == []

    assert body["personalStandard"]["nextContainerCount"] == 2
    assert body["personalStandard"]["basePlanId"] == plan_id


def test_P20_이번_판_메뉴는_통_번호_차례로_처음_나온_것만_같은_메뉴는_한_번(api, seed, clock, prep_api_schema):
    names = ["닭가슴살 카레", "두부 샐러드", "닭가슴살 카레", None, "두부 샐러드", "제육 덮밥"]
    plan_id = ended_by_time(api, seed, clock, ["EATEN"] * len(names), menus=names)
    first_ids = {
        name: seed.scalar(
            "select my_menu_id from prep.containers where plan_id = :p and menu_name = :n"
            " order by container_id limit 1",
            p=plan_id,
            n=name,
        )
        for name in {"닭가슴살 카레", "두부 샐러드", "제육 덮밥"}
    }

    body = api.get(result_path(plan_id), "sub-a").json()

    assert prep_api_schema("PlanResultResponse", body) == []
    assert body["mealDates"] == DAY_TEXTS
    assert body["menus"] == [
        {
            "kind": "MY_MENU",
            "recipeId": None,
            "recipeVersion": None,
            "name": name,
            "myMenuId": first_ids[name],
            "imageKey": None,
        }
        for name in ["닭가슴살 카레", "두부 샐러드", "제육 덮밥"]
    ]


def test_P20_메뉴를_하나도_안_붙인_판은_메뉴_빈_목록(api, seed, clock, prep_api_schema):
    plan_id = ended_by_time(api, seed, clock, ["EATEN", "NOT_EATEN"], menus=[None, None])

    body = api.get(result_path(plan_id), "sub-a").json()

    assert prep_api_schema("PlanResultResponse", body) == []
    assert (body["mealDates"], body["menus"]) == (DAY_TEXTS, [])


def test_P20_진행_중이면_409(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])

    response = api.get(f"/api/prep/plans/{plan_id}/result", "sub-a")

    assert (response.status_code, response.json()["code"]) == (409, "PLAN_IN_PROGRESS")


# ================================================================ prep-worker 아침 작업


def job_row(db):
    """MORNING 작업 기록."""
    with db.connect() as connection:
        return connection.execute(
            text(
                "select locked_at, last_success_date, last_success_at, last_failed_steps, last_counts"
                " from prep.job_records where job_name = 'MORNING'"
            )
        ).one()


def test_아침_작업_끝날_때가_된_판을_마치고_성공_기록_두_번_돌아도_같음(morning, seed, clock, reset_jobs, caplog):
    member = seed.member("sub-a")
    due = seed.plan(member, "IN_PROGRESS", DAYS, ["EATEN", "UNDECIDED"])
    seed.plan(seed.member("sub-b"), "IN_PROGRESS", [date(2026, 12, 14)], ["UNDECIDED"])  # 아직 진행 중
    all_checked = seed.plan(seed.member("sub-c"), "IN_PROGRESS", [date(2026, 12, 20)], ["EATEN"])
    clock.set(kst(14, 8, 0))

    with caplog.at_level(logging.INFO):
        first = morning.run()
        second = morning.run()

    assert first.steps["END_DUE_PLANS"] == {"ended": 2, "alreadyExists": 0, "inProgress": 0, "failed": 0}
    assert second.steps["END_DUE_PLANS"] == {"ended": 0, "alreadyExists": 0, "inProgress": 0, "failed": 0}
    assert (first.exit_code, second.exit_code) == (0, 0)
    assert seed.scalar("select count(*) from prep.plan_results") == 2
    assert result_row(seed, due).ended_date == date(2026, 12, 13)
    assert result_row(seed, all_checked).all_checked_in_time is True
    job = job_row(reset_jobs)
    assert (job.locked_at, job.last_success_date, job.last_failed_steps) == (None, date(2026, 12, 14), [])
    assert job.last_counts["END_DUE_PLANS"]["ended"] == 0
    metrics = [r for r in caplog.records if getattr(r, "fields", {}).get("metric") == "morning_job_last_success_at"]
    assert len(metrics) == 2


def test_아침_작업_앱이_먼저_마친_판은_건드리지_않음(morning, seed, clock, api):
    plan_id = in_progress(seed, ["EATEN"])
    clock.set(kst(14, 7, 0))
    api.get("/api/prep/today", "sub-a")
    clock.set(kst(14, 8, 0))

    result = morning.run()

    assert result.steps["END_DUE_PLANS"]["ended"] == 0
    assert seed.scalar("select count(*) from prep.plan_results where plan_id = :p", p=plan_id) == 1


def test_아침_작업_다른_실행이_잠금을_잡고_있으면_건너뜀(morning, seed, clock, reset_jobs, caplog):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])
    clock.set(kst(14, 8, 0))
    with reset_jobs.begin() as connection:
        connection.execute(
            text("update prep.job_records set locked_at = :t where job_name = 'MORNING'"), {"t": kst(14, 7, 0)}
        )

    with caplog.at_level(logging.INFO):
        result = morning.run()

    assert (result.skipped, result.exit_code) == (True, 0)
    assert result_row(seed, plan_id) is None
    assert any(getattr(r, "fields", {}).get("event") == "overlapping_run_skipped" for r in caplog.records)


def test_아침_작업_임대_시간이_지난_잠금은_다시_잡음(morning, seed, clock, reset_jobs):
    in_progress(seed, ["EATEN", "UNDECIDED"])
    clock.set(kst(14, 8, 0))
    with reset_jobs.begin() as connection:
        connection.execute(
            text("update prep.job_records set locked_at = :t where job_name = 'MORNING'"), {"t": kst(14, 5, 59)}
        )

    result = morning.run()

    assert result.steps["END_DUE_PLANS"]["ended"] == 1


def test_아침_작업_판_하나가_실패해도_다음_판은_마치고_일부_실패_기록(
    morning, seed, clock, reset_jobs, monkeypatch, caplog
):
    broken_plan = in_progress(seed, ["EATEN", "UNDECIDED"])
    other = in_progress(seed, ["UNDECIDED"], sub="sub-b")
    with reset_jobs.begin() as connection:
        connection.execute(text("update prep.job_records set last_success_date = '2026-12-13'"))
    clock.set(kst(14, 8, 0))
    original = JudgePlanEndUseCase.execute

    def flaky(self, plan, now):
        if plan.id == broken_plan:
            raise RuntimeError("시험용 저장소 오류")
        return original(self, plan, now)

    monkeypatch.setattr(JudgePlanEndUseCase, "execute", flaky)

    with caplog.at_level(logging.INFO):
        result = morning.run()

    assert result.steps["END_DUE_PLANS"] == {"ended": 1, "alreadyExists": 0, "inProgress": 0, "failed": 1}
    assert result.exit_code == 1
    assert result_row(seed, broken_plan) is None
    assert result_row(seed, other) is not None
    job = job_row(reset_jobs)
    assert (job.locked_at, job.last_success_date, job.last_failed_steps) == (
        None,
        date(2026, 12, 13),
        ["END_DUE_PLANS"],
    )
    warnings = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert any(getattr(r, "fields", {}).get("event") == "morning_job_partially_failed" for r in warnings)

    monkeypatch.setattr(JudgePlanEndUseCase, "execute", original)
    retry = morning.run()
    assert retry.steps["END_DUE_PLANS"]["ended"] == 1  # 다음 실행 때 같은 고유 키로 다시


def test_아침_작업_단계가_예외로_실패해도_다음_단계는_계속(session_factory, clock, reset_jobs):
    calls: list[str] = []

    def broken_step(_today, _now):
        raise RuntimeError("시험용 단계 실패")

    def next_step(_today, _now):
        calls.append("next")
        return {"done": 1}

    runner = JobRunner(
        JobName.MORNING,
        [JobStep("BROKEN", broken_step), JobStep("NEXT", next_step)],
        SqlAlchemyJobRecordRepository(session_factory),
        clock,
        timedelta(minutes=120),
    )

    result = runner.run()

    assert calls == ["next"]
    assert result.failed_steps == ("BROKEN",)
    job = job_row(reset_jobs)
    assert (job.locked_at, job.last_failed_steps, job.last_counts) == (
        None,
        ["BROKEN"],
        {"BROKEN": {"failed": 1}, "NEXT": {"done": 1}},
    )


def test_아침_작업_입구는_morning만_받음():
    from mealprep.prep.worker.__main__ import main

    with pytest.raises(SystemExit) as raised:
        main(["evening"])

    assert raised.value.code == 2


def test_아침_작업_기록은_JSON으로_남음(morning, clock, reset_jobs):
    clock.set(kst(14, 8, 0))

    morning.run()

    counts = job_row(reset_jobs).last_counts
    assert json.loads(json.dumps(counts))["END_DUE_PLANS"] == {
        "ended": 0,
        "alreadyExists": 0,
        "inProgress": 0,
        "failed": 0,
    }
    # JSONB는 키 차례를 지키지 않음 → 단계 이름 모음만 봄 (차례는 실행 결과 steps로 시험)
    assert set(counts) == {
        "END_DUE_PLANS",
        "END_CHALLENGE_PERIOD",
        "SEND_NOTIFICATIONS",
        "RETRY_WITHDRAWAL_CLEANUP",
        "PURGE_IDEMPOTENCY",
    }
