"""프로필 칸 의존 조립 (요청마다 UnitOfWork 하나 = 트랜잭션 하나).

사진 파일 저장은 챌린지 사진과 같은 것(`LocalPhotoStorage`, 같은 폴더), 검사도 같은 코드(`PillowPhotoChecker`)를
프로필 상한(512KB·긴 쪽 512px)만 달리 해서 씀 (D-73).
"""

from mealprep.common.time import Clock
from mealprep.common.web import CurrentUserDependency
from mealprep.prep.challenge.gateway.image_check import PillowPhotoChecker
from mealprep.prep.challenge.gateway.photo_storage import LocalPhotoStorage
from mealprep.prep.profile.gateway.profile_repository import SqlAlchemyProfileRepository
from mealprep.prep.profile.usecase.profile_photo_cases import (
    ChooseProfileAvatarUseCase,
    DeleteProfilePhotoUseCase,
    GetProfilePhotoUseCase,
    UploadProfilePhotoUseCase,
)
from mealprep.prep.settings import PrepSettings
from mealprep.prep.shared.db import DatabaseSessionFactory, SqlAlchemyUnitOfWork


class ProfileWiring:
    """프로필 칸 의존 조립.

    Args:
        session_factory: 세션 공장
        clock: 시계
        current_user: 사용자 머리글 의존성
        settings: prep 설정 (프로필 사진 상한·JPEG 품질)
        storage: 사진 파일 저장 (챌린지 사진과 같은 것)
    """

    def __init__(
        self,
        session_factory: DatabaseSessionFactory,
        clock: Clock,
        current_user: CurrentUserDependency,
        settings: PrepSettings,
        storage: LocalPhotoStorage,
    ) -> None:
        self._session_factory = session_factory
        self._clock = clock
        self._storage = storage
        self._checker = PillowPhotoChecker(
            settings.profile_photo_max_bytes, settings.profile_photo_max_edge_px, settings.photo_jpeg_quality
        )
        self.max_photo_bytes = settings.profile_photo_max_bytes
        self.current_user = current_user

    def _uow(self) -> SqlAlchemyUnitOfWork:
        return SqlAlchemyUnitOfWork(self._session_factory)

    def choose_avatar(self) -> ChooseProfileAvatarUseCase:
        """P35 UseCase."""
        uow = self._uow()
        return ChooseProfileAvatarUseCase(uow, SqlAlchemyProfileRepository(uow), self._storage)

    def upload_photo(self) -> UploadProfilePhotoUseCase:
        """P36 UseCase."""
        uow = self._uow()
        return UploadProfilePhotoUseCase(
            uow, SqlAlchemyProfileRepository(uow), self._checker, self._storage, self._clock
        )

    def delete_photo(self) -> DeleteProfilePhotoUseCase:
        """P37 UseCase."""
        uow = self._uow()
        return DeleteProfilePhotoUseCase(uow, SqlAlchemyProfileRepository(uow), self._storage)

    def get_photo(self) -> GetProfilePhotoUseCase:
        """P38 UseCase."""
        uow = self._uow()
        return GetProfilePhotoUseCase(uow, SqlAlchemyProfileRepository(uow), self._storage)
