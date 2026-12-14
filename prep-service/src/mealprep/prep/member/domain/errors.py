"""회원 칸 오류 (API `ErrorResponse.code` 이름 그대로)."""

from mealprep.common.errors import BadRequestError, FieldError, UnauthorizedError

MEMBER_NOT_FOUND = "MEMBER_NOT_FOUND"
CONSENT_REQUIRED = "CONSENT_REQUIRED"


class MemberNotFoundError(UnauthorizedError):
    """401: 토큰의 sub로 회원을 찾지 못함 (탈퇴 뒤 남은 토큰 등). 판 시작(P06) 밖의 모든 경로."""

    def __init__(self) -> None:
        super().__init__(MEMBER_NOT_FOUND, "회원 정보를 찾을 수 없어요. 다시 로그인해 주세요")


class ConsentRequiredError(BadRequestError):
    """400: 첫 가입인데 동의 값이 없거나 만 14세 이상 확인이 안 됨 (SC3, NFR-S14)."""

    def __init__(self) -> None:
        super().__init__(
            CONSENT_REQUIRED,
            "만 14세 이상 확인과 개인정보 처리방침 동의가 필요해요",
            details=[FieldError(field="consent", reason="첫 가입에는 동의 값이 필요해요")],
        )
