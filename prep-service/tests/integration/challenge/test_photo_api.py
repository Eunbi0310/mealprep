"""사진 P32·P33·P34, 탈퇴 사진 폴더, 아침 작업 챌린지 기간 끝남 시험 (TC-123 ~ TC-135, 별도 시험 DB)."""

import io
import json
from datetime import UTC, date, datetime, timedelta

import pytest
from challenge_support import bind, challenge_row, make_jpeg, make_png, upload
from PIL import Image
from sqlalchemy import text

from mealprep.prep.shared.db import DatabaseSessionFactory, build_engine
from mealprep.prep.worker.__main__ import build_morning_runner

pytestmark = pytest.mark.integration
BASE = "/api/prep"
NOW_ISO = "2026-12-12T00:00:00+00:00"


def run(seed, sql, **params):
    """표 한 줄 바로 고침."""
    seed.session.rollback()
    seed.session.execute(text(sql), params)
    seed.session.commit()


def setup_bound(
    seed, sub="host", nickname="한솔", statuses=("UNDECIDED", "UNDECIDED"), code="ABCD23", challenge_id=None
):
    """챌린지(12-13 ~ 12-19)에 묶인 진행 중 판. (member_id, challenge_id, plan_id)."""
    member_id = seed.member(sub, login_id=f"id_{sub}", nickname=nickname)
    plan_id = seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 13), date(2026, 12, 14)], statuses)
    if challenge_id is None:
        challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), member_id, code=code)
    bind(seed, challenge_id, member_id, plan_id)
    return member_id, challenge_id, plan_id


def stored_files(photo_dir):
    return sorted(photo_dir.rglob("*.jpg"))


# ---------------------------------------------------------------- P32 올리기


def test_올리면_먹음이_되고_파일은_해시_폴더_uuid_jpg로_저장_EXIF는_없음(capp, seed, photo_dir):
    _, _, plan_id = setup_bound(seed)
    exif = Image.Exif()
    exif[0x010F] = "SomeCamera"
    buffer = io.BytesIO()
    Image.new("RGB", (600, 400), (10, 20, 30)).save(buffer, format="JPEG", exif=exif)

    response = upload(capp, "host", plan_id, 1, buffer.getvalue())

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["container"]["status"] == "EATEN" and body["alreadyApplied"] is False
    files = stored_files(photo_dir)
    assert len(files) == 1
    assert len(files[0].parent.name) == 32 and files[0].parent.name != "host"
    saved = Image.open(files[0])
    assert saved.format == "JPEG" and not saved.getexif()
    row = seed.rows("select storage_key, byte_size, width, height from prep.challenge_photos")[0]
    assert row.storage_key == f"{files[0].parent.name}/{files[0].name}"
    assert (row.width, row.height, row.byte_size) == (600, 400, files[0].stat().st_size)
    assert seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id) == 1


def test_이미_먹음인_통에_다시_올리면_사진만_바뀌고_파일_한_장(capp, seed, photo_dir):
    _, _, plan_id = setup_bound(seed)
    upload(capp, "host", plan_id, 1, make_jpeg(color=(1, 1, 1)))
    first = stored_files(photo_dir)[0].name

    again = upload(capp, "host", plan_id, 1, make_jpeg(color=(250, 250, 250)))

    assert again.status_code == 200 and again.json()["alreadyApplied"] is True
    files = stored_files(photo_dir)
    assert len(files) == 1 and files[0].name != first
    assert seed.scalar("select count(*) from prep.challenge_photos") == 1
    assert seed.scalar("select count(*) from prep.container_status_histories where plan_id = :p", p=plan_id) == 1


def test_1MB를_넘으면_413_PHOTO_TOO_LARGE이고_상태도_파일도_안_바뀜(capp, seed, photo_dir):
    _, _, plan_id = setup_bound(seed)
    big = make_jpeg(1080, 1080)
    big += b"\0" * (1_048_576 + 1 - len(big))

    response = upload(capp, "host", plan_id, 1, big)

    assert response.status_code == 413
    assert response.json()["code"] == "PHOTO_TOO_LARGE"
    assert stored_files(photo_dir) == []
    assert (
        seed.scalar("select status from prep.containers where plan_id = :p and container_id = 1", p=plan_id)
        == "UNDECIDED"
    )


