"""GET /verify · /health 시험: nginx auth_request가 보는 응답 모양."""

import logging
import time

import pytest
from fastapi.testclient import TestClient

from .conftest import CLIENT_ID, ISSUER, MakeToken, TestKey

UNAUTHORIZED = {"message": "Unauthorized"}


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def assert_unauthorized(response) -> None:
    assert response.status_code == 401
    assert response.json() == UNAUTHORIZED
    assert "x-auth-sub" not in response.headers
    assert "x-auth-groups" not in response.headers


def test_health는_UP을_돌려줌(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "UP"}


def test_통과하면_sub와_그룹_머리글을_돌려줌(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token()))

    assert response.status_code == 200
    assert response.headers["X-Auth-Sub"] == "abcd-1234-sub"
    assert response.headers["X-Auth-Groups"] == "admins,beta"


def test_그룹이_없으면_그룹_머리글은_빈_값(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token(**{"cognito:groups": None})))

    assert response.status_code == 200
    assert response.headers["X-Auth-Groups"] == ""


def test_글자_규칙에_안_맞는_그룹은_빼고_나머지만_돌려줌(client: TestClient, make_token: MakeToken) -> None:
    groups = ["admins", "a,b", "한글", "with space", "ok_group.1"]

    response = client.get("/verify", headers=bearer(make_token(**{"cognito:groups": groups})))

    assert response.status_code == 200
    assert response.headers["X-Auth-Groups"] == "admins,ok_group.1"


def test_그룹_값이_목록이_아니면_그룹_없음으로_봄(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token(**{"cognito:groups": "admins"})))

    assert response.status_code == 200
    assert response.headers["X-Auth-Groups"] == ""


def test_Authorization_머리글이_없으면_401(client: TestClient) -> None:
    assert_unauthorized(client.get("/verify"))


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        "Bearer",
        "Bearer ",
        "Basic abc.def.ghi",
        "bearer abc.def.ghi",
        "Bearer a b",
        "Bearer  abc.def.ghi",
        "abc.def.ghi",
    ],
)
def test_머리글_모양이_틀리면_401(client: TestClient, value: str) -> None:
    assert_unauthorized(client.get("/verify", headers={"Authorization": value}))


def test_JWT_모양이_아닌_토큰은_401(client: TestClient) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer("not-a-jwt")))


def test_서명이_틀리면_401(client: TestClient, make_token: MakeToken, other_key: TestKey, main_key: TestKey) -> None:
    forged = make_token(key=other_key, headers={"kid": main_key.kid})

    assert_unauthorized(client.get("/verify", headers=bearer(forged)))


def test_내용을_바꾼_토큰은_401(client: TestClient, make_token: MakeToken) -> None:
    header, _, signature = make_token().split(".")
    forged_payload = make_token(sub="someone-else").split(".")[1]

    assert_unauthorized(client.get("/verify", headers=bearer(f"{header}.{forged_payload}.{signature}")))


def test_만료된_토큰은_401(client: TestClient, make_token: MakeToken) -> None:
    now = int(time.time())

    assert_unauthorized(client.get("/verify", headers=bearer(make_token(iat=now - 7200, exp=now - 3600))))


def test_만료_직후_시계_오차_안이면_통과(client: TestClient, make_token: MakeToken) -> None:
    now = int(time.time())

    response = client.get("/verify", headers=bearer(make_token(iat=now - 3600, exp=now - 20)))

    assert response.status_code == 200


def test_미래에_발급된_토큰은_401(client: TestClient, make_token: MakeToken) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(iat=int(time.time()) + 3600))))


def test_발급_시각_작은_오차는_통과(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token(iat=int(time.time()) + 20)))

    assert response.status_code == 200


@pytest.mark.parametrize("claim", ["exp", "iat", "iss", "sub"])
def test_꼭_있어야_하는_칸이_빠지면_401(client: TestClient, make_token: MakeToken, claim: str) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(**{claim: None}))))


def test_발급자가_다르면_401(client: TestClient, make_token: MakeToken) -> None:
    other_issuer = ISSUER.replace("TestPool1", "OtherPool")

    assert_unauthorized(client.get("/verify", headers=bearer(make_token(iss=other_issuer))))


