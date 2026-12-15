"""P35 ~ P38 프로필 유스케이스 (기본 그림 고르기·사진 올리기·지우기·보기).

- 사진 검사·다시 저장·파일 저장은 챌린지 사진의 `PhotoChecker`·`PhotoStorage`를 다시 씀 (폴더도 같은 곳, D-73)
- 파일은 쓰고 → 줄 바꿈·확정 → 옛 파일 지움 차례. 확정이 실패하면 새 파일을 지움
"""

from pathlib import Path

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.errors import PhotoNotFoundError
from mealprep.prep.challenge.usecase.interfaces import PhotoChecker, PhotoStorage
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.profile.domain.errors import ProfileMemberRequiredError
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.profile.usecase.interfaces import ProfileMember, ProfileRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork


def _lock_member(profiles: ProfileRepository, sub: str) -> ProfileMember:
    member = profiles.lock_by_sub(sub)
    if member is None:
        raise MemberNotFoundError()
    return member


def _lock_full_member(profiles: ProfileRepository, sub: str) -> ProfileMember:
    member = _lock_member(profiles, sub)
    if not member.is_member:
        raise ProfileMemberRequiredError()
    return member


class ChooseProfileAvatarUseCase:
    """P35 기본 그림을 고름 (올린 사진이 있으면 함께 지움, D-72).

    Args:
        uow: 트랜잭션
        profiles: 프로필 저장소
        storage: 사진 파일 저장 (확정 뒤 옛 파일 지움)
    """

    def __init__(self, uow: UnitOfWork, profiles: ProfileRepository, storage: PhotoStorage) -> None:
        self._uow = uow
        self._profiles = profiles
        self._storage = storage

    def execute(self, sub: str, avatar_key: str | None) -> ProfileImage:
        """기본 그림을 저장함.

        Args:
            sub: 사용자 번호
            avatar_key: 고른 열쇠 (None = 닉네임 첫 글자, 모양 검사는 요청 DTO가 함)

        Returns:
            바뀐 프로필 (사진 번호는 늘 None)

        Raises:
            MemberNotFoundError: 회원 없음
            ProfileMemberRequiredError: 체험판 계정 (403)
        """
        with self._uow:
            member = _lock_full_member(self._profiles, sub)
            old_key = self._profiles.delete_photo(member.member_id)
            self._profiles.set_avatar(member.member_id, avatar_key)
            self._uow.commit()
        if old_key is not None:
            self._storage.delete(old_key)
        return ProfileImage(avatar_key=avatar_key, photo_id=None)


class UploadProfilePhotoUseCase:
    """P36 프로필 사진을 올리거나 바꿈 (사진 번호가 새로 생김, 고른 기본 그림은 그대로).

    Args:
        uow: 트랜잭션
        profiles: 프로필 저장소
        checker: 사진 검사 (프로필 상한: 512KB·긴 쪽 512px)
        storage: 사진 파일 저장
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        profiles: ProfileRepository,
        checker: PhotoChecker,
        storage: PhotoStorage,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._profiles = profiles
        self._checker = checker
        self._storage = storage
        self._clock = clock

    def execute(self, sub: str, photo: bytes, content_type: str | None) -> ProfileImage:
        """사진을 검사해 저장함.

        Args:
            sub: 사용자 번호
            photo: 올라온 바이트
            content_type: 올라온 파일 형식 표시

        Returns:
            바뀐 프로필

        Raises:
            MemberNotFoundError: 회원 없음
            ProfileMemberRequiredError: 체험판 계정 (403)
            PhotoTooLargeError: 설정 크기보다 큼 (413)
            PhotoTypeNotAllowedError: JPEG가 아니거나 못 읽음 (415)
            PhotoDimensionsError: 긴 쪽이 설정 픽셀보다 큼 (400)
        """
        with self._uow:
            member = _lock_full_member(self._profiles, sub)
            checked = self._checker.check(photo, content_type)
            key = self._storage.new_key(sub)
            self._storage.save(key, checked.data)
            try:
                saved = self._profiles.replace_photo(
                    member.member_id, key, len(checked.data), checked.width, checked.height, self._clock.now()
                )
                self._uow.commit()
            except BaseException:
                self._storage.delete(key)
                raise
        if saved.replaced_key is not None:
            self._storage.delete(saved.replaced_key)
        return ProfileImage(avatar_key=member.profile.avatar_key, photo_id=saved.photo_id)


class DeleteProfilePhotoUseCase:
    """P37 프로필 사진을 지움 (사진이 없어도·체험판도 같은 200).

    Args:
        uow: 트랜잭션
        profiles: 프로필 저장소
        storage: 사진 파일 저장
    """

    def __init__(self, uow: UnitOfWork, profiles: ProfileRepository, storage: PhotoStorage) -> None:
        self._uow = uow
        self._profiles = profiles
        self._storage = storage

    def execute(self, sub: str) -> ProfileImage:
        """사진 줄·파일을 지우고 남은 프로필을 줌.

        Args:
            sub: 사용자 번호

        Returns:
            남은 프로필 (골라 둔 기본 그림 또는 첫 글자)

        Raises:
            MemberNotFoundError: 회원 없음
        """
        with self._uow:
            member = _lock_member(self._profiles, sub)
            old_key = self._profiles.delete_photo(member.member_id)
            self._uow.commit()
        if old_key is not None:
            self._storage.delete(old_key)
        return ProfileImage(avatar_key=member.profile.avatar_key, photo_id=None)


class GetProfilePhotoUseCase:
    """P38 프로필 사진 파일 위치를 알려 줌 (본인, 또는 같은 챌린지에 둘 다 JOINED, D-74).

    Args:
        uow: 트랜잭션 (읽기만)
        profiles: 프로필 저장소
        storage: 사진 파일 저장
    """

    def __init__(self, uow: UnitOfWork, profiles: ProfileRepository, storage: PhotoStorage) -> None:
        self._uow = uow
        self._profiles = profiles
        self._storage = storage

    def execute(self, sub: str, photo_id: int) -> Path:
        """사진 파일 경로.

        Args:
            sub: 사용자 번호
            photo_id: 프로필 사진 번호

        Returns:
            파일 경로

        Raises:
            MemberNotFoundError: 회원 없음
            PhotoNotFoundError: 볼 수 없음·없는 번호·지운 사진·파일 없음 (모두 같은 404)
        """
        with self._uow:
            viewer = self._profiles.find_by_sub(sub)
            if viewer is None:
                raise MemberNotFoundError()
            key = self._profiles.find_visible_photo_key(viewer.member_id, photo_id)
        path = self._storage.path_of(key) if key is not None else None
        if path is None:
            raise PhotoNotFoundError()
        return path
