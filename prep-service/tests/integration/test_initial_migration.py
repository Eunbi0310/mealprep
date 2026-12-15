"""첫 Alembic 리비전 시험 (실제 PostgreSQL 시험 DB): 올리기 → 내리기 → 다시 올리기."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from mealprep.prep.settings import DatabaseSettings

pytestmark = pytest.mark.integration

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"
EXPECTED_TABLES = 21
EXPECTED_FOREIGN_KEYS = 23
INITIAL_REVISION = "20261212_0001"  # 첫 리비전만 시험 (뒤 리비전은 각자 시험이 맡음)


@pytest.fixture
def alembic_config(test_database_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Config]:
    # env.py는 DATABASE_URL을 읽으므로 시험 DB 주소로 덮어씀 (환경 변수가 .env보다 앞섬)
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    config = Config(str(ALEMBIC_INI))
    yield config
    # 뒤 시험이 쓰는 최신 모양으로 되돌려 놓음
    command.upgrade(config, "head")


@pytest.fixture
def engine(test_database_url: str, monkeypatch: pytest.MonkeyPatch) -> Engine:
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    created = create_engine(DatabaseSettings(_env_file=None).sqlalchemy_url())
    yield created
    created.dispose()


def _count(engine: Engine, sql: str) -> int:
    with engine.connect() as connection:
        return connection.execute(text(sql)).scalar_one()


def _business_tables(engine: Engine) -> int:
    return _count(
        engine,
        "select count(*) from information_schema.tables where table_schema = 'prep' "
        "and table_type = 'BASE TABLE' and table_name <> 'alembic_version'",
    )


def test_올리고_내리고_다시_올려도_표_21개와_조회_함수가_생김(alembic_config: Config, engine: Engine):
    # Given: 시험 DB를 비움
    command.downgrade(alembic_config, "base")
    assert _business_tables(engine) == 0

    # When
    command.upgrade(alembic_config, INITIAL_REVISION)

    # Then
    assert _business_tables(engine) == EXPECTED_TABLES
    assert _count(engine, "select count(*) from information_schema.views where table_schema = 'prep'") == 1
    assert (
        _count(
            engine,
            "select count(*) from information_schema.table_constraints "
            "where constraint_schema = 'prep' and constraint_type = 'FOREIGN KEY'",
        )
        == EXPECTED_FOREIGN_KEYS
    )
    assert _count(engine, "select count(*) from prep.job_records") == 2
    assert _count(engine, "select count(*) from prep.alembic_version where version_num = '20261212_0001'") == 1


def test_결과_숫자_검사_함수는_만든_통_0이면_완료율_null만_받음(alembic_config: Config, engine: Engine):
    command.upgrade(alembic_config, INITIAL_REVISION)
    sql = text("select prep.is_valid_result_numbers(cast(:numbers as jsonb))")
    zero_made = (
        '{"made_count": 0, "eaten_count": 0, "not_eaten_count": 0, '
        '"safe_discard_count": 0, "blank_count": 0, "completion_rate": %s}'
    )

    with engine.connect() as connection:
        accepts_null = connection.execute(sql, {"numbers": zero_made % "null"}).scalar_one()
        accepts_zero = connection.execute(sql, {"numbers": zero_made % "0"}).scalar_one()

    assert accepts_null is True
    assert accepts_zero is False
