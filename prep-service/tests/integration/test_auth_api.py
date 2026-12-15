"""인증 API 통합 시험 (실제 PostgreSQL 시험 DB): A01 ~ A06 · P28 · P29 · P16 쿠키 (가디언 TC-101 ~ 112)."""

from collections.abc import Callable, Iterator
from datetime import date, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from mealprep.common.time import FixedClock
from mealprep.prep.main import create_app
from mealprep.prep.settings import PrepSettings

pytestmark = pytest.mark.integration

SIGNUP = "/api/auth/signup"
LOGIN = "/api/auth/login"
LOGIN_CHECK = "/api/auth/login/check"
TRIAL = "/api/auth/trial"
REFRESH = "/api/auth/token/refresh"
LOGOUT = "/api/auth/logout"
CLAIM = "/api/auth/trial/claim"
CONVERT = "/api/prep/members/me/account"
PROFILE = "/api/prep/members/me/profile"
POLICY = "2026-12-15"
PASSWORD = "dosirak2027"
# prep-service/tests/conftest.py의 시험 서명 키와 같은 값 (서명 확인용)
SECRET = "test-only-secret-key-for-unit-tests-0123456789"
LEGACY = "trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60"


def signup_body(login_id: str = "Bab_Sim01", **overrides: object) -> dict[str, object]:
    return {
        "loginId": login_id,
        "password": PASSWORD,
        "nickname": "밥심",
        "privacyPolicyVersion": POLICY,
        **overrides,
    }


def claims(access_token: str) -> dict[str, object]:
    return jwt.decode(
        access_token,
        SECRET,
        algorithms=["HS256"],
        audience="mealprep-api",
        issuer="mealroutine",
        options={"verify_exp": False, "verify_iat": False},
    )


def set_cookie_header(response) -> str:
    return response.headers["set-cookie"]


@pytest.fixture
def other_client(db_settings: PrepSettings, clean_db, clock: FixedClock) -> Iterator[TestClient]:
    """쿠키 저장소가 따로인 두 번째 기기."""
    with TestClient(create_app(db_settings, clock=clock), raise_server_exceptions=False) as second:
        yield second


# ---------------------------------------------------------------- A01 가입 (TC-101·102·103)


def test_가입하면_201_아이디는_소문자로_저장_쿠키는_HttpOnly_SameSite_Strict(client, seed, prep_api_schema):
    response = client.post(SIGNUP, json=signup_body())

    assert response.status_code == 201
    body = response.json()
    assert prep_api_schema("AuthTokenResponse", body) == []
    assert body["tokenType"] == "Bearer" and body["expiresIn"] == 1800
    assert body["account"] == {"accountType": "MEMBER", "loginId": "bab_sim01", "nickname": "밥심"}
    assert response.headers["cache-control"] == "no-store"
    cookie = set_cookie_header(response).lower()
    assert cookie.startswith("mr_refresh=")
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api/auth" in cookie
    assert "max-age=7776000" in cookie
    assert "refresh" not in response.text  # 갱신 토큰은 본문에 없음
    row = seed.rows("select account_type, login_id, nickname, password_hash from prep.members")[0]
    assert row[:3] == ("MEMBER", "bab_sim01", "밥심")
    assert row[3].startswith("$argon2id$") and PASSWORD not in row[3]


def test_접근_토큰에는_서버가_만든_sub와_typ_access가_있고_머리글의_sub는_영향이_없음(client):
    response = client.post(SIGNUP, json=signup_body(), headers={"X-Mealprep-User-Sub": "other-persons-sub"})

    token_claims = claims(response.json()["accessToken"])
    assert token_claims["typ"] == "access"
    assert token_claims["sub"] != "other-persons-sub" and len(str(token_claims["sub"])) == 36


def test_대소문자만_다른_같은_아이디는_409_LOGIN_ID_TAKEN(client, seed):
    client.post(SIGNUP, json=signup_body("Bab_Sim01"))

    again = client.post(SIGNUP, json=signup_body("BAB_SIM01", nickname="다른이"))

    assert again.status_code == 409
    assert again.json()["code"] == "LOGIN_ID_TAKEN"
    assert seed.scalar("select count(*) from prep.members") == 1


