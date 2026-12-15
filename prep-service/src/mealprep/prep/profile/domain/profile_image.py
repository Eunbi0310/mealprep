"""프로필 그림 값 (보이는 차례: 사진 → 기본 그림 → 닉네임 첫 글자, D-71)."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ProfileImage:
    """한 사람의 프로필 그림 (프로필 응답·반 화면·사진·달력·내 계정이 같이 씀).

    Attributes:
        avatar_key: 고른 기본 그림 열쇠 (없으면 None = 닉네임 첫 글자)
        photo_id: 올린 사진 번호 (없으면 None, 바꿀 때마다 새 번호)
    """

    avatar_key: str | None
    photo_id: int | None

    @classmethod
    def empty(cls) -> ProfileImage:
        """두 칸 모두 없음 (체험판·아직 안 고른 회원)."""
        return cls(avatar_key=None, photo_id=None)