def test_JPEG가_아니면_415_PHOTO_TYPE_NOT_ALLOWED(capp, seed, photo_dir):
    _, _, plan_id = setup_bound(seed)

    by_label = upload(capp, "host", plan_id, 1, make_jpeg(), content_type="image/png")
    by_bytes = upload(capp, "host", plan_id, 1, make_png(), content_type="image/jpeg")
    garbage = upload(capp, "host", plan_id, 1, b"not an image at all")

    assert [r.status_code for r in (by_label, by_bytes, garbage)] == [415, 415, 415]
    assert {r.json()["code"] for r in (by_label, by_bytes, garbage)} == {"PHOTO_TYPE_NOT_ALLOWED"}
    assert stored_files(photo_dir) == []


def test_긴_쪽이_1080을_넘으면_400_VALIDATION_ERROR(capp, seed):
    _, _, plan_id = setup_bound(seed)

    response = upload(capp, "host", plan_id, 1, make_jpeg(1081, 100))

    assert response.status_code == 400 and response.json()["code"] == "VALIDATION_ERROR"
    assert make_jpeg(1080, 100)  # 경계 1080은 받음
    assert upload(capp, "host", plan_id, 1, make_jpeg(1080, 100)).status_code == 200


@pytest.mark.parametrize(
    "fields",
    [{"method": "NOPE"}, {"pressedAt": "어제"}, {"screenOpenedAt": "x"}],
    ids=["방법 틀림", "시각 틀림", "열린 시각 틀림"],
)
def test_글_칸이_틀리면_400(capp, seed, fields):
    _, _, plan_id = setup_bound(seed)

    response = upload(capp, "host", plan_id, 1, make_jpeg(), fields=fields)

    assert response.status_code == 400 and response.json()["code"] == "VALIDATION_ERROR"


def test_사진_칸이_없으면_400(capp, seed):
    _, _, plan_id = setup_bound(seed)

    response = upload(capp, "host", plan_id, 1, None)

    assert response.status_code == 400 and response.json()["code"] == "VALIDATION_ERROR"


def test_챌린지_판이_아니면_409_NOT_CHALLENGE_PLAN(capp, seed, photo_dir):
    member_id = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 13)], ("UNDECIDED",))

    response = upload(capp, "host", plan_id, 1, make_jpeg())

    assert response.status_code == 409 and response.json()["code"] == "NOT_CHALLENGE_PLAN"
    assert stored_files(photo_dir) == []


def test_남의_판이나_없는_통은_404(capp, seed):
    _, _, plan_id = setup_bound(seed)
    seed.member("other", login_id="id_other", nickname="남남")

    assert upload(capp, "other", plan_id, 1, make_jpeg()).status_code == 404
    assert upload(capp, "host", plan_id, 9, make_jpeg()).status_code == 404


def test_사진_올리기는_본문이_너무_크면_읽기_전에_413(capp, seed):
    _, _, plan_id = setup_bound(seed)
    huge = make_jpeg() + b"\0" * (2 * 1024 * 1024)

    response = upload(capp, "host", plan_id, 1, huge)

    assert response.status_code == 413


# ---------------------------------------------------------------- P33 목록·P34 한 장


def test_사진_목록은_참여자만_최신순이고_먹음_상태_통만_보임(capp, capi, seed):
    _, challenge_id, host_plan = setup_bound(seed, statuses=("UNDECIDED", "UNDECIDED", "UNDECIDED"))
    _, _, mate_plan = setup_bound(seed, sub="mate", nickname="하나", challenge_id=challenge_id)
    seed.member("out", login_id="id_out", nickname="밖밖")
    for container_id in (1, 2):
        assert upload(capp, "host", host_plan, container_id, make_jpeg()).status_code == 200
    assert upload(capp, "mate", mate_plan, 1, make_jpeg()).status_code == 200
    # 한 장은 안 먹음으로 되돌아가면 목록에서 빠짐 (D-69)
    run(seed, "update prep.containers set status = 'NOT_EATEN' where plan_id = :p and container_id = 2", p=host_plan)

    listed = capi.get(f"{BASE}/challenges/{challenge_id}/photos", "mate")

    assert listed.status_code == 200
    photos = listed.json()["photos"]
    assert [(p["nickname"], p["isMe"]) for p in photos] == [("하나", True), ("한솔", False)]
    assert listed.json()["nextCursor"] is None
    assert capi.get(f"{BASE}/challenges/{challenge_id}/photos", "out").status_code == 404


