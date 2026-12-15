"""저장소 시험 준비: 시험 DB(`TEST_DATABASE_URL`, 로컬은 뿌리 .env)가 없으면 건너뜀."""

import os
from collections.abc import Callable, Iterator, Sequence
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session

from mealprep.common.config import find_workspace_env_file
from mealprep.common.time import FixedClock, kst_datetime
from mealprep.prep.main import create_app
from mealprep.prep.member.gateway.rows import MemberRow
from mealprep.prep.plan.gateway.rows import (
    ContainerReflectionRow,
    ContainerRow,
    ContainerStatusHistoryRow,
    MyMenuRow,
    NextScheduleRow,
    PersonalStandardRow,
    PlanRow,
    ReflectionRow,
    ReminderReservationRow,
)
from mealprep.prep.settings import DatabaseSettings, PrepSettings


class TestDatabaseSettings(BaseSettings):
    """시험 DB 주소만 읽는 설정."""

    __test__ = False
    model_config = SettingsConfigDict(env_file=find_workspace_env_file(), env_file_encoding="utf-8", extra="ignore")

    test_database_url: SecretStr | None = None


@pytest.fixture
def test_database_url() -> str:
    """시험 DB 주소. 없으면 시험을 건너뜀."""
    url = TestDatabaseSettings().test_database_url
    if url is None or not url.get_secret_value():
        pytest.skip("TEST_DATABASE_URL이 없어 저장소 시험을 건너뜀")
    return url.get_secret_value()


# ---------------------------------------------------------------- 실제 시험 DB (B1·B2부터)

ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"
SUB_HEADER = "X-Mealprep-User-Sub"
# 시험 시각: 2026-12-12 09:00 KST (토)
NOW = kst_datetime(date(2026, 12, 12), time(9, 0))
CLEAN_SQL = "TRUNCATE prep.members, prep.idempotency_records, prep.pending_cleanups RESTART IDENTITY CASCADE"


@pytest.fixture(scope="session")
def migrated_database_url() -> Iterator[str]:
    """시험 DB를 head로 올린 주소 (한 번만). 없으면 건너뜀."""
    url = TestDatabaseSettings().test_database_url
    if url is None or not url.get_secret_value():
        pytest.skip("TEST_DATABASE_URL이 없어 저장소 시험을 건너뜀")
    raw = url.get_secret_value()
    previous = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = raw
    try:
        command.upgrade(Config(str(ALEMBIC_INI)), "head")
    finally:
        if previous is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous
    yield raw


@pytest.fixture(scope="session")
def db_engine(migrated_database_url: str) -> Iterator[Engine]:
    """시험 DB 엔진 (검사·준비용, 앱과 따로)."""
    sqlalchemy_url = DatabaseSettings(_env_file=None, database_url=migrated_database_url).sqlalchemy_url()
    engine = create_engine(sqlalchemy_url, connect_args={"options": "-c search_path=prep"})
    yield engine
    engine.dispose()


@pytest.fixture
def clean_db(db_engine: Engine) -> Engine:
    """회원(CASCADE로 판·통·이력 모두)·멱등 키 표를 비움."""
    with db_engine.begin() as connection:
        connection.execute(text(CLEAN_SQL))
    return db_engine


@pytest.fixture
def db_session(clean_db: Engine) -> Iterator[Session]:
    """준비·검사용 세션 (자동 확정 안 함, 쓰면 직접 commit)."""
    with Session(clean_db) as session:
        yield session


@pytest.fixture
def clock() -> FixedClock:
    """고정 시계 (2026-12-12 09:00 KST)."""
    return FixedClock(NOW)


@pytest.fixture
def db_settings(make_prep_settings: Callable[..., PrepSettings], migrated_database_url: str) -> PrepSettings:
    """시험 DB를 쓰는 앱 설정."""
    return make_prep_settings(database_url=migrated_database_url)


@pytest.fixture
def client(db_settings: PrepSettings, clean_db: Engine, clock: FixedClock) -> Iterator[TestClient]:
    """시험 DB 앱 (예상 밖 예외도 500 응답으로 받음)."""
    with TestClient(create_app(db_settings, clock=clock), raise_server_exceptions=False) as test_client:
        yield test_client


def utc(year: int, month: int, day: int, hour: int = 0, minute: int = 0, second: int = 0) -> datetime:
    """UTC 시각."""
    return datetime(year, month, day, hour, minute, second, tzinfo=UTC)


def headers(sub: str, key: str | None = None) -> dict[str, str]:
    """사용자 머리글 (+ 멱등 키)."""
    values = {SUB_HEADER: sub}
    if key is not None:
        values["Idempotency-Key"] = key
    return values


