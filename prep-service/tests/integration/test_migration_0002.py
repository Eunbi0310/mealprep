"""0002 인증·회원 리비전 시험 (실제 PostgreSQL 시험 DB): 옛 체험 줄 보존, 칸 규칙, 되돌리기.

시험 끝에 최신(head)으로 되돌려 뒤 시험이 쓸 수 있게 함.
"""

from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError

from mealprep.prep.settings import DatabaseSettings

pytestmark = pytest.mark.integration

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"
INITIAL_REVISION = "20261212_0001"
REVISION_0002 = "20261215_0002"
LEGACY_SUB = "trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60"
OTHER_SUB = "google-oauth2|12345"


@pytest.fixture
def alembic_config(test_database_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Config]:
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    config = Config(str(ALEMBIC_INI))
    yield config
    command.upgrade(config, "head")


@pytest.fixture
def engine(test_database_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    created = create_engine(DatabaseSettings(_env_file=None).sqlalchemy_url())
    yield created
    created.dispose()


def _scalar(engine: Engine, sql: str, **params: object) -> object:
    with engine.connect() as connection:
        return connection.execute(text(sql), params).scalar_one()


def _insert_v10_members(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into prep.members (sub, over14_confirmed, privacy_policy_version, agreed_at) "
                "values (:a, true, '2026-12-01', now()), (:b, true, '2026-12-01', now())"
            ),
            {"a": LEGACY_SUB, "b": OTHER_SUB},
        )


def test_배포_DB의_v1_0_체험_줄은_지워지지_않고_trial_UUID_줄만_옮길_수_있음(alembic_config: Config, engine: Engine):
    # Given: v1.0 모양 DB에 옛 줄 2개
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, INITIAL_REVISION)
    _insert_v10_members(engine)

    # When
    command.upgrade(alembic_config, REVISION_0002)

    # Then: 줄은 그대로, 모두 TRIAL, trial-UUID만 legacy_claimable
    assert _scalar(engine, "select count(*) from prep.members") == 2
    assert _scalar(engine, "select count(*) from prep.members where account_type = 'TRIAL'") == 2
    assert _scalar(engine, "select legacy_claimable from prep.members where sub = :sub", sub=LEGACY_SUB) is True
    assert _scalar(engine, "select legacy_claimable from prep.members where sub = :sub", sub=OTHER_SUB) is False
    assert _scalar(engine, "select count(*) from prep.auth_sessions") == 0


def test_14세_칸과_규칙이_없어짐(alembic_config: Config, engine: Engine):
    command.upgrade(alembic_config, REVISION_0002)

    assert (
        _scalar(
            engine,
            "select count(*) from information_schema.columns "
            "where table_schema = 'prep' and table_name = 'members' and column_name = 'over14_confirmed'",
        )
        == 0
    )
    assert (
        _scalar(
            engine,
            "select count(*) from information_schema.table_constraints "
            "where constraint_schema = 'prep' and constraint_name = 'ck_members_over14'",
        )
        == 0
    )


@pytest.mark.parametrize(
    ("account_type", "login_id", "password_hash", "nickname"),
    [
        ("MEMBER", None, "h", "닉네임"),  # 회원인데 아이디 없음
        ("TRIAL", "user_01", None, None),  # 체험판인데 아이디 있음
        ("MEMBER", "User_01", "h", "닉네임"),  # 아이디 모양 (대문자)
        ("MEMBER", "user_01", "h", "닉"),  # 닉네임 1자
        ("ADMIN", None, None, None),  # 모르는 계정 종류
    ],
)
def test_계정_칸_규칙을_어긴_줄은_DB가_막음(
    alembic_config: Config,
    engine: Engine,
    account_type: str,
    login_id: str | None,
    password_hash: str | None,
    nickname: str | None,
):
    command.upgrade(alembic_config, REVISION_0002)

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "insert into prep.members (sub, privacy_policy_version, agreed_at, "
                "account_type, login_id, password_hash, nickname) "
                "values ('s-1', 'v', now(), :account_type, :login_id, :password_hash, :nickname)"
            ),
            {"account_type": account_type, "login_id": login_id, "password_hash": password_hash, "nickname": nickname},
        )


def test_회원_아이디는_고유하고_세션은_회원과_함께_지워짐(alembic_config: Config, engine: Engine):
    command.upgrade(alembic_config, REVISION_0002)
    insert_member = (
        "insert into prep.members (sub, privacy_policy_version, agreed_at, account_type, login_id, password_hash, "
        "nickname) values (:sub, 'v', now(), 'MEMBER', :login, 'h', '닉네임') returning member_id"
    )
    with engine.begin() as connection:
        member_id = connection.execute(text(insert_member), {"sub": "s-1", "login": "user_01"}).scalar_one()
        connection.execute(
            text(
                "insert into prep.auth_sessions (member_id, token_hash, expires_at) "
                "values (:m, repeat('a', 64), now() + interval '1 day')"
            ),
            {"m": member_id},
        )

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text(insert_member), {"sub": "s-2", "login": "user_01"})

    with engine.begin() as connection:
        connection.execute(text("delete from prep.members"))
    assert _scalar(engine, "select count(*) from prep.auth_sessions") == 0


def test_되돌리면_회원_줄은_남고_14세_칸이_다시_생김(alembic_config: Config, engine: Engine):
    command.upgrade(alembic_config, REVISION_0002)
    with engine.begin() as connection:
        connection.execute(
            text(
                "insert into prep.members (sub, privacy_policy_version, agreed_at, account_type, login_id, "
                "password_hash, nickname) values ('s-1', 'v', now(), 'MEMBER', 'user_01', 'h', '닉네임')"
            )
        )

    command.downgrade(alembic_config, INITIAL_REVISION)

    assert _scalar(engine, "select count(*) from prep.members where over14_confirmed") == 1
    assert (
        _scalar(
            engine,
            "select count(*) from information_schema.tables "
            "where table_schema = 'prep' and table_name = 'auth_sessions'",
        )
        == 0
    )


def test_멱등_키_기록이_convertTrialToMember_작업을_받고_되돌리면_다시_막음(alembic_config: Config, engine: Engine):
    insert = (
        "insert into prep.idempotency_records (owner_sub, idempotency_key, operation, status_code, response_summary) "
        "values ('s-1', 'key-12345678', 'convertTrialToMember', 200, '{}')"
    )
    command.upgrade(alembic_config, REVISION_0002)
    with engine.begin() as connection:
        connection.execute(text(insert))
    assert _scalar(engine, "select count(*) from prep.idempotency_records") == 1

    command.downgrade(alembic_config, INITIAL_REVISION)

    assert _scalar(engine, "select count(*) from prep.idempotency_records") == 0
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(text(insert))
