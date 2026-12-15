"""auth-verifier 설정 (환경 변수).

- 방식 2개 (`AUTH_VERIFIER_MODE`): `local-token`(기본, 우리 서버가 서명한 토큰을 서명 키로만 확인) / `cognito`(옛 방식)
- `local-token`이면 서명 키(`AUTH_TOKEN_SECRET`)가 필수, Cognito 값은 없어도 됨. `cognito`이면 Cognito 값 3개가 필수
- 빠진 필수 값은 시작 실패 (기본값을 두지 않음)
"""

from pathlib import Path
from typing import Literal, Self

from pydantic import Field, PositiveInt, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]
VerifierMode = Literal["local-token", "cognito"]
MIN_SECRET_BYTES = 32


def _workspace_env_file() -> Path | None:
    """작업공간 뿌리 `.env`(로컬 개발용). 뿌리(`uv.lock`)를 못 찾는 컨테이너 안에서는 None (값은 환경 변수로만)."""
    for folder in Path(__file__).resolve().parents:
        if (folder / "uv.lock").is_file():
            candidate = folder / ".env"
            return candidate if candidate.is_file() else None
    return None


class VerifierSettings(BaseSettings):
    """auth-verifier 설정.

    Attributes:
        auth_verifier_mode: 확인 방식 (`AUTH_VERIFIER_MODE`, 기본 `local-token`)
        auth_token_secret: 접근 토큰 서명 키 (`AUTH_TOKEN_SECRET`, local-token 필수, 32바이트 이상, 비밀)
        auth_token_issuer: 기대하는 iss (`AUTH_TOKEN_ISSUER`)
        auth_token_audience: 기대하는 aud (`AUTH_TOKEN_AUDIENCE`)
        cognito_region: 사용자 풀 리전 (`COGNITO_REGION`, cognito 필수)
        cognito_user_pool_id: 사용자 풀 번호 (`COGNITO_USER_POOL_ID`, cognito 필수)
        cognito_app_client_id: 앱 클라이언트 번호, 토큰의 client_id와 같아야 함 (`COGNITO_APP_CLIENT_ID`, cognito 필수)
        jwks_cache_seconds: 서명 키 목록 메모리 보관 초 (`JWKS_CACHE_SECONDS`, cognito만)
        log_level: 로그 수준 (`LOG_LEVEL`)
    """

    model_config = SettingsConfigDict(
        env_file=_workspace_env_file(), env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    auth_verifier_mode: VerifierMode = "local-token"
    auth_token_secret: SecretStr | None = None
    auth_token_issuer: str = Field(default="mealroutine", min_length=1)
    auth_token_audience: str = Field(default="mealprep-api", min_length=1)
    cognito_region: str | None = Field(default=None, min_length=1, pattern=r"^[a-z0-9-]+$")
    cognito_user_pool_id: str | None = Field(default=None, min_length=1, pattern=r"^[A-Za-z0-9_-]+$")
    cognito_app_client_id: str | None = Field(default=None, min_length=1)
    jwks_cache_seconds: PositiveInt = 3600
    log_level: LogLevel = "INFO"

    @model_validator(mode="after")
    def _check_mode_values(self) -> Self:
        if self.auth_verifier_mode == "local-token":
            secret = self.auth_token_secret.get_secret_value() if self.auth_token_secret else ""
            if len(secret.encode()) < MIN_SECRET_BYTES:
                raise ValueError("AUTH_VERIFIER_MODE=local-token이면 AUTH_TOKEN_SECRET(32바이트 이상)이 필요함")
        elif not (self.cognito_region and self.cognito_user_pool_id and self.cognito_app_client_id):
            raise ValueError(
                "AUTH_VERIFIER_MODE=cognito이면 COGNITO_REGION·COGNITO_USER_POOL_ID·COGNITO_APP_CLIENT_ID가 필요함"
            )
        return self

    @property
    def issuer(self) -> str:
        """Cognito 토큰 발급자(iss)로 기대하는 주소 (cognito 방식에서만 씀)."""
        return f"https://cognito-idp.{self.cognito_region}.amazonaws.com/{self.cognito_user_pool_id}"

    @property
    def jwks_url(self) -> str:
        """Cognito 서명 키 목록 주소 (cognito 방식에서만 씀)."""
        return f"{self.issuer}/.well-known/jwks.json"
