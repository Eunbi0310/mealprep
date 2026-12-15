"""밀프렙 기록 칸 표 모델 (데이터 설계 3장, 칸 이름·형은 Alembic 첫 리비전과 같음).

표 구조의 원본은 Alembic 리비전. 여기 모델은 읽고 쓰는 칸만 맞춰 둠 (CHECK·색인은 리비전에만 둠).
"""

from datetime import date, datetime, time
from typing import Any

from sqlalchemy import ARRAY, BigInteger, Boolean, Date, DateTime, Identity, Integer, SmallInteger, String, Time
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from mealprep.prep.shared.db import Base


class PlanRow(Base):
    """표 `plans`."""

    __tablename__ = "plans"

    plan_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16))
    meal_dates: Mapped[list[date]] = mapped_column(ARRAY(Date))
    confirmed_container_count: Mapped[int] = mapped_column(SmallInteger)
    last_container_id: Mapped[int] = mapped_column(Integer)
    suggested_container_count: Mapped[int] = mapped_column(SmallInteger)
    kept_suggestion: Mapped[bool] = mapped_column(Boolean)
    guide_rule_no: Mapped[int] = mapped_column(SmallInteger)
    release_no: Mapped[str] = mapped_column(String(20))
    rule_version: Mapped[str] = mapped_column(String(20))
    previous_plan_id: Mapped[int | None] = mapped_column(BigInteger)
    continuation: Mapped[str] = mapped_column(String(24))
    sauce_method: Mapped[str | None] = mapped_column(String(8))
    evening_enabled: Mapped[bool] = mapped_column(Boolean, server_default="false")
    evening_time: Mapped[time | None] = mapped_column(Time)
    evening_asked: Mapped[bool] = mapped_column(Boolean, server_default="false")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MyMenuRow(Base):
    """표 `my_menus`."""

    __tablename__ = "my_menus"

    my_menu_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    plan_id: Mapped[int] = mapped_column(BigInteger)
    name: Mapped[str] = mapped_column(String(20))
    storage_info: Mapped[str] = mapped_column(String(16), server_default="UNVERIFIED")
    image_key: Mapped[str | None] = mapped_column(String(30))


class ContainerRow(Base):
    """표 `containers`."""

    __tablename__ = "containers"

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    container_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    meal_day_order: Mapped[int] = mapped_column(SmallInteger)
    status: Mapped[str] = mapped_column(String(20))
    menu_kind: Mapped[str | None] = mapped_column(String(8))
    recipe_id: Mapped[str | None] = mapped_column(String(40))
    recipe_version: Mapped[int | None] = mapped_column(Integer)
    menu_name: Mapped[str | None] = mapped_column(String(40))
    my_menu_id: Mapped[int | None] = mapped_column(BigInteger)
    menu_image_key: Mapped[str | None] = mapped_column(String(30))


class ContainerStatusHistoryRow(Base):
    """표 `container_status_histories`."""

    __tablename__ = "container_status_histories"

    history_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    plan_id: Mapped[int] = mapped_column(BigInteger)
    container_id: Mapped[int] = mapped_column(Integer)
    before_status: Mapped[str] = mapped_column(String(20))
    after_status: Mapped[str] = mapped_column(String(20))
    method: Mapped[str] = mapped_column(String(20))
    swapped: Mapped[bool] = mapped_column(Boolean, server_default="false")
    opened_guide_id: Mapped[str | None] = mapped_column(String(40))
    pressed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    elapsed_seconds: Mapped[int | None] = mapped_column(Integer)


class ContainerCountChangeRow(Base):
    """표 `container_count_changes`."""

    __tablename__ = "container_count_changes"

    change_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    plan_id: Mapped[int] = mapped_column(BigInteger)
    before_count: Mapped[int] = mapped_column(SmallInteger)
    after_count: Mapped[int] = mapped_column(SmallInteger)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class PlanResultRow(Base):
    """표 `plan_results`."""

    __tablename__ = "plan_results"

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    ended_date: Mapped[date] = mapped_column(Date)
    no_container_record: Mapped[bool] = mapped_column(Boolean)
    all_checked_in_time: Mapped[bool] = mapped_column(Boolean)
    includes_fill: Mapped[bool] = mapped_column(Boolean)
    confirmed_numbers: Mapped[dict[str, Any]] = mapped_column(JSONB)
    latest_numbers: Mapped[dict[str, Any]] = mapped_column(JSONB)
    first_viewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class NextScheduleRow(Base):
    """표 `next_schedules`."""

    __tablename__ = "next_schedules"

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    ended_date: Mapped[date] = mapped_column(Date)
    first_days: Mapped[int | None] = mapped_column(SmallInteger)
    current_days: Mapped[int | None] = mapped_column(SmallInteger)
    scheduled_date: Mapped[date | None] = mapped_column(Date)
    postpone_count: Mapped[int] = mapped_column(SmallInteger, server_default="0")
    next_started: Mapped[bool] = mapped_column(Boolean, server_default="false")


class ReflectionRow(Base):
    """표 `reflections`."""

    __tablename__ = "reflections"

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    portion_answer: Mapped[str | None] = mapped_column(String(16))
    answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ContainerReflectionRow(Base):
    """표 `container_reflections`."""

    __tablename__ = "container_reflections"

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    container_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    answer: Mapped[str] = mapped_column(String(16))


class PersonalStandardRow(Base):
    """표 `personal_standards`."""

    __tablename__ = "personal_standards"

    member_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    next_container_count: Mapped[int] = mapped_column(SmallInteger)
    menu_pair: Mapped[list[str]] = mapped_column(ARRAY(String(40)), server_default="{}")
    changed_reasons: Mapped[list[str]] = mapped_column(ARRAY(String(16)), server_default="{}")
    rule_no: Mapped[int] = mapped_column(SmallInteger)
    base_plan_id: Mapped[int] = mapped_column(BigInteger)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ReminderReservationRow(Base):
    """표 `reminder_reservations`."""

    __tablename__ = "reminder_reservations"

    reservation_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    plan_id: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(24))
    send_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), server_default="RESERVED")


class NotificationRecordRow(Base):
    """표 `notification_records` (알림 기록, 회원 + 날짜 고유)."""

    __tablename__ = "notification_records"

    record_id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    member_id: Mapped[int] = mapped_column(BigInteger)
    notice_date: Mapped[date] = mapped_column(Date)
    kind: Mapped[str] = mapped_column(String(24))
    reservation_id: Mapped[int | None] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), server_default="SENDING")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
