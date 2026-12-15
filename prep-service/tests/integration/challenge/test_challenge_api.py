"""챌린지 P24 ~ P27·P30·P31 + P06 묶기·판 끝 완주·P11 사진 규칙·반 화면 시험 (TC-115 ~ TC-135, 별도 시험 DB)."""

from datetime import date

import pytest
from challenge_support import bind, challenge_row, make_jpeg, upload
from sqlalchemy import text

pytestmark = pytest.mark.integration
BASE = "/api/prep"
ERROR_KEYS = {"code", "message", "details", "context"}


def schema_errors(check, name, body):
    """명세 검사 (allOf 스키마는 검사 도구가 맨 위 칸 목록을 못 읽어 \"명세에 없는 칸\" 알림은 뺌)."""
    return [error for error in check(name, body) if not error.endswith("명세에 없는 칸")]


def run(seed, sql, **params):
    """표 한 줄 바로 고침 (확정까지)."""
    seed.session.rollback()
    seed.session.execute(text(sql), params)
    seed.session.commit()


def create(api, sub="host", key="key-create-0001", **body):
    """P30 부르기 (2026-12-12 오늘 기준 시작일 12-13)."""
    payload = {"startDate": "2026-12-13", "days": 7}
    payload.update(body)
    return api.post(f"{BASE}/challenges", sub, key, payload)


def board(api, challenge_id, sub):
    """P26 부르기."""
    return api.get(f"{BASE}/challenges/{challenge_id}/progress", sub)


def member(seed, sub, nickname):
    """회원 계정 하나."""
    return seed.member(sub, login_id=f"id_{sub}", nickname=nickname)


# ---------------------------------------------------------------- P30 만들기


def test_만들기는_201과_초대_번호_끝날_만든_사람_참가_한_줄(capi, seed, prep_api_schema):
    member(seed, "host", "한솔")

    response = create(capi)

    assert response.status_code == 201
    body = response.json()
    assert schema_errors(prep_api_schema, "CreateChallengeResponse", body) == []
    challenge = body["challenge"]
    assert challenge["endDate"] == "2026-12-19"
    assert challenge["days"] == 7
    assert challenge["name"] == "우리 반 7일 완주 챌린지"
    assert challenge["hostNickname"] == "한솔"
    assert challenge["joined"] is True and challenge["participantCount"] == 1
    assert len(challenge["inviteCode"]) == 6
    assert body["countsFromNextPlan"] is False and body["alreadyApplied"] is False
    assert seed.scalar("select count(*) from prep.challenge_participations where status = 'JOINED'") == 1


def test_같은_멱등_키로_다시_보내면_같은_챌린지를_200으로_돌려줌(capi, seed):
    member(seed, "host", "한솔")
    first = create(capi).json()

    again = create(capi)

    assert again.status_code == 200
    assert again.json()["alreadyApplied"] is True
    assert again.json()["challenge"]["challengeId"] == first["challenge"]["challengeId"]
    assert seed.scalar("select count(*) from prep.challenges") == 1


def test_체험판은_403_MEMBER_ACCOUNT_REQUIRED(capi, seed):
    seed.member("trial-1")

    response = create(capi, sub="trial-1")

    assert response.status_code == 403
    assert response.json()["code"] == "MEMBER_ACCOUNT_REQUIRED"
    assert set(response.json()) == ERROR_KEYS


@pytest.mark.parametrize(
    "payload",
    [
        {"days": 0},
        {"days": 15},
        {"startDate": "2026-12-11"},
        {"startDate": "2027-01-12"},
        {"days": "7"},
        {"name": "가가" * 41},
        {"name": ""},
        {"name": "   "},
    ],
    ids=["0일", "15일", "어제", "31일 뒤", "글자 일수", "긴 이름", "빈 이름", "공백만 이름"],
)
def test_만들기_입력_범위_밖은_400(capi, seed, payload):
    member(seed, "host", "한솔")

    response = create(capi, **payload)

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert seed.scalar("select count(*) from prep.challenges") == 0


def test_일수를_안_보내면_7일이고_14일도_받음(capi, seed):
    member(seed, "host", "한솔")
    member(seed, "host2", "두리")

    assert (
        capi.post(f"{BASE}/challenges", "host", "key-create-0002", {"startDate": "2026-12-13"}).json()["challenge"][
            "days"
        ]
        == 7
    )
    response = create(capi, sub="host2", key="key-create-0003", days=14)
    assert response.status_code == 201
    assert response.json()["challenge"]["endDate"] == "2026-12-26"


