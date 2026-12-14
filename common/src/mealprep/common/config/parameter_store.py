"""운영 설정 값 공급처: AWS Systems Manager Parameter Store (boto3는 이 파일에만).

- `PARAMETER_PATH` 아래 값을 모두 읽음. 설정 이름 = 경로 뒤 이름 (예: `/mealprep/prod/rule-config` → `rule-config`)
- 값이 JSON이면 풀어서, 아니면 글자 그대로 씀. 로컬 JSON 파일의 맨 위 이름과 같은 모양
"""

import json
import logging
import time
from collections.abc import Callable
from typing import Any

from botocore.exceptions import BotoCoreError, ClientError

from mealprep.common.config.provider import ConfigProvider, ConfigUnavailableError

logger = logging.getLogger(__name__)


class ParameterStoreConfigProvider(ConfigProvider):
    """Parameter Store 경로 하나에서 설정 값을 읽는 공급처.

    Args:
        ssm_client: boto3 `ssm` 클라이언트 (조립하는 곳이 만들어 넘김)
        parameter_path: 읽을 경로 (예: `/mealprep/prod/`)
        refresh_seconds: 메모리에 둘 시간(초)
        monotonic: 흐른 시간을 재는 함수 (시험에서 바꿔 끼움)
    """

    def __init__(
        self,
        ssm_client: Any,
        parameter_path: str,
        refresh_seconds: float,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        super().__init__(refresh_seconds, monotonic)
        if not parameter_path.startswith("/"):
            raise ValueError("parameter_path는 /로 시작해야 함")
        self._client = ssm_client
        self._path = parameter_path if parameter_path.endswith("/") else f"{parameter_path}/"

    @property
    def source_name(self) -> str:
        """`parameter-store:{경로}`."""
        return f"parameter-store:{self._path}"

    def _load(self) -> dict[str, Any]:
        values: dict[str, Any] = {}
        try:
            paginator = self._client.get_paginator("get_parameters_by_path")
            for page in paginator.paginate(Path=self._path, Recursive=True, WithDecryption=True):
                for parameter in page.get("Parameters", []):
                    values[self._key_of(parameter["Name"])] = self._decode(parameter["Value"])
        except (BotoCoreError, ClientError) as error:
            raise ConfigUnavailableError(f"Parameter Store 읽기 실패: {type(error).__name__}") from error
        if not values:
            raise ConfigUnavailableError(f"Parameter Store 경로에 값이 없음: {self._path}")
        return values

    def _key_of(self, name: str) -> str:
        return name.removeprefix(self._path)

    @staticmethod
    def _decode(raw: str) -> Any:
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw
