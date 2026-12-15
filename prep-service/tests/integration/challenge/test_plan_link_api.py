"""H-1 진행 중 판 연결 시험: 만들기·참여 때 겹치는 진행 중 판을 바로 묶음 (D-63을 바꿈, 별도 시험 DB)."""

from datetime import UTC, date, datetime

import pytest
from challenge_support import bind, challenge_row, make_jpeg, upload
from sqlalchemy import text

pytestmark = pytest.mark.integration
BASE = "/api/prep"
OVERLAP = [date(2026, 12, 11), date(2026, 12, 12), date(2026, 12, 13)]  # 챌린지 12-13 ~ 12-19와 하루 겹침
BEFORE = [date(2026, 12, 9), date(2026, 12, 10), date(2026, 12, 11)]  # 겹치지 않음
STORAGE_KEY = "a" * 32 + "/" + "b" * 8 + "-bbbb-bbbb-bbbb-" + "b" * 12 + ".jpg"
EAT_TIME = datetime(2026, 12, 11, 3, 0, tzinfo=UTC)  # 한국 12-11 12:00


def run(seed, sql, **params):
    """표 한 줄 바로 고침 (확정까지)."""
    seed.session.rollback()
    seed.session.execute(text(sql), params)
    seed.session.commit()


def member(seed, sub, nickname):
    """회원 계정 하나."""
    return seed.member(sub, login_id=f"id_{sub}", nickname=nickname)


def create(api, sub="host", key="key-create-0001"):
    """P30 (오늘 12-12, 시작일 12-13, 7일)."""
    return api.post(f"{BASE}/challenges", sub, key, {"startDate": "2026-12-13", "days": 7})


def join(api, challenge_id, sub, key="key-join-00001"):
    """P25."""
    return api.post(f"{BASE}/challenges/{challenge_id}/participants", sub, key, None)


def history(seed, plan_id, container_id, pressed_at):
    """UNDECIDED → EATEN 이력 한 줄."""
    run(
        seed,
        "insert into prep.container_status_histories (plan_id, container_id, before_status, after_status, method,"
        " pressed_at, received_at) values (:p, :c, 'UNDECIDED', 'EATEN', 'AT_THE_TIME', :t, :t)",
        p=plan_id,
        c=container_id,
        t=pressed_at,
    )


def plan_of(seed, challenge_id, member_id):
    """참가 줄에 묶인 판."""
    return seed.scalar(
        "select plan_id from prep.challenge_participations where challenge_id = :c and member_id = :m",
        c=challenge_id,
        m=member_id,
    )


def test_만들기는_겹치는_진행_중_판을_같은_트랜잭션에서_묶고_다음_판부터가_아님(capi, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("UNDECIDED", "UNDECIDED", "UNDECIDED"))

    response = create(capi)

    assert response.status_code == 201
    assert response.json()["countsFromNextPlan"] is False
    assert plan_of(seed, response.json()["challenge"]["challengeId"], host) == plan_id


def test_만들기는_겹치지_않는_진행_중_판은_묶지_않고_다음_판부터라고_알림(capi, seed):
    host = member(seed, "host", "한솔")
    seed.plan(host, "IN_PROGRESS", BEFORE, ("UNDECIDED",), menu_names=("제육",))

    response = create(capi)

    assert response.json()["countsFromNextPlan"] is True
    assert seed.scalar("select plan_id from prep.challenge_participations") is None


def test_진행_중_판이_없으면_묶을_것도_다음_판_안내도_없음(capi, seed):
    member(seed, "host", "한솔")

    assert create(capi).json()["countsFromNextPlan"] is False


def test_끝난_판은_겹쳐도_묶지_않음(capi, seed):
    host = member(seed, "host", "한솔")
    seed.ended_plan(host, ["EATEN", "EATEN", "EATEN"], date(2026, 12, 13))

    create(capi)

    assert seed.scalar("select plan_id from prep.challenge_participations") is None


def test_참여도_겹치는_진행_중_판을_묶고_같은_키_다시는_그대로(capi, seed):
    member(seed, "host", "한솔")
    mate = member(seed, "mate", "하나")
    challenge_id = create(capi).json()["challenge"]["challengeId"]
    plan_id = seed.plan(mate, "IN_PROGRESS", OVERLAP, ("UNDECIDED", "UNDECIDED"))

    first = join(capi, challenge_id, "mate")
    again = join(capi, challenge_id, "mate")

    assert first.json()["countsFromNextPlan"] is False
    assert again.status_code == 200 and again.json()["alreadyApplied"] is True
    assert plan_of(seed, challenge_id, mate) == plan_id


def test_참여는_겹치지_않으면_묶지_않음(capi, seed):
    member(seed, "host", "한솔")
    mate = member(seed, "mate", "하나")
    challenge_id = create(capi).json()["challenge"]["challengeId"]
    seed.plan(mate, "BEFORE_RECORD", BEFORE, ())

    response = join(capi, challenge_id, "mate")

    assert response.json()["countsFromNextPlan"] is True
    assert plan_of(seed, challenge_id, mate) is None


def test_연결_전에_먹은_통은_사진_없이도_먹은_통_수와_달력에_셈(capi, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("EATEN", "EATEN", "UNDECIDED"), menu_names=("제육",))
    history(seed, plan_id, 1, EAT_TIME)
    history(seed, plan_id, 2, datetime(2026, 12, 12, 3, 0, tzinfo=UTC))

    challenge_id = create(capi).json()["challenge"]["challengeId"]

    board = capi.get(f"{BASE}/challenges/{challenge_id}/progress", "host").json()
    me = board["participants"][0]
    assert (me["madeCount"], me["eatenCount"], me["photoCount"]) == (3, 2, 0)
    calendar = capi.get(f"{BASE}/challenges/{challenge_id}/calendar", "host").json()
    assert sum(day["eatenCount"] for day in calendar["days"]) == 2


