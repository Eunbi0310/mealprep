"""auth-verifier 시험 공통 준비: 시험용 RSA 키로 Cognito 접근 토큰과 JWKS를 직접 만듦 (네트워크 안 씀)."""

import base64
import time
from collections.abc import Callable
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from mealprep.auth_verifier.jwks import JwksCache
from mealprep.auth_verifier.main import create_app
from mealprep.auth_verifier.settings import VerifierSettings
from mealprep.auth_verifier.verifier import TokenVerifier

REGION = "ap-northeast-2"
POOL_ID = "ap-northeast-2_TestPool1"
CLIENT_ID = "test-client-id-1234"
ISSUER = f"https://cognito-idp.{REGION}.amazonaws.com/{POOL_ID}"
KID = "kid-main"


class TestKey:
    """시험용 RSA 키 한 쌍 (pytest가 시험 클래스로 오해하지 않게 `__test__` 끔)."""

    __test__ = False

    def __init__(self, kid: str) -> None:
        self.kid = kid
        self.private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.private_pem = self.private.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
        )

    def jwk(self) -> dict[str, str]:
        numbers = self.private.public_key().public_numbers()

        def encode(value: int) -> str:
            raw = value.to_bytes((value.bit_length() + 7) // 8, "big")
            return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

        return {
            "kty": "RSA",
            "kid": self.kid,
            "alg": "RS256",
            "use": "sig",
            "n": encode(numbers.n),
            "e": encode(numbers.e),
        }


@pytest.fixture(autouse=True)
def ignore_workspace_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """뿌리 `.env`(로컬 개발 값)가 시험에 섞이지 않게 함."""
    monkeypatch.setitem(VerifierSettings.model_config, "env_file", None)


@pytest.fixture(scope="session")
def main_key() -> TestKey:
    return TestKey(KID)


@pytest.fixture(scope="session")
def other_key() -> TestKey:
    """JWKS에 없는 다른 키 (서명 위조·모르는 kid 시험용)."""
    return TestKey("kid-other")


class FakeClock:
    """JWKS 보관 시간을 재는 가짜 시계."""

    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class FakeJwks:
    """JWKS 받기 대역: 받은 횟수를 세고, 키 목록을 바꾸거나 장애를 낼 수 있음."""

    def __init__(self, keys: list[TestKey]) -> None:
        self.keys = keys
        self.calls = 0
        self.fail = False

    def __call__(self) -> dict[str, Any]:
        self.calls += 1
        if self.fail:
            from mealprep.auth_verifier.jwks import JwksUnavailableError

            raise JwksUnavailableError("fake outage")
        return {"keys": [key.jwk() for key in self.keys]}


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def jwks(main_key: TestKey) -> FakeJwks:
    return FakeJwks([main_key])


@pytest.fixture
def settings() -> VerifierSettings:
    return VerifierSettings(
        auth_verifier_mode="cognito",
        cognito_region=REGION,
        cognito_user_pool_id=POOL_ID,
        cognito_app_client_id=CLIENT_ID,
    )


@pytest.fixture
def cache(jwks: FakeJwks, clock: FakeClock) -> JwksCache:
    return JwksCache(jwks, ttl_seconds=3600, refetch_cooldown_seconds=30, monotonic=clock)


@pytest.fixture
def verifier(cache: JwksCache) -> TokenVerifier:
    return TokenVerifier(cache, ISSUER, CLIENT_ID)


@pytest.fixture
def client(settings: VerifierSettings, verifier: TokenVerifier) -> TestClient:
    return TestClient(create_app(settings, verifier))


MakeToken = Callable[..., str]


@pytest.fixture
def make_token(main_key: TestKey) -> MakeToken:
    """접근 토큰 만들기. 기본값은 통과하는 토큰이고, 인자로 칸을 덮어쓰거나(None이면 칸 삭제) 서명 키·머리를 바꿈."""

    def build(
        *,
        key: TestKey | None = None,
        algorithm: str = "RS256",
        headers: dict[str, Any] | None = None,
        **overrides: Any,
    ) -> str:
        signer = key or main_key
        now = int(time.time())
        claims: dict[str, Any] = {
            "sub": "abcd-1234-sub",
            "iss": ISSUER,
            "client_id": CLIENT_ID,
            "token_use": "access",
            "scope": "openid",
            "iat": now - 10,
            "exp": now + 3600,
            "cognito:groups": ["admins", "beta"],
        }
        claims.update(overrides)
        claims = {name: value for name, value in claims.items() if value is not None}
        header = {"kid": signer.kid, **(headers or {})}
        header = {name: value for name, value in header.items() if value is not None}
        if algorithm == "RS256":
            return jwt.encode(claims, signer.private_pem, algorithm="RS256", headers=header)
        return jwt.encode(claims, "secret-for-test-secret-for-test-xx", algorithm=algorithm, headers=header)

    return build
