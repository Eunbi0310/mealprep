"""챌린지 칸 요청·응답 모델 (API 명세 components.schemas 이름 그대로, camelCase)."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BeforeValidator, ConfigDict, Field, StrictInt, StrictStr, field_validator

from mealprep.common.schema import CamelModel
from mealprep.prep.challenge.domain.challenge import PeriodStatus, PlanStatusView
from mealprep.prep.challenge.usecase.check_eaten_with_photo import EatenPhotoResult
from mealprep.prep.challenge.usecase.create_challenge import CreateChallengeResult
from mealprep.prep.challenge.usecase.get_board import Board, BoardParticipant
from mealprep.prep.challenge.usecase.get_challenge_calendar import ChallengeCalendar
from mealprep.prep.challenge.usecase.interfaces import ChallengeSummary
from mealprep.prep.challenge.usecase.join_challenge import JoinChallengeResult
from mealprep.prep.challenge.usecase.list_my_challenges import MyChallenge
from mealprep.prep.challenge.usecase.list_photos import PhotoPage
from mealprep.prep.challenge.usecase.quit_challenge import QuitChallengeResult
from mealprep.prep.plan.controller.dto import RequestModel, StatusChangeResponse
from mealprep.prep.profile.controller.dto import ProfileImageDto


def _require_date_text(value: object) -> object:
    if not isinstance(value, str):
        raise ValueError("YYYY-MM-DD 형식의 날짜여야 해요")
    return value


IsoDate = Annotated[date, BeforeValidator(_require_date_text)]


class ChallengeSummaryDto(CamelModel):
    """`ChallengeSummary`."""

    challenge_id: int
    name: str
    invite_code: str
    host_nickname: str | None
    start_date: date
    end_date: date
    days: int
    joined: bool
    participant_count: int

    @classmethod
    def of(cls, summary: ChallengeSummary) -> ChallengeSummaryDto:
        """안내 값에서 만듦."""
        challenge = summary.challenge
        return cls(
            challenge_id=challenge.id,
            name=challenge.name,
            invite_code=challenge.invite_code,
            host_nickname=summary.host_nickname,
            start_date=challenge.start_date,
            end_date=challenge.end_date,
            days=challenge.days,
            joined=summary.joined,
            participant_count=summary.participant_count,
        )


class MyChallengeDto(ChallengeSummaryDto):
    """`MyChallengeListResponse.challenges` 한 줄 (`ChallengeSummary` + periodStatus)."""

    period_status: PeriodStatus

    @classmethod
    def of_my(cls, item: MyChallenge) -> MyChallengeDto:
        """내 챌린지 한 줄에서 만듦."""
        base = ChallengeSummaryDto.of(item.summary)
        return cls(**base.model_dump(by_alias=False), period_status=item.period_status)


class MyChallengeListResponse(CamelModel):
    """`MyChallengeListResponse`."""

    challenges: list[MyChallengeDto]


class CreateChallengeRequest(RequestModel):
    """`CreateChallengeRequest`."""

    start_date: IsoDate
    days: StrictInt | None = None
    name: StrictStr | None = Field(default=None, min_length=1, max_length=40)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str | None) -> str | None:
        """빈 글자는 `min_length`가, 공백만인 이름은 여기서 400. 빠짐·null만 기본 이름 (명세 minLength 1)."""
        if value is not None and not value.strip():
            raise ValueError("name must not be blank")
        return value


class CreateChallengeResponse(CamelModel):
    """`CreateChallengeResponse`."""

    challenge: ChallengeSummaryDto
    counts_from_next_plan: bool
    already_applied: bool

    @classmethod
    def of(cls, result: CreateChallengeResult, already_applied: bool) -> CreateChallengeResponse:
        """결과에서 만듦."""
        return cls(
            challenge=ChallengeSummaryDto.of(result.summary),
            counts_from_next_plan=result.counts_from_next_plan,
            already_applied=already_applied,
        )


class JoinChallengeResponse(CamelModel):
    """`JoinChallengeResponse`."""

    challenge_id: int
    counts_from_next_plan: bool
    already_applied: bool

    @classmethod
    def of(cls, result: JoinChallengeResult, already_applied: bool) -> JoinChallengeResponse:
        """결과에서 만듦."""
        return cls(
            challenge_id=result.challenge_id,
            counts_from_next_plan=result.counts_from_next_plan,
            already_applied=already_applied,
        )


class MyPlanNumbersDto(CamelModel):
    """`MyPlanNumbers`."""

    made_count: int
    eaten_count: int


class ChallengeParticipantDto(CamelModel):
    """`ChallengeParticipantRow`."""

    participation_id: int
    nickname: str
    profile: ProfileImageDto
    is_me: bool
    made_count: int
    eaten_count: int
    completion_rate: float | None
    rank: int | None
    plan_status: PlanStatusView
    completed: bool | None
    photo_count: int

    @classmethod
    def of(cls, row: BoardParticipant) -> ChallengeParticipantDto:
        """반 화면 한 줄에서 만듦."""
        return cls(
            **{name: getattr(row, name) for name in cls.model_fields if name != "profile"},
            profile=ProfileImageDto.of(row.profile),
        )


class ChallengeProgressResponse(CamelModel):
    """`ChallengeProgressResponse` (P26 반 화면)."""

    challenge: ChallengeSummaryDto
    period_status: PeriodStatus
    my_plan: MyPlanNumbersDto
    participants: list[ChallengeParticipantDto]

    @classmethod
    def of(cls, board: Board) -> ChallengeProgressResponse:
        """반 화면 값에서 만듦."""
        return cls(
            challenge=ChallengeSummaryDto.of(board.summary),
            period_status=board.period_status,
            my_plan=MyPlanNumbersDto(made_count=board.my_made_count, eaten_count=board.my_eaten_count),
            participants=[ChallengeParticipantDto.of(row) for row in board.participants],
        )


class QuitChallengeResponse(CamelModel):
    """`QuitChallengeResponse`."""

    challenge_id: int
    quit: bool
    my_plan: MyPlanNumbersDto

    @classmethod
    def of(cls, result: QuitChallengeResult) -> QuitChallengeResponse:
        """결과에서 만듦."""
        return cls(
            challenge_id=result.challenge_id,
            quit=True,
            my_plan=MyPlanNumbersDto(made_count=result.my_made_count, eaten_count=result.my_eaten_count),
        )


class EatenPhotoForm(RequestModel):
    """`EatenPhotoRequest`의 글 칸 (사진 칸은 따로 읽음)."""

    model_config = ConfigDict(extra="ignore")

    method: Literal["AT_THE_TIME", "CORRECTION"]
    pressed_at: AwareDatetime
    screen_opened_at: AwareDatetime | None = None


class EatenPhotoResponse(StatusChangeResponse):
    """`EatenPhotoResponse` (P11 응답 + 사진 번호)."""

    photo_id: int

    @classmethod
    def of_photo(cls, result: EatenPhotoResult) -> EatenPhotoResponse:
        """결과에서 만듦 (이미 먹음이면 사진만 바뀐 것 = 이미 반영됨)."""
        base = StatusChangeResponse.of(result.status, already_applied=False)
        return cls(**base.model_dump(by_alias=False), photo_id=result.photo_id)


class ChallengePhotoDto(CamelModel):
    """`ChallengePhoto`."""

    photo_id: int
    participation_id: int
    profile: ProfileImageDto
    nickname: str
    is_me: bool
    meal_day_order: int
    menu_name: str | None
    menu_image_key: str | None
    uploaded_at: datetime


class ChallengePhotoListResponse(CamelModel):
    """`ChallengePhotoListResponse`."""

    photos: list[ChallengePhotoDto]
    next_cursor: int | None

    @classmethod
    def of(cls, page: PhotoPage) -> ChallengePhotoListResponse:
        """한 쪽에서 만듦."""
        return cls(
            photos=[
                ChallengePhotoDto(
                    photo_id=item.photo_id,
                    participation_id=item.participation_id,
                    profile=ProfileImageDto.of(item.profile),
                    nickname=item.nickname,
                    is_me=item.member_id == page.my_member_id,
                    meal_day_order=item.meal_day_order,
                    menu_name=item.menu_name,
                    menu_image_key=item.menu_image_key,
                    uploaded_at=item.uploaded_at,
                )
                for item in page.photos
            ],
            next_cursor=page.next_cursor,
        )


class ChallengeCalendarParticipantDto(CamelModel):
    """`ChallengeCalendarParticipant`."""

    participation_id: int
    nickname: str
    is_me: bool
    profile: ProfileImageDto


class ChallengeCalendarMealDto(CamelModel):
    """`ChallengeCalendarMeal`."""

    menu_name: str | None
    menu_image_key: str | None
    photo_id: int | None


class ChallengeCalendarPersonDto(CamelModel):
    """`ChallengeCalendarDay.people[]`."""

    participation_id: int
    meals: list[ChallengeCalendarMealDto]


class ChallengeCalendarDayDto(CamelModel):
    """`ChallengeCalendarDay`."""

    date: date
    eaten_count: int
    people: list[ChallengeCalendarPersonDto]


class ChallengeCalendarResponse(CamelModel):
    """`ChallengeCalendarResponse` (P39 챌린지 달력)."""

    challenge_id: int
    start_date: date
    end_date: date
    participants: list[ChallengeCalendarParticipantDto]
    days: list[ChallengeCalendarDayDto]

    @classmethod
    def of(cls, calendar: ChallengeCalendar) -> ChallengeCalendarResponse:
        """달력 값에서 만듦."""
        return cls(
            challenge_id=calendar.challenge_id,
            start_date=calendar.start_date,
            end_date=calendar.end_date,
            participants=[
                ChallengeCalendarParticipantDto(
                    participation_id=item.participation_id,
                    nickname=item.nickname,
                    is_me=item.member_id == calendar.my_member_id,
                    profile=ProfileImageDto.of(item.profile),
                )
                for item in calendar.participants
            ],
            days=[
                ChallengeCalendarDayDto(
                    date=day.day,
                    eaten_count=day.eaten_count,
                    people=[
                        ChallengeCalendarPersonDto(
                            participation_id=person.participation_id,
                            meals=[
                                ChallengeCalendarMealDto(
                                    menu_name=meal.menu_name,
                                    menu_image_key=meal.menu_image_key,
                                    photo_id=meal.photo_id,
                                )
                                for meal in person.meals
                            ],
                        )
                        for person in day.people
                    ],
                )
                for day in calendar.days
            ],
        )
