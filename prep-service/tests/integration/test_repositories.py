"""저장소 시험 (실제 시험 DB): 멱등 키 ON CONFLICT, 회원 첫 가입 겹침, 보관 기간 정리."""

from datetime import UTC, datetime, timedelta

import pytest

from mealprep.prep.member.domain.member import Member, SignupConsentRecord
from mealprep.prep.member.gateway.repositories import SqlAlchemyMemberRepository
from mealprep.prep.settings import PrepSettings
from mealprep.prep.shared.db import (
    DatabaseSessionFactory,
    SqlAlchemyIdempotencyRepository,
    SqlAlchemyUnitOfWork,
    build_engine,
)
from mealprep.prep.shared.idempotency import IdempotencyRecord

pytestmark = pytest.mark.integration
NOW = datetime(2026, 12, 12, tzinfo=UTC)


@pytest.fixture
def session_factory(db_settings: PrepSettings, clean_db):
    factory = DatabaseSessionFactory(build_engine(db_settings))
    yield factory
    factory.dispose()


def record(key: str, created_at: datetime = NOW) -> IdempotencyRecord:
    return IdempotencyRecord("sub-a", key, "startPlan", 201, {}, created_at)


def test_같은_키는_두_번째_넣기가_0줄이고_처음_요약을_읽음(session_factory):
    uow = SqlAlchemyUnitOfWork(session_factory)
    repository = SqlAlchemyIdempotencyRepository(uow)
    with uow:
        assert repository.insert(record("key-repo-0001")) is True
        repository.save_response("sub-a", "key-repo-0001", {"plan_id": 3})
        uow.commit()

    with uow:
        assert repository.insert(record("key-repo-0001")) is False
        found = repository.find("sub-a", "key-repo-0001")

    assert found is not None and (found.operation, found.status_code, found.response_summary) == (
        "startPlan",
        201,
        {"plan_id": 3},
    )


def test_확정하지_않으면_기록이_남지_않음(session_factory):
    uow = SqlAlchemyUnitOfWork(session_factory)
    repository = SqlAlchemyIdempotencyRepository(uow)
    with uow:
        repository.insert(record("key-repo-0002"))

    with uow:
        assert repository.find("sub-a", "key-repo-0002") is None


def test_보관_기간이_지난_기록만_지움(session_factory):
    uow = SqlAlchemyUnitOfWork(session_factory)
    repository = SqlAlchemyIdempotencyRepository(uow)
    with uow:
        repository.insert(record("key-repo-old1", NOW - timedelta(days=31)))
        repository.insert(record("key-repo-new1", NOW - timedelta(days=29)))
        uow.commit()

    with uow:
        deleted = repository.delete_created_before(NOW - timedelta(days=30))
        uow.commit()

    with uow:
        assert deleted == 1
        assert repository.find("sub-a", "key-repo-new1") is not None


def test_같은_sub_회원은_한_번만_들어감(session_factory):
    uow = SqlAlchemyUnitOfWork(session_factory)
    members = SqlAlchemyMemberRepository(uow)
    member = Member.sign_up("sub-a", SignupConsentRecord(True, "2026-12-01"), NOW)
    with uow:
        first = members.add_if_absent(member)
        uow.commit()

    with uow:
        second = members.add_if_absent(member)
        found = members.require_by_sub("sub-a")

    assert first is not None and second is None
    assert found.id == first.id


def test_트랜잭션_밖에서_저장소를_쓰면_오류(session_factory):
    repository = SqlAlchemyMemberRepository(SqlAlchemyUnitOfWork(session_factory))

    with pytest.raises(RuntimeError):
        repository.find_by_sub("sub-a")
