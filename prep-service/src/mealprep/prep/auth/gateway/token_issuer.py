"""토큰 구현: 접근 토큰 JWT HS256 (PyJWT), 갱신 토큰 무작위 32바이트 + SHA-256 (D-50·D-51)."""

import hashlib
import secrets
from datetime import datetime, timedelta

import jwt

from mealprep.prep.auth.usecase.interfaces import AccessTokenIssuer, IssuedAccessToken, RefreshTokenFactory

ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"  # noqa: S105
REFRESH_TOKEN_BYTES = 32


class Hs256AccessTokenIssuer(AccessTokenIssuer):
    """접근 토큰 발급 (sub·iss·aud·iat·exp·typ=access). auth-verifier `local-token`이 같은 키로 확인함.

    Args:
        secret: 서명 키 (32바이트 이상)
        issuer: iss
        audience: aud
        ttl_seconds: 유효 초
    """

    def __init__(self, secret: str, issuer: str, audience: str, ttl_seconds: int) -> None:
        self._secret = secret
        self._issuer = issuer
        self._audience = audience
        self._ttl_seconds = ttl_seconds

    def issue(self, sub: str, now: datetime) -> IssuedAccessToken:
        """토큰을 만듦."""
        claims = {
            "sub": sub,
            "iss": self._issuer,
            "aud": self._audience,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(seconds=self._ttl_seconds)).timestamp()),
            "typ": ACCESS_TOKEN_TYPE,
        }
        return IssuedAccessToken(jwt.encode(claims, self._secret, algorithm=ALGORITHM), self._ttl_seconds)


class RandomRefreshTokenFactory(RefreshTokenFactory):
    """갱신 토큰: `secrets` 무작위 32바이트(base64url), 저장은 SHA-256 16진수만."""

    def new_token(self) -> str:
        """새 갱신 토큰."""
        return secrets.token_urlsafe(REFRESH_TOKEN_BYTES)

    def hash(self, token: str) -> str:
        """SHA-256 16진수 64자."""
        return hashlib.sha256(token.encode("utf-8")).hexdigest()
