"""P34 반 사진 한 장 (그림 파일): P33과 같은 권한 검사 + 그 사진이 이 챌린지의 보이는 사진이어야 함.

참여자가 아니어도·남의 챌린지 사진이어도·숨은 사진이어도 모두 404 `PHOTO_NOT_FOUND` (있는지 알려 주지 않음, D-69).
파일이 저장소에 없어도 404.
"""

from mealprep.prep.challenge.domain.errors import PhotoNotFoundError
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ParticipationRepository,
    PhotoStorage,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


class GetChallengePhotoUseCase:
    """사진 한 장을 읽어 줌.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        participations: 참가 저장소
        reads: 사진 읽기
        storage: 사진 파일 저장
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        participations: ParticipationRepository,
        reads: ChallengeReadRepository,
        storage: PhotoStorage,
    ) -> None:
        self._uow = uow
        self._members = members
        self._participations = participations
        self._reads = reads
        self._storage = storage

    def execute(self, sub: str, challenge_id: int, photo_id: int) -> bytes:
        """사진 바이트.

        Args:
            sub: 사용자 번호
            challenge_id: 챌린지 번호
            photo_id: 사진 번호

        Returns:
            JPEG 바이트

        Raises:
            MemberNotFoundError: 회원 없음
            PhotoNotFoundError: 참여자 아님·보이는 사진 아님·파일 없음
        """
        with self._uow:
            member = require_member(self._members, sub)
            participation = self._participations.find(challenge_id, member.member_id)
            if participation is None or not participation.is_joined:
                raise PhotoNotFoundError()
            key = self._reads.find_visible_photo_key(challenge_id, photo_id)
        data = self._storage.read(key) if key is not None else None
        if data is None:
            raise PhotoNotFoundError()
        return data
