"""회원 칸 표 모델 (데이터 설계 3-1, 칸 이름·형은 Alembic 첫 리비전과 같음)."""

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Identity, Integer, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import SUB_MAX_LENGTH, Base


class MemberRow(Base):
    """표 `members`."""

    __tablename__ = "members"

    member_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    sub: Mapped[str] = mapped_column(String(SUB_MAX_LENGTH), unique=True)
    privacy_policy_version: Mapped[str] = mapped_column(String(20))
    agreed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notification_status: Mapped[str] = mapped_column(String(16), server_default="NOT_ASKED")
    device_token: Mapped[str | None] = mapped_column(String(4096))
    notification_answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notification_asked: Mapped[bool] = mapped_column(Boolean, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")
    # v1.1 계정 칸 (0002). 체험판(TRIAL)은 아이디·비밀번호·닉네임이 모두 NULL
    account_type: Mapped[str] = mapped_column(String(8))
    login_id: Mapped[str | None] = mapped_column(String(20), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    nickname: Mapped[str | None] = mapped_column(String(10))
    converted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failed_login_count: Mapped[int] = mapped_column(SmallInteger, server_default="0")
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    legacy_claimable: Mapped[bool] = mapped_column(Boolean, server_default="false")
    # v1.1 프로필 기본 그림 열쇠 (0004). 없으면 NULL = 닉네임 첫 글자
    profile_avatar_key: Mapped[str | None] = mapped_column(String(30))


class ProfilePhotoRow(Base):
    """표 `profile_photos` (한 사람 1장, 0004)."""

    __tablename__ = "profile_photos"

    photo_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    storage_key: Mapped[str] = mapped_column(String(80), unique=True)
    byte_size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(SmallInteger)
    height: Mapped[int] = mapped_column(SmallInteger)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class PendingCleanupRow(Base):
    """표 `pending_cleanups` (탈퇴 뒷정리 대기)."""

    __tablename__ = "pending_cleanups"

    cleanup_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    sub: Mapped[str] = mapped_column(String(SUB_MAX_LENGTH), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempt_count: Mapped[int] = mapped_column(Integer, server_default="0")
    last_tried_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
