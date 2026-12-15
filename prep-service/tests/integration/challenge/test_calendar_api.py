"""챌린지 달력 P39 + P26·P33 새 칸(participationId·profile·menuImageKey) 시험 (TC-148 ~ TC-156, 별도 시험 DB).

챌린지 기간은 12-13 ~ 12-19. 시각은 UTC로 적고 한국 날짜로 바뀌는 경계를 확인함.
"""

from datetime import date, datetime, timezone

import pytest
from challenge_support import bind, challenge_row, make_jpeg, upload
from sqlalchemy import text

pytestmark = pytest.mark.integration
BASE = "/api/prep"
UTC = timezone.utc  # noqa: UP017 - 시험 안에서 한 눈에 보이게


def run(seed, sql, **params):
    """표 한 줄 바로 고침 (확정까지)."""
    seed.session.rollback()
    seed.session.execute(text(sql), params)
    seed.session.commit()


def joined_member(
    seed,
    sub,
    nickname,
    challenge_id=None,
    statuses=("UNDECIDED", "UNDECIDED", "UNDECIDED"),
    menu_names=(),
    code="ABCD23",
):
    """챌린지(12-13 ~ 12-19)에 묶인 진행 중 판. (member_id, challenge_id, plan_id)."""
    member_id = seed.member(sub, login_id=f"id_{sub}", nickname=nickname)
    plan_id = seed.plan(
        member_id,
        "IN_PROGRESS",
        [date(2026, 12, 13), date(2026, 12, 14), date(2026, 12, 15)],
        statuses,
        menu_names=menu_names,
    )
    if challenge_id is None:
        challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), member_id, code=code)
    bind(seed, challenge_id, member_id, plan_id)
    return member_id, challenge_id, plan_id


def eat(seed, plan_id, container_id, pressed_at, method="AT_THE_TIME", before="UNDECIDED"):
    """통을 EATEN으로 바꾸고 이력을 남김."""
    run(
        seed,
        "update prep.containers set status = 'EATEN' where plan_id = :p and container_id = :c",
        p=plan_id,
        c=container_id,
    )
    history(seed, plan_id, container_id, before, "EATEN", pressed_at, method)


def history(seed, plan_id, container_id, before, after, pressed_at, method="AT_THE_TIME"):
    """상태 이력 한 줄."""
    run(
        seed,
        "insert into prep.container_status_histories (plan_id, container_id, before_status, after_status, method,"
        " pressed_at, received_at) values (:p, :c, :b, :a, :m, :t, :t)",
        p=plan_id,
        c=container_id,
        b=before,
        a=after,
        m=method,
        t=pressed_at,
    )


def utc(day, hour=3, minute=0, second=0):
    """2026-12-{day} UTC 시각."""
    return datetime(2026, 12, day, hour, minute, second, tzinfo=UTC)


def calendar(api, challenge_id, sub):
    """P39 부르기."""
    return api.get(f"{BASE}/challenges/{challenge_id}/calendar", sub)


def day_map(body):
    """{날짜: {참가번호: [통 메뉴 이름들]}}."""
    return {
        day["date"]: {p["participationId"]: [m["menuName"] for m in p["meals"]] for p in day["people"]}
        for day in body["days"]
    }


def participation_ids(seed):
    """{닉네임: 참가 번호}."""
    rows = seed.rows(
        "select m.nickname, cp.participation_id from prep.challenge_participations cp"
        " join prep.members m on m.member_id = cp.member_id"
    )
    return {row.nickname: row.participation_id for row in rows}


# ---------------------------------------------------------------- TC-148 반 화면 먹은 통 수와 합이 같음