def test_사진_목록_쪽_나누기와_닉네임_걸러내기(capp, capi, seed):
    _, challenge_id, host_plan = setup_bound(seed, statuses=("UNDECIDED",) * 3)
    for container_id in (1, 2, 3):
        upload(capp, "host", host_plan, container_id, make_jpeg())

    first = capi.get(f"{BASE}/challenges/{challenge_id}/photos?limit=2", "host").json()
    second = capi.get(f"{BASE}/challenges/{challenge_id}/photos?limit=2&cursor={first['nextCursor']}", "host").json()
    none = capi.get(f"{BASE}/challenges/{challenge_id}/photos?nickname=없는닉", "host").json()
    mine = capi.get(f"{BASE}/challenges/{challenge_id}/photos?nickname=한솔", "host").json()

    assert len(first["photos"]) == 2 and first["nextCursor"] is not None
    assert len(second["photos"]) == 1 and second["nextCursor"] is None
    ids = [p["photoId"] for p in first["photos"] + second["photos"]]
    assert ids == sorted(ids, reverse=True) and len(set(ids)) == 3
    assert none["photos"] == [] and len(mine["photos"]) == 3
    assert capi.get(f"{BASE}/challenges/{challenge_id}/photos?limit=0", "host").status_code == 400


def test_사진_한_장은_보이는_사진만_나머지는_모두_404_PHOTO_NOT_FOUND(capp, capi, seed):
    _, challenge_id, host_plan = setup_bound(seed)
    other_member, other_challenge, _ = setup_bound(seed, sub="mate", nickname="하나", code="OTHER2")
    upload(capp, "host", host_plan, 1, make_jpeg())
    photo_id = seed.scalar("select photo_id from prep.challenge_photos")
    seed.member("out", login_id="id_out", nickname="밖밖")

    assert capi.get(f"{BASE}/challenges/{challenge_id}/photos/{photo_id}", "host").status_code == 200
    for sub, cid, pid in (
        ("out", challenge_id, photo_id),  # 참여자 아님
        ("mate", other_challenge, photo_id),  # 다른 반에서 본 번호
        ("host", challenge_id, photo_id + 99),  # 없는 번호
    ):
        response = capi.get(f"{BASE}/challenges/{cid}/photos/{pid}", sub)
        assert response.status_code == 404 and response.json()["code"] == "PHOTO_NOT_FOUND", (sub, cid, pid)
    run(seed, "update prep.containers set status = 'NOT_EATEN' where plan_id = :p and container_id = 1", p=host_plan)
    assert capi.get(f"{BASE}/challenges/{challenge_id}/photos/{photo_id}", "host").status_code == 404
    assert other_member


def test_그만둔_사람의_사진은_다른_사람에게_안_보임(capp, capi, seed):
    _, challenge_id, host_plan = setup_bound(seed)
    _, _, mate_plan = setup_bound(seed, sub="mate", nickname="하나", challenge_id=challenge_id)
    upload(capp, "mate", mate_plan, 1, make_jpeg())
    capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "mate")

    listed = capi.get(f"{BASE}/challenges/{challenge_id}/photos", "host").json()

    assert listed["photos"] == []
    assert host_plan


# ---------------------------------------------------------------- 탈퇴 사진 폴더 (TC-134)


def test_탈퇴하면_사진_폴더도_지워지고_204(capp, seed, photo_dir):
    _, _, plan_id = setup_bound(seed)
    upload(capp, "host", plan_id, 1, make_jpeg())
    assert len(stored_files(photo_dir)) == 1

    response = capp.delete(f"{BASE}/members/me", headers={"X-Mealprep-User-Sub": "host"})

    assert response.status_code == 204
    assert stored_files(photo_dir) == []
    assert [p for p in photo_dir.iterdir() if p.is_dir()] == []
    assert seed.scalar("select count(*) from prep.challenge_photos") == 0


# ---------------------------------------------------------------- 아침 작업 기간 끝남


@pytest.fixture
def morning_runner(make_prep_settings, migrated_database_url, clock, photo_dir, clean_challenges):
    """아침 작업 실행 틀 (고정 시계)."""
    with clean_challenges.begin() as connection:
        connection.execute(
            text(
                "update prep.job_records set locked_at = null, last_success_date = null, last_success_at = null,"
                " last_failed_steps = '{}', last_counts = '{}'::jsonb"
            )
        )
    settings = make_prep_settings(database_url=migrated_database_url, photo_storage_dir=photo_dir)
    factory = DatabaseSessionFactory(build_engine(settings))
    yield build_morning_runner(settings, factory, clock)
    factory.dispose()


