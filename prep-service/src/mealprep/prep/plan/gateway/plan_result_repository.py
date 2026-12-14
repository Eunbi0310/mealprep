"""판 결과 저장소 (plan_results, 판 번호 고유 키 `ON CONFLICT DO NOTHING`, NFR-C12)."""

from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from mealprep.prep.plan.domain.plan_result import PlanResult, ResultNumbers
from mealprep.prep.plan.gateway.rows import PlanResultRow
from mealprep.prep.plan.usecase.interfaces import PlanResultRepository
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork


def _to_result(row: PlanResultRow) -> PlanResult:
    return PlanResult(
        plan_id=row.plan_id,
        member_id=row.member_id,
        ended_date=row.ended_date,
        no_container_record=row.no_container_record,
        all_checked_in_time=row.all_checked_in_time,
        includes_fill=row.includes_fill,
        confirmed=ResultNumbers.from_json(row.confirmed_numbers),
        latest=ResultNumbers.from_json(row.latest_numbers),
        first_viewed_at=row.first_viewed_at,
    )


class SqlAlchemyPlanResultRepository(PlanResultRepository):
    """판 결과 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find(self, plan_id: int) -> PlanResult | None:
        """판 결과 한 줄."""
        row = self._session.execute(
            select(PlanResultRow).where(PlanResultRow.plan_id == plan_id).execution_options(populate_existing=True)
        ).scalar_one_or_none()
        return _to_result(row) if row is not None else None

    def insert_if_absent(self, result: PlanResult) -> bool:
        """`INSERT ... ON CONFLICT (plan_id) DO NOTHING RETURNING`."""
        statement = (
            insert(PlanResultRow)
            .values(
                plan_id=result.plan_id,
                member_id=result.member_id,
                ended_date=result.ended_date,
                no_container_record=result.no_container_record,
                all_checked_in_time=result.all_checked_in_time,
                includes_fill=result.includes_fill,
                confirmed_numbers=result.confirmed.to_json(),
                latest_numbers=result.latest.to_json(),
                first_viewed_at=result.first_viewed_at,
            )
            .on_conflict_do_nothing(index_elements=[PlanResultRow.plan_id])
            .returning(PlanResultRow.plan_id)
        )
        return self._session.execute(statement).scalar_one_or_none() is not None

    def save(self, result: PlanResult) -> None:
        """다시 센 값·표시를 고침 (처음 본 시각은 건드리지 않음)."""
        self._session.execute(
            update(PlanResultRow)
            .where(PlanResultRow.plan_id == result.plan_id)
            .values(
                all_checked_in_time=result.all_checked_in_time,
                includes_fill=result.includes_fill,
                confirmed_numbers=result.confirmed.to_json(),
                latest_numbers=result.latest.to_json(),
            )
        )

    def record_first_view(self, plan_id: int, viewed_at: datetime) -> None:
        """처음 본 시각이 비었을 때만 채움."""
        self._session.execute(
            update(PlanResultRow)
            .where(PlanResultRow.plan_id == plan_id, PlanResultRow.first_viewed_at.is_(None))
            .values(first_viewed_at=viewed_at)
        )