@pytest.mark.parametrize("token_use", ["id", "refresh", None])
def test_token_use가_access가_아니면_401(client: TestClient, make_token: MakeToken, token_use: str | None) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(token_use=token_use))))


@pytest.mark.parametrize("client_id", ["other-client", "", None])
def test_client_id가_다르거나_없으면_401(client: TestClient, make_token: MakeToken, client_id: str | None) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(client_id=client_id))))


def test_id_토큰처럼_aud만_있고_client_id가_없으면_401(client: TestClient, make_token: MakeToken) -> None:
    token = make_token(client_id=None, token_use="id", aud=CLIENT_ID)

    assert_unauthorized(client.get("/verify", headers=bearer(token)))


def test_접근_토큰에_aud가_있어도_검사하지_않음(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token(aud="whatever")))

    assert response.status_code == 200


@pytest.mark.parametrize("sub", ["", "has space", "한글", "a" * 129, "semi;colon", "new\nline", 12345])
def test_sub가_글자_규칙에_안_맞으면_401(client: TestClient, make_token: MakeToken, sub: object) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(sub=sub))))


def test_sub가_128자면_통과(client: TestClient, make_token: MakeToken) -> None:
    response = client.get("/verify", headers=bearer(make_token(sub="a" * 128)))

    assert response.status_code == 200
    assert response.headers["X-Auth-Sub"] == "a" * 128


def test_허용하지_않는_알고리즘은_401(client: TestClient, make_token: MakeToken) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(algorithm="HS256"))))


def test_alg_none_토큰은_401(client: TestClient, make_token: MakeToken) -> None:
    import jwt

    now = int(time.time())
    claims = {"sub": "x", "iss": ISSUER, "client_id": CLIENT_ID, "token_use": "access", "iat": now, "exp": now + 600}
    unsigned = jwt.encode(claims, key=None, algorithm="none", headers={"kid": "kid-main"})

    assert_unauthorized(client.get("/verify", headers=bearer(unsigned)))


def test_kid가_없으면_401(client: TestClient, make_token: MakeToken) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(headers={"kid": None}))))


def test_모르는_kid면_401(client: TestClient, make_token: MakeToken, other_key: TestKey) -> None:
    assert_unauthorized(client.get("/verify", headers=bearer(make_token(key=other_key))))


def test_JWKS를_못_받으면_401(client: TestClient, make_token: MakeToken, jwks) -> None:
    jwks.fail = True

    assert_unauthorized(client.get("/verify", headers=bearer(make_token())))


def test_예상_밖_오류도_문을_열지_않고_401(settings, make_token: MakeToken) -> None:
    from mealprep.auth_verifier.main import create_app

    class Exploding:
        def verify(self, authorization: str | None):
            raise RuntimeError("boom")

    app_client = TestClient(create_app(settings, Exploding()))  # type: ignore[arg-type]

    assert_unauthorized(app_client.get("/verify", headers=bearer(make_token())))


def test_거절해도_로그에_토큰_원문이_남지_않음(
    client: TestClient, make_token: MakeToken, caplog: pytest.LogCaptureFixture
) -> None:
    token = make_token(token_use="id")
    caplog.set_level(logging.DEBUG)

    client.get("/verify", headers=bearer(token))
    client.get("/verify", headers=bearer("garbage.token.value"))

    assert caplog.records, "거절 이유 로그가 있어야 함"
    for part in (token, *token.split("."), "garbage.token.value", "Bearer"):
        assert part not in caplog.text
    assert "wrong_token_use" in caplog.text


def test_통과해도_로그에_토큰_원문이_남지_않음(
    client: TestClient, make_token: MakeToken, caplog: pytest.LogCaptureFixture
) -> None:
    token = make_token()
    caplog.set_level(logging.DEBUG)

    client.get("/verify", headers=bearer(token))

    assert token not in caplog.text
    assert "abcd-1234-sub" not in caplog.text  # sub 전체는 남기지 않고 앞 6자리만 남김
