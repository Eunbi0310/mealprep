"""P25 반 챌린지 참여 (회원만, D-62·D-63).

한 트랜잭션: 멱등 키 → 회원 확인(체험판 403) → 회원 줄 잠금 → 챌린지 확인(없으면 404, 기간 끝났으면 409) →
이 챌린지에 이미 참여 중이면 그대로 성공 → 끝나지 않은 다른 챌린지에 참여 중이면 409 → 새 참가 넣기 또는 그만둔 줄을
같은 줄로 되돌림(묶인 판 그대로) → 겹치는 진행 중 판 묶기(H-1, D-63을 바꿈).
기간과 겹치지 않는 판은 묶지 않고 다음 판 시작(P06) 때 묶음.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.challenge import Challenge, ChallengeParticipation
from mealprep.prep.challenge.domain.errors import ChallengeAlreadyJoinedError, ChallengeNotFoundError
from mealprep.prep.challenge.usecase.create_challenge import require_full_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    ChallengeRepository,
    ParticipationRepository,
)
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "joinChallenge"
CREATED = 201


@dataclass(frozen=True)
class JoinChallengeCommand:
    """참여 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        challenge_id: 챌린지 번호
    """

    sub: str
    idempotency_key: str
    challenge_id: int


@dataclass(frozen=True)
class JoinChallengeResult:
    """참여 결과.

    Attributes:
        challenge_id: 챌린지 번호
        counts_from_next_plan: 진행 중 판이 있는데 기간과 겹치지 않아 다음에 시작하는 판부터 세는지
    """

    challenge_id: int
    counts_from_next_plan: bool

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {"challenge_id": self.challenge_id, "counts_from_next_plan": self.counts_from_next_plan}

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> JoinChallengeResult:
        """멱등 키 응답 요약에서 되살림."""
        return cls(challenge_id=summary["challenge_id"], counts_from_next_plan=summary["counts_from_next_plan"])


class JoinChallengeUseCase:
    """챌린지에 참여시킴.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 읽기
        challenges: 챌린지 저장소
        participations: 참가 저장소
        clock: 시계
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: ChallengeMemberDirectory,
        challenges: ChallengeRepository,
        participations: ParticipationRepository,
        clock: Clock,
    ) -> None:
        self._executor = executor
        self._members = members
        self._challenges = challenges
        self._participations = participations
        self._clock = clock

    def execute(self, command: JoinChallengeCommand) -> IdempotentResult[JoinChallengeResult]:
        """참여함.

        Args:
            command: 요청

        Returns:
            처음이면 201 결과, 이미 받은 키면 200·이미 반영됨

        Raises:
            MemberNotFoundError: 회원 없음
            MemberAccountRequiredError: 체험판 계정 (403)
            ChallengeNotFoundError: 챌린지 없음
            ChallengeEndedError: 기간이 끝남
            ChallengeAlreadyJoinedError: 끝나지 않은 다른 챌린지에 참여 중
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._join(command),
            to_summary=JoinChallengeResult.to_summary,
            from_summary=JoinChallengeResult.from_summary,
        )

    def _join(self, command: JoinChallengeCommand) -> JoinChallengeResult:
        member = require_full_member(self._members, command.sub)
        self._members.lock(member.member_id)
        challenge = self._challenges.find_by_id(command.challenge_id)
        if challenge is None:
            raise ChallengeNotFoundError()
        today = self._clock.today()
        challenge.ensure_open(today)
        existing = self._participations.find(challenge.id, member.member_id)
        if existing is not None and existing.is_joined:
            return JoinChallengeResult(challenge.id, self._counts_from_next_plan(existing, challenge))
        other = self._participations.find_other_active_challenge_id(member.member_id, today, challenge.id)
        if other is not None:
            raise ChallengeAlreadyJoinedError(other)
        if existing is None:
            joined = self._participations.add(
                ChallengeParticipation.join(challenge.id, member.member_id, self._clock.now())
            )
        else:
            joined = existing.rejoin()
            self._participations.save(joined)
        return JoinChallengeResult(challenge.id, self._counts_from_next_plan(joined, challenge))

    def _counts_from_next_plan(self, participation: ChallengeParticipation, challenge: Challenge) -> bool:
        linked = self._participations.link_active_plan(participation, challenge)
        return not linked and self._participations.has_active_plan(participation.member_id)