def test_달력의_사람별_통_수_합은_반_화면_먹은_통_수와_같고_명세_모양(capi, seed, prep_api_schema):
    _, challenge_id, host_plan = joined_member(seed, "host", "한솔", menu_names=("제육", "두부", None))
    _, _, mate_plan = joined_member(seed, "mate", "하나", challenge_id=challenge_id)
    eat(seed, host_plan, 1, utc(13))
    eat(seed, host_plan, 2, utc(14))
    eat(seed, host_plan, 3, utc(14))
    eat(seed, mate_plan, 1, utc(14))
    run(
        seed,
        "update prep.containers set menu_image_key = 'm-jeyuk' where plan_id = :p and container_id = 1",
        p=host_plan,
    )

    response = calendar(capi, challenge_id, "host")
    board = capi.get(f"{BASE}/challenges/{challenge_id}/progress", "host").json()

    assert response.status_code == 200, response.text
    body = response.json()
    assert [e for e in prep_api_schema("ChallengeCalendarResponse", body) if not e.endswith("명세에 없는 칸")] == []
    per_person = {}
    for day in body["days"]:
        assert day["eatenCount"] == sum(len(p["meals"]) for p in day["people"])
        for person in day["people"]:
            per_person[person["participationId"]] = per_person.get(person["participationId"], 0) + len(person["meals"])
    assert {row["participationId"]: row["eatenCount"] for row in board["participants"]} == per_person
    assert [d["date"] for d in body["days"]] == ["2026-12-13", "2026-12-14"]
    first = body["days"][0]["people"][0]["meals"][0]
    assert first == {"menuName": "제육", "menuImageKey": "m-jeyuk", "photoId": None}
    assert body["startDate"] == "2026-12-13" and body["endDate"] == "2026-12-19"
    assert [(p["nickname"], p["isMe"]) for p in body["participants"]] == [("한솔", True), ("하나", False)]
    assert all("memberId" not in p for p in body["participants"])


def test_먹은_통이_없으면_days는_빈_목록이고_참여자는_모두_나옴(capi, seed):
    _, challenge_id, _ = joined_member(seed, "host", "한솔")
    joined_member(seed, "mate", "하나", challenge_id=challenge_id)

    body = calendar(capi, challenge_id, "host").json()

    assert body["days"] == [] and len(body["participants"]) == 2


# ---------------------------------------------------------------- TC-149 한국 날짜 경계


def test_한국_시각_23시59분59초는_그날_00시00분00초는_다음_날(capi, seed):
    _, challenge_id, plan_id = joined_member(seed, "host", "한솔")
    eat(seed, plan_id, 1, datetime(2026, 12, 14, 14, 59, 59, tzinfo=UTC))  # 12-14 23:59:59 KST
    eat(seed, plan_id, 2, datetime(2026, 12, 14, 15, 0, 0, tzinfo=UTC))  # 12-15 00:00:00 KST

    body = calendar(capi, challenge_id, "host").json()

    assert [(d["date"], d["eatenCount"]) for d in body["days"]] == [("2026-12-14", 1), ("2026-12-15", 1)]


# ---------------------------------------------------------------- TC-150 되돌림


def test_먹음_뒤_되돌리면_달력에서_빠지고_다음_날_다시_먹으면_그날에만_한_번(capi, seed):
    _, challenge_id, plan_id = joined_member(seed, "host", "한솔")
    eat(seed, plan_id, 1, utc(13))
    eat(seed, plan_id, 2, utc(13))
    # 1번 통: 먹음 → 되돌림 (지금 상태 안 정함)
    run(seed, "update prep.containers set status = 'UNDECIDED' where plan_id = :p and container_id = 1", p=plan_id)
    history(seed, plan_id, 1, "EATEN", "UNDECIDED", utc(13, 5))
    # 2번 통: 먹음 → 되돌림 → 다음 날 먹음
    history(seed, plan_id, 2, "EATEN", "UNDECIDED", utc(13, 5))
    history(seed, plan_id, 2, "UNDECIDED", "EATEN", utc(14))

    body = calendar(capi, challenge_id, "host").json()

    assert [(d["date"], d["eatenCount"]) for d in body["days"]] == [("2026-12-14", 1)]