def test_진행_중_챌린지가_있으면_만들기도_409_CHALLENGE_ALREADY_JOINED(capi, seed):
    member(seed, "host", "한솔")
    first = create(capi).json()["challenge"]["challengeId"]

    response = create(capi, key="key-create-0009")

    assert response.status_code == 409
    assert response.json()["code"] == "CHALLENGE_ALREADY_JOINED"
    assert response.json()["context"]["challengeId"] == first


# ---------------------------------------------------------------- P24 초대 번호 찾기


def test_초대_번호는_소문자_빈칸_하이픈이_섞여도_찾음(capi, seed, prep_api_schema):
    member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    code = create(capi).json()["challenge"]["inviteCode"]
    messy = f" {code[:3].lower()}-{code[3:].lower()} "

    response = capi.get(f"{BASE}/challenge-invites/{messy}", "mate")

    assert response.status_code == 200
    assert prep_api_schema("ChallengeSummary", response.json()) == []
    assert response.json()["inviteCode"] == code and response.json()["joined"] is False


def test_없는_초대_번호는_404_CHALLENGE_NOT_FOUND(capi, seed):
    member(seed, "mate", "하나")

    response = capi.get(f"{BASE}/challenge-invites/ZZZZZZ", "mate")

    assert response.status_code == 404
    assert response.json()["code"] == "CHALLENGE_NOT_FOUND"


# ---------------------------------------------------------------- P25 참여


def test_참여는_201이고_같은_키_다시는_200_이미_반영됨(capi, seed, prep_api_schema):
    member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    challenge_id = create(capi).json()["challenge"]["challengeId"]

    first = capi.post(f"{BASE}/challenges/{challenge_id}/participants", "mate", "key-join-00001", None)
    again = capi.post(f"{BASE}/challenges/{challenge_id}/participants", "mate", "key-join-00001", None)

    assert first.status_code == 201
    assert schema_errors(prep_api_schema, "JoinChallengeResponse", first.json()) == []
    assert first.json()["countsFromNextPlan"] is False
    assert again.status_code == 200 and again.json()["alreadyApplied"] is True
    assert seed.scalar("select count(*) from prep.challenge_participations") == 2


def test_다른_키로_이미_참여한_반에_또_참여해도_줄은_하나뿐(capi, seed):
    member(seed, "host", "한솔")
    challenge_id = create(capi).json()["challenge"]["challengeId"]

    again = capi.post(f"{BASE}/challenges/{challenge_id}/participants", "host", "key-join-00002", None)

    assert again.status_code == 201 and again.json()["alreadyApplied"] is False
    assert seed.scalar("select count(*) from prep.challenge_participations") == 1


def test_다른_반에_참여_중이면_409이고_끝난_반은_막지_않음(capi, seed):
    host = member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    first = create(capi).json()["challenge"]["challengeId"]
    capi.post(f"{BASE}/challenges/{first}/participants", "mate", "key-join-00003", None)
    other = challenge_row(seed, date(2026, 12, 14), date(2026, 12, 20), host, code="OTHER2")

    blocked = capi.post(f"{BASE}/challenges/{other}/participants", "mate", "key-join-00004", None)
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "CHALLENGE_ALREADY_JOINED"
    assert blocked.json()["context"]["challengeId"] == first

    # 첫 반이 끝난 날(12-20 이후)이면 막지 않음: 끝난 반으로 바꿔 둠
    run(
        seed,
        "update prep.challenges set start_date = '2026-12-05', end_date = '2026-12-11' where challenge_id = :c",
        **{"c": first},
    )
    allowed = capi.post(f"{BASE}/challenges/{other}/participants", "mate", "key-join-00005", None)
    assert allowed.status_code == 201


def test_끝난_반에_참여하면_409_CHALLENGE_ENDED(capi, seed):
    host = member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    ended = challenge_row(seed, date(2026, 12, 1), date(2026, 12, 7), host)

    response = capi.post(f"{BASE}/challenges/{ended}/participants", "mate", "key-join-00006", None)

    assert response.status_code == 409
    assert response.json()["code"] == "CHALLENGE_ENDED"


