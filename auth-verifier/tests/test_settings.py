"""설정 시험: 필수 값·기본값·주소 조립."""

import pytest
from pydantic import ValidationError

from mealprep.auth_verifier.settings import VerifierSettings

NAMES = (
    "AUTH_VERIFIER_MODE",
    "AUTH_TOKEN_SECRET",
    "AUTH_TOKEN_ISSUER",
    "AUTH_TOKEN_AUDIENCE",
    "COGNITO_REGION",
    "COGNITO_USER_POOL_ID",
    "COGNITO_APP_CLIENT_ID",
    "JWKS_CACHE_SECONDS",
    "LOG_LEVEL",
)


@pytest.fixture(autouse=True)
def clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in NAMES:
        monkeypatch.delenv(name, raising=False)


def test_필수_값이_없으면_시작_실패() -> None:
    with pytest.raises(ValidationError):
        VerifierSettings()  # type: ignore[call-arg]


def test_환경_변수에서_읽고_기본값을_채움(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_VERIFIER_MODE", "cognito")
    monkeypatch.setenv("COGNITO_REGION", "ap-northeast-2")
    monkeypatch.setenv("COGNITO_USER_POOL_ID", "ap-northeast-2_AbCdEf123")
    monkeypatch.setenv("COGNITO_APP_CLIENT_ID", "client-1")

    settings = VerifierSettings()  # type: ignore[call-arg]

    assert settings.jwks_cache_seconds == 3600
    assert settings.log_level == "INFO"
    assert settings.issuer == "https://cognito-idp.ap-northeast-2.amazonaws.com/ap-northeast-2_AbCdEf123"
    assert settings.jwks_url == f"{settings.issuer}/.well-known/jwks.json"


def test_빈_값이나_이상한_리전은_거절(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_VERIFIER_MODE", "cognito")
    monkeypatch.setenv("COGNITO_REGION", "evil.com/x")
    monkeypatch.setenv("COGNITO_USER_POOL_ID", "pool")
    monkeypatch.setenv("COGNITO_APP_CLIENT_ID", "client-1")

    with pytest.raises(ValidationError):
        VerifierSettings()  # type: ignore[call-arg]


def test_기본_방식은_local_token이고_서명_키_없이는_시작_실패(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValidationError):
        VerifierSettings()  # type: ignore[call-arg]

    monkeypatch.setenv("AUTH_TOKEN_SECRET", "x" * 32)
    settings = VerifierSettings()  # type: ignore[call-arg]

    assert settings.auth_verifier_mode == "local-token"
    assert (settings.auth_token_issuer, settings.auth_token_audience) == ("mealroutine", "mealprep-api")


def test_서명_키가_32바이트보다_짧으면_거절(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_TOKEN_SECRET", "x" * 31)

    with pytest.raises(ValidationError):
        VerifierSettings()  # type: ignore[call-arg]


def test_local_token_방식은_Cognito_값_없이_시작됨(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_VERIFIER_MODE", "local-token")
    monkeypatch.setenv("AUTH_TOKEN_SECRET", "y" * 40)

    assert VerifierSettings().cognito_region is None  # type: ignore[call-arg]


def test_cognito_방식은_Cognito_값_3개가_필수(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_VERIFIER_MODE", "cognito")
    monkeypatch.setenv("COGNITO_REGION", "ap-northeast-2")

    with pytest.raises(ValidationError):
        VerifierSettings()  # type: ignore[call-arg]
