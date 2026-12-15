"""인증 설정 시험 (`AUTH_*`·`PASSWORD_HASH_*`): 기본값, 키 길이, AuthWiring 필수 키."""

import pytest
from pydantic import ValidationError

from mealprep.prep.auth.wiring import AuthWiring


def test_기본값은_설계_표와_같고_쿠키는_기본_Secure(make_prep_settings):
    settings = make_prep_settings(auth_cookie_secure=True)

    assert settings.auth_token_issuer == "mealroutine"
    assert settings.auth_token_audience == "mealprep-api"
    assert settings.auth_access_token_ttl_seconds == 1800
    assert settings.auth_refresh_token_ttl_days == 90
    assert settings.auth_refresh_cookie_name == "mr_refresh"
    assert (settings.auth_max_sessions_per_member, settings.auth_login_max_failures) == (5, 5)
    assert settings.auth_login_lock_minutes == 10
    assert (settings.password_hash_time_cost, settings.password_hash_memory_kib) == (1, 1024)  # 시험용 가벼운 값
    assert settings.legacy_trial_claim_enabled is True


def test_서명_키가_32바이트보다_짧으면_시작_실패(make_prep_settings):
    with pytest.raises(ValidationError):
        make_prep_settings(auth_token_secret="short-key")


@pytest.mark.parametrize("blank", ["", "   "])
def test_빈_서명_키는_없음으로_보고_작업은_키_없이_뜸(make_prep_settings, blank):
    assert make_prep_settings(auth_token_secret=blank).auth_token_secret is None


def test_서명_키가_없으면_API_조립이_실패(make_prep_settings):
    settings = make_prep_settings(auth_token_secret=None)

    with pytest.raises(ValueError, match="AUTH_TOKEN_SECRET"):
        AuthWiring(settings, None, None, None)  # type: ignore[arg-type]


def test_환경_변수_이름으로_읽음(make_prep_settings, monkeypatch):
    monkeypatch.setenv("AUTH_LOGIN_MAX_FAILURES", "7")
    monkeypatch.setenv("LEGACY_TRIAL_CLAIM_ENABLED", "false")

    from mealprep.prep.settings import PrepSettings

    settings = PrepSettings(
        _env_file=None,
        environment="local",
        config_backend="local-file",
        rule_config_file=make_prep_settings().rule_config_file,
        database_url="postgresql://u:p@127.0.0.1:1/x",
        cognito_backend="local",
        fcm_backend="log",
    )

    assert settings.auth_login_max_failures == 7
    assert settings.legacy_trial_claim_enabled is False