def test_체험판은_참여도_403(capi, seed):
    member(seed, "host", "한솔")
    seed.member("trial-1")
    challenge_id = create(capi).json()["challenge"]["challengeId"]

    response = capi.post(f"{BASE}/challenges/{challenge_id}/participants", "trial-1", "key-join-00007", None)

    assert response.status_code == 403
    assert response.json()["code"] == "MEMBER_ACCOUNT_REQUIRED"


def test_없는_반에_참여하면_404(capi, seed):
    member(seed, "mate", "하나")

    response = capi.post(f"{BASE}/challenges/9999/participants", "mate", "key-join-00008", None)

    assert response.status_code == 404
    assert response.json()["code"] == "CHALLENGE_NOT_FOUND"


# ---------------------------------------------------------------- P31 내 목록


def test_내_목록은_참여_중인_반과_기간_상태(capi, seed, prep_api_schema):
    member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    create(capi)

    mine = capi.get(f"{BASE}/challenges", "host")
    none = capi.get(f"{BASE}/challenges", "mate")

    assert mine.status_code == 200
    assert prep_api_schema("MyChallengeListResponse", mine.json()) == []
    assert [c["periodStatus"] for c in mine.json()["challenges"]] == ["BEFORE_START"]
    assert none.json() == {"challenges": []}


# ---------------------------------------------------------------- P06 묶기 (TC-119 ~ TC-121)


def start_plan(api, sub, key, dates=("2026-12-13", "2026-12-14", "2026-12-15")):
    return api.post(
        f"{BASE}/plans",
        sub,
        key,
        {"mealDates": list(dates), "confirmedContainerCount": 5, "suggestedContainerCount": 5, "guideRuleNo": 1},
    )


def test_참여_뒤_첫_판_시작이_챌린지에_묶이고_오늘_화면에_사진_필수가_보임(capi, seed, prep_api_schema):
    member(seed, "host", "한솔")
    challenge_id = create(capi).json()["challenge"]["challengeId"]

    started = start_plan(capi, "host", "key-plan-00001")

    assert started.status_code == 201 and started.json()["memberCreated"] is False
    plan_id = started.json()["planId"]
    assert seed.scalar("select plan_id from prep.challenge_participations") == plan_id
    today = capi.get(f"{BASE}/today", "host")
    assert prep_api_schema("TodayResponse", today.json()) == []
    assert today.json()["challengeId"] == challenge_id
    assert today.json()["challengePhotoRequired"] is True


def test_첫_먹을_날이_기간_밖이면_묶지_않음(capi, seed):
    member(seed, "host", "한솔")
    create(capi)

    start_plan(capi, "host", "key-plan-00002", dates=("2026-12-12", "2026-12-13"))

    assert seed.scalar("select plan_id from prep.challenge_participations") is None


def test_판_시작은_회원을_만들지_않고_없는_회원은_401(capi, seed):
    response = start_plan(capi, "nobody", "key-plan-00003")

    assert response.status_code == 401
    assert response.json()["code"] == "MEMBER_NOT_FOUND"
    assert seed.scalar("select count(*) from prep.members") == 0


def test_이미_묶인_참가는_두번째_판_시작이_다시_묶지_않음(capi, seed):
    member(seed, "host", "한솔")
    create(capi)
    first = start_plan(capi, "host", "key-plan-00004").json()["planId"]
    run(seed, "update prep.plans set status = 'ENDED', ended_at = now()")

    second = start_plan(capi, "host", "key-plan-00005", dates=("2026-12-16", "2026-12-17"))

    assert second.status_code == 201
    assert seed.scalar("select plan_id from prep.challenge_participations") == first


# ---------------------------------------------------------------- P11·P18 사진 규칙 (TC-123, TC-130)


def bound_plan(seed, statuses=("UNDECIDED", "UNDECIDED"), plan_status="IN_PROGRESS"):
    """12-13 시작 챌린지에 묶인 판 (host)."""
    host = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(host, plan_status, [date(2026, 12, 13), date(2026, 12, 14)], statuses)
    challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), host)
    bind(seed, challenge_id, host, plan_id)
    return host, challenge_id, plan_id


