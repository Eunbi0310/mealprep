"""챌린지 달력 유스케이스 시험 (가짜 읽기 저장소, DB 없음, TC-148·TC-155·TC-156 중 규칙 부분)."""

from datetime import UTC, date, datetime

import pytest

from mealprep.prep.challenge.domain.challenge import Challenge, ChallengeParticipation, ParticipationStatus
from mealprep.prep.challenge.domain.errors import ChallengeNotFoundError, ParticipationNotFoundError
from mealprep.prep.challenge.usecase.get_challenge_calendar import GetChallengeCalendarUseCase
from mealprep.prep.challenge.usecase.interfaces import CalendarMeal, CalendarParticipant, ChallengeMember
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.shared.unit_of_work import UnitOfWork


class Uow(UnitOfWork):
    def _begin(self) -> None: ...

    def _close(self) -> None: ...

    def commit(self) -> None: ...

    def rollback(self) -> None: ...


class Members:
    def find_by_sub(self, sub):
        return {"me": ChallengeMember(1, True, "나")}.get(sub)

    def lock(self, member_id): ...


class Challenges:
    def __init__(self, found=True):
        self.found = found

    def find_by_id(self, challenge_id):
        if not self.found:
            return None
        return Challenge(challenge_id, "반", "ABCD23", date(2026, 12, 13), date(2026, 12, 19), 7, 1)


class Participations:
    def __init__(self, status=ParticipationStatus.JOINED):
        self.status = status

    def find(self, challenge_id, member_id):
        if self.status is None:
            return None
        return ChallengeParticipation(
            participation_id=10,
            challenge_id=challenge_id,
            member_id=member_id,
            status=self.status,
            plan_id=None,
            completed=None,
            joined_at=datetime(2026, 12, 12, tzinfo=UTC),
            quit_at=None,
        )


class Reads:
    def __init__(self, meals):
        self.meals = meals

    def calendar_participants(self, challenge_id):
        return [
            CalendarParticipant(10, 1, "같은닉", ProfileImage.empty()),
            CalendarParticipant(11, 2, "같은닉", ProfileImage("p-rice", None)),
        ]

    def calendar_meals(self, challenge_id):
        return self.meals


def meal(participation_id, container_id, day, name=None):
    return CalendarMeal(participation_id, container_id, day, name, None, None)


def use_case(meals=(), status=ParticipationStatus.JOINED, found=True):
    return GetChallengeCalendarUseCase(Uow(), Members(), Challenges(found), Participations(status), Reads(list(meals)))


def test_날짜_오름차순_사람은_참가_번호_통은_통_번호_차례로_묶고_통_수를_셈():
    meals = [
        meal(11, 2, date(2026, 12, 15), "나"),
        meal(10, 3, date(2026, 12, 14), "다"),
        meal(10, 1, date(2026, 12, 14), "가"),
        meal(11, 1, date(2026, 12, 14), "라"),
        meal(11, 5, date(2026, 12, 12)),
    ]

    calendar = use_case(meals).execute("me", 31)

    assert [(d.day, d.eaten_count) for d in calendar.days] == [
        (date(2026, 12, 12), 1),
        (date(2026, 12, 14), 3),
        (date(2026, 12, 15), 1),
    ]
    people = calendar.days[1].people
    assert [p.participation_id for p in people] == [10, 11]
    assert [m.container_id for m in people[0].meals] == [1, 3]
    assert (calendar.start_date, calendar.end_date, calendar.challenge_id) == (
        date(2026, 12, 13),
        date(2026, 12, 19),
        31,
    )


def test_닉네임이_같아도_참가_번호가_다르면_다른_사람이고_내_회원_번호만_표시용으로_담김():
    calendar = use_case().execute("me", 31)

    assert [p.participation_id for p in calendar.participants] == [10, 11]
    assert calendar.days == () and calendar.my_member_id == 1


@pytest.mark.parametrize("status", [None, ParticipationStatus.QUIT])
def test_참여_안_한_사람과_그만둔_사람은_ParticipationNotFound(status):
    with pytest.raises(ParticipationNotFoundError):
        use_case(status=status).execute("me", 31)


def test_챌린지가_없으면_ChallengeNotFound_회원이_없으면_MemberNotFound():
    with pytest.raises(ChallengeNotFoundError):
        use_case(found=False).execute("me", 31)
    with pytest.raises(MemberNotFoundError):
        use_case().execute("ghost", 31)
