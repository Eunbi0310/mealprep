"""0003 챌린지·사진 마이그레이션 시험 (별도 시험 DB): 내렸다 올려도 되고 멱등 허용 목록이 0002 값을 지킴."""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text

pytestmark = pytest.mark.integration
ALEMBIC_INI = Path(__file__).resolve().parents[3] / "alembic.ini"


def operations(engine) -> set[str]:
    with engine.connect() as connection:
        definition = connection.execute(
            text(
                "select pg_get_constraintdef(oid) from pg_constraint where conname = 'ck_idempotency_records_operation'"
            )
        ).scalar_one()
    return {name for name in ("convertTrialToMember", "createChallenge", "joinChallenge") if f"'{name}'" in definition}


def test_올림_내림_다시_올림과_허용_목록(db_engine, migrated_database_url):
    os.environ["DATABASE_URL"] = migrated_database_url
    config = Config(str(ALEMBIC_INI))
    try:
        assert operations(db_engine) == {"convertTrialToMember", "createChallenge", "joinChallenge"}
        command.downgrade(config, "20261215_0002")
        assert operations(db_engine) == {"convertTrialToMember", "joinChallenge"}
        with db_engine.connect() as connection:
            assert connection.execute(text("select to_regclass('prep.challenge_photos')")).scalar_one() is None
        command.upgrade(config, "head")
        with db_engine.connect() as connection:
            assert connection.execute(text("select to_regclass('prep.challenge_photos')")).scalar_one() is not None
            columns = {
                row[0]
                for row in connection.execute(
                    text("select column_name from information_schema.columns where table_name = 'challenges'")
                )
            }
        assert {"host_member_id", "created_at"} <= columns
        assert operations(db_engine) == {"convertTrialToMember", "createChallenge", "joinChallenge"}
    finally:
        os.environ.pop("DATABASE_URL", None)
