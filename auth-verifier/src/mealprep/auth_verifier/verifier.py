"""Cognito 접근 토큰 검사.

검사 순서: 머리글 모양 → 토큰 머리(RS256·kid) → 서명 키 → 서명·만료·발급 시각·발급자 → token_use·client_id → sub 모양.
접근 토큰에는 aud가 없으므로 aud는 보지 않고 client_id로 앱을 확인함.
거절 이유는 짧은 이름(`RejectReason`)만 남기고 토큰 원문은 어디에도 담지 않음.
"""

import re
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

import jwt

from mealprep.auth_verifier.jwks import JwksCache, JwksUnavailableError

ALLOWED_ALGORITHM = "RS256"
CLOCK_SKEW_SECONDS = 60
SUB_PATTERN = re.compile(r"[A-Za-z0-9._@:-]{1,128}")
# 그룹 이름은 같은 글자 규칙만 통과시킴. 쉼표·공백·한글 등은 머리글을 깨뜨릴 수 있어 그 그룹만 뺌 (권한이 줄어드는 쪽)
GROUP_PATTERN = re.compile(r"[A-Za-z0-9._@:-]{1,128}")
BEARER_PATTERN = re.compile(r"Bearer ([A-Za-z0-9._~+/=-]+)")
GROUPS_CLAIM = "cognito:groups"


class RejectReason(StrEnum):
    """토큰을 거절한 이유 (로그용 짧은 이름)."""

    MISSING_HEADER = "missing_header"
    MALFORMED_HEADER = "malformed_header"
    MALFORMED_TOKEN = "malformed_token"  # noqa: S105 (거절 이유 이름이지 비밀번호가 아님)
    BAD_ALGORITHM = "bad_algorithm"
    MISSING_KID = "missing_kid"
    UNKNOWN_KID = "unknown_kid"
    JWKS_UNAVAILABLE = "jwks_unavailable"
    INVALID_SIGNATURE = "invalid_signature"
    EXPIRED = "expired"
    INVALID_CLAIMS = "invalid_claims"
    WRONG_TOKEN_USE = "wrong_token_use"  # noqa: S105
    WRONG_CLIENT = "wrong_client"
    BAD_SUB = "bad_sub"


class TokenRejectedError(Exception):
    """토큰을 받아들이지 않음.

    Attributes:
        reason: 거절 이유
    """

    def __init__(self, reason: RejectReason) -> None:
        super().__init__(reason.value)
        self.reason = reason


@dataclass(frozen=True)
class VerifiedUser:
    """검사를 통과한 사용자.

    Attributes:
        sub: 사용자 번호
        groups: 그룹 이름 (글자 규칙을 통과한 것만)
    """

    sub: str
    groups: tuple[str, ...]


class TokenVerifier:
    """Authorization 머리글 값을 검사함.

    Args:
        jwks_cache: 서명 키 보관소
        issuer: 기대하는 발급자 주소
        app_client_id: 기대하는 앱 클라이언트 번호
        leeway_seconds: 시계 오차 허용 초
    """

    def __init__(
        self, jwks_cache: JwksCache, issuer: str, app_client_id: str, leeway_seconds: int = CLOCK_SKEW_SECONDS
    ) -> None:
        self._jwks_cache = jwks_cache
        self._issuer = issuer
        self._app_client_id = app_client_id
        self._leeway = leeway_seconds

    def verify(self, authorization: str | None) -> VerifiedUser:
        """`Authorization: Bearer <JWT>` 값을 검사함.

        Args:
            authorization: 머리글 값. 없으면 None

        Returns:
            통과한 사용자

        Raises:
            TokenRejectedError: 어느 검사든 통과하지 못했을 때
        """
        token = self._extract_token(authorization)
        key = self._find_key(token)
        claims = self._decode(token, key)
        return self._build_user(claims)

    @staticmethod
    def _extract_token(authorization: str | None) -> str:
        if authorization is None or not authorization.strip():
            raise TokenRejectedError(RejectReason.MISSING_HEADER)
        matched = BEARER_PATTERN.fullmatch(authorization)
        if matched is None:
            raise TokenRejectedError(RejectReason.MALFORMED_HEADER)
        return matched.group(1)

    def _find_key(self, token: str) -> Any:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as error:
            raise TokenRejectedError(RejectReason.MALFORMED_TOKEN) from error
        if header.get("alg") != ALLOWED_ALGORITHM:
            raise TokenRejectedError(RejectReason.BAD_ALGORITHM)
        kid = header.get("kid")
        if not isinstance(kid, str) or not kid:
            raise TokenRejectedError(RejectReason.MISSING_KID)
        try:
            key = self._jwks_cache.get_key(kid)
        except JwksUnavailableError as error:
            raise TokenRejectedError(RejectReason.JWKS_UNAVAILABLE) from error
        if key is None:
            raise TokenRejectedError(RejectReason.UNKNOWN_KID)
        return key

    def _decode(self, token: str, key: Any) -> dict[str, Any]:
        try:
            return jwt.decode(
                token,
                key,
                algorithms=[ALLOWED_ALGORITHM],
                issuer=self._issuer,
                leeway=self._leeway,
                options={"require": ["exp", "iat", "iss", "sub"], "verify_aud": False},
            )
        except jwt.ExpiredSignatureError as error:
            raise TokenRejectedError(RejectReason.EXPIRED) from error
        except jwt.InvalidSignatureError as error:
            raise TokenRejectedError(RejectReason.INVALID_SIGNATURE) from error
        except jwt.PyJWTError as error:
            raise TokenRejectedError(RejectReason.INVALID_CLAIMS) from error

    def _build_user(self, claims: dict[str, Any]) -> VerifiedUser:
        if claims.get("token_use") != "access":
            raise TokenRejectedError(RejectReason.WRONG_TOKEN_USE)
        if claims.get("client_id") != self._app_client_id:
            raise TokenRejectedError(RejectReason.WRONG_CLIENT)
        sub = claims["sub"]
        if not isinstance(sub, str) or SUB_PATTERN.fullmatch(sub) is None:
            raise TokenRejectedError(RejectReason.BAD_SUB)
        return VerifiedUser(sub=sub, groups=self._read_groups(claims.get(GROUPS_CLAIM)))

    @staticmethod
    def _read_groups(raw: Any) -> tuple[str, ...]:
        if not isinstance(raw, list):
            return ()
        return tuple(group for group in raw if isinstance(group, str) and GROUP_PATTERN.fullmatch(group))
