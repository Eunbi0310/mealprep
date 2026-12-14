"""Alembic 실행 환경 (prep-service).

- DB 주소: `DatabaseSettings`(환경 변수 `DATABASE_URL`, 로컬은 뿌리 `.env`)에서만 읽음. ini에 적지 않음
- 대상 메타데이터: `mealprep.prep.shared.db.Base.metadata`. 칸마다 `gateway/rows.py`를 모두 읽어 둠
- 버전 표: 스키마 `prep` 안 (`public`에 쓸 권한이 없어도 돌게)
"""

import importlib
import pkgutil
from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool, text

import mealprep.prep
from mealprep.prep.settings import DatabaseSettings
from mealprep.prep.shared.db import PREP_SCHEMA, Base

ROW_MODULE_NAME = "rows"

config = context.config
if config.config_file_name is not None:
    # 시험이 같은 프로세스에서 마이그레이션을 돌려도 앱 로거가 꺼지지 않게 함
    fileConfig(config.config_file_name, disable_existing_loggers=False)


def load_row_modules() -> list[str]:
    """`mealprep.prep` 아래 모든 `rows` 모듈을 import 해 표 모델을 `Base.metadata`에 올림.

    Returns:
        읽은 모듈 이름 목록
    """
    loaded: list[str] = []
    for module in pkgutil.walk_packages(mealprep.prep.__path__, prefix=f"{mealprep.prep.__name__}."):
        if module.name.rsplit(".", 1)[-1] == ROW_MODULE_NAME:
            importlib.import_module(module.name)
            loaded.append(module.name)
    return loaded


load_row_modules()
target_metadata = Base.metadata


def _database_url() -> str:
    return DatabaseSettings().sqlalchemy_url().render_as_string(hide_password=False)


def run_migrations_offline() -> None:
    """DB에 닿지 않고 SQL만 찍음 (`alembic upgrade head --sql`)."""
    context.configure(
        url=_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        version_table_schema=PREP_SCHEMA,
        include_schemas=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """DB에 닿아 한 트랜잭션으로 바꿈."""
    engine = create_engine(_database_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        # 버전 표를 스키마 prep에 두므로 스키마를 먼저 만듦 (DDL 블록 1의 같은 문장은 IF NOT EXISTS라 겹쳐도 됨)
        connection.execute(text(f"CREATE SCHEMA IF NOT EXISTS {PREP_SCHEMA}"))
        connection.commit()
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            version_table_schema=PREP_SCHEMA,
            include_schemas=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