@pytest.mark.parametrize(
    "overrides",
    [
        {"loginId": "abc"},
        {"loginId": "a" * 21},
        {"loginId": "한글아이디"},
        {"password": "abc1234"},
        {"password": "12345678"},
        {"password": "Bab_Sim01", "loginId": "bab_sim01"},
        {"nickname": "밥"},
        {"nickname": "a" * 11},
        {"nickname": "밥심!"},
        {"privacyPolicyVersion": "  "},
        {"over14Confirmed": True},  # 명세에 없는 칸
    ],
)
def test_규칙에_맞지_않는_가입은_400이고_회원이_0줄(client, seed, overrides):
    response = client.post(SIGNUP, json=signup_body(**overrides))

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert seed.scalar("select count(*) from prep.members") == 0
    assert seed.scalar("select count(*) from prep.auth_sessions") == 0


def test_틀린_칸_이름만_알려주고_입력한_비밀번호는_응답에_없음(client):
    response = client.post(SIGNUP, json=signup_body(password="short1"))

    assert [item["field"] for item in response.json()["details"]] == ["password"]
    assert "short1" not in response.text


# ---------------------------------------------------------------- A02 로그인 (TC-104·105)


def test_로그인하면_200과_토큰이고_아이디_대소문자는_상관없음(client, other_client, prep_api_schema):
    client.post(SIGNUP, json=signup_body())

    response = other_client.post(LOGIN, json={"loginId": "BAB_SIM01", "password": PASSWORD})

    assert response.status_code == 200
    assert prep_api_schema("AuthTokenResponse", response.json()) == []
    assert "mr_refresh=" in set_cookie_header(response)


def test_없는_아이디와_틀린_비밀번호는_둘_다_401_같은_문구(client):
    client.post(SIGNUP, json=signup_body())

    unknown = client.post(LOGIN, json={"loginId": "nobody01", "password": PASSWORD})
    wrong = client.post(LOGIN, json={"loginId": "bab_sim01", "password": "wrong-pass1"})

    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
    assert unknown.json()["code"] == "INVALID_CREDENTIALS"
    assert "set-cookie" not in unknown.headers


def test_5번_틀리면_맞는_비밀번호도_429_LOGIN_LOCKED이고_10분_뒤에는_200_실패_횟수_0(
    client, clock, seed, prep_api_schema
):
    client.post(SIGNUP, json=signup_body())
    for _ in range(5):
        assert client.post(LOGIN, json={"loginId": "bab_sim01", "password": "wrong-pass1"}).status_code == 401

    locked = client.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD})

    assert locked.status_code == 429
    assert locked.json()["code"] == "LOGIN_LOCKED"
    assert locked.json()["context"]["retryAfterSeconds"] == 600
    assert prep_api_schema("ErrorResponse", locked.json()) == []

    clock.advance(timedelta(minutes=10, seconds=1))
    ok = client.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD})

    assert ok.status_code == 200
    assert seed.scalar("select failed_login_count from prep.members") == 0
    assert seed.scalar("select locked_until from prep.members") is None


def test_잠금은_그_아이디만_다른_사람은_로그인됨(client, other_client):
    client.post(SIGNUP, json=signup_body("bab_sim01"))
    client.post(SIGNUP, json=signup_body("bab_sim02", nickname="다른이"))
    for _ in range(5):
        client.post(LOGIN, json={"loginId": "bab_sim01", "password": "wrong-pass1"})

    other = other_client.post(LOGIN, json={"loginId": "bab_sim02", "password": PASSWORD})

    assert other.status_code == 200


def test_계정_확인은_맞으면_204이고_체험판_세션과_쿠키가_그대로임(client, other_client, seed):
    other_client.post(SIGNUP, json=signup_body())
    client.post(TRIAL, json={"privacyPolicyVersion": POLICY})
    sessions = seed.rows("select count(*) from prep.auth_sessions")

    response = client.post(LOGIN_CHECK, json={"loginId": "BAB_SIM01", "password": PASSWORD})

    assert response.status_code == 204
    assert response.content == b""
    assert "set-cookie" not in response.headers
    assert seed.rows("select count(*) from prep.auth_sessions") == sessions
    assert client.post("/api/auth/token/refresh").json()["account"]["accountType"] == "TRIAL"


def test_계정_확인도_틀리면_로그인과_같은_401이고_횟수를_함께_세어_잠김(client):
    client.post(SIGNUP, json=signup_body())
    wrong = {"loginId": "bab_sim01", "password": "wrong-pass1"}

    by_login = client.post(LOGIN, json=wrong)
    by_check = client.post(LOGIN_CHECK, json=wrong)
    for _ in range(3):
        client.post(LOGIN_CHECK, json=wrong)

    assert by_check.status_code == 401 and by_check.json() == by_login.json()
    assert client.post(LOGIN_CHECK, json={"loginId": "nobody01", "password": PASSWORD}).json() == by_login.json()
    right = {"loginId": "bab_sim01", "password": PASSWORD}
    assert client.post(LOGIN_CHECK, json=right).json()["code"] == "LOGIN_LOCKED"
    assert client.post(LOGIN, json=right).status_code == 429


