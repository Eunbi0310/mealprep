"""인증 칸 gateway 시험: 비밀번호 해시(argon2id), 접근 토큰(JWT HS256), 갱신 토큰 (TC-101·108·111 바탕)."""

from datetime import UTC, datetime

import jwt
import pytest

from mealprep.prep.auth.gateway.password_hasher import Argon2PasswordHasher
from mealprep.prep.auth.gateway.token_issuer import Hs256AccessTokenIssuer, RandomRefreshTokenFactory

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=UTC)
SECRET = "unit-test-secret-key-0123456789-abcdefghij"


@pytest.fixture
def hasher() -> Argon2PasswordHasher:
    return Argon2PasswordHasher(time_cost=1, memory_kib=1024, parallelism=1)


def test_해시는_argon2id이고_같은_비밀번호도_소금이_달라_다름(hasher):
    first, second = hasher.hash("dosirak2027"), hasher.hash("dosirak2027")

    assert first.startswith("$argon2id$")
    assert first != second
    assert "dosirak2027" not in first


def test_맞는_비밀번호만_통과하고_깨진_해시는_예외_없이_거짓(hasher):
    stored = hasher.hash("dosirak2027")

    assert hasher.verify(stored, "dosirak2027") is True
    assert hasher.verify(stored, "dosirak2028") is False
    assert hasher.verify("not-a-hash", "dosirak2027") is False
    assert hasher.verify("", "") is False


def test_없는_아이디용_시간_맞추기는_예외_없이_끝남(hasher):
    hasher.burn_time("anything1")


def test_접근_토큰은_HS256에_sub_iss_aud_iat_exp_typ_access를_담음():
    issued = Hs256AccessTokenIssuer(SECRET, "mealroutine", "mealprep-api", 1800).issue("sub-1", NOW)

    claims = jwt.decode(
        issued.token,
        SECRET,
        algorithms=["HS256"],
        audience="mealprep-api",
        issuer="mealroutine",
        options={"verify_exp": False, "verify_iat": False},
    )
    assert jwt.get_unverified_header(issued.token)["alg"] == "HS256"
    assert claims == {
        "sub": "sub-1",
        "iss": "mealroutine",
        "aud": "mealprep-api",
        "iat": int(NOW.timestamp()),
        "exp": int(NOW.timestamp()) + 1800,
        "typ": "access",
    }
    assert issued.expires_in == 1800


def test_갱신_토큰은_매번_다른_무작위_값이고_저장용은_SHA256_16진수_64자():
    factory = RandomRefreshTokenFactory()

    first, second = factory.new_token(), factory.new_token()

    assert first != second
    assert len(first) >= 43  # 32바이트 base64url
    hashed = factory.hash(first)
    assert len(hashed) == 64
    assert set(hashed) <= set("0123456789abcdef")
    assert first not in hashed
    assert factory.hash(first) == hashed
