"""회원 칸 저장소 구현 (SQLAlchemy).

- `SqlAlchemyMemberRepository`: 회원 찾기·넣기·잠금 + 알림 동의 저장 + 탈퇴 지우기
- `SqlAlchemyPendingCleanupRepository`: 탈퇴 뒷정리 대기
- 탈퇴 지우기는 알림 기록을 먼저 지운 뒤 회원 줄을 지움 (나머지는 CASCADE). 알림 기록 → 알림 예약 외래 키가
  NO ACTION이라 순서를 코드에 드러내 둠 (데이터 설계 결정 6)
"""

from datetime import datetime

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from mealprep.prep.member.domain.member import AccountType, ConsentStatus, Member, NotificationConsent
from mealprep.prep.member.domain.pending_cleanup import PendingCleanup
from mealprep.prep.member.gateway.rows import MemberRow, PendingCleanupRow
from mealprep.prep.member.usecase.interfaces import (
    MemberConsentRepository,
    MemberRepository,
    MemberWithdrawalRepository,
    PendingCleanupRepository,
)
from mealprep.prep.plan.gateway.rows import NotificationRecordRow
from mealprep.prep.shared.db import IdempotencyRow, SqlAlchemyUnitOfWork


def _to_member(row: MemberRow) -> Member:
    return Member(
        member_id=row.member_id,
        sub=row.sub,
        privacy_policy_version=row.privacy_policy_version,
        agreed_at=row.agreed_at,
        notification_status=ConsentStatus(row.notification_status),
        account_type=AccountType(row.account_type),
    )


class SqlAlchemyMemberRepository(MemberRepository, MemberConsentRepository, MemberWithdrawalRepository):
    """회원 저장소 (표 `members`).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def find_by_sub(self, sub: str) -> Member | None:
        """sub 고유 색인으로 찾음."""
        row = self._uow.session.execute(select(MemberRow).where(MemberRow.sub == sub)).scalar_one_or_none()
        return _to_member(row) if row is not None else None

    def add_if_absent(self, member: Member) -> Member | None:
        """`INSERT ... ON CONFLICT (sub) DO NOTHING RETURNING`."""
        statement = (
            insert(MemberRow)
            .values(
                sub=member.sub,
                privacy_policy_version=member.privacy_policy_version,
                agreed_at=member.agreed_at,
                notification_status=member.notification_status.value,
                account_type=member.account_type.value,
            )
            .on_conflict_do_nothing(index_elements=[MemberRow.sub])
            .returning(MemberRow.member_id)
        )
        member_id = self._uow.session.execute(statement).scalar_one_or_none()
        if member_id is None:
            return None
        return Member(
            member_id=member_id,
            sub=member.sub,
            privacy_policy_version=member.privacy_policy_version,
            agreed_at=member.agreed_at,
            notification_status=member.notification_status,
            account_type=member.account_type,
        )

    def lock(self, member_id: int) -> None:
        """`SELECT ... FOR UPDATE`로 회원 줄을 잠금."""
        self._uow.session.execute(
            select(MemberRow.member_id).where(MemberRow.member_id == member_id).with_for_update()
        ).scalar_one()

    def save_notification_consent(self, member_id: int, consent: NotificationConsent) -> None:
        """회원 줄의 알림 칸 4개를 갈아 끼움 (CHECK: 받음일 때만 기기 토큰)."""
        self._uow.session.execute(
            update(MemberRow)
            .where(MemberRow.member_id == member_id)
            .values(
                notification_status=consent.status.value,
                device_token=consent.device_token,
                notification_answered_at=consent.answered_at,
                notification_asked=consent.asked,
            )
        )

    def erase_member(self, member_id: int) -> None:
        """알림 기록 → 회원 줄 차례로 지움 (나머지 개인 기록은 CASCADE)."""
        session = self._uow.session
        session.execute(delete(NotificationRecordRow).where(NotificationRecordRow.member_id == member_id))
        session.execute(delete(MemberRow).where(MemberRow.member_id == member_id))

    def erase_idempotency_records(self, sub: str) -> int:
        """멱등 키 기록을 sub로 지움."""
        result = self._uow.session.execute(delete(IdempotencyRow).where(IdempotencyRow.owner_sub == sub))
        return result.rowcount


def _to_cleanup(row: PendingCleanupRow) -> PendingCleanup:
    return PendingCleanup(
        cleanup_id=row.cleanup_id,
        sub=row.sub,
        created_at=row.created_at,
        attempt_count=row.attempt_count,
        last_tried_at=row.last_tried_at,
    )


class SqlAlchemyPendingCleanupRepository(PendingCleanupRepository):
    """탈퇴 뒷정리 대기 저장소 (표 `pending_cleanups`, sub 고유).

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def add_if_absent(self, sub: str, now: datetime) -> int:
        """`INSERT ... ON CONFLICT (sub) DO NOTHING RETURNING`, 이미 있으면 그 줄 번호."""
        session = self._uow.session
        inserted = session.execute(
            insert(PendingCleanupRow)
            .values(sub=sub, created_at=now)
            .on_conflict_do_nothing(index_elements=[PendingCleanupRow.sub])
            .returning(PendingCleanupRow.cleanup_id)
        ).scalar_one_or_none()
        if inserted is not None:
            return inserted
        return session.execute(select(PendingCleanupRow.cleanup_id).where(PendingCleanupRow.sub == sub)).scalar_one()

    def exists_by_sub(self, sub: str) -> bool:
        """그 sub의 대기 줄이 있는지 (sub 고유)."""
        found = self._uow.session.execute(
            select(PendingCleanupRow.cleanup_id).where(PendingCleanupRow.sub == sub)
        ).scalar_one_or_none()
        return found is not None

    def list_all(self) -> list[PendingCleanup]:
        """줄 번호 오름차순."""
        rows = self._uow.session.execute(select(PendingCleanupRow).order_by(PendingCleanupRow.cleanup_id)).scalars()
        return [_to_cleanup(row) for row in rows]

    def record_attempt(self, cleanup_id: int, now: datetime) -> None:
        """시도 횟수 + 1 (저장소에서 더해 겹친 실행에도 빠짐 없음)."""
        self._uow.session.execute(
            update(PendingCleanupRow)
            .where(PendingCleanupRow.cleanup_id == cleanup_id)
            .values(attempt_count=PendingCleanupRow.attempt_count + 1, last_tried_at=now)
        )

    def delete(self, cleanup_id: int) -> None:
        """줄 지움 (이미 없으면 할 일 없음)."""
        self._uow.session.execute(delete(PendingCleanupRow).where(PendingCleanupRow.cleanup_id == cleanup_id))
