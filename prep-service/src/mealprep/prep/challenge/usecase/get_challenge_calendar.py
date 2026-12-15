"""P39 챌린지 달력: 날짜마다 누가 무엇을 먹었는지 (G-3, D-77 ~ D-81).

- 볼 수 있는 사람은 P26과 같음: 이 챌린지에 JOINED인 본인 (아니면 404 `PARTICIPATION_NOT_FOUND`)
- 기간 전체를 한 번에 줌. 먹은 통이 있는 날만 담고 날짜 오름차순, 날마다 사람은 참가 번호 오름차순·통은 통 번호 오름차순
- 담는 통은 JOINED 참가에 묶인 판의 지금 EATEN인 통만 (읽는 쪽 저장소가 참가의 판에서만 시작함)
- 먹은 시각·못 먹음·버림은 주지 않음. 날짜 계산은 저장소의 한 문장이 함 (D-77·D-78)
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from mealprep.prep.challenge.domain.errors import ChallengeNotFoundError, ParticipationNotFoundError
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    CalendarMeal,
    CalendarParticipant,
    ChallengeMemberDirectory,
    ChallengeReadRepository,
    ChallengeRepository,
    ParticipationRepository,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class CalendarPerson:
    """한 날짜에 먹은 사람 한 명.

    Attributes:
        participation_id: 참가 번호
        meals: 그날 먹은 통 (통 번호 오름차순, 1개 이상)
    """

    participation_id: int
    meals: tuple[CalendarMeal, ...]


@dataclass(frozen=True)
class CalendarDay:
    """먹은 통이 있는 하루.

    Attributes:
        day: 먹은 날 (한국 날짜)
        eaten_count: 그날 반이 먹은 통 수
        people: 그날 먹은 사람 (참가 번호 오름차순)
    """

    day: date
    eaten_count: int
    people: tuple[CalendarPerson, ...]


@dataclass(frozen=True)
class ChallengeCalendar:
    """챌린지 달력 값.

    Attributes:
        challenge_id: 챌린지 번호
        start_date: 시작일
        end_date: 끝날
        my_member_id: 요청한 회원 번호 (내 줄 표시용)
        participants: JOINED 참여자 모두 (참가 번호 오름차순)
        days: 먹은 통이 있는 날 (날짜 오름차순)
    """

    challenge_id: int
    start_date: date
    end_date: date
    my_member_id: int
    participants: tuple[CalendarParticipant, ...]
    days: tuple[CalendarDay, ...]


class GetChallengeCalendarUseCase:
    """챌린지 달력을 읽음.

    Args:
        uow: 트랜잭션 (읽기만)
        members: 회원 읽기
        challenges: 챌린지 저장소
        participations: 참가 저장소
        reads: 달력 읽기
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        challenges: ChallengeRepository,
        participations: ParticipationRepository,
        reads: ChallengeReadRepository,
    ) -> None:
        self._uow = uow
        self._members = members
        self._challenges = challenges
        self._participations = participations
        self._reads = reads

    def execute(self, sub: str, challenge_id: int) -> ChallengeCalendar:
        """달력을 읽음.

        Args:
            sub: 사용자 번호
            challenge_id: 챌린지 번호

        Returns:
            챌린지 달력

        Raises:
            MemberNotFoundError: 회원 없음
            ParticipationNotFoundError: 이 챌린지에 참여 중이 아님 (그만둔 사람 포함)
        """
        with self._uow:
            member = require_member(self._members, sub)
            participation = self._participations.find(challenge_id, member.member_id)
            if participation is None or not participation.is_joined:
                raise ParticipationNotFoundError()
            challenge = self._challenges.find_by_id(challenge_id)
            if challenge is None:
                raise ChallengeNotFoundError()
            participants = self._reads.calendar_participants(challenge_id)
            meals = self._reads.calendar_meals(challenge_id)
        return ChallengeCalendar(
            challenge_id=challenge.id,
            start_date=challenge.start_date,
            end_date=challenge.end_date,
            my_member_id=member.member_id,
            participants=tuple(participants),
            days=_group_by_day(meals),
        )


def _group_by_day(meals: list[CalendarMeal]) -> tuple[CalendarDay, ...]:
    by_day: dict[date, dict[int, list[CalendarMeal]]] = defaultdict(lambda: defaultdict(list))
    for meal in meals:
        by_day[meal.eaten_on][meal.participation_id].append(meal)
    return tuple(
        CalendarDay(
            day=day,
            eaten_count=sum(len(items) for items in people.values()),
            people=tuple(
                CalendarPerson(
                    participation_id=participation_id,
                    meals=tuple(sorted(items, key=lambda meal: meal.container_id)),
                )
                for participation_id, items in sorted(people.items())
            ),
        )
        for day, people in sorted(by_day.items())
    )
