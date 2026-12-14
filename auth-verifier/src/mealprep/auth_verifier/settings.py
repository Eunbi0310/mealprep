"""auth-verifier 설정 (환경 변수).

Cognito 값 3개는 필수이며 기본값을 두지 않음 (빠지면 시작 실패).
"""

from typing import Literal

from pydantic import Field, PositiveInt
from pydantic_settings import BaseSettings, SettingsConfigDict

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]


class VerifierSettings(BaseSettings):
    """auth-verifier 설정.

    Attributes:
        cognito_region: 사용자 풀 리전 (`COGNITO_REGION`, 필수)
        cognito_user_pool_id: 사용자 풀 번호 (`COGNITO_USER_POOL_ID`, 필수)
        cognito_app_client_id: 앱 클라이언트 번호, 토큰의 client_id와 같아야 함 (`COGNITO_APP_CLIENT_ID`, 필수)
        jwks_cache_seconds: 서명 키 목록 메모리 보관 초 (`JWKS_CACHE_SECONDS`)
        log_level: 로그 수준 (`LOG_LEVEL`)
    """

    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    cognito_region: str = Field(min_length=1, pattern=r"^[a-z0-9-]+$")
    cognito_user_pool_id: str = Field(min_length=1, pattern=r"^[A-Za-z0-9_-]+$")
    cognito_app_client_id: str = Field(min_length=1)
    jwks_cache_seconds: PositiveInt = 3600
    log_level: LogLevel = "INFO"

    @property
    def issuer(self) -> str:
        """토큰 발급자(iss)로 기대하는 주소."""
        return f"https://cognito-idp.{self.cognito_region}.amazonaws.com/{self.cognito_user_pool_id}"

    @property
    def jwks_url(self) -> str:
        """서명 키 목록 주소."""
        return f"{self.issuer}/.well-known/jwks.json"