class Seeder:
    """표에 바로 줄을 넣는 시험 준비 도구 (계약 `_helpers.ts`의 given* 대응).

    Args:
        session: 준비용 세션 (넣을 때마다 확정)
    """

    def __init__(self, session: Session) -> None:
        self.session = session

    def member(self, sub: str, *, login_id: str | None = None, nickname: str | None = None) -> int:
        """회원 줄 하나. `login_id`를 주면 회원(MEMBER, 비밀번호 해시는 아무 문자열), 없으면 체험판(TRIAL)."""
        is_member = login_id is not None
        row = MemberRow(
            sub=sub,
            privacy_policy_version="2026-12-01",
            agreed_at=NOW,
            account_type="MEMBER" if is_member else "TRIAL",
            login_id=login_id,
            password_hash="seeded-not-a-real-hash" if is_member else None,
            nickname=(nickname or "시험닉") if is_member else None,
        )
        self.session.add(row)
        self.session.commit()
        return row.member_id

    def plan(
        self,
        member_id: int,
        status: str,
        meal_dates: Sequence[date],
        statuses: Sequence[str] = (),
        menu_names: Sequence[str | None] = (),
        ended_at: datetime | None = None,
    ) -> int:
        """판 + 통 (통 번호 1 ~ n, 먹을 날 순서는 통마다 차례로 나눔)."""
        plan = PlanRow(
            member_id=member_id,
            status=status,
            meal_dates=list(meal_dates),
            confirmed_container_count=max(len(statuses), 1),
            last_container_id=len(statuses),
            suggested_container_count=max(len(statuses), 1),
            kept_suggestion=True,
            guide_rule_no=1,
            release_no="v1.0",
            rule_version="2026.12-1",
            previous_plan_id=None,
            continuation="FIRST",
            started_at=NOW - timedelta(days=30),
            ended_at=ended_at,
        )
        self.session.add(plan)
        self.session.flush()
        for index, container_status in enumerate(statuses, start=1):
            name = menu_names[index - 1] if index - 1 < len(menu_names) else None
            my_menu_id = None
            if name is not None:
                menu = MyMenuRow(plan_id=plan.plan_id, name=name)
                self.session.add(menu)
                self.session.flush()
                my_menu_id = menu.my_menu_id
            self.session.add(
                ContainerRow(
                    plan_id=plan.plan_id,
                    container_id=index,
                    meal_day_order=min(index, len(meal_dates)),
                    status=container_status,
                    menu_kind="MY_MENU" if name else None,
                    menu_name=name,
                    my_menu_id=my_menu_id,
                )
            )
        self.session.commit()
        return plan.plan_id

    def ended_plan(
        self,
        member_id: int,
        statuses: Sequence[str],
        ended_on: date,
        first_days: int | None = None,
        portion: str | None = None,
        answers: Sequence[str] | None = None,
        standard: int | None = None,
    ) -> int:
        """끝난 판 (+ 다음 판 일정·돌아보기 답·나만의 기준)."""
        meal_dates = [ended_on - timedelta(days=offset) for offset in range(len(statuses) - 1, -1, -1)]
        plan_id = self.plan(
            member_id, "ENDED", meal_dates, statuses, ended_at=kst_datetime(ended_on + timedelta(days=1), time(0, 0))
        )
        self.session.add(
            NextScheduleRow(
                plan_id=plan_id,
                member_id=member_id,
                ended_date=ended_on,
                first_days=first_days,
                current_days=first_days,
                scheduled_date=ended_on + timedelta(days=first_days) if first_days else None,
            )
        )
        if answers is not None:
            self.session.add(ReflectionRow(plan_id=plan_id, portion_answer=portion, answered_at=NOW))
            self.session.flush()
            for container_id, answer in enumerate(answers, start=1):
                self.session.add(ContainerReflectionRow(plan_id=plan_id, container_id=container_id, answer=answer))
        if standard is not None:
            version = self.session.execute(
                text("select coalesce(max(version), 0) + 1 from prep.personal_standards where member_id = :m"),
                {"m": member_id},
            ).scalar_one()
            self.session.add(
                PersonalStandardRow(
                    member_id=member_id,
                    version=version,
                    next_container_count=standard,
                    rule_no=2,
                    base_plan_id=plan_id,
                    decided_at=NOW,
                )
            )
        self.session.commit()
        return plan_id

    def reminder(self, member_id: int, plan_id: int, kind: str, send_date: date, status: str = "RESERVED") -> int:
        """알림 예약."""
        row = ReminderReservationRow(
            member_id=member_id, plan_id=plan_id, kind=kind, send_date=send_date, status=status
        )
        self.session.add(row)
        self.session.commit()
        return row.reservation_id

    def history(self, plan_id: int, container_id: int, before: str, after: str, pressed_at: datetime) -> None:
        """통 상태 바뀐 이력."""
        self.session.add(
            ContainerStatusHistoryRow(
                plan_id=plan_id,
                container_id=container_id,
                before_status=before,
                after_status=after,
                method="AT_THE_TIME",
                pressed_at=pressed_at,
                received_at=pressed_at,
            )
        )
        self.session.commit()

    def scalar(self, sql: str, **params: object) -> object:
        """검사용 한 값 (새 트랜잭션에서 읽음)."""
        self.session.rollback()
        return self.session.execute(text(sql), params).scalar_one()

    def rows(self, sql: str, **params: object) -> list:
        """검사용 여러 줄."""
        self.session.rollback()
        return list(self.session.execute(text(sql), params).all())


@pytest.fixture
def seed(db_session: Session) -> Seeder:
    """시험 준비 도구."""
    return Seeder(db_session)


class Api:
    """사용자 머리글·멱등 키를 붙여 부르는 시험 클라이언트.

    Args:
        client: 앱 시험 클라이언트
    """

    def __init__(self, client: TestClient) -> None:
        self.client = client

    def get(self, path: str, sub: str):
        """GET."""
        return self.client.get(path, headers=headers(sub))

    def post(self, path: str, sub: str, key: str | None, payload: object):
        """POST (멱등 키 None이면 머리글 뺌)."""
        return self.client.post(path, json=payload, headers=headers(sub, key))

    def patch(self, path: str, sub: str, key: str | None, payload: object):
        """PATCH."""
        return self.client.patch(path, json=payload, headers=headers(sub, key))

    def put(self, path: str, sub: str, payload: object):
        """PUT (멱등 키 없음, P15·P22)."""
        return self.client.put(path, json=payload, headers=headers(sub))

    def delete(self, path: str, sub: str):
        """DELETE (멱등 키 없음, P16)."""
        return self.client.delete(path, headers=headers(sub))


@pytest.fixture
def api(client: TestClient) -> Api:
    """시험 클라이언트."""
    return Api(client)
