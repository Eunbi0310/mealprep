"""P27 챌린지 그만두기: 참가 상태만 QUIT으로 남기고 판·통·이력·사진 줄은 지우지 않음 (D-62, UFR-PREP-390).

- 이미 그만뒀어도 바뀜 없이 같은 200. 이 챌린지에 참가가 없으면 404 `PARTICIPATION_NOT_FOUND`
- 그만두면 반 화면·사진 목록에서 빠지고 그 판의 사진 필수도 풀림 (JOINED 조건 때문, 사진 파일은 탈퇴 때 지움)
- DELETE라 멱등 키 없음. 응답에 내 판 숫자를 실어 다음 챌린지 안내에 먹은 끼니를 먼저 보임
"""

from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.errors import ParticipationNotFoundError
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ParticipationRepository,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class QuitChallengeResult:
    """그만두기 결과.

    Attributes:
        challenge_id: 챌린지 번호
        my_made_count: 내 판 만든 통
        my_eaten_count: 내 판 먹은 통
    """

    challenge_id: int
    my_made_count: int
    my_eaten_count: int


class QuitChallengeUseCase:
    """챌린지에서 빠짐.

    Args:
        uow: 트랜잭션
        members: 회원 읽기
        participations: 참가 저장소
        reads: 판 숫자 읽기
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        participations: ParticipationRepository,
        reads: ChallengeReadRepository,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._participations = participations
        self._reads = reads
        self._clock = clock

    def execute(self, sub: str, challenge_id: int) -> QuitChallengeResult:
        """그만둠.

        Args:
            sub: 사용자 번호
            challenge_id: 챌린지 번호

        Returns:
            결과

        Raises:
            MemberNotFoundError: 회원 없음
            ParticipationNotFoundError: 이 챌린지에 참가가 없음
        """
        with self._uow:
            member = require_member(self._members, sub)
            self._members.lock(member.member_id)
            participation = self._participations.find(challenge_id, member.member_id)
            if participation is None:
                raise ParticipationNotFoundError()
            quit_state = participation.quit(self._clock.now())
            if quit_state != participation:
                self._participations.save(quit_state)
            made, eaten = (0, 0) if participation.plan_id is None else self._reads.plan_numbers(participation.plan_id)
            self._uow.commit()
            return QuitChallengeResult(challenge_id, made, eaten)
