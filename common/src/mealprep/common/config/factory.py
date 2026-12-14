"""설정 값 공급처 고르기 (`CONFIG_BACKEND`).

- `parameter-store`: 운영·개발 환경. boto3 `ssm` 클라이언트를 여기서만 만듦
- `local-file`: `ENVIRONMENT=local`일 때만. 아니면 `BaseServiceSettings` 만들기에서 이미 실패함 (D-10)
"""

from mealprep.common.config.provider import ConfigProvider
from mealprep.common.config.settings import BaseServiceSettings, ensure_local_substitute_allowed, resolve_workspace_path


def build_config_provider(settings: BaseServiceSettings) -> ConfigProvider:
    """설정에 맞는 설정 값 공급처를 만듦.

    Args:
        settings: 서비스 설정

    Returns:
        `LocalFileConfigProvider` 또는 `ParameterStoreConfigProvider`

    Raises:
        LocalSubstituteNotAllowedError: 로컬 환경이 아닌데 `local-file`을 골랐을 때
            (설정 검사를 건너뛴 경우의 이중 방어)
        ValueError: 고른 공급처에 필요한 값이 없을 때
    """
    if settings.config_backend == "local-file":
        ensure_local_substitute_allowed(settings.environment, "CONFIG_BACKEND", settings.config_backend)
        if settings.rule_config_file is None:
            raise ValueError("RULE_CONFIG_FILE이 필요함")
        from mealprep.common.config.local_file import LocalFileConfigProvider

        rule_config_path = resolve_workspace_path(settings.rule_config_file)
        return LocalFileConfigProvider(rule_config_path, settings.config_refresh_seconds)

    if not settings.parameter_path or not settings.aws_region:
        raise ValueError("PARAMETER_PATH·AWS_REGION이 필요함")
    import boto3

    from mealprep.common.config.parameter_store import ParameterStoreConfigProvider

    client = boto3.client("ssm", region_name=settings.aws_region)
    return ParameterStoreConfigProvider(client, settings.parameter_path, settings.config_refresh_seconds)
