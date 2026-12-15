"""우리 서버(prep-service)가 서명한 접근 토큰 확인 (`local-token` 방식, dev-plan D-49·15-2).

DB 없이 서명·만료만 봄. 검사 차례: 머리글 모양 → HS256만 → 서명 → exp·iat(시계 오차 60초) → iss·aud → typ=access →
sub 모양. 거절 이유는 짧은 이름만 남기고 토큰 원문은 어디에도 담지 않음.
"""

from typing import Any

import jwt

from mealprep.auth_verifier.verifier import (
    BEARER_PATTERN,
    CLOCK_SKEW_SECONDS,
    SUB_PATTERN,
    RejectReason,
    TokenRejectedError,
    VerifiedUser,
)

ALLOWED_ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"  # noqa: S105 (토큰 종류 이름이지 비밀번호가 아님)


class LocalTokenVerifier:
    """`Authorization: Bearer <JWT>`를 같은 서명 키로 확인함.

    Args:
        secret: 서명 키 (prep-service와 같은 값)
        issuer: 기대하는 iss
        audience: 기대하는 aud
        leeway_seconds: 시계 오차 허용 초
    """

    def __init__(self, secret: str, issuer: str, audience: str, leeway_seconds: int = CLOCK_SKEW_SECONDS) -> None:
        self._secret = secret
        self._issuer = issuer
        self._audience = audience
        self._leeway = leeway_seconds

    def verify(self, authorization: str | None) -> VerifiedUser:
        """머리글 값을 확인함.

        Args:
            authorization: 머리글 값. 없으면 None

        Returns:
            통과한 사용자 (그룹은 없음)

        Raises:
            TokenRejectedError: 어느 검사든 통과하지 못했을 때
        """
        token = self._extract_token(authorization)
        self._check_header(token)
        claims = self._decode(token)
        return self._build_user(claims)

    @staticmethod
    def _extract_token(authorization: str | None) -> str:
        if authorization is None or not authorization.strip():
            raise TokenRejectedError(RejectReason.MISSING_HEADER)
        matched = BEARER_PATTERN.fullmatch(authorization)
        if matched is None:
            raise TokenRejectedError(RejectReason.MALFORMED_HEADER)
        return matched.group(1)

    @staticmethod
    def _check_header(token: str) -> None:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as error:
            raise TokenRejectedError(RejectReason.MALFORMED_TOKEN) from error
        if header.get("alg") != ALLOWED_ALGORITHM:
            raise TokenRejectedError(RejectReason.BAD_ALGORITHM)

    def _decode(self, token: str) -> dict[str, Any]:
        try:
            return jwt.decode(
                token,
                self._secret,
                algorithms=[ALLOWED_ALGORITHM],
                issuer=self._issuer,
                audience=self._audience,
                leeway=self._leeway,
                options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            )
        except jwt.ExpiredSignatureError as error:
            raise TokenRejectedError(RejectReason.EXPIRED) from error
        except jwt.InvalidSignatureError as error:
            raise TokenRejectedError(RejectReason.INVALID_SIGNATURE) from error
        except jwt.PyJWTError as error:
            raise TokenRejectedError(RejectReason.INVALID_CLAIMS) from error

    @staticmethod
    def _build_user(claims: dict[str, Any]) -> VerifiedUser:
        if claims.get("typ") != ACCESS_TOKEN_TYPE:
            raise TokenRejectedError(RejectReason.WRONG_TOKEN_USE)
        sub = claims["sub"]
        if not isinstance(sub, str) or SUB_PATTERN.fullmatch(sub) is None:
            raise TokenRejectedError(RejectReason.BAD_SUB)
        return VerifiedUser(sub=sub, groups=())
