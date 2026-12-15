"""로그인 세션 표 모델 (0002, 칸 이름·형은 Alembic과 같음)."""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Identity, String
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import Base


class AuthSessionRow(Base):
    """표 `auth_sessions` (갱신 토큰의 SHA-256만)."""

    __tablename__ = "auth_sessions"

    session_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
