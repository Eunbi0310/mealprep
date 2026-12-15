"""프로필 칸 요청·응답 모델 (명세 `ProfileImage`·`ProfileAvatarRequest`)."""

from pydantic import Field

from mealprep.common.schema import IMAGE_KEY_PATTERN, CamelModel
from mealprep.prep.plan.controller.dto import RequestModel
from mealprep.prep.profile.domain.profile_image import ProfileImage


class ProfileImageDto(CamelModel):
    """`ProfileImage` (보이는 차례: photoId → avatarKey → 닉네임 첫 글자)."""

    avatar_key: str | None
    photo_id: int | None

    @classmethod
    def of(cls, profile: ProfileImage) -> ProfileImageDto:
        """프로필 그림 값에서 만듦."""
        return cls(avatar_key=profile.avatar_key, photo_id=profile.photo_id)


class ProfileAvatarRequest(RequestModel):
    """`ProfileAvatarRequest` (null = 닉네임 첫 글자, 칸이 빠지면 400). 열쇠는 모양만 검사함 (D-83)."""

    avatar_key: str | None = Field(pattern=IMAGE_KEY_PATTERN)
