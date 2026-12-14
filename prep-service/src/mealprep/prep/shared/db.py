"""저장소 연결 (SQLAlchemy 동기 엔진·세션, ADR-018).

- 표 모델(`{X}Row`)의 바탕 클래스 `Base`는 여기 한곳. 모든 표는 스키마 `prep` (데이터 설계)
- 연결마다 시간 제한(`statement_timeout`·`lock_timeout`)과 시간대 UTC를 걺 (HL 6.5 4번, 저장은 UTC)
- SQLAlchemy는 이 파일과 각 칸 gateway에서만 import 함 (package-structure 7-2)
"""

from collections.abc import Mapping
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, MetaData, SmallInteger, String, create_engine, delete, select, text, update
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from mealprep.prep.settings import DatabaseSettings
from mealprep.prep.shared.idempotency import IdempotencyRecord, IdempotencyRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork

PREP_SCHEMA = "prep"

# 제약 이름 규칙: 데이터 설계 이름 규칙(pk_·fk_·uq_·ck_·ix_ + 표 + 뜻)과 같은 앞말
NAMING_CONVENTION = {
    "pk": "pk_%(table_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
}


class Base(DeclarativeBase):
    """표 모델 바탕 클래스. Alembic `env.py`가 `Base.metadata`를 씀."""

    metadata = MetaData(schema=PREP_SCHEMA, naming_convention=NAMING_CONVENTION)


def build_engine(settings: DatabaseSettings) -> Engine:
    """연결 풀과 시간 제한을 건 엔진을 만듦 (만들 때 DB에 닿지 않음).

    Args:
        settings: 저장소 설정

    Returns:
        SQLAlchemy 엔진
    """
    options = " ".join(
        [
            f"-c statement_timeout={settings.db_statement_timeout_ms}",
            f"-c lock_timeout={settings.db_lock_timeout_ms}",
            "-c timezone=UTC",
            f"-c search_path={PREP_SCHEMA}",
        ]
    )
    return create_engine(
        settings.sqlalchemy_url(),
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_timeout=settings.db_pool_timeout_seconds,
        pool_pre_ping=True,
        connect_args={"options": options},
    )


class DatabaseSessionFactory:
    """엔진 하나로 세션을 만들어 주는 곳 (UnitOfWork가 씀).

    Args:
        engine: SQLAlchemy 엔진
    """

    def __init__(self, engine: Engine) -> None:
        self._engine = engine
        self._sessionmaker = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)

    @property
    def engine(self) -> Engine:
        """감싼 엔진."""
        return self._engine

    def create_session(self) -> Session:
        """새 세션 (부른 쪽이 닫음).

        Returns:
            SQLAlchemy 세션
        """
        return self._sessionmaker()

    def ping(self) -> bool:
        """DB에 닿는지 `SELECT 1`로 확인함 (`/health/ready`).

        Returns:
            닿으면 True

        Raises:
            sqlalchemy.exc.SQLAlchemyError: 닿지 않을 때
        """
        with self._engine.connect() as connection:
            return connection.execute(text("SELECT 1")).scalar_one() == 1

    def dispose(self) -> None:
        """연결 풀을 닫음 (앱이 끝날 때)."""
        self._engine.dispose()


class SqlAlchemyUnitOfWork(UnitOfWork):
    """세션 하나 = 트랜잭션 하나 (`with` 마다 새 세션).

    저장소들은 이 객체를 받아 `session`으로 같은 트랜잭션을 씀 (package-structure 8-3 2번).

    Args:
        session_factory: 세션 공장
    """

    def __init__(self, session_factory: DatabaseSessionFactory) -> None:
        self._session_factory = session_factory
        self._session: Session | None = None

    @property
    def session(self) -> Session:
        """지금 트랜잭션의 세션.

        Raises:
            RuntimeError: `with` 밖에서 부를 때 (트랜잭션 없이 저장소를 쓰는 실수)
        """
        if self._session is None:
            raise RuntimeError("UnitOfWork 트랜잭션 밖에서 저장소를 씀")
        return self._session

    def _begin(self) -> None:
        if self._session is not None:
            raise RuntimeError("UnitOfWork 트랜잭션이 이미 열려 있음")
        self._session = self._session_factory.create_session()

    def _close(self) -> None:
        if self._session is not None:
            self._session.close()
            self._session = None

    def commit(self) -> None:
        """세션 바뀜을 확정함."""
        self.session.commit()

    def rollback(self) -> None:
        """확정하지 않은 바뀜을 되돌림."""
        if self._session is not None:
            self._session.rollback()


# Cognito sub 저장 칸 길이 (데이터 설계 members.sub·idempotency_records.owner_sub VARCHAR(64)).
# 사용자 머리글 검사(CurrentUserDependency)도 같은 값을 씀 (API 시험 B-2)
SUB_MAX_LENGTH = 64


class IdempotencyRow(Base):
    """표 `idempotency_records` (멱등 키 기록)."""

    __tablename__ = "idempotency_records"

    owner_sub: Mapped[str] = mapped_column(String(SUB_MAX_LENGTH), primary_key=True)
    idempotency_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    operation: Mapped[str] = mapped_column(String(40))
    status_code: Mapped[int] = mapped_column(SmallInteger)
    response_summary: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SqlAlchemyIdempotencyRepository(IdempotencyRepository):
    """멱등 키 기록 저장소 (PostgreSQL `ON CONFLICT DO NOTHING RETURNING`).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def insert(self, record: IdempotencyRecord) -> bool:
        """기록을 넣음 (같은 키가 확정 전이면 그 트랜잭션이 끝날 때까지 기다림)."""
        statement = (
            insert(IdempotencyRow)
            .values(
                owner_sub=record.owner_sub,
                idempotency_key=record.idempotency_key,
                operation=record.operation,
                status_code=record.status_code,
                response_summary=dict(record.response_summary),
                created_at=record.created_at,
            )
            .on_conflict_do_nothing(index_elements=[IdempotencyRow.owner_sub, IdempotencyRow.idempotency_key])
            .returning(IdempotencyRow.idempotency_key)
        )
        return self._uow.session.execute(statement).first() is not None

    def find(self, owner_sub: str, idempotency_key: str) -> IdempotencyRecord | None:
        """기록을 찾음 (저장소에 확정된 값)."""
        row = self._uow.session.execute(
            select(IdempotencyRow).where(
                IdempotencyRow.owner_sub == owner_sub, IdempotencyRow.idempotency_key == idempotency_key
            )
        ).scalar_one_or_none()
        if row is None:
            return None
        return IdempotencyRecord(
            owner_sub=row.owner_sub,
            idempotency_key=row.idempotency_key,
            operation=row.operation,
            status_code=row.status_code,
            response_summary=row.response_summary,
            created_at=row.created_at,
        )

    def save_response(self, owner_sub: str, idempotency_key: str, response_summary: Mapping[str, Any]) -> None:
        """응답 요약을 채움."""
        self._uow.session.execute(
            update(IdempotencyRow)
            .where(IdempotencyRow.owner_sub == owner_sub, IdempotencyRow.idempotency_key == idempotency_key)
            .values(response_summary=dict(response_summary))
        )

    def delete_created_before(self, cutoff: datetime) -> int:
        """보관 기간이 지난 기록을 지움."""
        result = self._uow.session.execute(delete(IdempotencyRow).where(IdempotencyRow.created_at < cutoff))
        return result.rowcount
