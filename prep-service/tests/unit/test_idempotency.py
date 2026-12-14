"""멱등 키 한 트랜잭션 시험 (가짜 UnitOfWork·저장소)."""

from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

import pytest

from mealprep.common.errors import BadRequestError, InternalServerError
from mealprep.common.time import FixedClock
from mealprep.prep.shared.idempotency import IdempotencyRecord, IdempotencyRepository, IdempotentExecutor
from mealprep.prep.shared.unit_of_work import UnitOfWork


class FakeUnitOfWork(UnitOfWork):
    def __init__(self) -> None:
        self.commits = 0
        self.rollbacks = 0

    def _begin(self) -> None:
        pass

    def _close(self) -> None:
        pass

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None:
        self.rollbacks += 1


class FakeRepository(IdempotencyRepository):
    def __init__(self) -> None:
        self.records: dict[tuple[str, str], IdempotencyRecord] = {}
        self.pending: dict[tuple[str, str], IdempotencyRecord] = {}

    def insert(self, record: IdempotencyRecord) -> bool:
        key = (record.owner_sub, record.idempotency_key)
        if key in self.records:
            return False
        self.pending[key] = record
        return True

    def find(self, owner_sub: str, idempotency_key: str) -> IdempotencyRecord | None:
        return self.records.get((owner_sub, idempotency_key))

    def save_response(self, owner_sub: str, idempotency_key: str, response_summary: Mapping[str, Any]) -> None:
        key = (owner_sub, idempotency_key)
        record = self.pending.pop(key)
        self.records[key] = IdempotencyRecord(
            record.owner_sub, record.idempotency_key, record.operation, record.status_code, response_summary
        )

    def delete_created_before(self, cutoff: datetime) -> int:
        return 0


@pytest.fixture
def parts() -> tuple[IdempotentExecutor, FakeUnitOfWork, FakeRepository]:
    uow, repository = FakeUnitOfWork(), FakeRepository()
    return IdempotentExecutor(uow, repository, FixedClock(datetime(2026, 12, 12, tzinfo=UTC))), uow, repository


def run(executor: IdempotentExecutor, calls: list[int], operation: str = "startPlan", key: str = "key-00000001"):
    def action() -> int:
        calls.append(1)
        return 42

    return executor.execute(
        owner_sub="sub-a",
        idempotency_key=key,
        operation=operation,
        status_code=201,
        action=action,
        to_summary=lambda value: {"plan_id": value},
        from_summary=lambda summary: summary["plan_id"],
    )


def test_처음_키는_업무를_하고_요약을_남기고_확정(parts):
    executor, uow, repository = parts
    calls: list[int] = []

    result = run(executor, calls)

    assert (result.value, result.status_code, result.already_applied) == (42, 201, False)
    assert (len(calls), uow.commits) == (1, 1)
    assert repository.records[("sub-a", "key-00000001")].response_summary == {"plan_id": 42}


def test_이미_받은_키는_업무_없이_처음_결과로_200(parts):
    executor, _, _ = parts
    calls: list[int] = []
    run(executor, calls)

    again = run(executor, calls)

    assert (again.value, again.status_code, again.already_applied) == (42, 200, True)
    assert len(calls) == 1


def test_다른_경로에_쓴_키는_400(parts):
    executor, _, _ = parts
    run(executor, [])

    with pytest.raises(BadRequestError):
        run(executor, [], operation="addMyMenu")


def test_업무가_오류면_확정하지_않음(parts):
    executor, uow, repository = parts

    def failing() -> int:
        raise ValueError("업무 오류")

    with pytest.raises(ValueError, match="업무 오류"):
        executor.execute(
            owner_sub="sub-a",
            idempotency_key="key-00000002",
            operation="startPlan",
            status_code=201,
            action=failing,
            to_summary=lambda value: {},
            from_summary=lambda summary: 0,
        )
    assert uow.commits == 0 and uow.rollbacks == 1
    assert repository.records == {}


def test_넣기가_0줄인데_기록이_없으면_500(parts):
    executor, _, repository = parts
    repository.insert = lambda record: False  # type: ignore[method-assign]

    with pytest.raises(InternalServerError):
        run(executor, [])