def test_체험판_번호는_로그인할_수_없음(client):
    client.post(TRIAL, json={"privacyPolicyVersion": POLICY})

    assert client.post(LOGIN, json={"loginId": "trial-anything", "password": PASSWORD}).status_code == 401


# ---------------------------------------------------------------- A03 체험판


def test_체험판은_아이디_없이_201_TRIAL_계정(client, seed, prep_api_schema):
    response = client.post(TRIAL, json={"privacyPolicyVersion": POLICY})

    assert response.status_code == 201
    assert prep_api_schema("AuthTokenResponse", response.json()) == []
    assert response.json()["account"] == {"accountType": "TRIAL", "loginId": None, "nickname": None}
    row = seed.rows("select account_type, login_id, password_hash, nickname from prep.members")[0]
    assert row == ("TRIAL", None, None, None)


# ---------------------------------------------------------------- A04 갱신 (TC-108)


def test_갱신_두_번_성공하고_옛_쿠키는_401_쿠키도_지움(client):
    client.post(SIGNUP, json=signup_body())
    stale = client.cookies.get("mr_refresh")

    first = client.post(REFRESH)
    second = client.post(REFRESH)

    assert first.status_code == second.status_code == 200
    assert client.cookies.get("mr_refresh") not in (None, stale)
    client.cookies.clear()
    client.cookies.set("mr_refresh", stale, path="/api/auth")
    reused = client.post(REFRESH)
    assert reused.status_code == 401
    assert reused.json()["code"] == "REFRESH_TOKEN_INVALID"
    assert 'mr_refresh=""' in set_cookie_header(reused) or "max-age=0" in set_cookie_header(reused).lower()


def test_쿠키가_없거나_모르는_값이면_401(client):
    assert client.post(REFRESH).json()["code"] == "REFRESH_TOKEN_INVALID"
    client.cookies.set("mr_refresh", "nobody-knows-this-token", path="/api/auth")
    assert client.post(REFRESH).status_code == 401


def test_만료된_갱신_토큰은_401(client, clock, db_engine):
    client.post(SIGNUP, json=signup_body())
    clock.advance(timedelta(days=90, seconds=1))

    assert client.post(REFRESH).status_code == 401


def test_갱신하면_세션_만료가_90일로_다시_늘어나고_토큰_모양이_같음(client, seed, clock, prep_api_schema):
    client.post(SIGNUP, json=signup_body())
    clock.advance(timedelta(days=30))

    response = client.post(REFRESH)

    assert prep_api_schema("AuthTokenResponse", response.json()) == []
    expires = seed.scalar("select expires_at from prep.auth_sessions")
    assert expires == clock.now() + timedelta(days=90)


def test_세션이_5개를_넘으면_가장_오래된_세션의_쿠키가_먹통이_됨(client, db_settings, clean_db, clock):
    first_cookie = None
    clients: list[TestClient] = []
    with TestClient(create_app(db_settings, clock=clock), raise_server_exceptions=False) as owner:
        owner.post(SIGNUP, json=signup_body())
        first_cookie = owner.cookies.get("mr_refresh")
        for _ in range(5):
            device = TestClient(create_app(db_settings, clock=clock), raise_server_exceptions=False)
            clients.append(device)
            clock.advance(timedelta(seconds=1))
            assert device.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD}).status_code == 200
        owner.cookies.clear()
        owner.cookies.set("mr_refresh", first_cookie, path="/api/auth")
        assert owner.post(REFRESH).status_code == 401
        assert clients[-1].post(REFRESH).status_code == 200


# ---------------------------------------------------------------- A05 로그아웃 (TC-109)


def test_로그아웃하면_204_쿠키를_지우고_그_쿠키로_갱신이_안_됨(client, seed):
    client.post(SIGNUP, json=signup_body())
    cookie = client.cookies.get("mr_refresh")

    response = client.post(LOGOUT)

    assert response.status_code == 204
    assert "max-age=0" in set_cookie_header(response).lower()
    assert seed.scalar("select count(*) from prep.auth_sessions") == 0
    client.cookies.set("mr_refresh", cookie, path="/api/auth")
    assert client.post(REFRESH).status_code == 401


def test_쿠키가_없어도_로그아웃은_204(client):
    assert client.post(LOGOUT).status_code == 204


