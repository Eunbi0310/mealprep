"""알림 예약·알림 기록 저장소 (reminder_reservations·notification_records, SQLAlchemy).

- 예약 넣기는 부분 고유 색인 `(plan_id, kind, send_date) WHERE status <> 'CANCELLED'`에 `ON CONFLICT DO NOTHING`
- 알림 기록 넣기는 고유 키(회원 + 날짜, 예약 번호)에 `ON CONFLICT DO NOTHING` → 하루 1회·예약 하나에 기록 1개
- 보낼 후보는 예약 줄을 `FOR UPDATE`로 잠가 읽고 회원 동의·다음 판 시작 여부를 같은 트랜잭션에서 다시 확인함
"""

from datetime import date, datetime

from sqlalchemy import and_, case, exists, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from mealprep.prep.member.domain.member import ConsentStatus
from mealprep.prep.member.gateway.rows import MemberRow
from mealprep.prep.plan.domain.notification import (
    APP_NOTICE_STATUSES,
    DeliveryStatus,
    NotificationCandidate,
    NotificationKind,
    ReservationStatus,
)
from mealprep.prep.plan.domain.values import PlanStatus
from mealprep.prep.plan.gateway.rows import NextScheduleRow, NotificationRecordRow, PlanRow, ReminderReservationRow
from mealprep.prep.plan.usecase.interfaces import NotificationRecordRepository, ReminderReservationRepository
from mealprep.prep.plan.usecase.read_models import AppNotice, PendingSchedule
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork

ACTIVE_STATUSES = (PlanStatus.BEFORE_RECORD.value, PlanStatus.IN_PROGRESS.value)
# 부분 고유 색인 조건과 글자 그대로 같아야 PostgreSQL이 ON CONFLICT 대상으로 고름
ACTIVE_RESERVATION_PREDICATE = text("status <> 'CANCELLED'")


def _later_plan_exists(member_id, plan_id):
    base = select(PlanRow.started_at).where(PlanRow.plan_id == plan_id).scalar_subquery()
    return exists().where(
        PlanRow.member_id == member_id,
        PlanRow.plan_id != plan_id,
        or_(PlanRow.started_at > base, and_(PlanRow.started_at == base, PlanRow.plan_id > plan_id)),
    )


