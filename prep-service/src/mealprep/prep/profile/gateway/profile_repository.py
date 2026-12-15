"""프로필 저장소 구현 (SQLAlchemy, 같은 UnitOfWork = 같은 트랜잭션). 회원 표 모델은 member 칸 `MemberRow`를 같이 씀."""

from datetime import datetime

from sqlalchemy import delete, select, text, update

from mealprep.prep.member.domain.member import AccountType
from mealprep.prep.member.gateway.rows import MemberRow, ProfilePhotoRow
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.profile.usecase.interfaces import ProfileMember, ProfileRepository, ReplacedPhoto
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork

# 본인이거나, 사진 주인과 보는 사람이 같은 챌린지에 둘 다 JOINED일 때만 (기간이 끝난 챌린지 포함, D-74)
_VISIBLE_PHOTO_SQL = text(
    """
    SELECT pp.storage_key
      FROM profile_photos pp
     WHERE pp.photo_id = :photo_id
       AND (pp.member_id = :viewer
            OR EXISTS (
                 SELECT 1
                   FROM challenge_participations mine
                   JOIN challenge_participations theirs ON theirs.challenge_id = mine.challenge_id
                  WHERE mine.member_id = :viewer AND mine.status = 'JOINED'
                    AND theirs.member_id = pp.member_id AND theirs.status = 'JOINED'))
    """
)


class SqlAlchemyProfileRepository(ProfileRepository):
    """프로필 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def _member(self, sub: str, *, for_update: bool) -> ProfileMember | None:
        statement = select(MemberRow.member_id, MemberRow.account_type, MemberRow.profile_avatar_key).where(
            MemberRow.sub == sub
        )
        if for_update:
            statement = statement.with_for_update()
        row = self._uow.session.execute(statement).first()
        if row is None:
            return None
        photo_id = self._uow.session.execute(
            select(ProfilePhotoRow.photo_id).where(ProfilePhotoRow.member_id == row.member_id)
        ).scalar_one_or_none()
        return ProfileMember(
            member_id=row.member_id,
            is_member=row.account_type == AccountType.MEMBER.value,
            profile=ProfileImage(avatar_key=row.profile_avatar_key, photo_id=photo_id),
        )

    def find_profile(self, member_id: int) -> ProfileImage:
        """회원의 프로필 그림."""
        session = self._uow.session
        avatar_key = session.execute(
            select(MemberRow.profile_avatar_key).where(MemberRow.member_id == member_id)
        ).scalar_one_or_none()
        photo_id = session.execute(
            select(ProfilePhotoRow.photo_id).where(ProfilePhotoRow.member_id == member_id)
        ).scalar_one_or_none()
        return ProfileImage(avatar_key=avatar_key, photo_id=photo_id)

    def find_by_sub(self, sub: str) -> ProfileMember | None:
        """sub의 회원 (잠그지 않음)."""
        return self._member(sub, for_update=False)

    def lock_by_sub(self, sub: str) -> ProfileMember | None:
        """sub의 회원 줄을 잠그고 읽음."""
        return self._member(sub, for_update=True)

    def set_avatar(self, member_id: int, avatar_key: str | None) -> None:
        """기본 그림 열쇠를 저장함."""
        self._uow.session.execute(
            update(MemberRow).where(MemberRow.member_id == member_id).values(profile_avatar_key=avatar_key)
        )

    def delete_photo(self, member_id: int) -> str | None:
        """사진 줄을 지우고 옛 파일 위치를 돌려줌."""
        return self._uow.session.execute(
            delete(ProfilePhotoRow).where(ProfilePhotoRow.member_id == member_id).returning(ProfilePhotoRow.storage_key)
        ).scalar_one_or_none()

    def replace_photo(
        self, member_id: int, storage_key: str, byte_size: int, width: int, height: int, now: datetime
    ) -> ReplacedPhoto:
        """옛 줄을 지우고 새 줄을 넣음 (사진 번호가 새로 생김)."""
        old_key = self.delete_photo(member_id)
        row = ProfilePhotoRow(
            member_id=member_id,
            storage_key=storage_key,
            byte_size=byte_size,
            width=width,
            height=height,
            uploaded_at=now,
        )
        self._uow.session.add(row)
        self._uow.session.flush()
        return ReplacedPhoto(photo_id=row.photo_id, replaced_key=old_key)

    def find_visible_photo_key(self, viewer_member_id: int, photo_id: int) -> str | None:
        """볼 수 있는 사진의 저장 위치."""
        return self._uow.session.execute(
            _VISIBLE_PHOTO_SQL, {"photo_id": photo_id, "viewer": viewer_member_id}
        ).scalar_one_or_none()
