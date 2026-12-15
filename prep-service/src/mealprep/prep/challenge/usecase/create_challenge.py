"""P30 챌린지 만들기 (회원 누구나, D-61, 결정 C-1).

한 트랜잭션: 멱등 키 → 회원 확인(체험판 403) → 회원 줄 잠금 → 시작일·일수 검사(400) → 끝나지 않은 다른 챌린지에
참여 중이면 409 → 초대 번호 뽑기(겹치면 설정 횟수까지 다시) → 챌린지 넣기 + 만든 사람 바로 참여 →
겹치는 진행 중 판 묶기(H-1) → 응답 요약.
"""

import secrets
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

from mealprep.common.errors import InternalServerError
from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.challenge import Challenge, ChallengeParticipation
from mealprep.prep.challenge.domain.errors import ChallengeAlreadyJoinedError, MemberAccountRequiredError
from mealprep.prep.challenge.domain.invite_code import Chooser, generate
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMember,
    ChallengeMemberDirectory,
    ChallengeRepository,
    ChallengeRules,
    ChallengeRulesSource,
    ChallengeSummary,
    ParticipationRepository,
)
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "createChallenge"
CREATED = 201


def require_member(members: ChallengeMemberDirectory, sub: str) -> ChallengeMember:
    """sub로 회원을 찾음.

    Raises:
        MemberNotFoundError: 회원 없음 (401 `MEMBER_NOT_FOUND`)
    """
    member = members.find_by_sub(sub)
    if member is None:
        raise MemberNotFoundError()
    return member


def require_full_member(members: ChallengeMemberDirectory, sub: str) -> ChallengeMember:
    """sub로 회원 계정(체험판 아님)을 찾음.

    Raises:
        MemberNotFoundError: 회원 없음
        MemberAccountRequiredError: 체험판 계정 (403)
    """
    member = require_member(members, sub)
    if not member.is_member:
        raise MemberAccountRequiredError()
    return member


@dataclass(frozen=True)
class CreateChallengeCommand:
    """챌린지 만들기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        start_date: 시작일
        days: 일수 (None이면 기본)
        name: 이름 (None이면 기본 이름. 빈 글자·공백만은 컨트롤러에서 400)
    """

    sub: str
    idempotency_key: str
    start_date: date
    days: int | None
    name: str | None


@dataclass(frozen=True)
class CreateChallengeResult:
    """챌린지 만들기 결과.

    Attributes:
        summary: 만든 챌린지 안내 (참여 1명)
        counts_from_next_plan: 진행 중 판이 있는데 기간과 겹치지 않아 다음 판부터 세는지 (겹치면 그 판을 바로 묶음, H-1)
    """

    summary: ChallengeSummary
    counts_from_next_plan: bool

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약 (다시 온 키는 저장소를 읽지 않고 이 값으로 되살림)."""
        challenge = self.summary.challenge
        return {
            "challenge_id": challenge.id,
            "name": challenge.name,
            "invite_code": challenge.invite_code,
            "start_date": challenge.start_date.isoformat(),
            "end_date": challenge.end_date.isoformat(),
            "days": challenge.days,
            "host_member_id": challenge.host_member_id,
            "host_nickname": self.summary.host_nickname,
            "participant_count": self.summary.participant_count,
            "counts_from_next_plan": self.counts_from_next_plan,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> CreateChallengeResult:
        """멱등 키 응답 요약에서 되살림."""
        challenge = Challenge(
            challenge_id=summary["challenge_id"],
            name=summary["name"],
            invite_code=summary["invite_code"],
            start_date=date.fromisoformat(summary["start_date"]),
            end_date=date.fromisoformat(summary["end_date"]),
            days=summary["days"],
            host_member_id=summary["host_member_id"],
        )
        return cls(
            summary=ChallengeSummary(
                challenge=challenge,
                host_nickname=summary["host_nickname"],
                participant_count=summary["participant_count"],
                joined=True,
            ),
            counts_from_next_plan=summary["counts_from_next_plan"],
        )


class CreateChallengeUseCase:
    """챌린지를 만들고 만든 사람을 바로 참여시킴.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 읽기
        challenges: 챌린지 저장소
        participations: 참가 저장소
        rules: 규칙 설정 값
        clock: 시계
        choose: 글자 고르기 (운영 `secrets.choice`, 시험은 고정)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: ChallengeMemberDirectory,
        challenges: ChallengeRepository,
        participations: ParticipationRepository,
        rules: ChallengeRulesSource,
        clock: Clock,
        choose: Chooser = secrets.choice,
    ) -> None:
        self._executor = executor
        self._members = members
        self._challenges = challenges
        self._participations = participations
        self._rules = rules
        self._clock = clock
        self._choose = choose

    def execute(self, command: CreateChallengeCommand) -> IdempotentResult[CreateChallengeResult]:
        """챌린지를 만듦.

        Args:
            command: 요청

        Returns:
            처음이면 201 결과, 이미 받은 키면 200·이미 반영됨

        Raises:
            MemberNotFoundError: 회원 없음
            MemberAccountRequiredError: 체험판 계정 (403)
            BadRequestError: 시작일·일수가 범위 밖
            ChallengeAlreadyJoinedError: 끝나지 않은 다른 챌린지에 참여 중
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._create(command),
            to_summary=CreateChallengeResult.to_summary,
            from_summary=CreateChallengeResult.from_summary,
        )

    def _create(self, command: CreateChallengeCommand) -> CreateChallengeResult:
        member = require_full_member(self._members, command.sub)
        self._members.lock(member.member_id)
        today = self._clock.today()
        joined = self._participations.find_other_active_challenge_id(member.member_id, today, None)
        if joined is not None:
            raise ChallengeAlreadyJoinedError(joined)
        rules = self._rules.current()
        challenge = self._insert(member, command, today, rules)
        participation = self._participations.add(
            ChallengeParticipation.join(challenge.id, member.member_id, self._clock.now())
        )
        counts_from_next_plan = self._counts_from_next_plan(participation, challenge)
        return CreateChallengeResult(
            summary=ChallengeSummary(
                challenge=challenge, host_nickname=member.nickname, participant_count=1, joined=True
            ),
            counts_from_next_plan=counts_from_next_plan,
        )

    def _counts_from_next_plan(self, participation: ChallengeParticipation, challenge: Challenge) -> bool:
        linked = self._participations.link_active_plan(participation, challenge)
        return not linked and self._participations.has_active_plan(participation.member_id)

    def _insert(
        self, member: ChallengeMember, command: CreateChallengeCommand, today: date, rules: ChallengeRules
    ) -> Challenge:
        now = self._clock.now()
        for _ in range(rules.terms.invite_code_retries):
            draft = Challenge.create(
                host_member_id=member.member_id,
                start_date=command.start_date,
                days=command.days,
                name=command.name,
                invite_code=generate(rules.terms.invite_code_length, self._choose),
                today=today,
                terms=rules.terms,
            )
            saved = self._challenges.insert_if_code_free(draft, now)
            if saved is not None:
                return saved
        raise InternalServerError()