def test_기간이_끝난_참가에_끝남_기록이_한_번만_남고_판_상태로_갈래가_나뉨(seed, morning_runner):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    mate = seed.member("mate", login_id="id_mate", nickname="하나")
    third = seed.member("third", login_id="id_third", nickname="셋셋")
    challenge_id = challenge_row(seed, date(2026, 12, 1), date(2026, 12, 7), host)
    bind(seed, challenge_id, host)  # 판 없음
    bind(seed, challenge_id, mate, seed.ended_plan(mate, ["EATEN"], date(2026, 12, 7)))  # 판 끝남
    bind(seed, challenge_id, third, seed.plan(third, "IN_PROGRESS", [date(2026, 12, 13)], ["UNDECIDED"]))  # 진행 중

    first = morning_runner.run()

    assert first.exit_code == 0
    outcomes = sorted(r.outcome for r in seed.rows("select outcome from prep.challenge_period_ends"))
    assert outcomes == ["COMPLETION_KEPT", "JUDGED_ON_PLAN_END", "NOT_COMPLETED"]
    run(seed, "update prep.job_records set last_success_date = null, last_success_at = null, locked_at = null")
    morning_runner.run()
    assert seed.scalar("select count(*) from prep.challenge_period_ends") == 3


def test_판이_끝날_때_빈칸이_0개이면_참가에_완주가_남음(seed, morning_runner):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", [date(2026, 12, 10), date(2026, 12, 11)], ["EATEN", "NOT_EATEN"])
    challenge_id = challenge_row(seed, date(2026, 12, 5), date(2026, 12, 11), host)
    bind(seed, challenge_id, host, plan_id)

    morning_runner.run()

    assert seed.scalar("select status from prep.plans where plan_id = :p", p=plan_id) == "ENDED"
    assert seed.scalar("select completed from prep.challenge_participations") is True


# ---------------------------------------------------------------- P02 지난 판 목록 (F-3, endDate)


def ended_with_result(seed, member_id, statuses, ended_on, menus=()):
    """끝난 판 + 판 결과 줄 (판 끝 판정이 하는 일을 시험 준비로 대신)."""
    meal_dates = [ended_on - timedelta(days=n) for n in range(len(statuses) - 1, -1, -1)]
    plan_id = seed.plan(
        member_id, "ENDED", meal_dates, statuses, menu_names=menus, ended_at=datetime(2026, 12, 12, tzinfo=UTC)
    )
    numbers = json.dumps(
        {
            "made_count": len(statuses),
            "eaten_count": statuses.count("EATEN"),
            "not_eaten_count": statuses.count("NOT_EATEN"),
            "safe_discard_count": 0,
            "blank_count": statuses.count("UNDECIDED"),
            "completion_rate": statuses.count("EATEN") / len(statuses),
        }
    )
    run(
        seed,
        "insert into prep.plan_results (plan_id, member_id, ended_date, no_container_record, all_checked_in_time,"
        " includes_fill, confirmed_numbers, latest_numbers) values (:p, :m, :d, false, false, false,"
        " cast(:n as jsonb), cast(:n as jsonb))",
        p=plan_id,
        m=member_id,
        d=ended_on,
        n=numbers,
    )
    return plan_id


def test_P02_끝난_판만_본인_것을_시작_날_최근_순으로_endDate까지(capp, seed, prep_api_schema):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    other = seed.member("other", login_id="id_other", nickname="남남")
    older = ended_with_result(seed, host, ["EATEN", "NOT_EATEN"], date(2026, 12, 3), ["카레", "카레"])
    newer = ended_with_result(seed, host, ["EATEN"] * 3, date(2026, 12, 9), ["제육", "카레", "제육"])
    seed.plan(host, "IN_PROGRESS", [date(2026, 12, 13)], ["UNDECIDED"])
    ended_with_result(seed, other, ["EATEN"], date(2026, 12, 10))

    response = capp.get(f"{BASE}/plans?status=ended", headers={"X-Mealprep-User-Sub": "host"})

    assert response.status_code == 200
    body = response.json()
    assert prep_api_schema("EndedPlanListResponse", body) == []
    assert [p["planId"] for p in body["plans"]] == [newer, older]
    first = body["plans"][0]
    assert first["endDate"] == "2026-12-09"
    assert first["startDate"] == "2026-12-07"
    assert first["menuNames"] == ["제육", "카레"]
    assert (first["madeCount"], first["eatenCount"]) == (3, 3)
    assert (body["plans"][1]["madeCount"], body["plans"][1]["eatenCount"]) == (2, 1)


def test_P02_판이_없으면_빈_목록이고_status가_ended가_아니거나_없으면_400(capp, seed):
    seed.member("host", login_id="id_host", nickname="한솔")
    headers = {"X-Mealprep-User-Sub": "host"}

    assert capp.get(f"{BASE}/plans?status=ended", headers=headers).json() == {"plans": []}
    assert capp.get(f"{BASE}/plans?status=active", headers=headers).status_code == 400
    assert capp.get(f"{BASE}/plans", headers=headers).status_code == 400
    assert capp.get(f"{BASE}/plans?status=ended", headers={"X-Mealprep-User-Sub": "nobody"}).status_code == 401
