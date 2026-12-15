"""밀프렙 기록 칸 저장소 구현 (SQLAlchemy, 표 모델은 `rows.py`).

- 쓰기 저장소는 판 줄을 `FOR UPDATE`로 잠가 같은 판 쓰기를 차례로 처리 (데이터 설계 7장)
- 모든 조회에 회원 번호 조건을 붙임 (남의 판 = 없는 판, SC1·NFR-S11)
"""

from collections.abc import Iterable, Mapping, Sequence
from datetime import date, datetime, timedelta

from sqlalchemy import Date, and_, cast, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from mealprep.common.time import KST, kst_date, start_of_kst_day
from mealprep.prep.plan.domain.container import Container, ContainerMenu, StatusHistory
from mealprep.prep.plan.domain.errors import PlanNotFoundError
from mealprep.prep.plan.domain.plan import ContainerCountChange, MyMenu, Plan, PreviousPlan
from mealprep.prep.plan.domain.portion_guide_policy import GuideBasis
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus, Continuation, MenuKind, PlanStatus
from mealprep.prep.plan.gateway.rows import (
    ContainerCountChangeRow,
    ContainerReflectionRow,
    ContainerRow,
    ContainerStatusHistoryRow,
    MyMenuRow,
    NextScheduleRow,
    PersonalStandardRow,
    PlanResultRow,
    PlanRow,
    ReflectionRow,
    ReminderReservationRow,
)
from mealprep.prep.plan.usecase.interfaces import (
    PlanLifecycleRepository,
    PlanReadRepository,
    PlanRepository,
    StatusHistoryRepository,
)
from mealprep.prep.plan.usecase.list_ended_plans import EndedPlanReadRepository
from mealprep.prep.plan.usecase.read_models import (
    CalendarDayEntry,
    CalendarSummary,
    EndedPlanItem,
    MenuLabel,
    MyMenuSummary,
)
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork

ACTIVE_STATUSES = (PlanStatus.BEFORE_RECORD.value, PlanStatus.IN_PROGRESS.value)
RESERVED = "RESERVED"
CANCELLED = "CANCELLED"


def _kst_day(column):
    return cast(func.timezone(KST.key, column), Date)


def _active_plan_id(session: Session, member_id: int) -> int | None:
    return session.execute(
        select(PlanRow.plan_id).where(PlanRow.member_id == member_id, PlanRow.status.in_(ACTIVE_STATUSES))
    ).scalar_one_or_none()


def _last_ended_row(session: Session, member_id: int) -> PlanRow | None:
    return session.execute(
        select(PlanRow)
        .where(PlanRow.member_id == member_id, PlanRow.status == PlanStatus.ENDED.value)
        .order_by(PlanRow.ended_at.desc(), PlanRow.plan_id.desc())
        .limit(1)
    ).scalar_one_or_none()


def _to_container(row: ContainerRow) -> Container:
    menu = None
    if row.menu_kind is not None and row.menu_name is not None:
        menu = ContainerMenu(
            kind=MenuKind(row.menu_kind),
            name=row.menu_name,
            recipe_id=row.recipe_id,
            recipe_version=row.recipe_version,
            my_menu_id=row.my_menu_id,
            image_key=row.menu_image_key,
        )
    return Container(
        container_id=row.container_id,
        meal_day_order=row.meal_day_order,
        status=ContainerStatus(row.status),
        menu=menu,
    )


def _apply_container(row: ContainerRow, container: Container) -> None:
    menu = container.menu
    row.meal_day_order = container.meal_day_order
    row.status = container.status.value
    row.menu_kind = menu.kind.value if menu else None
    row.recipe_id = menu.recipe_id if menu else None
    row.recipe_version = menu.recipe_version if menu else None
    row.menu_name = menu.name if menu else None
    row.my_menu_id = menu.my_menu_id if menu else None
    row.menu_image_key = menu.image_key if menu else None


def _to_plan(row: PlanRow, containers: list[Container]) -> Plan:
    return Plan(
        plan_id=row.plan_id,
        member_id=row.member_id,
        status=PlanStatus(row.status),
        meal_dates=tuple(row.meal_dates),
        confirmed_container_count=row.confirmed_container_count,
        suggested_container_count=row.suggested_container_count,
        kept_suggestion=row.kept_suggestion,
        guide_rule_no=row.guide_rule_no,
        release_no=row.release_no,
        rule_version=row.rule_version,
        previous_plan_id=row.previous_plan_id,
        continuation=Continuation(row.continuation),
        started_at=row.started_at,
        ended_at=row.ended_at,
        last_container_id=row.last_container_id,
        containers=containers,
    )


