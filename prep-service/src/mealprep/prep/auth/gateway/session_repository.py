"""로그인 세션 저장소 구현 (SQLAlchemy, 표 `auth_sessions`)."""

from datetime import datetime

from sqlalchemy import delete, select, update

from mealprep.prep.auth.gateway.rows import AuthSessionRow
from mealprep.prep.auth.usecase.interfaces import SessionRepository
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork


class SqlAlchemySessionRepository(SessionRepository):
    """세션 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def add(self, member_id: int, token_hash: str, now: datetime, expires_at: datetime) -> None:
        """세션을 넣음."""
        self._uow.session.add(
            AuthSessionRow(
                member_id=member_id, token_hash=token_hash, created_at=now, last_used_at=now, expires_at=expires_at
            )
        )
        self._uow.session.flush()

    def trim_oldest(self, member_id: int, keep: int) -> None:
        """가장 최근에 쓴 `keep`개만 남김."""
        session = self._uow.session
        stale = (
            select(AuthSessionRow.session_id)
            .where(AuthSessionRow.member_id == member_id)
            .order_by(AuthSessionRow.last_used_at.desc(), AuthSessionRow.session_id.desc())
            .offset(keep)
        )
        session.execute(delete(AuthSessionRow).where(AuthSessionRow.session_id.in_(stale)))

    def rotate(self, old_hash: str, new_hash: str, now: datetime, expires_at: datetime) -> int | None:
        """`UPDATE ... WHERE token_hash = 옛 값 AND 만료 전 RETURNING member_id` 한 문장 (옛 값은 바로 못 씀)."""
        return self._uow.session.execute(
            update(AuthSessionRow)
            .where(AuthSessionRow.token_hash == old_hash, AuthSessionRow.expires_at > now)
            .values(token_hash=new_hash, last_used_at=now, expires_at=expires_at)
            .returning(AuthSessionRow.member_id)
        ).scalar_one_or_none()

    def delete_by_hash(self, token_hash: str) -> None:
        """세션을 지움."""
        self._uow.session.execute(delete(AuthSessionRow).where(AuthSessionRow.token_hash == token_hash))
