"""챌린지 칸 오류 (API `ErrorResponse.code` 이름 그대로, 문구에 탓하는 말 0건).

오류마다 HTTP 상태가 정해진 공통 갈래(`ApiError`·`NotFoundError`·`ConflictError`)를 이어받음.
`context`는 화면이 다음 동작에 쓰는 값 (camelCase 이름).
"""

from collections.abc import Sequence
from typing import ClassVar

from mealprep.common.errors import ApiError, BadRequestError, ConflictError, FieldError, NotFoundError

CHALLENGE_NOT_FOUND = "CHALLENGE_NOT_FOUND"
PARTICIPATION_NOT_FOUND = "PARTICIPATION_NOT_FOUND"
CHALLENGE_ENDED = "CHALLENGE_ENDED"
CHALLENGE_ALREADY_JOINED = "CHALLENGE_ALREADY_JOINED"
MEMBER_ACCOUNT_REQUIRED = "MEMBER_ACCOUNT_REQUIRED"
PHOTO_REQUIRED = "PHOTO_REQUIRED"
NOT_CHALLENGE_PLAN = "NOT_CHALLENGE_PLAN"
PHOTO_TOO_LARGE = "PHOTO_TOO_LARGE"
PHOTO_TYPE_NOT_ALLOWED = "PHOTO_TYPE_NOT_ALLOWED"
PHOTO_NOT_FOUND = "PHOTO_NOT_FOUND"


class ChallengeNotFoundError(NotFoundError):
    """404: 챌린지 없음 (초대 번호가 틀림·기간 끝남 포함)."""

    def __init__(self) -> None:
        super().__init__(CHALLENGE_NOT_FOUND, "반 안내를 다시 확인해 주세요")


class ParticipationNotFoundError(NotFoundError):
    """404: 이 챌린지에 참여 중(JOINED)이 아님 (그만둔 사람·남의 챌린지 포함)."""

    def __init__(self) -> None:
        super().__init__(PARTICIPATION_NOT_FOUND, "참여 중인 챌린지가 아니에요")


class ChallengeEndedError(ConflictError):
    """409: 챌린지 기간이 끝남 (참여할 수 없음)."""

    def __init__(self) -> None:
        super().__init__(CHALLENGE_ENDED, "챌린지 기간이 끝났어요")


class ChallengeAlreadyJoinedError(ConflictError):
    """409: 끝나지 않은 다른 챌린지에 이미 참여 중.

    Args:
        challenge_id: 참여 중인 챌린지 번호
    """

    def __init__(self, challenge_id: int) -> None:
        super().__init__(
            CHALLENGE_ALREADY_JOINED, "이미 참여 중인 챌린지가 있어요", context={"challengeId": challenge_id}
        )
        self.challenge_id = challenge_id


class MemberAccountRequiredError(ApiError):
    """403: 체험판 계정은 쓸 수 없는 기능 (회원 전용, D-55)."""

    status_code: ClassVar[int] = 403
    default_code: ClassVar[str] = MEMBER_ACCOUNT_REQUIRED

    def __init__(self) -> None:
        super().__init__(MEMBER_ACCOUNT_REQUIRED, "반 챌린지는 회원가입 뒤에 할 수 있어요. 지금 기록은 그대로 이어져요")


class PhotoRequiredError(ConflictError):
    """409: 챌린지 판에서 사진 없는 통을 "먹음"으로 바꾸려 함 (P11·P12·P18·P21, D-67).

    Args:
        container_ids: 사진이 없는 통 번호 (오름차순)
    """

    def __init__(self, container_ids: Sequence[int]) -> None:
        ids = sorted(set(container_ids))
        super().__init__(PHOTO_REQUIRED, "챌린지 판은 먹음 사진이 있어야 해요", context={"containerIds": ids})
        self.container_ids = tuple(ids)


class NotChallengePlanError(ConflictError):
    """409: 참여 중 챌린지에 묶인 판이 아님 (챌린지 밖 판 사진은 기기 안에만)."""

    def __init__(self) -> None:
        super().__init__(NOT_CHALLENGE_PLAN, "챌린지 판이 아니에요. 사진은 이 휴대폰에만 남아요")


class PhotoTooLargeError(ApiError):
    """413: 사진이 설정 크기보다 큼."""

    status_code: ClassVar[int] = 413
    default_code: ClassVar[str] = PHOTO_TOO_LARGE

    def __init__(self) -> None:
        super().__init__(PHOTO_TOO_LARGE, "사진이 너무 커요. 다시 골라 주세요")


class PhotoTypeNotAllowedError(ApiError):
    """415: JPEG 사진이 아님 (다른 형식·이미지가 아닌 파일·깨진 파일)."""

    status_code: ClassVar[int] = 415
    default_code: ClassVar[str] = PHOTO_TYPE_NOT_ALLOWED

    def __init__(self) -> None:
        super().__init__(PHOTO_TYPE_NOT_ALLOWED, "사진 파일만 넣을 수 있어요")


class PhotoDimensionsError(BadRequestError):
    """400: 사진 긴 쪽이 설정 픽셀보다 큼.

    Args:
        max_edge_px: 허용하는 긴 쪽 픽셀
    """

    def __init__(self, max_edge_px: int) -> None:
        super().__init__(
            message="사진이 너무 커요. 다시 골라 주세요",
            details=[FieldError(field="photo", reason=f"긴 쪽이 {max_edge_px}픽셀 이하여야 해요")],
        )


class PhotoNotFoundError(NotFoundError):
    """404: 사진 없음 (참여자 아님·남의 챌린지 사진·숨은 사진 포함)."""

    def __init__(self) -> None:
        super().__init__(PHOTO_NOT_FOUND, "사진을 찾을 수 없어요")
