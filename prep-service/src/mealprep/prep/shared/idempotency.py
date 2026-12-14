"""멱등 키 처리 (POST·PATCH 12개 경로, API R9, ADR-018 `INSERT ... ON CONFLICT DO NOTHING RETURNING`).

- 처음 받은 키: 업무를 하고 같은 트랜잭션에서 응답 요약을 남긴 뒤 확정 → 201/200, `alreadyApplied` false
- 이미 받은 키: 업무를 하지 않고 남겨 둔 처음 응답 요약으로 200, `alreadyApplied` true
- 같은 키가 거의 동시에 두 번: 기록 넣기를 맨 먼저 해 뒤에 온 쪽이 먼저 온 쪽 확정까지 기다린 뒤 0줄을 받음
  → 뒤에 온 쪽은 업무 없이 먼저 들어간 응답을 읽음 (고유 위반 예외를 쓰지 않음: 데이터 설계 7장)
- 업무가 오류를 내면 기록도 함께 되돌림 → 오류 응답은 남기지 않음 (status_code는 200·201만)
"""

from abc import ABC, abstractmethod
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from mealprep.common.errors import BadRequestError, FieldError, InternalServerError
from mealprep.common.time import Clock
from mealprep.prep.shared.unit_of_work import UnitOfWork

IDEMPOTENCY_KEY_FIELD = "Idempotency-Key"


@dataclass(frozen=True)
class IdempotencyRecord:
    """멱등 키 기록 한 줄.

    Attributes:
        owner_sub: 요청한 사용자 sub (가입 전 첫 판 시작도 묶으려고 회원 번호 대신 sub)
        idempotency_key: 화면이 만든 요청 고유 번호
        operation: API operationId (예: `startPlan`)
        status_code: 처음 응답 상태 (200·201)
        response_summary: 처음 응답 요약 (snake_case 객체)
        created_at: 넣은 시각 (UTC)
    """

    owner_sub: str
    idempotency_key: str
    operation: str
    status_code: int
    response_summary: Mapping[str, Any] = field(default_factory=dict)
    created_at: datetime | None = None


class IdempotencyRepository(ABC):
    """멱등 키 기록 저장소 약속."""

    @abstractmethod
    def insert(self, record: IdempotencyRecord) -> bool:
        """기록을 넣음. 같은 (sub, 키)가 이미 있으면 넣지 않음.

        Args:
            record: 넣을 기록

        Returns:
            넣었으면 True, 이미 있어 넣지 않았으면 False
        """

    @abstractmethod
    def find(self, owner_sub: str, idempotency_key: str) -> IdempotencyRecord | None:
        """기록을 찾음.

        Args:
            owner_sub: 사용자 sub
            idempotency_key: 멱등 키

        Returns:
            기록, 없으면 None
        """

    @abstractmethod
    def save_response(self, owner_sub: str, idempotency_key: str, response_summary: Mapping[str, Any]) -> None:
        """넣어 둔 기록에 응답 요약을 채움 (같은 트랜잭션 안).

        Args:
            owner_sub: 사용자 sub
            idempotency_key: 멱등 키
            response_summary: 응답 요약
        """

    @abstractmethod
    def delete_created_before(self, cutoff: datetime) -> int:
        """보관 기간이 지난 기록을 지움 (아침 작업 멱등 키 정리).

        Args:
            cutoff: 이 시각보다 먼저 넣은 기록을 지움

        Returns:
            지운 줄 수
        """


@dataclass(frozen=True)
class IdempotentResult[T]:
    """멱등 처리 결과.

    Attributes:
        value: 업무 결과 (다시 온 키면 응답 요약에서 되살린 값)
        status_code: 돌려줄 HTTP 상태 (처음 201/200, 다시 온 키 200)
        already_applied: 같은 키로 이미 반영된 요청이었는지
    """

    value: T
    status_code: int
    already_applied: bool


class IdempotentExecutor:
    """UseCase의 쓰기를 멱등 키 한 트랜잭션으로 감쌈.

    Args:
        uow: 업무 저장소들과 같은 트랜잭션을 쓰는 UnitOfWork
        repository: 멱등 키 저장소 (같은 UnitOfWork를 씀)
        clock: 기록 시각
    """

    REPLAY_STATUS_CODE = 200

    def __init__(self, uow: UnitOfWork, repository: IdempotencyRepository, clock: Clock) -> None:
        self._uow = uow
        self._repository = repository
        self._clock = clock

    def execute[T](
        self,
        *,
        owner_sub: str,
        idempotency_key: str,
        operation: str,
        status_code: int,
        action: Callable[[], T],
        to_summary: Callable[[T], Mapping[str, Any]],
        from_summary: Callable[[Mapping[str, Any]], T],
    ) -> IdempotentResult[T]:
        """처음 키면 업무를 하고 확정, 이미 받은 키면 처음 결과를 돌려줌.

        Args:
            owner_sub: 사용자 sub
            idempotency_key: 멱등 키
            operation: API operationId
            status_code: 처음 처리 때 돌려줄 상태 (201·200)
            action: 트랜잭션 안에서 할 업무 (예외를 던지면 기록과 함께 되돌림)
            to_summary: 업무 결과 → 응답 요약
            from_summary: 응답 요약 → 업무 결과

        Returns:
            멱등 처리 결과

        Raises:
            BadRequestError: 같은 키를 다른 경로 요청에 다시 씀 (400 `VALIDATION_ERROR`)
            InternalServerError: 넣기가 0줄인데 기록을 읽지 못함 (저장소 이상)
        """
        record = IdempotencyRecord(
            owner_sub=owner_sub,
            idempotency_key=idempotency_key,
            operation=operation,
            status_code=status_code,
            created_at=self._clock.now(),
        )
        with self._uow:
            if self._repository.insert(record):
                value = action()
                self._repository.save_response(owner_sub, idempotency_key, to_summary(value))
                self._uow.commit()
                return IdempotentResult(value=value, status_code=status_code, already_applied=False)
            existing = self._repository.find(owner_sub, idempotency_key)
        if existing is None:
            raise InternalServerError()
        if existing.operation != operation:
            raise BadRequestError(
                details=[FieldError(field=IDEMPOTENCY_KEY_FIELD, reason="다른 요청에 쓴 멱등 키예요")],
            )
        return IdempotentResult(
            value=from_summary(existing.response_summary),
            status_code=self.REPLAY_STATUS_CODE,
            already_applied=True,
        )
