"""한 트랜잭션 약속 (UseCase가 씀, 프레임워크 없음).

- `with uow:` 안이 한 트랜잭션. `commit()`을 부르지 않고 나가면 되돌림 (예외로 나가도 되돌림)
- 같은 UseCase의 저장소들은 같은 UnitOfWork 객체를 받아 같은 트랜잭션에서 읽고 씀
- 같은 객체로 `with`를 다시 열면 새 트랜잭션 (멱등 키 다시 읽기 등)
"""

from abc import ABC, abstractmethod
from types import TracebackType
from typing import Self


class UnitOfWork(ABC):
    """트랜잭션 하나의 시작·확정·되돌림 약속."""

    def __enter__(self) -> Self:
        """트랜잭션을 엶.

        Returns:
            자기 자신
        """
        self._begin()
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        """확정하지 않은 바뀜을 되돌리고 닫음."""
        try:
            self.rollback()
        finally:
            self._close()

    @abstractmethod
    def _begin(self) -> None:
        """새 트랜잭션 자원을 준비함."""

    @abstractmethod
    def _close(self) -> None:
        """트랜잭션 자원을 놓음."""

    @abstractmethod
    def commit(self) -> None:
        """지금까지 바뀜을 확정함."""

    @abstractmethod
    def rollback(self) -> None:
        """확정하지 않은 바뀜을 되돌림 (확정 뒤에 부르면 할 일 없음)."""
