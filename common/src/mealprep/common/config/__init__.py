"""설정: 환경 변수 설정 클래스와 설정 값(규칙 숫자) 공급처.

boto3는 `parameter_store.py`·`factory.py`의 운영 갈래에서만 import 함.
"""

from mealprep.common.config.factory import build_config_provider
from mealprep.common.config.provider import ConfigProvider, ConfigUnavailableError
from mealprep.common.config.settings import (
    BaseServiceSettings,
    LocalSubstituteNotAllowedError,
    ensure_local_substitute_allowed,
    find_workspace_env_file,
    find_workspace_root,
    resolve_workspace_path,
)

__all__ = [
    "BaseServiceSettings",
    "ConfigProvider",
    "ConfigUnavailableError",
    "LocalSubstituteNotAllowedError",
    "build_config_provider",
    "ensure_local_substitute_allowed",
    "find_workspace_env_file",
    "find_workspace_root",
    "resolve_workspace_path",
]
