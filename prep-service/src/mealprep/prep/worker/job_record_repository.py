"""작업 잠금·기록 저장소 (job_records, 줄 2개 고정: MORNING·EVENING)."""

from collections.abc import Mapping, Sequence
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import ARRAY, Date, DateTime, String, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import Base, DatabaseSessionFactory, SqlAlchemyUnitOfWork
from mealprep.prep.worker.job_runner import JobName, JobRecordRepository


class JobRecordRow(Base):
    """표 `job_records`."""

    __tablename__ = "job_records"

    job_name: Mapped[str] = mapped_column(String(16), primary_key=True)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_success_date: Mapped[date | None] = mapped_column(Date)
    last_success_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_failed_steps: Mapped[list[str]] = mapped_column(ARRAY(String(40)), server_default="{}")
    last_counts: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default="{}")


class SqlAlchemyJobRecordRepository(JobRecordRepository):
    """작업 잠금·기록 저장소 (부를 때마다 짧은 트랜잭션 하나로 확정, 다른 실행이 바로 봄).

    Args:
        session_factory: 세션 공장
    """

    def __init__(self, session_factory: DatabaseSessionFactory) -> None:
        self._session_factory = session_factory

    def try_lock(self, job: JobName, now: datetime, lease: timedelta) -> bool:
        """`UPDATE ... WHERE locked_at IS NULL OR locked_at < now - lease RETURNING`."""
        row = JobRecordRow
        statement = (
            update(row)
            .where(row.job_name == job.value, (row.locked_at.is_(None)) | (row.locked_at < now - lease))
            .values(locked_at=now)
            .returning(row.job_name)
        )
        with SqlAlchemyUnitOfWork(self._session_factory) as uow:
            locked = uow.session.execute(statement).scalar_one_or_none() is not None
            uow.commit()
            return locked

    def record_success(self, job: JobName, today: date, now: datetime, counts: Mapping[str, Mapping[str, int]]) -> None:
        """성공 기록 + 잠금 풀기."""
        self._update(
            job,
            locked_at=None,
            last_success_date=today,
            last_success_at=now,
            last_failed_steps=[],
            last_counts={name: dict(value) for name, value in counts.items()},
        )

    def record_failure(
        self, job: JobName, failed_steps: Sequence[str], counts: Mapping[str, Mapping[str, int]]
    ) -> None:
        """실패 기록 + 잠금 풀기 (마지막 성공 날짜·시각 그대로)."""
        self._update(
            job,
            locked_at=None,
            last_failed_steps=list(failed_steps),
            last_counts={name: dict(value) for name, value in counts.items()},
        )

    def _update(self, job: JobName, **values: Any) -> None:
        with SqlAlchemyUnitOfWork(self._session_factory) as uow:
            uow.session.execute(update(JobRecordRow).where(JobRecordRow.job_name == job.value).values(**values))
            uow.commit()
