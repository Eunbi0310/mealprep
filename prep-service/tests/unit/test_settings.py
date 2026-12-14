"""PrepSettings 시험: 저장소 주소 바꾸기, 연결 풀 기본값(D-11), 로컬 대체 막기(D-10)."""

from collections.abc import Callable

import pytest
from pydantic import ValidationError

from mealprep.prep.settings import DatabaseSettings, PrepSettings

MakeSettings = Callable[..., PrepSettings]


def test_기본값은_HL_6_5_연결_풀_예산(make_prep_settings: MakeSettings):
    settings = make_prep_settings()

    assert settings.service_name == "prep-service"
    assert (settings.db_pool_size, settings.db_max_overflow) == (5, 5)
    assert settings.db_pool_timeout_seconds == 3
    assert (settings.db_statement_timeout_ms, settings.db_lock_timeout_ms) == (5000, 3000)
    assert settings.auth_sub_header == "X-Mealprep-User-Sub"


def test_postgresql_주소는_psycopg_드라이버로_바뀜(make_prep_settings: MakeSettings):
    url = make_prep_settings().sqlalchemy_url()

    assert url.drivername == "postgresql+psycopg"
    assert url.database == "prep_test"


def test_주소의_암호는_문자열로_찍어도_가려짐(make_prep_settings: MakeSettings):
    settings = make_prep_settings()

    assert "test-password" not in repr(settings)
    assert "test-password" not in str(settings.sqlalchemy_url())


def test_PostgreSQL이_아닌_주소는_시작_실패(make_prep_settings: MakeSettings):
    with pytest.raises(ValidationError, match="PostgreSQL"):
        make_prep_settings(database_url="mysql://u:p@127.0.0.1:3306/mealprep")


def test_DATABASE_URL이_없으면_시작_실패(make_prep_settings: MakeSettings):
    with pytest.raises(ValidationError, match="database_url"):
        PrepSettings(
            _env_file=None,
            environment="local",
            config_backend="local-file",
            rule_config_file="a.json",
            cognito_backend="local",
            fcm_backend="log",
        )


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"cognito_backend": "local"}, "COGNITO_BACKEND=local"),
        ({"cognito_backend": "cognito", "cognito_user_pool_id": "pool", "fcm_backend": "log"}, "FCM_BACKEND=log"),
    ],
)
def test_로컬이_아닌데_로컬_대체를_고르면_시작_실패(make_prep_settings: MakeSettings, overrides, message):
    base = {
        "environment": "prod",
        "config_backend": "parameter-store",
        "parameter_path": "/mealprep/prod/",
        "aws_region": "ap-northeast-2",
        "rule_config_file": None,
    }
    with pytest.raises(ValidationError, match=message):
        make_prep_settings(**{**base, **overrides})


def test_운영_공급처는_필요한_값이_있어야_함(make_prep_settings: MakeSettings):
    with pytest.raises(ValidationError, match="COGNITO_USER_POOL_ID"):
        make_prep_settings(cognito_backend="cognito")
    with pytest.raises(ValidationError, match="FCM_CREDENTIALS_PARAMETER"):
        make_prep_settings(fcm_backend="firebase")


def test_Alembic용_저장소_설정은_DB_칸만_읽음(monkeypatch: pytest.MonkeyPatch):
    # Given: 저장소 주소만 있음 (로그인·알림 설정 없음)
    monkeypatch.setenv("DATABASE_URL", "postgresql://tester:test-password@127.0.0.1:5432/prep")

    # When
    settings = DatabaseSettings(_env_file=None)

    # Then
    assert settings.sqlalchemy_url().drivername == "postgresql+psycopg"