def eat(api, plan_id, container_id, key, sub="host"):
    return api.post(
        f"{BASE}/plans/{plan_id}/containers/{container_id}/status-changes",
        sub,
        key,
        {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": "2026-12-12T09:00:00+09:00"},
    )


def test_챌린지_판에서_사진_없이_먹음은_409_PHOTO_REQUIRED(capi, seed):
    _, _, plan_id = bound_plan(seed)

    response = eat(capi, plan_id, 1, "key-eat-000001")

    assert response.status_code == 409
    assert response.json()["code"] == "PHOTO_REQUIRED"
    assert response.json()["context"] == {"containerIds": [1]}
    assert (
        seed.scalar("select status from prep.containers where plan_id = :p and container_id = 1", p=plan_id)
        == "UNDECIDED"
    )


def test_챌린지_판이어도_안_먹음은_사진_없이_됨(capi, seed):
    _, _, plan_id = bound_plan(seed)

    response = capi.post(
        f"{BASE}/plans/{plan_id}/containers/1/status-changes",
        "host",
        "key-eat-000002",
        {"newStatus": "NOT_EATEN", "method": "AT_THE_TIME", "pressedAt": "2026-12-12T09:00:00+09:00"},
    )

    assert response.status_code == 200


def test_챌린지에_안_묶인_판은_사진_없이_먹음(capi, seed):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", [date(2026, 12, 13)], ("UNDECIDED",))

    assert eat(capi, plan_id, 1, "key-eat-000003").status_code == 200


def test_그만둔_참가의_판은_사진_규칙이_풀림(capi, seed):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.plan(host, "IN_PROGRESS", [date(2026, 12, 13)], ("UNDECIDED",))
    challenge_id = challenge_row(seed, date(2026, 12, 13), date(2026, 12, 19), host)
    bind(seed, challenge_id, host, plan_id, status="QUIT")

    assert eat(capi, plan_id, 1, "key-eat-000004").status_code == 200


def test_빈칸_메우기도_사진_없는_먹음은_409(capi, seed):
    host = seed.member("host", login_id="id_host", nickname="한솔")
    plan_id = seed.ended_plan(host, ["EATEN", "UNDECIDED"], date(2026, 12, 11))
    challenge_id = challenge_row(seed, date(2026, 12, 5), date(2026, 12, 11), host)
    bind(seed, challenge_id, host, plan_id)

    response = capi.post(
        f"{BASE}/plans/{plan_id}/blank-fills",
        "host",
        "key-fill-00001",
        {"fills": [{"containerId": 2, "newStatus": "EATEN"}]},
    )

    assert response.status_code == 409
    assert response.json()["code"] == "PHOTO_REQUIRED"
    assert response.json()["context"] == {"containerIds": [2]}


# ---------------------------------------------------------------- P26·P27 반 화면과 그만두기 (TC-122 ~ TC-134)


def test_반_화면은_완료율_먹은_통_순으로_순위를_매기고_같으면_같은_순위(capi, seed, prep_api_schema):
    host = member(seed, "host", "한솔")
    a = member(seed, "a", "가가")
    b = member(seed, "b", "나나")
    c = member(seed, "c", "다다")
    d = member(seed, "d", "라라")
    challenge_id = challenge_row(seed, date(2026, 12, 8), date(2026, 12, 14), host)
    for who, statuses in (
        (host, ["EATEN"] * 5),
        (a, ["EATEN"] * 3 + ["NOT_EATEN"] * 2),
        (b, ["EATEN"] * 3 + ["NOT_EATEN"] * 2),
    ):
        plan_id = seed.plan(who, "IN_PROGRESS", [date(2026, 12, 10)], statuses)
        bind(seed, challenge_id, who, plan_id)
    plan_c = seed.plan(c, "IN_PROGRESS", [date(2026, 12, 10)], ["EATEN"] * 6 + ["NOT_EATEN"] * 4)
    bind(seed, challenge_id, c, plan_c)
    bind(seed, challenge_id, d)  # 판 없음

    response = board(capi, challenge_id, "host")

    assert response.status_code == 200
    body = response.json()
    assert prep_api_schema("ChallengeProgressResponse", body) == []
    rows = body["participants"]
    # 완료율 60%가 셋이면 먹은 통이 많은 쪽이 위, 먹은 통까지 같으면 같은 순위(건너뛰기)
    assert [(r["nickname"], r["rank"]) for r in rows] == [
        ("한솔", 1),
        ("다다", 2),
        ("가가", 3),
        ("나나", 3),
        ("라라", None),
    ]
    assert rows[0]["isMe"] is True and rows[0]["completionRate"] == 1.0
    assert rows[-1]["rank"] is None and rows[-1]["completionRate"] is None
    assert body["myPlan"] == {"madeCount": 5, "eatenCount": 5}


def test_반_화면은_참여_중인_사람만_보이고_참여하지_않으면_404_PARTICIPATION_NOT_FOUND(capi, seed):
    host = member(seed, "host", "한솔")
    member(seed, "out", "밖밖")
    challenge_id = challenge_row(seed, date(2026, 12, 8), date(2026, 12, 14), host)
    bind(seed, challenge_id, host)

    response = board(capi, challenge_id, "out")

    assert response.status_code == 404
    assert response.json()["code"] == "PARTICIPATION_NOT_FOUND"


def test_그만두면_반_화면에서_빠지고_내_판은_남음(capi, seed, prep_api_schema):
    host = member(seed, "host", "한솔")
    mate = member(seed, "mate", "하나")
    challenge_id = challenge_row(seed, date(2026, 12, 8), date(2026, 12, 20), host)
    bind(seed, challenge_id, host)
    plan_id = seed.plan(mate, "IN_PROGRESS", [date(2026, 12, 10)], ["EATEN", "UNDECIDED"])
    bind(seed, challenge_id, mate, plan_id)

    quit_response = capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "mate")

    assert quit_response.status_code == 200
    assert prep_api_schema("QuitChallengeResponse", quit_response.json()) == []
    assert quit_response.json()["myPlan"] == {"madeCount": 2, "eatenCount": 1}
    assert [r["nickname"] for r in board(capi, challenge_id, "host").json()["participants"]] == ["한솔"]
    assert board(capi, challenge_id, "mate").status_code == 404
    assert seed.scalar("select count(*) from prep.plans where member_id = :m", m=mate) == 1
    # 다시 그만두면 바뀜 없이 같은 200, 다시 참여하면 같은 줄이 돌아옴
    assert capi.delete(f"{BASE}/challenges/{challenge_id}/participants/me", "mate").status_code == 200
    assert (
        capi.post(f"{BASE}/challenges/{challenge_id}/participants", "mate", "key-join-00010", None).status_code == 201
    )
    assert seed.scalar("select count(*) from prep.challenge_participations where member_id = :m", m=mate) == 1


