"""서비스 설정 기반 클래스 (`application.yml` 대신 pydantic-settings).

- 값은 환경 변수에서 읽음. 로컬은 작업공간 뿌리 `.env` 하나 (dev-plan D-16, 접두어 없음)
- 환경 변수 이름은 칸 이름의 대문자 (예: `config_backend` ← `CONFIG_BACKEND`), 목록은 dev-plan 10-6
- 기본값에는 시크릿·주소를 넣지 않음. 기본값은 비밀 아닌 운영 조정 값만 (dev-plan 10-6 로컬 값과 같음)
- `ENVIRONMENT`가 `local`이 아닌데 로컬 대체(`local-file`·`local`·`log`)를 고르면 설정 만들기에서 실패
  → 시작 실패 (D-10)
"""

from pathlib import Path
from typing import Literal, Self

from pydantic import Field, PositiveInt, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["local", "dev", "prod"]
ConfigBackend = Literal["parameter-store", "local-file"]
LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]

LOCAL_ENVIRONMENT = "local"
WORKSPACE_MARKER = "uv.lock"
ENV_FILE_NAME = ".env"


class LocalSubstituteNotAllowedError(ValueError):
    """운영·개발 환경에서 로컬 대체(로컬 파일·로그만 남기기 등)를 고름."""


def ensure_local_substitute_allowed(environment: str, setting_name: str, chosen: str) -> None:
    """로컬 대체를 고른 설정이 로컬 환경인지 확인함.

    Args:
        environment: `ENVIRONMENT` 값
        setting_name: 로컬 대체를 고른 환경 변수 이름 (예: `CONFIG_BACKEND`)
        chosen: 고른 값 (예: `local-file`)

    Raises:
        LocalSubstituteNotAllowedError: `ENVIRONMENT`가 `local`이 아닐 때
    """
    if environment != LOCAL_ENVIRONMENT:
        raise LocalSubstituteNotAllowedError(
            f"{setting_name}={chosen}는 ENVIRONMENT=local에서만 쓸 수 있음 (지금 ENVIRONMENT={environment})"
        )


def find_workspace_root(start: Path | None = None) -> Path | None:
    """작업공간 뿌리(`uv.lock`이 있는 폴더)를 찾음.

    Args:
        start: 찾기 시작할 폴더. None이면 지금 작업 폴더

    Returns:
        뿌리 폴더. 못 찾으면 None (운영 이미지 안 등)
    """
    current = (start or Path.cwd()).resolve()
    for folder in (current, *current.parents):
        if (folder / WORKSPACE_MARKER).is_file():
            return folder
    return None


def resolve_workspace_path(path: Path, start: Path | None = None) -> Path:
    """상대 경로를 작업공간 뿌리 기준으로 바꿈 (서비스 폴더에서 실행해도 같은 파일을 가리키게).

    Args:
        path: 절대 또는 상대 경로 (예: `config/rule-config.local.json`)
        start: 뿌리 찾기 시작 폴더. None이면 지금 작업 폴더

    Returns:
        절대 경로면 그대로, 상대 경로면 뿌리 기준 경로 (뿌리가 없으면 지금 작업 폴더 기준)
    """
    if path.is_absolute():
        return path
    root = find_workspace_root(start)
    return (root or Path.cwd()) / path


def find_workspace_env_file(start: Path | None = None) -> Path | None:
    """작업공간 뿌리(`uv.lock`이 있는 폴더)의 `.env` 경로를 찾음.

    서비스 폴더(예: `prep-service/`에서 alembic 실행)나 뿌리 어디에서 시작해도 같은 `.env`를 씀.

    Args:
        start: 찾기 시작할 폴더. None이면 지금 작업 폴더

    Returns:
        뿌리 `.env` 경로. 뿌리를 못 찾거나 `.env`가 없으면 None (운영은 환경 변수만 씀)
    """
    root = find_workspace_root(start)
    if root is None:
        return None
    env_file = root / ENV_FILE_NAME
    return env_file if env_file.is_file() else None


class BaseServiceSettings(BaseSettings):
    """세 실행 단위(prep-service·prep-worker·recipe-service)가 함께 쓰는 설정.

    Attributes:
        service_name: 로그에 남는 서비스 이름 (`SERVICE_NAME`)
        environment: 실행 환경 `local`·`dev`·`prod` (`ENVIRONMENT`, 필수)
        log_level: 로그 수준 (`LOG_LEVEL`)
        aws_region: AWS 지역 (`AWS_REGION`, Parameter Store를 쓸 때 필수)
        config_backend: 설정 값 공급처 `parameter-store`·`local-file` (`CONFIG_BACKEND`, 필수)
        parameter_path: Parameter Store 경로 (`PARAMETER_PATH`, parameter-store일 때 필수)
        rule_config_file: 로컬 규칙 설정 JSON 파일 (`RULE_CONFIG_FILE`, local-file일 때 필수)
        config_refresh_seconds: 설정 값 메모리 유지 초 (`CONFIG_REFRESH_SECONDS`)
    """

    model_config = SettingsConfigDict(
        env_file=find_workspace_env_file(),
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    service_name: str
    environment: Environment
    log_level: LogLevel = "INFO"
    aws_region: str | None = None
    config_backend: ConfigBackend
    parameter_path: str | None = None
    rule_config_file: Path | None = None
    config_refresh_seconds: PositiveInt = Field(default=300)

    @property
    def is_local(self) -> bool:
        """로컬 환경인지 (로컬 대체를 쓸 수 있는지)."""
        return self.environment == LOCAL_ENVIRONMENT

    @model_validator(mode="after")
    def _check_config_backend(self) -> Self:
        if self.config_backend == "local-file":
            ensure_local_substitute_allowed(self.environment, "CONFIG_BACKEND", self.config_backend)
            if self.rule_config_file is None:
                raise ValueError("CONFIG_BACKEND=local-file이면 RULE_CONFIG_FILE이 필요함")
        else:
            if not self.parameter_path:
                raise ValueError("CONFIG_BACKEND=parameter-store이면 PARAMETER_PATH가 필요함")
            if not self.aws_region:
                raise ValueError("CONFIG_BACKEND=parameter-store이면 AWS_REGION이 필요함")
        return self
