"""v1.1 P12 지난 통 몰아 체크, P21 판 결과 고치기, P01 돌아옴 대상 지난 통 시험 (실제 시험 DB).

계약: docs/design/api/prep-service-api.yaml (bulkChangeContainerStatus, correctPlanResult, getToday.returnContainers).
시계는 고정 시계(기본 2026-12-12 09:00 KST)를 `clock.set(...)`으로 옮김. 판 먹을 날은 12-11 ~ 12-13.
"""

from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import text

from mealprep.common.time import kst_datetime

pytestmark = pytest.mark.integration
BASE = "/api/prep"
DAYS = [date(2026, 12, 11), date(2026, 12, 12), date(2026, 12, 13)]
PHOTO_KEY = "a" * 32 + "/" + "b" * 8 + "-bbbb-bbbb-bbbb-" + "b" * 12 + ".jpg"


def kst(day: int, hour: int = 9, minute: int = 0) -> datetime:
    """2026-12-{day} 한국 시각."""
    return kst_datetime(date(2026, 12, day), time(hour, minute))


def change(container_id: int, status: str, pressed: datetime | None = None) -> dict:
    """몰아 체크 항목 하나."""
    return {"containerId": container_id, "newStatus": status, "pressedAt": (pressed or kst(12)).isoformat()}


def bulk(api, plan_id: int, changes: list[dict], key: str = "key-bulk-0001", sub: str = "sub-a"):
    """P12 부르기."""
    return api.post(f"{BASE}/plans/{plan_id}/containers/bulk-status-changes", sub, key, {"changes": changes})


def correct(api, plan_id: int, container_id: int, status: str, key: str = "key-corr-0001", sub: str = "sub-a"):
    """P21 부르기."""
    return api.patch(f"{BASE}/plans/{plan_id}/result", sub, key, {"containerId": container_id, "newStatus": status})


def statuses(seed, plan_id: int) -> list[str]:
    """통 상태 (통 번호 차례)."""
    rows = seed.rows("select status from prep.containers where plan_id = :p order by container_id", p=plan_id)
    return [row.status for row in rows]


def history_count(seed, plan_id: int) -> int:
    """상태 이력 줄 수."""
    return seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id)


def join_challenge(seed, member_id: int, plan_id: int, photo_container_ids=()) -> None:
    """판을 참여 중 챌린지에 묶고 (사진 있는 통은 사진 줄도 넣음)."""
    seed.session.rollback()
    challenge_id = seed.session.execute(
        text(
            "insert into prep.challenges (name, invite_code, start_date, end_date, days, host_member_id)"
            " values ('반', 'ABCD23', '2026-12-11', '2026-12-17', 7, :h) returning challenge_id"
        ),
        {"h": member_id},
    ).scalar_one()
    seed.session.execute(
        text(
            "insert into prep.challenge_participations (challenge_id, member_id, status, plan_id, joined_at)"
            " values (:c, :m, 'JOINED', :p, '2026-12-11 00:00+00')"
        ),
        {"c": challenge_id, "m": member_id, "p": plan_id},
    )
    for container_id in photo_container_ids:
        seed.session.execute(
            text(
                "insert into prep.challenge_photos (member_id, plan_id, container_id, storage_key, byte_size, width,"
                " height) values (:m, :p, :c, :k, 10, 10, 10)"
            ),
            {"m": member_id, "p": plan_id, "c": container_id, "k": PHOTO_KEY},
        )
    seed.session.commit()


def in_progress(seed, state, sub="sub-a") -> int:
    """진행 중 판 (12-11 ~ 12-13)."""
    return seed.plan(seed.member(sub), "IN_PROGRESS", DAYS, state)


# ================================================================ P12 지난 통 몰아 체크


def test_P12_여러_통을_한_번에_바꾸고_통마다_이력_한_줄(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])

    response = bulk(api, plan_id, [change(2, "NOT_EATEN"), change(1, "EATEN", kst(11, 12))])

    assert response.status_code == 200
    body = response.json()
    assert body["results"] == [{"containerId": 1, "result": "APPLIED"}, {"containerId": 2, "result": "APPLIED"}]
    assert body["progress"] == {"madeCount": 3, "eatenCount": 1, "remainingCount": 1}
    assert (body["lunchboxDays"], body["alreadyApplied"]) == (None, False)
    assert statuses(seed, plan_id) == ["EATEN", "NOT_EATEN", "UNDECIDED"]
    rows = seed.rows(
        "select container_id, before_status, after_status, method, pressed_at from prep.container_status_histories"
        " where plan_id = :p order by container_id",
        p=plan_id,
    )
    assert [(r.container_id, r.before_status, r.after_status, r.method) for r in rows] == [
        (1, "UNDECIDED", "EATEN", "AT_THE_TIME"),
        (2, "UNDECIDED", "NOT_EATEN", "AT_THE_TIME"),
    ]
    assert rows[0].pressed_at == kst(11, 12)


