"""local-token 방식 시험: 우리 서버가 서명한 접근 토큰 확인 (TC-111) + /verify 응답 모양."""

import time
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient

from mealprep.auth_verifier.local_token import LocalTokenVerifier
from mealprep.auth_verifier.main import create_app
from mealprep.auth_verifier.settings import VerifierSettings
from mealprep.auth_verifier.verifier import RejectReason, TokenRejectedError

SECRET = "local-token-test-secret-0123456789-abcdef"
ISSUER = "mealroutine"
AUDIENCE = "mealprep-api"
UNAUTHORIZED = {"message": "Unauthorized"}


def make_token(secret: str = SECRET, algorithm: str = "HS256", **overrides: Any) -> str:
    now = int(time.time())
    claims: dict[str, Any] = {
        "sub": "3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60",
        "iss": ISSUER,
        "aud": AUDIENCE,
        "iat": now - 5,
        "exp": now + 1800,
        "typ": "access",
    }
    claims.update(overrides)
    claims = {name: value for name, value in claims.items() if value is not None}
    return jwt.encode(claims, secret, algorithm=algorithm)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def verifier() -> LocalTokenVerifier:
    return LocalTokenVerifier(SECRET, ISSUER, AUDIENCE)


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    for name in ("AUTH_VERIFIER_MODE", "COGNITO_REGION", "COGNITO_USER_POOL_ID", "COGNITO_APP_CLIENT_ID"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("AUTH_TOKEN_SECRET", SECRET)
    return TestClient(create_app(VerifierSettings()))  # type: ignore[call-arg]


def test_맞는_토큰은_통과해_sub를_돌려줌(verifier: LocalTokenVerifier) -> None:
    user = verifier.verify(f"Bearer {make_token()}")

    assert user.sub == "3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60"
    assert user.groups == ()


@pytest.mark.parametrize(
    ("token", "reason"),
    [
        (make_token(secret="a-different-secret-key-0123456789-abcdef"), RejectReason.INVALID_SIGNATURE),
        (make_token(exp=int(time.time()) - 120), RejectReason.EXPIRED),
        (make_token(iat=int(time.time()) + 3600), RejectReason.INVALID_CLAIMS),
        (make_token(iss="someone-else"), RejectReason.INVALID_CLAIMS),
        (make_token(aud="other-api"), RejectReason.INVALID_CLAIMS),
        (make_token(aud=None), RejectReason.INVALID_CLAIMS),
        (make_token(typ="refresh"), RejectReason.WRONG_TOKEN_USE),
        (make_token(typ=None), RejectReason.WRONG_TOKEN_USE),
        (make_token(sub=None), RejectReason.INVALID_CLAIMS),
        (make_token(sub="bad sub with spaces"), RejectReason.BAD_SUB),
        (make_token(sub="x" * 129), RejectReason.BAD_SUB),
        (make_token(exp=None), RejectReason.INVALID_CLAIMS),
        (make_token(algorithm="HS512"), RejectReason.BAD_ALGORITHM),
        ("not.a.jwt", RejectReason.MALFORMED_TOKEN),
    ],
)
def test_틀린_토큰은_이유와_함께_거절(verifier: LocalTokenVerifier, token: str, reason: RejectReason) -> None:
    with pytest.raises(TokenRejectedError) as rejected:
        verifier.verify(f"Bearer {token}")

    assert rejected.value.reason is reason


def test_alg_none_토큰은_거절() -> None:
    forged = jwt.encode({"sub": "x-user", "iss": ISSUER, "aud": AUDIENCE, "typ": "access"}, None, algorithm="none")

    with pytest.raises(TokenRejectedError) as rejected:
        LocalTokenVerifier(SECRET, ISSUER, AUDIENCE).verify(f"Bearer {forged}")

    assert rejected.value.reason is RejectReason.BAD_ALGORITHM


def test_시계_오차_60초_안쪽은_받음(verifier: LocalTokenVerifier) -> None:
    assert verifier.verify(f"Bearer {make_token(iat=int(time.time()) + 30)}")
    assert verifier.verify(f"Bearer {make_token(exp=int(time.time()) - 30)}")


@pytest.mark.parametrize(
    ("header", "reason"),
    [
        (None, RejectReason.MISSING_HEADER),
        ("   ", RejectReason.MISSING_HEADER),
        ("Basic abc", RejectReason.MALFORMED_HEADER),
        ("Bearer", RejectReason.MALFORMED_HEADER),
        ("Bearer dev-12345", RejectReason.MALFORMED_TOKEN),
    ],
)
def test_머리글_모양이_틀리거나_dev_토큰이면_거절(
    verifier: LocalTokenVerifier, header: str | None, reason: RejectReason
) -> None:
    with pytest.raises(TokenRejectedError) as rejected:
        verifier.verify(header)

    assert rejected.value.reason is reason


def test_verify는_통과하면_200과_sub_머리글(client: TestClient) -> None:
    response = client.get("/verify", headers=bearer(make_token()))

    assert response.status_code == 200
    assert response.headers["X-Auth-Sub"] == "3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60"
    assert response.headers["X-Auth-Groups"] == ""


@pytest.mark.parametrize(
    "token",
    [
        "dev-anyone",
        make_token(secret="a-different-secret-key-0123456789-abcdef"),
        make_token(exp=int(time.time()) - 120),
        make_token(typ="refresh"),
        make_token(aud="other-api"),
    ],
)
def test_verify는_틀린_토큰에_401_Unauthorized만_돌려줌(client: TestClient, token: str) -> None:
    response = client.get("/verify", headers=bearer(token))

    assert response.status_code == 401
    assert response.json() == UNAUTHORIZED
    assert "x-auth-sub" not in response.headers


def test_토큰_원문은_로그에_남지_않음(client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    token = make_token(typ="refresh")

    with caplog.at_level("DEBUG", logger="mealprep.auth_verifier"):
        client.get("/verify", headers=bearer(token))
        client.get("/verify", headers=bearer(make_token()))

    assert token not in caplog.text and "Bearer" not in caplog.text
