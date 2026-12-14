"""설정 값(규칙 숫자 등) 공급 약속.

- 설정 값은 환경 변수가 아니라 운영은 Parameter Store, 로컬은 JSON 파일에서 읽음 (dev-plan 10-6 끝)
- 읽은 값은 메모리에 `refresh_seconds` 동안 두고, 다시 읽다 실패하면 마지막 값으로 계속함 (데이터 설계 캐시 T7)
- 이 파일은 boto3를 import 하지 않음 → UseCase가 약속만 보고 쓸 수 있음 (package-structure 7-2)
"""

import logging
import threading
import time
from abc import ABC, abstractmethod
from collections.abc import Callable, Mapping
from types import MappingProxyType
from typing import Any

logger = logging.getLogger(__name__)


class ConfigUnavailableError(Exception):
    """설정 값을 한 번도 읽지 못해 돌려줄 값이 없음."""


class ConfigProvider(ABC):
    """설정 값 묶음을 메모리 캐시와 함께 돌려주는 약속.

    갈래 클래스는 `_load()`만 채움. 캐시·다시 읽기·실패 때 마지막 값 쓰기는 이 클래스가 맡음.

    Args:
        refresh_seconds: 메모리에 둘 시간(초). 지나면 다음 `get()` 때 다시 읽음
        monotonic: 흐른 시간을 재는 함수 (시험에서 바꿔 끼움)
    """

    def __init__(self, refresh_seconds: float, monotonic: Callable[[], float] = time.monotonic) -> None:
        if refresh_seconds <= 0:
            raise ValueError("refresh_seconds는 0보다 커야 함")
        self._refresh_seconds = refresh_seconds
        self._monotonic = monotonic
        self._lock = threading.Lock()
        self._values: Mapping[str, Any] | None = None
        self._loaded_at: float | None = None

    @property
    @abstractmethod
    def source_name(self) -> str:
        """로그·상태 확인에 쓰는 공급처 이름 (값은 넣지 않음)."""

    @abstractmethod
    def _load(self) -> dict[str, Any]:
        """공급처에서 설정 값 묶음을 새로 읽음.

        Returns:
            설정 이름 → 값

        Raises:
            ConfigUnavailableError: 읽을 수 없을 때
        """

    def get(self) -> Mapping[str, Any]:
        """설정 값 묶음을 돌려줌 (캐시가 살아 있으면 캐시).

        Returns:
            바꿀 수 없는 설정 이름 → 값 묶음

        Raises:
            ConfigUnavailableError: 한 번도 읽지 못했고 지금도 읽을 수 없을 때
        """
        with self._lock:
            if self._is_fresh():
                return self._current()
            return self._reload_locked()

    def refresh(self) -> Mapping[str, Any]:
        """캐시와 관계없이 지금 다시 읽음 (상태 확인·시험용).

        Returns:
            새로 읽은 값, 실패하면 마지막 값

        Raises:
            ConfigUnavailableError: 한 번도 읽지 못했고 지금도 읽을 수 없을 때
        """
        with self._lock:
            return self._reload_locked()

    def _is_fresh(self) -> bool:
        if self._values is None or self._loaded_at is None:
            return False
        return self._monotonic() - self._loaded_at < self._refresh_seconds

    def _current(self) -> Mapping[str, Any]:
        if self._values is None:
            raise ConfigUnavailableError(f"설정 값을 읽지 못함: {self.source_name}")
        return self._values

    def _reload_locked(self) -> Mapping[str, Any]:
        try:
            loaded = self._load()
        except ConfigUnavailableError as error:
            if self._values is None:
                raise
            # 마지막 값으로 계속함. 값은 로그에 남기지 않고 까닭 종류만 남김
            logger.warning(
                "설정 값 다시 읽기 실패, 마지막 값으로 계속함: %s (%s)",
                self.source_name,
                type(error).__name__,
                extra={
                    "fields": {
                        "event": "config_reload_failed",
                        "source": self.source_name,
                        "reason": type(error).__name__,
                    }
                },
            )
            self._loaded_at = self._monotonic()
            return self._values
        self._values = MappingProxyType(dict(loaded))
        self._loaded_at = self._monotonic()
        return self._values
