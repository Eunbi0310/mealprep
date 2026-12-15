"""P31 내 챌린지 목록: 참여 중(JOINED)인 것 중 끝난 지 설정 일수(기본 7일) 안인 것, 시작일 늦은 차례.

체험판은 참가가 없어 빈 목록. 그만둔 챌린지는 빠짐.
"""

from dataclasses import dataclass
from datetime import timedelta

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.challenge import PeriodStatus
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    ChallengeRepository,
    ChallengeRulesSource,
    ChallengeSummary,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class MyChallenge:
    """내 챌린지 한 줄.

    Attributes:
        summary: 챌린지 안내
        period_status: 오늘 기준 기간 상태
    """

    summary: ChallengeSummary
    period_status: PeriodStatus


class ListMyChallengesUseCase:
    """내 챌린지 목록.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        challenges: 챌린지 저장소
        rules: 규칙 설정 값 (끝난 뒤 남기는 일수)
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        challenges: ChallengeRepository,
        rules: ChallengeRulesSource,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._challenges = challenges
        self._rules = rules
        self._clock = clock

    def execute(self, sub: str) -> list[MyChallenge]:
        """목록을 읽음.

        Args:
            sub: 사용자 번호

        Returns:
            내 챌린지 (시작일 늦은 차례)

        Raises:
            MemberNotFoundError: 회원 없음
        """
        today = self._clock.today()
        with self._uow:
            member = require_member(self._members, sub)
            keep = timedelta(days=self._rules.current().keep_days)
            items = self._challenges.list_joined(member.member_id, today - keep)
        return [MyChallenge(item, item.challenge.period_status(today)) for item in items]