def _load_plan(session: Session, row: PlanRow | None) -> Plan:
    if row is None:
        raise PlanNotFoundError()
    container_rows = session.execute(
        select(ContainerRow).where(ContainerRow.plan_id == row.plan_id).order_by(ContainerRow.container_id)
    ).scalars()
    return _to_plan(row, [_to_container(item) for item in container_rows])


def _last_meal_date(column):
    # 먹을 날은 오름차순으로 저장 (Plan.start) → 마지막 칸이 마지막 먹을 날
    return column[func.cardinality(column)]


# 달력에 세는 바꿈 방법: 판 안에서 누른 체크·고침만 (늦게 온 체크는 누른 날에 잡힘).
# 판 끝 빈칸 메우기·돌아보기 "상함이 보임"·판 결과 고치기는 판 끝 뒤 몰아 채운 값이라 뺌 (D-46)
CALENDAR_METHODS = (ChangeMethod.AT_THE_TIME.value, ChangeMethod.CORRECTION.value)


class SqlAlchemyPlanRepository(PlanRepository, PlanLifecycleRepository, StatusHistoryRepository):
    """판 애그리게이트 쓰기 저장소 + 판 찾기·상태 이력 (같은 판 줄 잠금 안에서 씀).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find_active_plan_id(self, member_id: int) -> int | None:
        """통 기록 전·진행 중 판 번호 (부분 고유 색인 `uq_plans_member_active`)."""
        return _active_plan_id(self._session, member_id)

    def find_last_ended(self, member_id: int) -> PreviousPlan | None:
        """마지막 끝난 판과 판 끝 날짜·처음 정한 일수."""
        row = _last_ended_row(self._session, member_id)
        if row is None or row.ended_at is None:
            return None
        result_date = self._session.execute(
            select(PlanResultRow.ended_date).where(PlanResultRow.plan_id == row.plan_id)
        ).scalar_one_or_none()
        schedule = self._session.execute(
            select(NextScheduleRow).where(NextScheduleRow.plan_id == row.plan_id)
        ).scalar_one_or_none()
        ended_date = result_date or (schedule.ended_date if schedule else None) or kst_date(row.ended_at)
        return PreviousPlan(
            plan_id=row.plan_id,
            ended_date=ended_date,
            first_days=schedule.first_days if schedule else None,
        )

    def add(self, plan: Plan) -> Plan:
        """판 줄을 넣고 번호를 채움."""
        row = PlanRow(
            member_id=plan.member_id,
            status=plan.status.value,
            meal_dates=list(plan.meal_dates),
            confirmed_container_count=plan.confirmed_container_count,
            last_container_id=plan.last_container_id,
            suggested_container_count=plan.suggested_container_count,
            kept_suggestion=plan.kept_suggestion,
            guide_rule_no=plan.guide_rule_no,
            release_no=plan.release_no,
            rule_version=plan.rule_version,
            previous_plan_id=plan.previous_plan_id,
            continuation=plan.continuation.value,
            started_at=plan.started_at,
            ended_at=plan.ended_at,
        )
        self._session.add(row)
        self._session.flush()
        plan.plan_id = row.plan_id
        return plan

    def mark_next_started(self, previous_plan_id: int) -> None:
        """지난 판 다음 판 일정에 시작함 표시."""
        self._session.execute(
            update(NextScheduleRow).where(NextScheduleRow.plan_id == previous_plan_id).values(next_started=True)
        )

    def cancel_reserved_reminders(self, previous_plan_id: int) -> int:
        """보내기 전 예약만 취소 (보낸 예약은 그대로)."""
        result = self._session.execute(
            update(ReminderReservationRow)
            .where(ReminderReservationRow.plan_id == previous_plan_id, ReminderReservationRow.status == RESERVED)
            .values(status=CANCELLED)
        )
        return result.rowcount

    def lock(self, plan_id: int, member_id: int) -> Plan:
        """본인 판 줄을 잠그고 통 목록과 읽음."""
        row = self._session.execute(
            select(PlanRow).where(PlanRow.plan_id == plan_id, PlanRow.member_id == member_id).with_for_update()
        ).scalar_one_or_none()
        return _load_plan(self._session, row)

    def lock_by_id(self, plan_id: int) -> Plan:
        """판 번호만으로 판 줄을 잠그고 통 목록과 읽음 (prep-worker)."""
        row = self._session.execute(
            select(PlanRow).where(PlanRow.plan_id == plan_id).with_for_update()
        ).scalar_one_or_none()
        return _load_plan(self._session, row)

    def save_containers(self, plan: Plan) -> None:
        """판 상태·끝 시각·가장 큰 통 번호와 통 목록을 맞춤."""
        plan_row = self._session.get(PlanRow, plan.id)
        if plan_row is None:
            raise PlanNotFoundError()
        plan_row.status = plan.status.value
        plan_row.ended_at = plan.ended_at
        plan_row.last_container_id = plan.last_container_id
        stored = {
            row.container_id: row
            for row in self._session.execute(select(ContainerRow).where(ContainerRow.plan_id == plan.id)).scalars()
        }
        wanted = {container.container_id: container for container in plan.containers}
        for container_id, row in stored.items():
            if container_id not in wanted:
                self._session.delete(row)
        self._session.flush()
        for container_id, container in wanted.items():
            row = stored.get(container_id)
            if row is None:
                row = ContainerRow(plan_id=plan.id, container_id=container_id)
                self._session.add(row)
            _apply_container(row, container)
        self._session.flush()

    def add_count_change(self, change: ContainerCountChange) -> None:
        """통 수 고친 이력 한 줄."""
        self._session.add(
            ContainerCountChangeRow(
                plan_id=change.plan_id,
                before_count=change.before_count,
                after_count=change.after_count,
                changed_at=change.changed_at,
            )
        )
        self._session.flush()

    def add_my_menu(self, my_menu: MyMenu) -> MyMenu:
        """내 메뉴 줄을 넣고 번호를 채움."""
        row = MyMenuRow(
            plan_id=my_menu.plan_id,
            name=my_menu.name,
            storage_info=my_menu.storage_info,
            image_key=my_menu.image_key,
        )
        self._session.add(row)
        self._session.flush()
        return MyMenu(
            my_menu_id=row.my_menu_id,
            plan_id=row.plan_id,
            name=row.name,
            storage_info=row.storage_info,
            image_key=row.image_key,
        )

    def find_my_menus(self, plan_id: int, my_menu_ids: Iterable[int]) -> Mapping[int, MyMenu]:
        """이 판의 내 메뉴 중 주어진 번호만."""
        rows = self._session.execute(
            select(MyMenuRow).where(MyMenuRow.plan_id == plan_id, MyMenuRow.my_menu_id.in_(list(my_menu_ids)))
        ).scalars()
        return {
            row.my_menu_id: MyMenu(
                my_menu_id=row.my_menu_id,
                plan_id=row.plan_id,
                name=row.name,
                storage_info=row.storage_info,
                image_key=row.image_key,
            )
            for row in rows
        }

    # ------------------------------------------------------------ 판 찾기 (B3·B4)

    def find_latest_plan_id(self, member_id: int) -> int | None:
        """가장 최근에 시작한 판 (시작 시각·판 번호 늦은 차례)."""
        return self._session.execute(
            select(PlanRow.plan_id)
            .where(PlanRow.member_id == member_id)
            .order_by(PlanRow.started_at.desc(), PlanRow.plan_id.desc())
            .limit(1)
        ).scalar_one_or_none()

    def find_last_ended_plan_id(self, member_id: int) -> int | None:
        """가장 최근에 끝난 판 (끝 시각 늦은 차례)."""
        row = _last_ended_row(self._session, member_id)
        return row.plan_id if row is not None else None

    def has_later_plan(self, plan_id: int, member_id: int) -> bool:
        """이 판보다 뒤에 시작한 본인 판이 있는지."""
        base = select(PlanRow.started_at).where(PlanRow.plan_id == plan_id).scalar_subquery()
        later = self._session.execute(
            select(
                exists().where(
                    PlanRow.member_id == member_id,
                    PlanRow.plan_id != plan_id,
                    or_(PlanRow.started_at > base, and_(PlanRow.started_at == base, PlanRow.plan_id > plan_id)),
                )
            )
        ).scalar_one()
        return bool(later)

    def find_due_plan_ids(self, today: date) -> list[int]:
        """통 기록 전·진행 중 판 중 마지막 먹을 날 < 오늘, 또는 통 기록이 있고 "안 정함" 0개."""
        undecided = exists().where(
            ContainerRow.plan_id == PlanRow.plan_id, ContainerRow.status == ContainerStatus.UNDECIDED.value
        )
        all_checked = and_(PlanRow.status == PlanStatus.IN_PROGRESS.value, ~undecided)
        rows = self._session.execute(
            select(PlanRow.plan_id)
            .where(PlanRow.status.in_(ACTIVE_STATUSES), or_(_last_meal_date(PlanRow.meal_dates) < today, all_checked))
            .order_by(PlanRow.plan_id)
        ).scalars()
        return list(rows)

    def list_my_menus(self, plan_id: int) -> list[MyMenuSummary]:
        """이 판의 내 메뉴 (번호 오름차순)."""
        rows = self._session.execute(
            select(MyMenuRow.my_menu_id, MyMenuRow.name, MyMenuRow.image_key)
            .where(MyMenuRow.plan_id == plan_id)
            .order_by(MyMenuRow.my_menu_id)
        ).all()
        return [MyMenuSummary(my_menu_id=row.my_menu_id, name=row.name, image_key=row.image_key) for row in rows]

    # ------------------------------------------------------------ 상태 이력 (B3)

    def find_last_pressed_at(self, plan_id: int, container_id: int) -> datetime | None:
        """그 통 이력의 가장 늦은 누른 시각."""
        return self._session.execute(
            select(func.max(ContainerStatusHistoryRow.pressed_at)).where(
                ContainerStatusHistoryRow.plan_id == plan_id, ContainerStatusHistoryRow.container_id == container_id
            )
        ).scalar_one_or_none()

    def add_all(self, histories: Iterable[StatusHistory]) -> None:
        """이력 줄을 넣음."""
        for history in histories:
            self._session.add(
                ContainerStatusHistoryRow(
                    plan_id=history.plan_id,
                    container_id=history.container_id,
                    before_status=history.before_status.value,
                    after_status=history.after_status.value,
                    method=history.method.value,
                    pressed_at=history.pressed_at,
                    received_at=history.received_at,
                    elapsed_seconds=history.elapsed_seconds,
                )
            )
        self._session.flush()

    def find_by_containers(self, plan_id: int, container_ids: Iterable[int]) -> Mapping[int, Sequence[StatusHistory]]:
        """통마다 상태 이력 (받은 시각·이력 번호 차례)."""
        ids = sorted(set(container_ids))
        if not ids:
            return {}
        history = ContainerStatusHistoryRow
        rows = self._session.scalars(
            select(history)
            .where(history.plan_id == plan_id, history.container_id.in_(ids))
            .order_by(history.received_at, history.history_id)
        ).all()
        found: dict[int, list[StatusHistory]] = {}
        for row in rows:
            found.setdefault(row.container_id, []).append(
                StatusHistory(
                    plan_id=row.plan_id,
                    container_id=row.container_id,
                    before_status=ContainerStatus(row.before_status),
                    after_status=ContainerStatus(row.after_status),
                    method=ChangeMethod(row.method),
                    pressed_at=row.pressed_at,
                    received_at=row.received_at,
                    elapsed_seconds=row.elapsed_seconds,
                )
            )
        return found

    def find_checked_dates(self, plan_id: int) -> Mapping[int, date]:
        """통마다 마지막 이력(누른 시각·이력 번호 늦은 차례)의 누른 날 (한국 날짜)."""
        history = ContainerStatusHistoryRow
        rows = self._session.execute(
            select(history.container_id, _kst_day(history.pressed_at).label("day"))
            .where(history.plan_id == plan_id)
            .ext(distinct_on(history.container_id))
            .order_by(history.container_id, history.pressed_at.desc(), history.history_id.desc())
        ).all()
        return {row.container_id: row.day for row in rows}


class SqlAlchemyPlanReadRepository(PlanReadRepository, EndedPlanReadRepository):
    """읽기 전용 조회 (안내 바탕·달력).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find_guide_basis(self, member_id: int) -> GuideBasis:
        """마지막 끝난 판의 돌아보기 답 + 지금 나만의 기준(가장 큰 버전)."""
        last = _last_ended_row(self._session, member_id)
        if last is None:
            return GuideBasis(has_ended_plan=False)
        standard = self._session.execute(
            select(PersonalStandardRow.next_container_count)
            .where(PersonalStandardRow.member_id == member_id)
            .order_by(PersonalStandardRow.version.desc())
            .limit(1)
        ).scalar_one_or_none()
        reflection = self._session.get(ReflectionRow, last.plan_id)
        answers = (
            tuple(
                self._session.execute(
                    select(ContainerReflectionRow.answer).where(ContainerReflectionRow.plan_id == last.plan_id)
                ).scalars()
            )
            if reflection is not None
            else ()
        )
        return GuideBasis(
            has_ended_plan=True,
            standard_count=standard,
            reflection_answered=reflection is not None,
            portion_answer=reflection.portion_answer if reflection else None,
            container_answers=answers,
        )

    def find_active_plan_id(self, member_id: int) -> int | None:
        """통 기록 전·진행 중 판 번호."""
        return _active_plan_id(self._session, member_id)

    def find_ended_plans(self, member_id: int) -> list[EndedPlanItem]:
        """끝난 판(판 결과가 있는 판)을 시작 날 최근 순으로. 같은 시작 날은 판 번호 큰 쪽 먼저."""
        rows = self._session.execute(
            select(PlanRow.plan_id, PlanRow.meal_dates[1], PlanResultRow.ended_date, PlanResultRow.latest_numbers)
            .join(PlanResultRow, PlanResultRow.plan_id == PlanRow.plan_id)
            .where(PlanRow.member_id == member_id, PlanRow.status == PlanStatus.ENDED.value)
            .order_by(PlanRow.meal_dates[1].desc(), PlanRow.plan_id.desc())
        ).all()
        menus: dict[int, list[MenuLabel]] = {}
        container_rows = self._session.execute(
            select(ContainerRow.plan_id, ContainerRow.menu_name, ContainerRow.menu_image_key)
            .where(ContainerRow.plan_id.in_([row[0] for row in rows]), ContainerRow.menu_name.is_not(None))
            .order_by(ContainerRow.plan_id, ContainerRow.container_id)
        ).all()
        for plan_id, name, image_key in container_rows:
            # 이름이 같고 그림이 다르면 통 번호가 앞선 통의 그림 (명세 `menus`: menuNames와 같은 차례·개수)
            if all(label.name != name for label in menus.setdefault(plan_id, [])):
                menus[plan_id].append(MenuLabel(name=name, image_key=image_key))
        return [
            EndedPlanItem(
                plan_id=plan_id,
                start_date=start_date,
                end_date=ended_date,
                menus=tuple(menus.get(plan_id, ())),
                made_count=int(numbers["made_count"]),
                eaten_count=int(numbers["eaten_count"]),
            )
            for plan_id, start_date, ended_date, numbers in rows
        ]

    def find_calendar(self, member_id: int, start: date, end: date) -> CalendarSummary:
        """첫 판 시작 날(먹을 날 첫 날 중 가장 이른 날)과 기간 안 기록 있는 날 (판 안에서 누른 바꿈만, D-46)."""
        first_start = self._session.execute(
            select(func.min(PlanRow.meal_dates[1])).where(PlanRow.member_id == member_id)
        ).scalar_one_or_none()
        history = ContainerStatusHistoryRow
        day = _kst_day(history.pressed_at).label("day")
        last_per_day = (
            select(day, history.after_status)
            .join(PlanRow, PlanRow.plan_id == history.plan_id)
            .where(
                PlanRow.member_id == member_id,
                history.method.in_(CALENDAR_METHODS),
                history.pressed_at >= start_of_kst_day(start),
                history.pressed_at < start_of_kst_day(end + timedelta(days=1)),
            )
            .ext(distinct_on(history.plan_id, history.container_id, day))
            .order_by(history.plan_id, history.container_id, day, history.pressed_at.desc(), history.history_id.desc())
            .subquery()
        )
        recorded = self._session.execute(
            select(last_per_day.c.day)
            .where(last_per_day.c.after_status != ContainerStatus.UNDECIDED.value)
            .distinct()
            .order_by(last_per_day.c.day)
        ).scalars()
        return CalendarSummary(first_plan_start_date=first_start, recorded_dates=tuple(recorded))

    def find_calendar_day(self, member_id: int, day: date) -> list[CalendarDayEntry]:
        """그날 통마다 마지막으로 누른 상태 (안 정함으로 되돌린 통은 뺌, 판 안에서 누른 바꿈만, D-46)."""
        history = ContainerStatusHistoryRow
        rows = self._session.execute(
            select(
                history.plan_id,
                history.container_id,
                history.after_status,
                ContainerRow.menu_name,
                ContainerRow.menu_image_key,
            )
            .join(PlanRow, PlanRow.plan_id == history.plan_id)
            .outerjoin(
                ContainerRow,
                (ContainerRow.plan_id == history.plan_id) & (ContainerRow.container_id == history.container_id),
            )
            .where(
                PlanRow.member_id == member_id,
                history.method.in_(CALENDAR_METHODS),
                history.pressed_at >= start_of_kst_day(day),
                history.pressed_at < start_of_kst_day(day + timedelta(days=1)),
            )
            .ext(distinct_on(history.plan_id, history.container_id))
            .order_by(history.plan_id, history.container_id, history.pressed_at.desc(), history.history_id.desc())
        ).all()
        return [
            CalendarDayEntry(
                plan_id=row.plan_id,
                container_id=row.container_id,
                menu_name=row.menu_name,
                menu_image_key=row.menu_image_key,
                status=ContainerStatus(row.after_status),
            )
            for row in rows
            if row.after_status != ContainerStatus.UNDECIDED.value
        ]