def test_로그아웃은_그_기기_세션만_지움(client, other_client, seed):
    client.post(SIGNUP, json=signup_body())
    other_client.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD})

    client.post(LOGOUT)

    assert seed.scalar("select count(*) from prep.auth_sessions") == 1
    assert other_client.post(REFRESH).status_code == 200


# ---------------------------------------------------------------- A06 옛 체험 번호 (TC-110)


def seed_legacy(seed) -> int:
    member_id = seed.member(LEGACY)
    seed.session.execute(
        __import__("sqlalchemy").text("update prep.members set legacy_claimable = true where member_id = :m"),
        {"m": member_id},
    )
    seed.session.commit()
    return member_id


def test_v1_0_번호는_기록_그대로_한_번만_옮겨지고_두_번째는_401(client, seed):
    member_id = seed_legacy(seed)
    seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 12)], ["EATEN", "UNDECIDED"])

    first = client.post(CLAIM, json={"legacySub": LEGACY})
    second = client.post(CLAIM, json={"legacySub": LEGACY})

    assert first.status_code == 200
    assert first.json()["account"]["accountType"] == "TRIAL"
    assert claims(first.json()["accessToken"])["sub"] == LEGACY
    assert seed.scalar("select count(*) from prep.containers") == 2  # 판·통 그대로
    assert second.status_code == 401
    assert second.json()["code"] == "INVALID_CREDENTIALS"


@pytest.mark.parametrize("legacy_sub", ["local-tester", "trial-x", "dev-123"])
def test_옮길_수_없는_모양은_401(client, legacy_sub):
    response = client.post(CLAIM, json={"legacySub": legacy_sub})

    assert response.status_code == 401


def test_이미_회원으로_바뀐_번호는_옮길_수_없음(client, seed):
    member_id = seed_legacy(seed)
    seed.session.execute(
        __import__("sqlalchemy").text(
            "update prep.members set account_type='MEMBER', login_id='bab_sim01', password_hash='x', nickname='밥심' "
            "where member_id = :m"
        ),
        {"m": member_id},
    )
    seed.session.commit()

    assert client.post(CLAIM, json={"legacySub": LEGACY}).status_code == 401


def test_옮김_기간이_끝나면_404(make_prep_settings: Callable[..., PrepSettings], migrated_database_url, clean_db):
    settings = make_prep_settings(database_url=migrated_database_url, legacy_trial_claim_enabled=False)

    with TestClient(create_app(settings), raise_server_exceptions=False) as disabled:
        assert disabled.post(CLAIM, json={"legacySub": LEGACY}).status_code == 404


# ---------------------------------------------------------------- P28 체험판 → 회원 (TC-106·107)


def test_체험판이_회원이_되어도_sub와_판_체크_기록이_그대로(client, seed, api, prep_api_schema):
    trial = client.post(TRIAL, json={"privacyPolicyVersion": POLICY}).json()
    sub = str(claims(trial["accessToken"])["sub"])
    member_id = seed.scalar("select member_id from prep.members where sub = :s", s=sub)
    seed.plan(member_id, "IN_PROGRESS", [date(2026, 12, 12)], ["EATEN", "EATEN", "UNDECIDED"])

    response = api.post(CONVERT, sub, "key-convert-0001", signup_body("Bab_Sim01"))

    assert response.status_code == 200
    assert set(response.json()) == {"alreadyApplied", "accountType", "loginId", "nickname", "profile"}
    assert response.json() == {
        "alreadyApplied": False,
        "accountType": "MEMBER",
        "loginId": "bab_sim01",
        "nickname": "밥심",
        "profile": {"avatarKey": None, "photoId": None},
    }
    assert seed.scalar("select sub from prep.members where member_id = :m", m=member_id) == sub
    assert seed.scalar("select count(*) from prep.containers where status = 'EATEN'") == 2
    profile = api.get(PROFILE, sub).json()
    assert profile["accountType"] == "MEMBER" and profile["nickname"] == "밥심"


def test_회원이_된_뒤에는_그_아이디로_로그인하고_같은_sub의_토큰을_받음(client, other_client, seed, api):
    trial = client.post(TRIAL, json={"privacyPolicyVersion": POLICY}).json()
    sub = str(claims(trial["accessToken"])["sub"])
    api.post(CONVERT, sub, "key-convert-0001", signup_body())

    login = other_client.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD})

    assert login.status_code == 200
    assert claims(login.json()["accessToken"])["sub"] == sub