# ---------------------------------------------------------------- TC-151 판 끝 뒤 바꿈은 먹을 날


@pytest.mark.parametrize("method", ["PLAN_END_FILL", "RESULT_CORRECTION"])
def test_판_끝_뒤_빈칸_메우기_결과_고치기로_먹음이_된_통은_누른_날이_아닌_그_통의_먹을_날(capi, seed, method):
    _, challenge_id, plan_id = joined_member(seed, "host", "한솔")
    run(seed, "update prep.plans set status = 'ENDED', ended_at = '2026-12-16 00:00+00' where plan_id = :p", p=plan_id)
    # 통 3의 먹을 날 순서 = 3 → 12-15, 누른 날은 12-30
    eat(seed, plan_id, 3, utc(30), method=method)

    body = calendar(capi, challenge_id, "host").json()

    assert [(d["date"], d["eatenCount"]) for d in body["days"]] == [("2026-12-15", 1)]


# ---------------------------------------------------------------- TC-152 기간 밖


def test_챌린지_시작_전날_미리_먹은_통은_기간_밖_날짜로_옴(capi, seed):
    _, challenge_id, plan_id = joined_member(seed, "host", "한솔")
    eat(seed, plan_id, 1, utc(12))

    body = calendar(capi, challenge_id, "host").json()

    assert [d["date"] for d in body["days"]] == ["2026-12-12"]
    assert body["startDate"] == "2026-12-13"


# ---------------------------------------------------------------- TC-153 그만두기·다시 참여


def test_그만두면_지난_날짜에서도_빠지고_다시_참여하면_다시_나옴(capi, seed):
    _, challenge_id, host_plan = joined_member(seed, "host", "한솔")
    _, _, mate_plan = joined_member(seed, "mate", "하나", challenge_id=challenge_id)
    eat(seed, host_plan, 1, utc(13))
    eat(seed, mate_plan, 1, utc(13))
    ids = participation_ids(seed)

    quit_response = capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "mate")
    after_quit = calendar(capi, challenge_id, "host").json()

    assert quit_response.status_code == 200
    assert [p["nickname"] for p in after_quit["participants"]] == ["한솔"]
    assert day_map(after_quit) == {"2026-12-13": {ids["한솔"]: [None]}}

    run(
        seed,
        "update prep.challenge_participations set status = 'JOINED', quit_at = null where participation_id = :i",
        i=ids["하나"],
    )
    again = calendar(capi, challenge_id, "host").json()

    assert day_map(again) == {"2026-12-13": {ids["한솔"]: [None], ids["하나"]: [None]}}


# ---------------------------------------------------------------- TC-154 묶이지 않은 판 이름은 안 나감


def test_묶이지_않은_판의_메뉴_이름은_반_화면_사진_달력_어디에도_안_나감(capp, capi, seed):
    _, challenge_id, host_plan = joined_member(seed, "host", "한솔", menu_names=("공개메뉴", None, None))
    mate_id, _, mate_plan = joined_member(seed, "mate", "하나", challenge_id=challenge_id)
    # 하나가 챌린지에 묶이기 전에 쓴 판 (같은 날 먹음, 이름 "비밀메뉴", 사진도 있음)
    secret_plan = seed.plan(
        mate_id,
        "ENDED",
        [date(2026, 12, 13)],
        ["EATEN"],
        menu_names=("비밀메뉴",),
        ended_at=datetime(2026, 12, 12, tzinfo=UTC),
    )
    eat(seed, secret_plan, 1, utc(13))
    run(
        seed,
        "insert into prep.challenge_photos (member_id, plan_id, container_id, storage_key, byte_size, width, height)"
        " values (:m, :p, 1, :k, 10, 10, 10)",
        m=mate_id,
        p=secret_plan,
        k="a" * 32 + "/" + "b" * 8 + "-bbbb-bbbb-bbbb-" + "b" * 12 + ".jpg",
    )
    eat(seed, host_plan, 1, utc(13))
    eat(seed, mate_plan, 1, utc(13))

    texts = [
        calendar(capi, challenge_id, "host").text,
        capi.get(f"{BASE}/challenges/{challenge_id}/progress", "host").text,
        capi.get(f"{BASE}/challenges/{challenge_id}/photos", "host").text,
        calendar(capi, challenge_id, "mate").text,
    ]

    for text_body in texts:
        assert "비밀메뉴" not in text_body
    assert "공개메뉴" in texts[0]
    body = calendar(capi, challenge_id, "host").json()
    assert sum(d["eatenCount"] for d in body["days"]) == 2


