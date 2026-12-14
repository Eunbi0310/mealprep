"""로컬 설정 값 공급처: JSON 파일 (Parameter Store 대신, ENVIRONMENT=local 전용, dev-plan D-10).

- 파일 맨 위는 JSON 객체. 맨 위 이름 = Parameter Store 경로 뒤 이름과 같은 설정 이름
- 파일만 고치면 `CONFIG_REFRESH_SECONDS` 안에 새 값이 반영됨 (재시작 없음)
"""

import json
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from mealprep.common.config.provider import ConfigProvider, ConfigUnavailableError


class LocalFileConfigProvider(ConfigProvider):
    """로컬 JSON 파일에서 설정 값을 읽는 공급처.

    Args:
        path: JSON 파일 경로
        refresh_seconds: 메모리에 둘 시간(초)
        monotonic: 흐른 시간을 재는 함수 (시험에서 바꿔 끼움)
    """

    def __init__(self, path: Path, refresh_seconds: float, monotonic: Callable[[], float] = time.monotonic) -> None:
        super().__init__(refresh_seconds, monotonic)
        self._path = path

    @property
    def source_name(self) -> str:
        """`local-file:{파일 이름}` (전체 경로는 로그에 남기지 않음)."""
        return f"local-file:{self._path.name}"

    def _load(self) -> dict[str, Any]:
        try:
            loaded = json.loads(self._path.read_text(encoding="utf-8"))
        except FileNotFoundError as error:
            raise ConfigUnavailableError(f"설정 파일이 없음: {self._path.name}") from error
        except (OSError, json.JSONDecodeError) as error:
            reason = type(error).__name__
            raise ConfigUnavailableError(f"설정 파일을 읽지 못함: {self._path.name} ({reason})") from error
        if not isinstance(loaded, dict):
            raise ConfigUnavailableError(f"설정 파일 맨 위가 JSON 객체가 아님: {self._path.name}")
        return loaded
