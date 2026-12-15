"""프로필 칸 오류 (코드는 새로 만들지 않고 반 챌린지 칸의 것을 씀, 문구만 프로필에 맞춤)."""

from typing import ClassVar

from mealprep.common.errors import ApiError
from mealprep.prep.challenge.domain.errors import MEMBER_ACCOUNT_REQUIRED


class ProfileMemberRequiredError(ApiError):
    """403: 체험판 계정은 프로필을 바꿀 수 없음 (`MEMBER_ACCOUNT_REQUIRED`, P35·P36)."""

    status_code: ClassVar[int] = 403
    default_code: ClassVar[str] = MEMBER_ACCOUNT_REQUIRED

    def __init__(self) -> None:
        super().__init__(MEMBER_ACCOUNT_REQUIRED, "프로필은 회원가입 뒤에 바꿀 수 있어요. 지금 기록은 그대로 이어져요")
