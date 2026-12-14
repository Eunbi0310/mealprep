"""회원 칸 표 모델 (데이터 설계 3-1, 칸 이름·형은 Alembic 첫 리비전과 같음)."""

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Identity, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import SUB_MAX_LENGTH, Base


class MemberRow(Base):
    """표 `members`."""

    __tablename__ = "members"

    member_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    sub: Mapped[str] = mapped_column(String(SUB_MAX_LENGTH), unique=True)
    over14_confirmed: Mapped[bool] = mapped_column(Boolean)
    privacy_policy_version: Mapped[str] = mapped_column(String(20))
    agreed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notification_status: Mapped[str] = mapped_column(String(16), server_default="NOT_ASKED")
    device_token: Mapped[str | None] = mapped_column(String(4096))
    notification_answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notification_asked: Mapped[bool] = mapped_column(Boolean, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class PendingCleanupRow(Base):
    """표 `pending_cleanups` (탈퇴 뒷정리 대기)."""

    __tablename__ = "pending_cleanups"

    cleanup_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    sub: Mapped[str] = mapped_column(String(SUB_MAX_LENGTH), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempt_count: Mapped[int] = mapped_column(Integer, server_default="0")
    last_tried_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
