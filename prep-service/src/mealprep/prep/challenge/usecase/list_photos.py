"""P33 반 사진 목록 (같은 챌린지 참여자만, 결정 C-7).

JOINED 참여자의 챌린지 판에서 지금 상태가 EATEN인 통의 사진만, 올린 시각 늦은 차례. 한 번에 설정 장수(기본 30),
다음은 `cursor`(마지막 사진 번호). 요청한 사람이 이 챌린지에 JOINED가 아니면 404 `PARTICIPATION_NOT_FOUND`.
"""

from dataclasses import dataclass

from mealprep.prep.challenge.domain.errors import ParticipationNotFoundError
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ChallengeRulesSource,
    ParticipationRepository,
    PhotoListItem,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class PhotoListCommand:
    """사진 목록 요청.

    Attributes:
        sub: 사용자 번호
        challenge_id: 챌린지 번호
        cursor: 앞 응답의 마지막 사진 번호
        limit: 한 번에 장수 (None이면 설정 값)
        nickname: 한 사람만 볼 때 닉네임
    """

    sub: str
    challenge_id: int
    cursor: int | None = None
    limit: int | None = None
    nickname: str | None = None


@dataclass(frozen=True)
class PhotoPage:
    """사진 한 쪽.

    Attributes:
        photos: 사진들 (올린 시각 늦은 차례)
        my_member_id: 요청한 회원 번호 (내 사진 표시용)
        next_cursor: 다음 쪽 시작 값 (더 없으면 None)
    """

    photos: tuple[PhotoListItem, ...]
    my_member_id: int
    next_cursor: int | None


class ListChallengePhotosUseCase:
    """반 사진 목록.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        participations: 참가 저장소
        reads: 사진 읽기
        rules: 규칙 설정 값 (한 쪽 장수)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        participations: ParticipationRepository,
        reads: ChallengeReadRepository,
        rules: ChallengeRulesSource,
    ) -> None:
        self._uow = uow
        self._members = members
        self._participations = participations
        self._reads = reads
        self._rules = rules

    def execute(self, command: PhotoListCommand) -> PhotoPage:
        """한 쪽을 읽음.

        Args:
            command: 요청

        Returns:
            사진 한 쪽

        Raises:
            MemberNotFoundError: 회원 없음
            ParticipationNotFoundError: 이 챌린지에 참여 중이 아님
        """
        max_limit = self._rules.current().photo_list_limit
        limit = min(command.limit or max_limit, max_limit)
        with self._uow:
            member = require_member(self._members, command.sub)
            participation = self._participations.find(command.challenge_id, member.member_id)
            if participation is None or not participation.is_joined:
                raise ParticipationNotFoundError()
            rows = self._reads.list_photos(command.challenge_id, command.nickname, command.cursor, limit + 1)
        page = rows[:limit]
        next_cursor = page[-1].photo_id if len(rows) > limit else None
        return PhotoPage(photos=tuple(page), my_member_id=member.member_id, next_cursor=next_cursor)
