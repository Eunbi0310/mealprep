"""P26 반 화면: 참여 중(JOINED) 참여자 모두의 닉네임·먹은 통·만든 통·완료율·순위·완주·사진 수 (D-64).

- 읽을 때 계산, 캐시 없음. 볼 수 있는 사람은 이 챌린지에 JOINED인 본인 (아니면 404 `PARTICIPATION_NOT_FOUND`)
- 몇 명이든 모두 보임 (5명 미만 숨김 규칙 없음, C-5)
- 완주는 판이 끝난 줄만 판정 (빈칸 0 + 통 기록 있음), 끝나기 전은 None
"""

from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.challenge import PeriodStatus, PlanStatusView, judge_completion
from mealprep.prep.challenge.domain.errors import ChallengeNotFoundError, ParticipationNotFoundError
from mealprep.prep.challenge.domain.ranking import Score, rank_scores
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    BoardRow,
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ChallengeRepository,
    ChallengeSummary,
    ParticipationRepository,
)
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class BoardParticipant:
    """반 화면 한 줄.

    Attributes:
        participation_id: 참가 번호 (사람 구별 열쇠, 회원 번호는 주지 않음, D-76)
        nickname: 닉네임
        profile: 프로필 그림
        is_me: 요청한 사람인지
        made_count: 만든 통 수
        eaten_count: 먹은 통 수
        completion_rate: 완료율 (소수 넷째 자리 반올림, 만든 통 0이면 None)
        rank: 순위 (만든 통 0이면 None)
        plan_status: 판 상태
        completed: 완주 판정 (판이 끝나기 전 None)
        photo_count: 보이는 사진 수
    """

    participation_id: int
    nickname: str
    profile: ProfileImage
    is_me: bool
    made_count: int
    eaten_count: int
    completion_rate: float | None
    rank: int | None
    plan_status: PlanStatusView
    completed: bool | None
    photo_count: int


@dataclass(frozen=True)
class Board:
    """반 화면 값.

    Attributes:
        summary: 챌린지 안내
        period_status: 오늘 기준 기간 상태
        my_made_count: 내 판 만든 통
        my_eaten_count: 내 판 먹은 통
        participants: 순위 차례 한 줄들
    """

    summary: ChallengeSummary
    period_status: PeriodStatus
    my_made_count: int
    my_eaten_count: int
    participants: tuple[BoardParticipant, ...]


class GetBoardUseCase:
    """반 화면 값을 계산함.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        challenges: 챌린지 저장소
        participations: 참가 저장소
        reads: 반 화면 읽기
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        challenges: ChallengeRepository,
        participations: ParticipationRepository,
        reads: ChallengeReadRepository,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._challenges = challenges
        self._participations = participations
        self._reads = reads
        self._clock = clock

    def execute(self, sub: str, challenge_id: int) -> Board:
        """반 화면 값.

        Args:
            sub: 사용자 번호
            challenge_id: 챌린지 번호

        Returns:
            반 화면 값

        Raises:
            MemberNotFoundError: 회원 없음
            ParticipationNotFoundError: 이 챌린지에 참여 중이 아님
        """
        with self._uow:
            member = require_member(self._members, sub)
            participation = self._participations.find(challenge_id, member.member_id)
            if participation is None or not participation.is_joined:
                raise ParticipationNotFoundError()
            challenge = self._challenges.find_by_id(challenge_id)
            if challenge is None:
                raise ChallengeNotFoundError()
            summary = self._challenges.summarize(challenge, member.member_id)
            rows = self._reads.board_rows(challenge_id)
        return self._build(summary, rows, member.member_id)

    def _build(self, summary: ChallengeSummary, rows: list[BoardRow], my_member_id: int) -> Board:
        by_id = {row.participation_id: row for row in rows}
        ranked = rank_scores([Score(row.participation_id, row.made_count, row.eaten_count) for row in rows])
        participants = tuple(self._participant(by_id[item.score.key], item.rank, my_member_id) for item in ranked)
        mine = next((row for row in rows if row.member_id == my_member_id), None)
        return Board(
            summary=summary,
            period_status=summary.challenge.period_status(self._clock.today()),
            my_made_count=mine.made_count if mine else 0,
            my_eaten_count=mine.eaten_count if mine else 0,
            participants=participants,
        )

    @staticmethod
    def _participant(row: BoardRow, rank: int | None, my_member_id: int) -> BoardParticipant:
        score = Score(row.participation_id, row.made_count, row.eaten_count)
        ended = row.plan_status is PlanStatusView.ENDED
        return BoardParticipant(
            participation_id=row.participation_id,
            nickname=row.nickname,
            profile=row.profile,
            is_me=row.member_id == my_member_id,
            made_count=row.made_count,
            eaten_count=row.eaten_count,
            completion_rate=score.completion_rate,
            rank=rank,
            plan_status=row.plan_status,
            completed=judge_completion(row.made_count, row.blank_count) if ended else None,
            photo_count=row.photo_count,
        )