class SqlAlchemyReminderReservationRepository(ReminderReservationRepository):
    """알림 예약 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def find_pending_schedule(self, member_id: int) -> PendingSchedule | None:
        """마지막 끝난 판의 일정이 정해졌고 다음 판을 아직 시작하지 않았을 때만."""
        session = self._session
        active = session.execute(
            select(exists().where(PlanRow.member_id == member_id, PlanRow.status.in_(ACTIVE_STATUSES)))
        ).scalar_one()
        if active:
            return None
        last_plan_id = session.execute(
            select(PlanRow.plan_id)
            .where(PlanRow.member_id == member_id, PlanRow.status == PlanStatus.ENDED.value)
            .order_by(PlanRow.ended_at.desc(), PlanRow.plan_id.desc())
            .limit(1)
        ).scalar_one_or_none()
        if last_plan_id is None:
            return None
        schedule = session.get(NextScheduleRow, last_plan_id)
        if schedule is None or schedule.scheduled_date is None or schedule.next_started:
            return None
        return PendingSchedule(plan_id=last_plan_id, scheduled_date=schedule.scheduled_date)

    def reserve_if_absent(self, member_id: int, plan_id: int, kind: NotificationKind, send_date: date) -> bool:
        """부분 고유 색인에 `ON CONFLICT DO NOTHING RETURNING`."""
        inserted = self._session.execute(
            insert(ReminderReservationRow)
            .values(
                member_id=member_id,
                plan_id=plan_id,
                kind=kind.value,
                send_date=send_date,
                status=ReservationStatus.RESERVED.value,
            )
            .on_conflict_do_nothing(
                index_elements=[
                    ReminderReservationRow.plan_id,
                    ReminderReservationRow.kind,
                    ReminderReservationRow.send_date,
                ],
                index_where=ACTIVE_RESERVATION_PREDICATE,
            )
            .returning(ReminderReservationRow.reservation_id)
        ).scalar_one_or_none()
        return inserted is not None

    def cancel_reserved_by_member(self, member_id: int) -> int:
        """보내기 전 예약만 취소 (이미 보낸 것은 그대로)."""
        return self._cancel(ReminderReservationRow.member_id == member_id)

    def cancel_reserved_by_plan(self, plan_id: int) -> int:
        """보내기 전 예약만 취소."""
        return self._cancel(ReminderReservationRow.plan_id == plan_id)

    def _cancel(self, condition) -> int:
        result = self._session.execute(
            update(ReminderReservationRow)
            .where(condition, ReminderReservationRow.status == ReservationStatus.RESERVED.value)
            .values(status=ReservationStatus.CANCELLED.value)
        )
        return result.rowcount

    def find_due_ids(self, today: date) -> list[int]:
        """색인 `ix_reminder_reservations_due` (보내기 전, 보낼 날)."""
        priority = case(
            {kind.value: kind.priority for kind in NotificationKind},
            value=ReminderReservationRow.kind,
        )
        rows = self._session.execute(
            select(ReminderReservationRow.reservation_id)
            .where(
                ReminderReservationRow.status == ReservationStatus.RESERVED.value,
                ReminderReservationRow.send_date <= today,
            )
            .order_by(ReminderReservationRow.member_id, priority, ReminderReservationRow.reservation_id)
        ).scalars()
        return list(rows)

    def lock_candidate(self, reservation_id: int) -> NotificationCandidate | None:
        """예약 줄 `FOR UPDATE` + 회원 동의·기기 토큰 + 다음 판 시작 여부."""
        session = self._session
        row = session.execute(
            select(ReminderReservationRow)
            .where(
                ReminderReservationRow.reservation_id == reservation_id,
                ReminderReservationRow.status == ReservationStatus.RESERVED.value,
            )
            .with_for_update()
        ).scalar_one_or_none()
        if row is None:
            return None
        member = session.execute(
            select(MemberRow.notification_status, MemberRow.device_token).where(MemberRow.member_id == row.member_id)
        ).one()
        schedule_started = session.execute(
            select(NextScheduleRow.next_started).where(NextScheduleRow.plan_id == row.plan_id)
        ).scalar_one_or_none()
        later = session.execute(select(_later_plan_exists(row.member_id, row.plan_id))).scalar_one()
        return NotificationCandidate(
            reservation_id=row.reservation_id,
            member_id=row.member_id,
            plan_id=row.plan_id,
            kind=NotificationKind(row.kind),
            send_date=row.send_date,
            consent=ConsentStatus(member.notification_status),
            device_token=member.device_token,
            next_started=bool(schedule_started) or bool(later),
        )

    def mark(self, reservation_id: int, status: ReservationStatus) -> None:
        """상태만 바꿈."""
        self._session.execute(
            update(ReminderReservationRow)
            .where(ReminderReservationRow.reservation_id == reservation_id)
            .values(status=status.value)
        )


class SqlAlchemyNotificationRecordRepository(NotificationRecordRepository):
    """알림 기록 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    @property
    def _session(self) -> Session:
        return self._uow.session

    def insert_sending(
        self, member_id: int, notice_date: date, kind: NotificationKind, reservation_id: int, now: datetime
    ) -> int | None:
        """고유 키 둘(회원 + 날짜, 예약) 어느 쪽이 겹쳐도 넣지 않음."""
        return self._session.execute(
            insert(NotificationRecordRow)
            .values(
                member_id=member_id,
                notice_date=notice_date,
                kind=kind.value,
                reservation_id=reservation_id,
                status=DeliveryStatus.SENDING.value,
                created_at=now,
            )
            .on_conflict_do_nothing()
            .returning(NotificationRecordRow.record_id)
        ).scalar_one_or_none()

    def finish(self, record_id: int, status: DeliveryStatus, now: datetime) -> None:
        """ "보내는 중"인 기록만 결과로 바꿈 (CHECK: 결과 ⇔ 끝난 때 있음)."""
        if status is DeliveryStatus.SENDING:
            raise ValueError("결과 상태가 아님: SENDING")
        self._session.execute(
            update(NotificationRecordRow)
            .where(
                NotificationRecordRow.record_id == record_id,
                NotificationRecordRow.status == DeliveryStatus.SENDING.value,
            )
            .values(status=status.value, finished_at=now)
        )

    def recover_stale_sending(self, before: datetime, now: datetime) -> int:
        """색인 `ix_notification_records_sending` (보내는 중, 넣은 때)."""
        session = self._session
        recovered = session.execute(
            update(NotificationRecordRow)
            .where(
                NotificationRecordRow.status == DeliveryStatus.SENDING.value,
                NotificationRecordRow.created_at < before,
            )
            .values(status=DeliveryStatus.APP_NOTICE.value, finished_at=now)
            .returning(NotificationRecordRow.reservation_id)
        ).scalars()
        reservation_ids = list(recovered)
        linked = [item for item in reservation_ids if item is not None]
        if linked:
            session.execute(
                update(ReminderReservationRow)
                .where(
                    ReminderReservationRow.reservation_id.in_(linked),
                    ReminderReservationRow.status != ReservationStatus.SENT.value,
                )
                .values(status=ReservationStatus.SENT.value)
            )
        return len(reservation_ids)

    def find_app_notices(self, member_id: int, notice_date: date) -> list[AppNotice]:
        """그날 기록 중 닿지 않은 상태만 (회원 + 날짜 고유라 0 ~ 1줄)."""
        rows = self._session.execute(
            select(NotificationRecordRow.kind, NotificationRecordRow.notice_date).where(
                NotificationRecordRow.member_id == member_id,
                NotificationRecordRow.notice_date == notice_date,
                NotificationRecordRow.status.in_([status.value for status in APP_NOTICE_STATUSES]),
            )
        ).all()
        notices = [AppNotice(kind=NotificationKind(row.kind), notice_date=row.notice_date) for row in rows]
        return sorted(notices, key=lambda notice: notice.kind.priority)