# ---------------------------------------------------------------- TC-155 볼 수 있는 사람


def test_참여_안_한_사람과_그만둔_사람은_404_PARTICIPATION_NOT_FOUND(capi, seed):
    _, challenge_id, _ = joined_member(seed, "host", "한솔")
    joined_member(seed, "mate", "하나", challenge_id=challenge_id)
    seed.member("out", login_id="id_out", nickname="밖밖")
    capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "mate")

    for sub in ("out", "mate"):
        response = calendar(capi, challenge_id, sub)
        assert response.status_code == 404 and response.json()["code"] == "PARTICIPATION_NOT_FOUND", sub
    assert calendar(capi, challenge_id + 99, "host").status_code == 404
    assert capi.get(f"{BASE}/challenges/0/calendar", "host").status_code == 400


# ---------------------------------------------------------------- TC-156 같은 닉네임


def test_닉네임이_같은_두_사람은_참가_번호로_따로_나옴(capi, seed):
    _, challenge_id, plan_a = joined_member(seed, "host", "같은닉")
    _, _, plan_b = joined_member(seed, "mate", "같은닉", challenge_id=challenge_id)
    eat(seed, plan_a, 1, utc(13))
    eat(seed, plan_b, 1, utc(13))
    eat(seed, plan_b, 2, utc(13))

    body = calendar(capi, challenge_id, "host").json()
    board = capi.get(f"{BASE}/challenges/{challenge_id}/progress", "host").json()

    assert len({p["participationId"] for p in body["participants"]}) == 2
    assert [(p["isMe"]) for p in body["participants"]] == [True, False]
    people = body["days"][0]["people"]
    assert [len(p["meals"]) for p in people] == [1, 2]
    assert {r["participationId"] for r in board["participants"]} == {p["participationId"] for p in body["participants"]}


# ---------------------------------------------------------------- P26·P33 새 칸


def test_반_화면과_사진_목록에_참가_번호_프로필_메뉴_그림이_옴(capp, capi, seed, prep_api_schema):
    host_id, challenge_id, plan_id = joined_member(seed, "host", "한솔", statuses=("UNDECIDED",), menu_names=("제육",))
    run(seed, "update prep.containers set menu_image_key = 'm-jeyuk' where plan_id = :p", p=plan_id)
    run(seed, "update prep.members set profile_avatar_key = 'p-rice' where member_id = :m", m=host_id)
    assert upload(capp, "host", plan_id, 1, make_jpeg()).status_code == 200

    board = capi.get(f"{BASE}/challenges/{challenge_id}/progress", "host").json()
    photos = capi.get(f"{BASE}/challenges/{challenge_id}/photos", "host").json()

    row = board["participants"][0]
    assert row["profile"] == {"avatarKey": "p-rice", "photoId": None}
    assert row["participationId"] == participation_ids(seed)["한솔"]
    photo = photos["photos"][0]
    assert photo["menuImageKey"] == "m-jeyuk" and photo["participationId"] == row["participationId"]
    assert photo["profile"] == row["profile"]
    skip = lambda errors: [e for e in errors if not e.endswith("명세에 없는 칸")]  # noqa: E731
    assert skip(prep_api_schema("ChallengePhotoListResponse", photos)) == []
    assert skip(prep_api_schema("ChallengeProgressResponse", board)) == []