def test_P12_같은_키는_처음_결과_그대로_이력_늘지_않음(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    first = bulk(api, plan_id, [change(1, "EATEN"), change(2, "NOT_EATEN")])

    again = bulk(api, plan_id, [change(1, "EATEN"), change(2, "NOT_EATEN")])

    assert again.status_code == 200
    assert again.json()["alreadyApplied"] is True
    assert again.json()["results"] == first.json()["results"]
    assert again.json()["progress"] == first.json()["progress"]
    assert history_count(seed, plan_id) == 2


def test_P12_이미_같은_상태인_통은_ALREADY_APPLIED이고_이력_없음(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    body = bulk(api, plan_id, [change(1, "EATEN"), change(2, "EATEN")]).json()

    assert body["results"] == [{"containerId": 1, "result": "ALREADY_APPLIED"}, {"containerId": 2, "result": "APPLIED"}]
    assert history_count(seed, plan_id) == 1


def test_P12_모두_체크된_판에서_다른_상태로_덮어써도_409가_아님(api, seed):
    plan_id = in_progress(seed, ["EATEN", "NOT_EATEN"])

    response = bulk(api, plan_id, [change(2, "EATEN")])

    assert response.status_code == 200
    assert response.json()["results"] == [{"containerId": 2, "result": "APPLIED"}]
    assert response.json()["progress"]["eatenCount"] == 2
    assert statuses(seed, plan_id) == ["EATEN", "EATEN"]


def test_P12_없는_통이_하나라도_있으면_404이고_다른_통도_안_바뀜(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])

    response = bulk(api, plan_id, [change(1, "EATEN"), change(9, "EATEN")])

    assert (response.status_code, response.json()["code"]) == (404, "CONTAINER_NOT_FOUND")
    assert statuses(seed, plan_id) == ["UNDECIDED", "UNDECIDED"]
    assert history_count(seed, plan_id) == 0


def test_P12_남의_판과_없는_판은_404(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"], sub="sub-b")
    seed.member("sub-a")

    mine = bulk(api, plan_id, [change(1, "EATEN")])
    nothing = bulk(api, 99999, [change(1, "EATEN")], key="key-bulk-0002")

    assert (mine.status_code, mine.json()["code"]) == (404, "PLAN_NOT_FOUND")
    assert (nothing.status_code, nothing.json()["code"]) == (404, "PLAN_NOT_FOUND")
    assert statuses(seed, plan_id) == ["UNDECIDED"]


def test_P12_끝난_판은_409_PLAN_ENDED이고_바뀜_없음(api, seed):
    plan_id = seed.ended_plan(seed.member("sub-a"), ["EATEN", "UNDECIDED"], date(2026, 12, 11))

    response = bulk(api, plan_id, [change(2, "EATEN")])

    assert (response.status_code, response.json()["code"]) == (409, "PLAN_ENDED")
    assert statuses(seed, plan_id) == ["EATEN", "UNDECIDED"]


def test_P12_마지막_날_23시_59분은_받고_다음_날_0시는_409(api, seed, clock):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    clock.set(kst(13, 23, 59))

    last_minute = bulk(api, plan_id, [change(1, "EATEN", kst(13, 23, 58))])
    clock.set(kst(14, 0, 0))
    midnight = bulk(api, plan_id, [change(2, "EATEN", kst(13, 23, 59))], key="key-bulk-0002")

    assert last_minute.status_code == 200
    assert (midnight.status_code, midnight.json()["code"]) == (409, "PLAN_ENDED")
    assert statuses(seed, plan_id) == ["EATEN", "UNDECIDED"]


def test_P12_판_첫날에도_받음(api, seed, clock):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    clock.set(kst(11, 8))

    response = bulk(api, plan_id, [change(1, "NOT_EATEN", kst(11, 8))])

    assert response.status_code == 200
    assert statuses(seed, plan_id) == ["NOT_EATEN", "UNDECIDED"]


def test_P12_더_나중에_누른_기록이_있으면_무시되어_ALREADY_APPLIED(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    bulk(api, plan_id, [change(1, "EATEN", kst(12, 8))])

    older = bulk(api, plan_id, [change(1, "NOT_EATEN", kst(11, 8))], key="key-bulk-0002")

    assert older.json()["results"] == [{"containerId": 1, "result": "ALREADY_APPLIED"}]
    assert statuses(seed, plan_id) == ["EATEN", "UNDECIDED"]


@pytest.mark.parametrize(
    "body",
    [
        {"changes": []},
        {"changes": [change(1, "EATEN"), change(1, "NOT_EATEN")]},
        {"changes": [change(1, "UNDECIDED")]},
        {"changes": [{"containerId": 1, "newStatus": "EATEN"}]},
        {"changes": [change(i, "EATEN") for i in range(1, 30)]},
        {},
    ],
)
def test_P12_잘못된_본문은_400(api, seed, body):
    plan_id = in_progress(seed, ["UNDECIDED"])

    response = api.post(f"{BASE}/plans/{plan_id}/containers/bulk-status-changes", "sub-a", "key-bulk-0003", body)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_P12_멱등_키_없으면_400(api, seed):
    plan_id = in_progress(seed, ["UNDECIDED"])

    response = bulk(api, plan_id, [change(1, "EATEN")], key=None)

    assert response.status_code == 400
    assert response.json()["details"][0]["field"] == "Idempotency-Key"


def test_P12_챌린지_판에서_사진_없는_먹음이_하나라도_있으면_통째로_409(api, seed):
    member_id = seed.member("sub-a", login_id="id_a", nickname="한솔")
    plan_id = seed.plan(member_id, "IN_PROGRESS", DAYS, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])
    join_challenge(seed, member_id, plan_id, photo_container_ids=[1])

    response = bulk(api, plan_id, [change(1, "EATEN"), change(2, "EATEN"), change(3, "NOT_EATEN")])

    assert (response.status_code, response.json()["code"]) == (409, "PHOTO_REQUIRED")
    assert response.json()["context"] == {"containerIds": [2]}
    assert statuses(seed, plan_id) == ["UNDECIDED", "UNDECIDED", "UNDECIDED"]
    assert history_count(seed, plan_id) == 0


def test_P12_챌린지_판이어도_사진이_있거나_안_먹음이면_됨(api, seed):
    member_id = seed.member("sub-a", login_id="id_a", nickname="한솔")
    plan_id = seed.plan(member_id, "IN_PROGRESS", DAYS, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])
    join_challenge(seed, member_id, plan_id, photo_container_ids=[1])

    response = bulk(api, plan_id, [change(1, "EATEN"), change(2, "NOT_EATEN"), change(3, "DISCARDED_SPOILED")])

    assert response.status_code == 200
    assert statuses(seed, plan_id) == ["EATEN", "NOT_EATEN", "DISCARDED_SPOILED"]


# ================================================================ P21 판 결과 고치기


def ended(seed, state, answers=None, standard=None, sub="sub-a") -> int:
    """끝난 판 (12-11 ~ 12-13 중 마친 날 12-13)."""
    return seed.ended_plan(seed.member(sub), state, date(2026, 12, 13), answers=answers, standard=standard)


def test_P21_최신_값만_다시_세고_확정_값은_그대로(api, seed, clock):
    plan_id = ended(seed, ["EATEN", "NOT_EATEN", "UNDECIDED"], answers=["SKIPPED", "TOO_MUCH", "SKIPPED"], standard=4)
    clock.set(kst(14, 7))
    assert api.get(f"{BASE}/plans/{plan_id}/result", "sub-a").status_code == 200  # 판 끝 확정 값 줄이 생김

    response = correct(api, plan_id, 2, "EATEN")

    assert response.status_code == 200
    body = response.json()
    assert body["numbers"]["madeCount"] == 3
    assert (body["numbers"]["eatenCount"], body["numbers"]["notEatenCount"], body["numbers"]["blankCount"]) == (2, 0, 1)
    assert body["numbers"]["completionRate"] == pytest.approx(2 / 3)
    assert body["personalStandard"]["nextContainerCount"] == 4
    assert (body["challengeCompleted"], body["alreadyApplied"]) == (None, False)
    assert statuses(seed, plan_id) == ["EATEN", "EATEN", "UNDECIDED"]
    row = seed.rows("select confirmed_numbers, latest_numbers from prep.plan_results where plan_id = :p", p=plan_id)[0]
    assert row.confirmed_numbers["eaten_count"] == 1
    assert row.latest_numbers["eaten_count"] == 2
    assert seed.scalar(
        "select method from prep.container_status_histories where plan_id = :p and container_id = 2", p=plan_id
    ) == ("RESULT_CORRECTION")
    # P20으로 다시 봐도 같은 최신 값
    again = api.get(f"{BASE}/plans/{plan_id}/result", "sub-a").json()
    assert again["numbers"] == body["numbers"]


def test_P21_같은_키는_처음_결과_같은_상태는_이력_없음(api, seed, clock):
    plan_id = ended(seed, ["EATEN", "NOT_EATEN"])
    clock.set(kst(14, 7))
    first = correct(api, plan_id, 2, "EATEN")

    again = correct(api, plan_id, 2, "EATEN")
    same_status = correct(api, plan_id, 2, "EATEN", key="key-corr-0002")

    assert again.json()["alreadyApplied"] is True
    assert again.json()["numbers"] == first.json()["numbers"]
    assert same_status.status_code == 200 and same_status.json()["alreadyApplied"] is False
    assert history_count(seed, plan_id) == 1


def test_P21_진행_중_판은_409_PLAN_IN_PROGRESS(api, seed):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED"])

    response = correct(api, plan_id, 2, "NOT_EATEN")

    assert (response.status_code, response.json()["code"]) == (409, "PLAN_IN_PROGRESS")
    assert statuses(seed, plan_id) == ["EATEN", "UNDECIDED"]


def test_P21_다음_판을_시작했으면_409_NEXT_PLAN_STARTED(api, seed):
    plan_id = ended(seed, ["EATEN", "UNDECIDED"])
    member_id = seed.scalar("select member_id from prep.members where sub = 'sub-a'")
    seed.plan(member_id, "IN_PROGRESS", DAYS, ["UNDECIDED"])

    response = correct(api, plan_id, 2, "NOT_EATEN")

    assert (response.status_code, response.json()["code"]) == (409, "NEXT_PLAN_STARTED")
    assert statuses(seed, plan_id) == ["EATEN", "UNDECIDED"]


def test_P21_남의_판과_없는_통은_404(api, seed):
    other = ended(seed, ["EATEN"], sub="sub-b")
    mine = ended(seed, ["EATEN"], sub="sub-a")

    not_mine = correct(api, other, 1, "NOT_EATEN")
    no_container = correct(api, mine, 9, "NOT_EATEN", key="key-corr-0002")

    assert (not_mine.status_code, not_mine.json()["code"]) == (404, "PLAN_NOT_FOUND")
    assert (no_container.status_code, no_container.json()["code"]) == (404, "CONTAINER_NOT_FOUND")
    assert statuses(seed, other) == ["EATEN"]


@pytest.mark.parametrize(
    "body",
    [{"containerId": 1, "newStatus": "UNDECIDED"}, {"containerId": 0, "newStatus": "EATEN"}, {"newStatus": "EATEN"}],
)
def test_P21_잘못된_본문은_400(api, seed, body):
    plan_id = ended(seed, ["EATEN"])

    response = api.patch(f"{BASE}/plans/{plan_id}/result", "sub-a", "key-corr-0003", body)

    assert (response.status_code, response.json()["code"]) == (400, "VALIDATION_ERROR")


def test_P21_챌린지_판에서_사진_없는_먹음으로_고치면_409이고_안_먹음은_완주_다시_셈(api, seed):
    member_id = seed.member("sub-a", login_id="id_a", nickname="한솔")
    plan_id = seed.ended_plan(member_id, ["EATEN", "UNDECIDED"], date(2026, 12, 13))
    join_challenge(seed, member_id, plan_id)

    blocked = correct(api, plan_id, 2, "EATEN")
    fixed = correct(api, plan_id, 2, "NOT_EATEN", key="key-corr-0002")

    assert (blocked.status_code, blocked.json()["code"]) == (409, "PHOTO_REQUIRED")
    assert blocked.json()["context"] == {"containerIds": [2]}
    assert fixed.status_code == 200
    assert fixed.json()["challengeCompleted"] is True  # 빈칸 0 + 통 기록 있음
    assert statuses(seed, plan_id) == ["EATEN", "NOT_EATEN"]


def test_P21_챌린지_판에서_사진_있는_통은_먹음으로_고칠_수_있음(api, seed):
    member_id = seed.member("sub-a", login_id="id_a", nickname="한솔")
    plan_id = seed.ended_plan(member_id, ["NOT_EATEN", "UNDECIDED"], date(2026, 12, 13))
    join_challenge(seed, member_id, plan_id, photo_container_ids=[1])

    response = correct(api, plan_id, 1, "EATEN")

    assert response.status_code == 200
    assert (response.json()["numbers"]["eatenCount"], response.json()["challengeCompleted"]) == (1, False)


# ================================================================ P01 돌아옴 대상 지난 통


def returns(api, sub="sub-a") -> list[int]:
    """P01 returnContainers의 통 번호."""
    return [c["containerId"] for c in api.get(f"{BASE}/today", sub).json()["returnContainers"]]


def test_P01_지난_먹을_날_중_체크_없는_날_수만큼_앞_번호_안_정함_통(api, seed, clock):
    in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED", "UNDECIDED"])
    clock.set(kst(13, 10))

    assert returns(api) == [1, 2]


def test_P01_체크가_있는_날은_세지_않음(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED", "UNDECIDED"])
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst(11, 12))
    clock.set(kst(13, 10))

    assert returns(api) == [2]


def test_P01_오늘은_밀린_날이_아니라서_판_첫날엔_빈_목록(api, seed, clock):
    in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])
    clock.set(kst(11, 9))

    body = api.get(f"{BASE}/today", "sub-a").json()

    assert body["returnContainers"] == []
    assert body["todayContainer"]["containerId"] == 1


