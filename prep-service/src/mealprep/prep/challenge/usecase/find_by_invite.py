"""P24 초대 번호로 반 챌린지 안내 찾기 (체험판도 찾기는 됨, D-61).

빈칸·하이픈을 빼고 대문자로 바꿔 찾음. 없거나 기간이 끝났으면 404. 모양이 아예 틀리면(6 ~ 10자 아님) 400.
"""

from dataclasses import dataclass

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.errors import ChallengeNotFoundError
from mealprep.prep.challenge.domain.invite_code import is_well_formed, normalize
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import ChallengeMemberDirectory, ChallengeRepository, ChallengeSummary
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class FindByInviteCommand:
    """초대 번호 찾기 요청.

    Attributes:
        sub: 사용자 번호
        invite_code: 넣은 초대 번호 (정리 전)
    """

    sub: str
    invite_code: str


class FindChallengeByInviteUseCase:
    """초대 번호로 챌린지 안내를 찾음.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        challenges: 챌린지 저장소
        clock: 시계
    """

    def __init__(
        self, uow: UnitOfWork, members: ChallengeMemberDirectory, challenges: ChallengeRepository, clock: Clock
    ) -> None:
        self._uow = uow
        self._members = members
        self._challenges = challenges
        self._clock = clock

    def execute(self, command: FindByInviteCommand) -> ChallengeSummary:
        """안내를 찾음.

        Args:
            command: 요청

        Returns:
            챌린지 안내

        Raises:
            MemberNotFoundError: 회원 없음
            BadRequestError: 초대 번호 모양이 틀림
            ChallengeNotFoundError: 없거나 기간이 끝남
        """
        code = normalize(command.invite_code)
        if not is_well_formed(code):
            raise BadRequestError(details=[FieldError(field="inviteCode", reason="대문자·숫자 6 ~ 10자여야 해요")])
        with self._uow:
            member = require_member(self._members, command.sub)
            challenge = self._challenges.find_by_invite_code(code)
            if challenge is None or not challenge.is_open(self._clock.today()):
                raise ChallengeNotFoundError()
            return self._challenges.summarize(challenge, member.member_id)
