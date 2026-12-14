"""돌아보기 답·나만의 기준·다음 판 일정 저장소 (reflections·container_reflections·personal_standards·next_schedules)."""

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from mealprep.prep.plan.domain.next_schedule import NextSchedule
from mealprep.prep.plan.domain.personal_standard import PersonalStandard
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.reflection import ContainerReflection, ReasonAnswer, Reflection
from mealprep.prep.plan.gateway.rows import (
    ContainerReflectionRow,
    NextScheduleRow,
    PersonalStandardRow,
    ReflectionRow,
)
from mealprep.prep.plan.usecase.interfaces import (
    NextScheduleRepository,
    PersonalStandardRepository,
    ReflectionRepository,
)
from mealprep.prep.plan.usecase.read_models import NextScheduleView
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork


def _to_standard(row: PersonalStandardRow) -> PersonalStandard:
    return PersonalStandard(
        member_id=row.member_id,
        version=row.version,
        next_container_count=row.next_container_count,
        menu_pair=tuple(row.menu_pair or ()),
        changed_reasons=tuple(row.changed_reasons or ()),
        rule_no=row.rule_no,
        base_plan_id=row.base_plan_id,
        decided_at=row.decided_at,
    )


class SqlAlchemyReflectionRepository(ReflectionRepository):
    """돌아보기 답 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find(self, plan_id: int) -> Reflection | None:
        """답 한 줄 + 통마다 답 (통 번호 오름차순)."""
        row = self._session.get(ReflectionRow, plan_id)
        if row is None:
            return None
        answers = self._session.execute(
            select(ContainerReflectionRow)
            .where(ContainerReflectionRow.plan_id == plan_id)
            .order_by(ContainerReflectionRow.container_id)
        ).scalars()
        return Reflection(
            plan_id=row.plan_id,
            answers=tuple(
                ContainerReflection(container_id=item.container_id, answer=ReasonAnswer(item.answer))
                for item in answers
            ),
            portion_answer=PortionAnswer(row.portion_answer) if row.portion_answer is not None else None,
            answered_at=row.answered_at,
        )

    def add(self, reflection: Reflection) -> None:
        """답 한 줄을 먼저 넣고 통마다 답을 넣음 (외래 키 차례)."""
        self._session.add(
            ReflectionRow(
                plan_id=reflection.plan_id,
                portion_answer=reflection.portion_answer.value if reflection.portion_answer is not None else None,
                answered_at=reflection.answered_at,
            )
        )
        self._session.flush()
        for item in reflection.answers:
            self._session.add(
                ContainerReflectionRow(
                    plan_id=reflection.plan_id, container_id=item.container_id, answer=item.answer.value
                )
            )
        self._session.flush()


class SqlAlchemyPersonalStandardRepository(PersonalStandardRepository):
    """나만의 기준 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find_latest(self, member_id: int) -> PersonalStandard | None:
        """가장 큰 판(版)."""
        row = self._session.execute(
            select(PersonalStandardRow)
            .where(PersonalStandardRow.member_id == member_id)
            .order_by(PersonalStandardRow.version.desc())
            .limit(1)
        ).scalar_one_or_none()
        return _to_standard(row) if row is not None else None

    def find_by_plan(self, plan_id: int) -> PersonalStandard | None:
        """근거 판이 이 판인 기준 (근거 판 고유)."""
        row = self._session.execute(
            select(PersonalStandardRow).where(PersonalStandardRow.base_plan_id == plan_id)
        ).scalar_one_or_none()
        return _to_standard(row) if row is not None else None

    def add_version(self, standard: PersonalStandard) -> None:
        """새 판(版) 한 줄."""
        self._session.add(
            PersonalStandardRow(
                member_id=standard.member_id,
                version=standard.version,
                next_container_count=standard.next_container_count,
                menu_pair=list(standard.menu_pair),
                changed_reasons=list(standard.changed_reasons),
                rule_no=standard.rule_no,
                base_plan_id=standard.base_plan_id,
                decided_at=standard.decided_at,
            )
        )
        self._session.flush()


class SqlAlchemyNextScheduleRepository(NextScheduleRepository):
    """다음 판 일정 저장소 (판 번호 고유).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def find_by_plan(self, plan_id: int) -> NextScheduleView | None:
        """지난 판의 일정 한 줄."""
        row = self._uow.session.get(NextScheduleRow, plan_id)
        if row is None:
            return None
        return NextScheduleView(
            plan_id=row.plan_id,
            ended_date=row.ended_date,
            first_days=row.first_days,
            current_days=row.current_days,
            scheduled_date=row.scheduled_date,
            next_started=row.next_started,
        )

    def find_for_update(self, plan_id: int) -> NextSchedule | None:
        """`SELECT ... FOR UPDATE`."""
        row = self._uow.session.execute(
            select(NextScheduleRow).where(NextScheduleRow.plan_id == plan_id).with_for_update()
        ).scalar_one_or_none()
        if row is None:
            return None
        return NextSchedule(
            plan_id=row.plan_id,
            member_id=row.member_id,
            ended_date=row.ended_date,
            first_days=row.first_days,
            current_days=row.current_days,
            scheduled_date=row.scheduled_date,
            postpone_count=row.postpone_count,
            next_started=row.next_started,
        )

    def save(self, schedule: NextSchedule) -> None:
        """`INSERT ... ON CONFLICT (plan_id) DO UPDATE` (일수·예정일만 고침, 마친 날·미룬 횟수는 그대로)."""
        statement = insert(NextScheduleRow).values(
            plan_id=schedule.plan_id,
            member_id=schedule.member_id,
            ended_date=schedule.ended_date,
            first_days=schedule.first_days,
            current_days=schedule.current_days,
            scheduled_date=schedule.scheduled_date,
            postpone_count=schedule.postpone_count,
            next_started=schedule.next_started,
        )
        self._uow.session.execute(
            statement.on_conflict_do_update(
                index_elements=[NextScheduleRow.plan_id],
                set_={
                    "first_days": statement.excluded.first_days,
                    "current_days": statement.excluded.current_days,
                    "scheduled_date": statement.excluded.scheduled_date,
                },
            )
        )