def test_P01_이미_체크한_통_수만큼_지난_날을_빼서_상한을_둠(api, seed, clock):
    plan_id = in_progress(seed, ["EATEN", "UNDECIDED", "UNDECIDED"])
    seed.history(plan_id, 1, "UNDECIDED", "EATEN", kst(13, 8))
    clock.set(kst(13, 23, 59))

    assert returns(api) == [2]


def test_P01_판_끝_뒤와_통_기록_전에는_빈_목록(api, seed, clock):
    in_progress(seed, ["UNDECIDED", "UNDECIDED"])
    clock.set(kst(14, 0))
    ended_body = api.get(f"{BASE}/today", "sub-a").json()
    seed.plan(seed.member("sub-c"), "BEFORE_RECORD", DAYS)

    assert (ended_body["status"], ended_body["returnContainers"]) == ("ENDED", [])
    assert returns(api, "sub-c") == []


def test_P01_돌아옴_통은_P12로_몰아_체크하면_사라짐(api, seed, clock):
    plan_id = in_progress(seed, ["UNDECIDED", "UNDECIDED", "UNDECIDED"])
    clock.set(kst(13, 10))
    assert returns(api) == [1, 2]

    bulk(api, plan_id, [change(1, "EATEN", kst(11, 12)), change(2, "NOT_EATEN", kst(12, 12))])

    assert returns(api) == []


FIVE_DAYS = [date(2026, 12, 9) + timedelta(days=i) for i in range(5)]


def five_day_plan(seed, clock) -> int:
    """12-09 ~ 12-13 5일 5통, 지금 12-11 (지난 2일 모두 빈 날)."""
    plan_id = seed.plan(seed.member("sub-a"), "IN_PROGRESS", FIVE_DAYS, ["UNDECIDED"] * 5)
    clock.set(kst(11, 10))
    return plan_id


def test_P01_몰아_체크로_다_정하면_다시_돌려주지_않음(api, seed, clock):
    plan_id = five_day_plan(seed, clock)
    assert returns(api) == [1, 2]

    bulk(api, plan_id, [change(1, "EATEN", kst(11, 10)), change(2, "NOT_EATEN", kst(11, 10))])

    assert returns(api) == []


def test_P01_두_개_중_하나만_정하면_하나_남음(api, seed, clock):
    plan_id = five_day_plan(seed, clock)

    bulk(api, plan_id, [change(1, "EATEN", kst(11, 10))])

    assert returns(api) == [2]
