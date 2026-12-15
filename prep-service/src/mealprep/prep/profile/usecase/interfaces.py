"""프로필 칸 저장소 약속 (구현은 gateway). 사진 검사·파일 저장 약속은 챌린지 칸의 것을 다시 씀 (D-73)."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from mealprep.prep.profile.domain.profile_image import ProfileImage


@dataclass(frozen=True)
class ProfileMember:
    """프로필 칸이 보는 회원.

    Attributes:
        member_id: 회원 번호
        is_member: 회원 계정(MEMBER)인지 (체험판 TRIAL이면 False)
        profile: 지금 프로필 그림
    """

    member_id: int
    is_member: bool
    profile: ProfileImage


@dataclass(frozen=True)
class ReplacedPhoto:
    """사진을 바꾼 결과.

    Attributes:
        photo_id: 새 사진 번호
        replaced_key: 옛 파일 저장 위치 (처음이면 None, 확정 뒤 지움)
    """

    photo_id: int
    replaced_key: str | None


class ProfileReader(ABC):
    """프로필 그림만 읽는 좁은 약속 (내 계정 보기가 씀, 로그인 응답에는 안 씀, D-75)."""

    @abstractmethod
    def find_profile(self, member_id: int) -> ProfileImage:
        """회원의 프로필 그림 (둘 다 없으면 빈 값).

        Args:
            member_id: 회원 번호
        """


class ProfileRepository(ProfileReader):
    """프로필 저장소 약속 (같은 UnitOfWork = 같은 트랜잭션)."""

    @abstractmethod
    def find_by_sub(self, sub: str) -> ProfileMember | None:
        """sub의 회원을 읽음 (잠그지 않음).

        Args:
            sub: 사용자 번호

        Returns:
            회원, 없으면 None
        """

    @abstractmethod
    def lock_by_sub(self, sub: str) -> ProfileMember | None:
        """sub의 회원 줄을 잠그고 읽음 (같은 사람의 그림·사진 바꿈이 겹치면 차례로 처리).

        Args:
            sub: 사용자 번호

        Returns:
            회원, 없으면 None
        """

    @abstractmethod
    def set_avatar(self, member_id: int, avatar_key: str | None) -> None:
        """기본 그림 열쇠를 저장함 (None = 닉네임 첫 글자)."""

    @abstractmethod
    def delete_photo(self, member_id: int) -> str | None:
        """사진 줄을 지움.

        Returns:
            지운 줄의 파일 저장 위치, 사진이 없었으면 None
        """

    @abstractmethod
    def replace_photo(
        self, member_id: int, storage_key: str, byte_size: int, width: int, height: int, now: datetime
    ) -> ReplacedPhoto:
        """옛 줄을 지우고 새 줄을 넣음 (올릴 때마다 사진 번호가 새로 생김, D-72)."""

    @abstractmethod
    def find_visible_photo_key(self, viewer_member_id: int, photo_id: int) -> str | None:
        """볼 수 있는 사진의 저장 위치 (본인, 또는 둘 다 같은 챌린지 JOINED일 때만, D-74).

        Args:
            viewer_member_id: 보는 회원 번호
            photo_id: 프로필 사진 번호

        Returns:
            저장 위치, 못 보거나 없으면 None
        """