def test_같은_멱등_키_다시_보내면_alreadyApplied_true(client, api):
    sub = str(claims(client.post(TRIAL, json={"privacyPolicyVersion": POLICY}).json()["accessToken"])["sub"])
    api.post(CONVERT, sub, "key-convert-0001", signup_body())

    again = api.post(CONVERT, sub, "key-convert-0001", signup_body())

    assert again.status_code == 200 and again.json()["alreadyApplied"] is True


def test_이미_회원이면_409_ALREADY_MEMBER(client, api):
    sub = str(claims(client.post(SIGNUP, json=signup_body()).json()["accessToken"])["sub"])

    response = api.post(CONVERT, sub, "key-convert-0002", signup_body("other_one"))

    assert response.status_code == 409 and response.json()["code"] == "ALREADY_MEMBER"


def test_이미_있는_아이디로_바꾸려면_409_LOGIN_ID_TAKEN이고_체험판은_그대로(client, api, seed):
    client.post(SIGNUP, json=signup_body())
    sub = str(claims(client.post(TRIAL, json={"privacyPolicyVersion": POLICY}).json()["accessToken"])["sub"])

    response = api.post(CONVERT, sub, "key-convert-0003", signup_body("BAB_SIM01"))

    assert response.status_code == 409 and response.json()["code"] == "LOGIN_ID_TAKEN"
    assert seed.scalar("select account_type from prep.members where sub = :s", s=sub) == "TRIAL"


def test_전환_값이_틀리거나_멱등_키가_없으면_400(client, api):
    sub = str(claims(client.post(TRIAL, json={"privacyPolicyVersion": POLICY}).json()["accessToken"])["sub"])

    assert api.post(CONVERT, sub, "key-convert-0004", signup_body(password="short1")).status_code == 400
    assert api.post(CONVERT, sub, None, signup_body()).status_code == 400


def test_탈퇴한_뒤_남은_토큰의_전환과_내_계정은_401_MEMBER_NOT_FOUND(api):
    assert api.post(CONVERT, "ghost-sub", "key-convert-0005", signup_body()).json()["code"] == "MEMBER_NOT_FOUND"
    assert api.get(PROFILE, "ghost-sub").json()["code"] == "MEMBER_NOT_FOUND"


# ---------------------------------------------------------------- P29 내 계정 · 남의 기록 안 보임


def test_내_계정은_머리글의_sub_본인_것만_줌(client, api, prep_api_schema):
    mine = client.post(SIGNUP, json=signup_body("bab_sim01", nickname="내닉네임")).json()
    other = client.post(SIGNUP, json=signup_body("bab_sim02", nickname="남닉네임")).json()

    response = api.get(PROFILE, str(claims(mine["accessToken"])["sub"]))

    assert set(response.json()) == {"alreadyApplied", "accountType", "loginId", "nickname", "profile"}
    assert response.json()["nickname"] == "내닉네임"
    assert api.get(PROFILE, str(claims(other["accessToken"])["sub"])).json()["nickname"] == "남닉네임"


def test_사용자_머리글_없이_P29를_부르면_401(client):
    assert client.get(PROFILE).status_code == 401


def test_인증_경로는_사용자_머리글을_읽지_않음(client, api):
    # 머리글에 다른 사람 번호를 붙여도 가입·로그인 결과는 그 번호와 무관 (TC-112)
    response = client.post(SIGNUP, json=signup_body(), headers={"X-Mealprep-User-Sub": "other-persons-sub"})
    me = api.get(PROFILE, str(claims(response.json()["accessToken"])["sub"]))

    assert me.json()["loginId"] == "bab_sim01"
    assert api.get(PROFILE, "other-persons-sub").status_code == 401


# ---------------------------------------------------------------- P16 탈퇴 → 세션·쿠키


def test_탈퇴하면_세션이_지워지고_갱신_쿠키도_지움(client, api, seed):
    sub = str(claims(client.post(SIGNUP, json=signup_body()).json()["accessToken"])["sub"])
    cookie = client.cookies.get("mr_refresh")

    response = api.delete("/api/prep/members/me", sub)

    assert response.status_code == 204
    assert "max-age=0" in set_cookie_header(response).lower()
    assert seed.scalar("select count(*) from prep.members") == 0
    assert seed.scalar("select count(*) from prep.auth_sessions") == 0
    client.cookies.set("mr_refresh", cookie, path="/api/auth")
    assert client.post(REFRESH).status_code == 401
    assert client.post(LOGIN, json={"loginId": "bab_sim01", "password": PASSWORD}).status_code == 401