def test_연결_뒤_새_먹음은_사진이_필수이고_이미_먹은_통의_먹음_누름은_그대로_통과(capi, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("EATEN", "UNDECIDED", "UNDECIDED"))
    create(capi)
    body = {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": "2026-12-12T09:00:00+09:00"}

    same = capi.post(f"{BASE}/plans/{plan_id}/containers/1/status-changes", "host", "key-eat-000001", body)
    new = capi.post(f"{BASE}/plans/{plan_id}/containers/2/status-changes", "host", "key-eat-000002", body)

    assert same.status_code == 200 and same.json()["alreadyApplied"] is True
    assert new.status_code == 409 and new.json()["code"] == "PHOTO_REQUIRED"


def test_이미_먹은_통에_사진을_올려도_처음_먹음_시각_날짜_이력은_그대로(capi, capp, seed, photo_dir):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("EATEN", "UNDECIDED"))
    history(seed, plan_id, 1, EAT_TIME)
    create(capi)

    response = upload(capp, "host", plan_id, 1, make_jpeg(), fields={"pressedAt": "2026-12-12T09:00:00+09:00"})

    assert response.status_code == 200, response.text
    assert response.json()["container"]["status"] == "EATEN" and response.json()["alreadyApplied"] is True
    rows = seed.rows(
        "select before_status, after_status, pressed_at from prep.container_status_histories where plan_id = :p",
        p=plan_id,
    )
    assert [(r.before_status, r.after_status, r.pressed_at) for r in rows] == [("UNDECIDED", "EATEN", EAT_TIME)]
    assert seed.scalar("select count(*) from prep.challenge_photos where plan_id = :p", p=plan_id) == 1
    today = capi.get(f"{BASE}/today", "host").json()["plan"]["containers"]
    assert today[0]["checkedDate"] == "2026-12-11"


def test_오늘_응답은_통마다_반에_올린_사진_번호를_주고_없으면_null(capi, capp, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("EATEN", "EATEN", "UNDECIDED"))
    create(capi)
    assert upload(capp, "host", plan_id, 1, make_jpeg()).status_code == 200
    photo_id = seed.scalar("select photo_id from prep.challenge_photos where plan_id = :p", p=plan_id)

    containers = capi.get(f"{BASE}/today", "host").json()["plan"]["containers"]

    assert [c["challengePhotoId"] for c in containers] == [photo_id, None, None]


def test_챌린지_밖_판은_사진이_있어도_번호가_null(capi, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", BEFORE, ("EATEN",))
    run(
        seed,
        "insert into prep.challenge_photos (member_id, plan_id, container_id, storage_key, byte_size, width, height)"
        " values (:m, :p, 1, :k, 10, 5, 5)",
        m=host,
        p=plan_id,
        k=STORAGE_KEY,
    )

    containers = capi.get(f"{BASE}/today", "host").json()["plan"]["containers"]

    assert containers[0]["challengePhotoId"] is None


def test_그만둔_챌린지에_묶였던_판은_새_챌린지_참가로_옮겨지고_옛_참가는_비워짐(capi, seed):
    host = member(seed, "host", "한솔")
    mate = member(seed, "mate", "하나")
    old_id = challenge_row(seed, date(2026, 12, 10), date(2026, 12, 16), mate, code="OLDCODE")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("EATEN", "UNDECIDED"), menu_names=("비밀제육",))
    bind(seed, old_id, host, plan_id, status="QUIT")
    bind(seed, old_id, mate)

    new_id = create(capi).json()["challenge"]["challengeId"]

    assert plan_of(seed, new_id, host) == plan_id
    assert plan_of(seed, old_id, host) is None
    old_board = capi.get(f"{BASE}/challenges/{old_id}/progress", "mate")
    assert [p["nickname"] for p in old_board.json()["participants"]] == ["하나"]
    assert "비밀제육" not in capi.get(f"{BASE}/challenges/{old_id}/calendar", "mate").text


def test_참여_중_다른_참가에_묶인_판은_옮기지_않음(capi, seed):
    host = member(seed, "host", "한솔")
    old_id = challenge_row(seed, date(2026, 12, 1), date(2026, 12, 11), host, code="OLDCODE")
    plan_id = seed.plan(host, "IN_PROGRESS", OVERLAP, ("UNDECIDED",))
    bind(seed, old_id, host, plan_id)  # 기간이 끝났어도 JOINED

    new_id = create(capi).json()["challenge"]["challengeId"]

    assert plan_of(seed, old_id, host) == plan_id
    assert plan_of(seed, new_id, host) is None


def test_연결_안_된_판의_메뉴_이름과_사진은_같은_반에_새지_않음(capi, seed):
    host = member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    plan_id = seed.plan(host, "IN_PROGRESS", BEFORE, ("EATEN", "EATEN"), menu_names=("몰래제육", "몰래두부"))
    run(
        seed,
        "insert into prep.challenge_photos (member_id, plan_id, container_id, storage_key, byte_size, width, height)"
        " values (:m, :p, 1, :k, 10, 5, 5)",
        m=host,
        p=plan_id,
        k=STORAGE_KEY,
    )
    challenge_id = create(capi).json()["challenge"]["challengeId"]
    join(capi, challenge_id, "mate")

    for path in ("progress", "calendar", "photos"):
        response = capi.get(f"{BASE}/challenges/{challenge_id}/{path}", "mate")
        assert response.status_code == 200, (path, response.text)
        assert "몰래" not in response.text
    board = capi.get(f"{BASE}/challenges/{challenge_id}/progress", "mate").json()
    assert all(p["eatenCount"] == 0 for p in board["participants"])