def test_끝난_판의_완주는_빈칸이_0개일_때만_참(capi, seed):
    host = member(seed, "host", "한솔")
    a = member(seed, "a", "가가")
    challenge_id = challenge_row(seed, date(2026, 12, 1), date(2026, 12, 7), host)
    bind(seed, challenge_id, host, seed.ended_plan(host, ["EATEN", "NOT_EATEN"], date(2026, 12, 7)))
    bind(seed, challenge_id, a, seed.ended_plan(a, ["EATEN", "UNDECIDED"], date(2026, 12, 7)))

    rows = {r["nickname"]: r for r in board(capi, challenge_id, "host").json()["participants"]}

    assert rows["한솔"]["completed"] is True and rows["한솔"]["planStatus"] == "ENDED"
    assert rows["가가"]["completed"] is False


def test_끝난_챌린지도_참여했던_사람은_반_화면을_계속_봄(capi, seed):
    host = member(seed, "host", "한솔")
    challenge_id = challenge_row(seed, date(2026, 11, 1), date(2026, 11, 7), host)
    bind(seed, challenge_id, host)

    response = board(capi, challenge_id, "host")

    assert response.status_code == 200
    assert response.json()["periodStatus"] == "ENDED"


# ---------------------------------------------------------------- 만들기부터 사진 목록까지 한 바퀴 (curl 대신 시험)


