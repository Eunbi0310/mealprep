"""인증 칸 오류 (API `ErrorResponse.code` 이름 그대로, 명세 A01 ~ A06·P28)."""

from typing import ClassVar

from mealprep.common.errors import (
    ApiError,
    BadRequestError,
    ConflictError,
    FieldError,
    NotFoundError,
    UnauthorizedError,
)

LOGIN_ID_TAKEN = "LOGIN_ID_TAKEN"
INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
LOGIN_LOCKED = "LOGIN_LOCKED"
REFRESH_TOKEN_INVALID = "REFRESH_TOKEN_INVALID"  # noqa: S105
ALREADY_MEMBER = "ALREADY_MEMBER"
FEATURE_DISABLED = "FEATURE_DISABLED"


class AccountInputError(BadRequestError):
    """400: 아이디·비밀번호·닉네임이 규칙에 맞지 않음 (회원 줄은 만들지 않음).

    Args:
        details: 칸별 까닭 (칸 이름은 camelCase)
    """

    def __init__(self, details: list[FieldError]) -> None:
        super().__init__(details=details)


class LoginIdTakenError(ConflictError):
    """409: 이미 있는 아이디."""

    def __init__(self) -> None:
        super().__init__(LOGIN_ID_TAKEN, "이미 쓰는 아이디예요. 다른 아이디를 적어 주세요")


class InvalidCredentialsError(UnauthorizedError):
    """401: 아이디가 없거나 비밀번호가 틀림. 어느 쪽인지 알리지 않음.

    Args:
        message: 문구 (A06은 옮길 기록 문구를 씀)
    """

    def __init__(self, message: str = "아이디 또는 비밀번호가 맞지 않아요") -> None:
        super().__init__(INVALID_CREDENTIALS, message)


class LoginLockedError(ApiError):
    """429: 같은 아이디로 연달아 틀려 잠김.

    Args:
        retry_after_seconds: 풀릴 때까지 남은 초
    """

    status_code: ClassVar[int] = 429

    def __init__(self, retry_after_seconds: int) -> None:
        minutes = max(1, (retry_after_seconds + 59) // 60)
        super().__init__(
            LOGIN_LOCKED,
            f"여러 번 틀려서 잠깐 잠겼어요. {minutes}분 뒤 다시 해 주세요",
            context={"retryAfterSeconds": retry_after_seconds},
        )


class RefreshTokenInvalidError(UnauthorizedError):
    """401: 갱신 토큰이 없거나 모르거나 만료됨 (쿠키를 지우며 응답)."""

    def __init__(self) -> None:
        super().__init__(REFRESH_TOKEN_INVALID, "다시 로그인해 주세요")


class AlreadyMemberError(ConflictError):
    """409: 이미 회원인 계정이 체험판 전환(P28)을 부름."""

    def __init__(self) -> None:
        super().__init__(ALREADY_MEMBER, "이미 회원이에요")


class FeatureDisabledError(NotFoundError):
    """404: 꺼진 경로 (옮김 기간이 끝난 A06)."""

    def __init__(self) -> None:
        super().__init__(FEATURE_DISABLED, "지금은 쓰지 않는 경로예요")
