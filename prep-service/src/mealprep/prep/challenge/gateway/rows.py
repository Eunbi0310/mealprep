"""챌린지 칸 표 모델 (데이터 설계 3-18·3-18-1, 칸 이름·형은 Alembic 0001·0003과 같음).

표 구조의 원본은 Alembic 리비전. 여기 모델은 읽고 쓰는 칸만 맞춤 (CHECK·색인은 리비전에만 둠).
"""

from datetime import date, datetime

from sqlalchemy import BigInteger, Boolean, Date, DateTime, Identity, Integer, LargeBinary, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import Base


class ChallengeRow(Base):
    """표 `challenges`."""

    __tablename__ = "challenges"

    challenge_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    invite_code: Mapped[str] = mapped_column(String(10), unique=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    days: Mapped[int] = mapped_column(SmallInteger)
    host_member_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class ChallengeParticipationRow(Base):
    """표 `challenge_participations`."""

    __tablename__ = "challenge_participations"

    participation_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    challenge_id: Mapped[int] = mapped_column(BigInteger)
    member_id: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(8), server_default="JOINED")
    plan_id: Mapped[int | None] = mapped_column(BigInteger)
    completed: Mapped[bool | None] = mapped_column(Boolean)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    quit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ChallengePeriodEndRow(Base):
    """표 `challenge_period_ends`."""

    __tablename__ = "challenge_period_ends"

    participation_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    outcome: Mapped[str] = mapped_column(String(24))
    ended_on: Mapped[date] = mapped_column(Date)


class ChallengePhotoRow(Base):
    """표 `challenge_photos` (사진 파일의 유일한 목록)."""

    __tablename__ = "challenge_photos"

    photo_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    plan_id: Mapped[int] = mapped_column(BigInteger)
    container_id: Mapped[int] = mapped_column(Integer)
    storage_key: Mapped[str] = mapped_column(String(80), unique=True)
    byte_size: Mapped[int] = mapped_column(Integer)
    width: Mapped[int] = mapped_column(SmallInteger)
    height: Mapped[int] = mapped_column(SmallInteger)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default="now()")


class PhotoFileRow(Base):
    """표 `photo_files` (사진 바이트, `PHOTO_STORAGE_BACKEND=database`일 때만 씀. Alembic 0005)."""

    __tablename__ = "photo_files"

    storage_key: Mapped[str] = mapped_column(String(80), primary_key=True)
    folder: Mapped[str] = mapped_column(String(32))
    data: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