def test_만들기_참여_판_시작_사진과_먹음_반_화면_사진_목록_한_바퀴(capp, capi, seed, prep_api_schema, photo_dir):
    member(seed, "host", "한솔")
    member(seed, "mate", "하나")
    challenge_id = create(capi).json()["challenge"]["challengeId"]
    assert (
        capi.post(f"{BASE}/challenges/{challenge_id}/participants", "mate", "key-join-00011", None).status_code == 201
    )
    plan_id = start_plan(capi, "host", "key-plan-00006").json()["planId"]
    run(seed, "update prep.plans set status = 'IN_PROGRESS', last_container_id = 2 where plan_id = :p", p=plan_id)
    for n in (1, 2):
        run(
            seed,
            "insert into prep.containers (plan_id, container_id, meal_day_order, status)"
            " values (:p, :c, 1, 'UNDECIDED')",
            p=plan_id,
            c=n,
        )

    assert eat(capi, plan_id, 1, "key-eat-000010").json()["code"] == "PHOTO_REQUIRED"
    uploaded = upload(capp, "host", plan_id, 1, make_jpeg())

    assert uploaded.status_code == 200, uploaded.text
    assert schema_errors(prep_api_schema, "EatenPhotoResponse", uploaded.json()) == []
    photo_id = uploaded.json()["photoId"]
    assert (
        seed.scalar("select status from prep.containers where plan_id = :p and container_id = 1", p=plan_id) == "EATEN"
    )
    assert len(list(photo_dir.rglob("*.jpg"))) == 1
    shown = board(capi, challenge_id, "mate").json()["participants"]
    assert [(r["nickname"], r["eatenCount"], r["photoCount"]) for r in shown if r["nickname"] == "한솔"] == [
        ("한솔", 1, 1)
    ]
    listed = capi.get(f"{BASE}/challenges/{challenge_id}/photos", "mate")
    assert listed.status_code == 200
    assert prep_api_schema("ChallengePhotoListResponse", listed.json()) == []
    assert [p["photoId"] for p in listed.json()["photos"]] == [photo_id]
    file = capi.get(f"{BASE}/challenges/{challenge_id}/photos/{photo_id}", "mate")
    assert file.status_code == 200
    assert file.headers["content-type"] == "image/jpeg"
    assert file.headers["cache-control"] == "private, max-age=3600"
    assert file.content[:2] == b"\xff\xd8"


# ---------------------------------------------------------------- P20 판 결과의 완주 표시 (UFR-PREP-380)


def result_of(api, plan_id, sub="host"):
    return api.get(f"{BASE}/plans/{plan_id}/result", sub)


def test_P20_챌린지_판은_빈칸이_0개면_완주_true_상해서_버린_통도_완주(capi, seed, prep_api_schema):
    host = member(seed, "host", "한솔")
    plan_id = seed.ended_plan(host, ["EATEN"] * 4 + ["DISCARDED_SPOILED"], date(2026, 12, 11))
    bind(seed, challenge_row(seed, date(2026, 12, 5), date(2026, 12, 11), host), host, plan_id)

    response = result_of(capi, plan_id)

    assert response.status_code == 200
    assert response.json()["challengeCompleted"] is True
    assert prep_api_schema("PlanResultResponse", response.json()) == []


def test_P20_빈칸이_남은_챌린지_판은_false이고_메운_뒤에는_최신_값_true(capi, seed):
    host = member(seed, "host", "한솔")
    plan_id = seed.ended_plan(host, ["EATEN", "UNDECIDED"], date(2026, 12, 11))
    bind(seed, challenge_row(seed, date(2026, 12, 5), date(2026, 12, 11), host), host, plan_id)
    assert result_of(capi, plan_id).json()["challengeCompleted"] is False

    filled = capi.post(
        f"{BASE}/plans/{plan_id}/blank-fills",
        "host",
        "key-fill-00002",
        {"fills": [{"containerId": 2, "newStatus": "NOT_EATEN"}]},
    )

    assert filled.status_code == 200
    assert result_of(capi, plan_id).json()["challengeCompleted"] is True


def test_P20_챌린지에_안_묶인_판이나_그만둔_참가의_판은_null(capi, seed):
    host = member(seed, "host", "한솔")
    mate = member(seed, "mate", "하나")
    plain = seed.ended_plan(host, ["EATEN", "EATEN"], date(2026, 12, 11))
    quit_plan = seed.ended_plan(mate, ["EATEN"], date(2026, 12, 11))
    challenge_id = challenge_row(seed, date(2026, 12, 5), date(2026, 12, 11), host)
    bind(seed, challenge_id, mate, quit_plan, status="QUIT")

    assert result_of(capi, plain).json()["challengeCompleted"] is None
    assert result_of(capi, quit_plan, "mate").json()["challengeCompleted"] is None


@pytest.mark.parametrize("name_fields", [{}, {"name": None}], ids=["빠짐", "null"])
def test_이름이_빠지거나_null이면_기본_이름(capi, seed, name_fields):
    member(seed, "host", "한솔")

    response = capi.post(f"{BASE}/challenges", "host", "key-create-name", {"startDate": "2026-12-13", **name_fields})

    assert response.status_code == 201
    assert response.json()["challenge"]["name"] == "우리 반 7일 완주 챌린지"
