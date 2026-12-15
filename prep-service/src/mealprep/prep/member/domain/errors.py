"""회원 칸 오류 (API `ErrorResponse.code` 이름 그대로)."""

from mealprep.common.errors import UnauthorizedError

MEMBER_NOT_FOUND = "MEMBER_NOT_FOUND"


class MemberNotFoundError(UnauthorizedError):
    """401: 토큰의 sub로 회원을 찾지 못함 (탈퇴 뒤 남은 토큰 등). 판 시작(P06) 밖의 모든 경로."""

    def __init__(self) -> None:
        super().__init__(MEMBER_NOT_FOUND, "회원 정보를 찾을 수 없어요. 다시 로그인해 주세요")
