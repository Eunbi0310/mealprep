"""밀프렙 기록 칸 요청·응답 모델 (API 명세 components.schemas 이름 그대로, camelCase).

- 요청 모델은 모르는 칸을 받지 않음 (명세 `additionalProperties: false`)
- 형식 검사(정수·날짜·겹침·빠짐)만 여기서 함 → 400 `VALIDATION_ERROR`.
  설정 값 범위(먹을 날 수·통 수 등)는 UseCase가 봄 → 400 `OUT_OF_RANGE`
- 날짜는 `YYYY-MM-DD` 글자만 받음 (숫자를 시각으로 읽지 않게)
"""

from datetime import date
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StrictStr,
    ValidationInfo,
    field_validator,
    model_validator,
)

from mealprep.common.schema import IMAGE_KEY_PATTERN, INT32_MAX, INT64_MAX, CamelModel
from mealprep.prep.member.domain.member import ConsentStatus
from mealprep.prep.plan.domain.container import Container, ContainerMenu
from mealprep.prep.plan.domain.notification import NotificationKind
from mealprep.prep.plan.domain.personal_standard import StandardChange
from mealprep.prep.plan.domain.plan import FillResult
from mealprep.prep.plan.domain.plan_result import PlanEndSummary
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.reflection import Reason, ReasonAnswer
from mealprep.prep.plan.domain.values import ContainerStatus, MenuKind, PlanStatus, Progress
from mealprep.prep.plan.usecase.bulk_change_container_status import BulkChangeResult
from mealprep.prep.plan.usecase.change_container_status import StatusChangeResult
from mealprep.prep.plan.usecase.containers_result import ContainersResult
from mealprep.prep.plan.usecase.correct_plan_result import CorrectionResult
from mealprep.prep.plan.usecase.fill_blanks import BlankFillResult
from mealprep.prep.plan.usecase.get_calendar import CalendarDayResult
from mealprep.prep.plan.usecase.get_plan_guide import PlanGuideResult
from mealprep.prep.plan.usecase.get_plan_result import PlanResultView
from mealprep.prep.plan.usecase.get_plan_review import PlanReviewResult
from mealprep.prep.plan.usecase.get_today import PlanSnapshot, TodayResult, TodayStatus
from mealprep.prep.plan.usecase.read_models import AppNotice, CalendarSummary, EndedPlanItem
from mealprep.prep.plan.usecase.record_reflection import ReflectionResult, StandardView
from mealprep.prep.plan.usecase.set_next_schedule import NextScheduleResult
from mealprep.prep.plan.usecase.update_notification_consent import NotificationConsentResult


def _require_date_text(value: object) -> object:
    if not isinstance(value, str):
        raise ValueError("YYYY-MM-DD 형식의 날짜여야 해요")
    return value


IsoDate = Annotated[date, BeforeValidator(_require_date_text)]
# 그림 열쇠: 서버는 모양만 검사 (D-83, 명세 `^[a-z][a-z0-9-]{0,29}$`). 빈 글자·31자·대문자·`../x`는 400
ImageKey = Annotated[StrictStr, Field(pattern=IMAGE_KEY_PATTERN)]


class RequestModel(CamelModel):
    """요청 모델 기반 (모르는 칸 400)."""

    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------- 공통


class ProgressDto(CamelModel):
    """`Progress`."""

    made_count: int
    eaten_count: int
    remaining_count: int

    @classmethod
    def of(cls, progress: Progress) -> ProgressDto:
        """진행 현황에서 만듦."""
        return cls(
            made_count=progress.made_count,
            eaten_count=progress.eaten_count,
            remaining_count=progress.remaining_count,
        )


class ContainerMenuDto(CamelModel):
    """`ContainerMenu`."""

    kind: MenuKind
    recipe_id: str | None
    recipe_version: int | None
    name: str
    my_menu_id: int | None
    image_key: str | None

    @classmethod
    def of(cls, menu: ContainerMenu) -> ContainerMenuDto:
        """통에 복사해 둔 메뉴에서 만듦."""
        return cls(
            kind=menu.kind,
            recipe_id=menu.recipe_id,
            recipe_version=menu.recipe_version,
            name=menu.name,
            my_menu_id=menu.my_menu_id,
            image_key=menu.image_key,
        )


class ContainerDto(CamelModel):
    """`Container`."""

    container_id: int
    meal_day_order: int
    status: ContainerStatus
    menu: ContainerMenuDto | None

    @classmethod
    def of(cls, container: Container) -> ContainerDto:
        """통에서 만듦."""
        menu = container.menu
        return cls(
            container_id=container.container_id,
            meal_day_order=container.meal_day_order,
            status=container.status,
            menu=None if menu is None else ContainerMenuDto.of(menu),
        )


class IntRangeDto(CamelModel):
    """`IntRange`."""

    min: int
    max: int


# ---------------------------------------------------------------- P03


class PlanRangesDto(CamelModel):
    """`PlanRanges`."""

    meal_days: IntRangeDto
    container_count: IntRangeDto


class PlanGuideResponse(CamelModel):
    """`PlanGuideResponse`."""

    guide_rule_no: int
    base_container_count: int | None
    suggest_menu_pairing: bool | None
    split_guide_days: int | None
    ranges: PlanRangesDto
    rule_version: str
    in_progress_plan_id: int | None

    @classmethod
    def of(cls, result: PlanGuideResult) -> PlanGuideResponse:
        """안내 값에서 만듦 (메뉴 짝 v1.1·나눔 일수 v1.2는 null)."""
        return cls(
            guide_rule_no=result.guide_rule_no,
            base_container_count=result.base_container_count,
            suggest_menu_pairing=None,
            split_guide_days=None,
            ranges=PlanRangesDto(
                meal_days=IntRangeDto(min=result.meal_days.min, max=result.meal_days.max),
                container_count=IntRangeDto(min=result.container_count.min, max=result.container_count.max),
            ),
            rule_version=result.rule_version,
            in_progress_plan_id=result.in_progress_plan_id,
        )


# ---------------------------------------------------------------- P04, P05


class CalendarResponse(CamelModel):
    """`CalendarResponse`."""

    first_plan_start_date: date | None
    recorded_dates: list[date]

    @classmethod
    def of(cls, summary: CalendarSummary) -> CalendarResponse:
        """달력 값에서 만듦."""
        return cls(first_plan_start_date=summary.first_plan_start_date, recorded_dates=list(summary.recorded_dates))


class MenuLabelDto(CamelModel):
    """`MenuLabel` (메뉴 이름 + 그림 열쇠, G-4)."""

    name: str
    image_key: str | None


class EndedPlanSummaryDto(CamelModel):
    """`EndedPlanSummary` (+ endDate, 프론트 20 돌아보기 F-3)."""

    plan_id: int
    start_date: date
    end_date: date
    menu_names: list[str]
    menus: list[MenuLabelDto]
    made_count: int
    eaten_count: int


class EndedPlanListResponse(CamelModel):
    """`EndedPlanListResponse`."""

    plans: list[EndedPlanSummaryDto]

    @classmethod
    def of(cls, items: list[EndedPlanItem]) -> EndedPlanListResponse:
        """지난 판 목록에서 만듦."""
        return cls(
            plans=[
                EndedPlanSummaryDto(
                    plan_id=item.plan_id,
                    start_date=item.start_date,
                    end_date=item.end_date,
                    menu_names=[menu.name for menu in item.menus],
                    menus=[MenuLabelDto(name=menu.name, image_key=menu.image_key) for menu in item.menus],
                    made_count=item.made_count,
                    eaten_count=item.eaten_count,
                )
                for item in items
            ]
        )


class CalendarDayContainerDto(CamelModel):
    """`CalendarDayContainer`."""

    plan_id: int
    container_id: int
    menu_name: str | None
    menu_image_key: str | None
    status: ContainerStatus


class CalendarDayResponse(CamelModel):
    """`CalendarDayResponse`."""

    date: date
    containers: list[CalendarDayContainerDto]

    @classmethod
    def of(cls, result: CalendarDayResult) -> CalendarDayResponse:
        """그날 기록에서 만듦."""
        return cls(
            date=result.day,
            containers=[
                CalendarDayContainerDto(
                    plan_id=entry.plan_id,
                    container_id=entry.container_id,
                    menu_name=entry.menu_name,
                    menu_image_key=entry.menu_image_key,
                    status=entry.status,
                )
                for entry in result.containers
            ],
        )


# ---------------------------------------------------------------- P06


class SignupConsentDto(RequestModel):
    """`SignupConsent` (판 번호 1 ~ 20자는 명세·DB 칸 길이)."""

    over14_confirmed: StrictBool | None = None  # v1.1: 보내도 무시 (K-1)
    privacy_policy_version: StrictStr = Field(min_length=1, max_length=20)


class StartPlanRequest(RequestModel):
    """`StartPlanRequest`."""

    meal_dates: list[IsoDate]
    confirmed_container_count: StrictInt
    suggested_container_count: StrictInt
    guide_rule_no: StrictInt
    consent: SignupConsentDto | None = None
    one_container_shortcut: StrictBool = False

    @field_validator("meal_dates")
    @classmethod
    def _unique_dates(cls, value: list[date]) -> list[date]:
        if len(set(value)) != len(value):
            raise ValueError("먹을 날이 겹쳐요")
        return value

    @field_validator("one_container_shortcut")
    @classmethod
    def _shortcut_not_in_v1_0(cls, value: bool) -> bool:
        # 1통 지름길은 v1.1 (D-04: 기본값이 아닌 값은 400)
        if value:
            raise ValueError("1통 지름길은 다음 버전 기능이에요")
        return value


class StartPlanResponse(CamelModel):
    """`StartPlanResponse`."""

    plan_id: int
    member_created: bool
    start_date: date
    container_id: int | None
    previous_plan_id: int | None
    already_applied: bool


# ---------------------------------------------------------------- P07


class MyMenuCreateRequest(RequestModel):
    """`MyMenuCreateRequest` (길이는 앞뒤 빈칸을 뺀 뒤 UseCase가 설정 값으로 봄)."""

    name: StrictStr
    image_key: ImageKey | None = None


class MyMenuResponse(CamelModel):
    """`MyMenuResponse`."""

    my_menu_id: int
    name: str
    image_key: str | None
    storage_info: Literal["UNVERIFIED"]
    already_applied: bool


# ---------------------------------------------------------------- P09, P10


class RecipeMenuInput(RequestModel):
    """`RecipeMenuInput` (v1.0은 받지 않음, D-04·D-29)."""

    recipe_id: StrictStr
    recipe_version: StrictInt
    recipe_name: StrictStr


class MyMenuInput(RequestModel):
    """`MyMenuInput`."""

    my_menu_id: MyMenuIdInput


class ContainerInput(RequestModel):
    """`ContainerInput`."""

    container_id: ContainerIdNumber
    meal_day_order: StrictInt
    menu: MyMenuInput | RecipeMenuInput | None = None

    @field_validator("menu")
    @classmethod
    def _recipe_menu_not_in_v1_0(cls, value: MyMenuInput | RecipeMenuInput | None) -> MyMenuInput | None:
        # 레시피 메뉴는 판 레시피 정하기(P08, v1.1)와 함께 열림 (D-04·D-29)
        if isinstance(value, RecipeMenuInput):
            raise ValueError("레시피 메뉴 붙이기는 다음 버전 기능이에요")
        return value


class RecordContainersRequest(RequestModel):
    """`RecordContainersRequest`."""

    container_count: StrictInt
    containers: list[ContainerInput]


class AdjustContainerCountRequest(RequestModel):
    """`AdjustContainerCountRequest`."""

    container_count: StrictInt


class ContainersResponse(CamelModel):
    """`ContainersResponse`."""

    containers: list[ContainerDto]
    progress: ProgressDto
    already_applied: bool

    @classmethod
    def of(cls, result: ContainersResult, already_applied: bool) -> ContainersResponse:
        """통 목록 결과에서 만듦."""
        return cls(
            containers=[ContainerDto.of(container) for container in result.containers],
            progress=ProgressDto.of(result.progress),
            already_applied=already_applied,
        )


def containers_context(result: ContainersResult) -> dict[str, object]:
    """409 `CONTAINERS_ALREADY_RECORDED`의 context (지금 통 목록·진행 현황)."""
    return {
        "containers": [ContainerDto.of(container).model_dump(mode="json") for container in result.containers],
        "progress": ProgressDto.of(result.progress).model_dump(mode="json"),
    }


# ---------------------------------------------------------------- B3·B4 공통


def _require_datetime_text(value: object) -> object:
    if not isinstance(value, str):
        raise ValueError("시간대가 붙은 ISO 8601 시각이어야 해요")
    return value


IsoDateTime = Annotated[AwareDatetime, BeforeValidator(_require_datetime_text)]
DecidedStatus = Literal["EATEN", "NOT_EATEN", "DISCARDED_SPOILED"]
# 통 번호는 명세 `ContainerId` int32, 내 메뉴 번호는 `MyMenuInput.myMenuId` int64 범위만 받음 (B-3)
ContainerIdInput = Annotated[StrictInt, Field(ge=1, le=INT32_MAX)]
ContainerIdNumber = Annotated[StrictInt, Field(le=INT32_MAX)]
MyMenuIdInput = Annotated[StrictInt, Field(le=INT64_MAX)]


def _unique_container_ids(ids: list[int]) -> None:
    if len(set(ids)) != len(ids):
        raise ValueError("통 번호가 겹쳐요")


class PlanEndSummaryDto(CamelModel):
    """`PlanEndSummary`."""

    ended_date: date
    made_count: int
    blank_count: int

    @classmethod
    def of(cls, summary: PlanEndSummary) -> PlanEndSummaryDto:
        """판 끝 요약에서 만듦."""
        return cls(ended_date=summary.ended_date, made_count=summary.made_count, blank_count=summary.blank_count)


class MyMenuSummaryDto(CamelModel):
    """`MyMenuSummary`."""

    my_menu_id: int
    name: str
    image_key: str | None


class PlanSnapshotContainerDto(ContainerDto):
    """`PlanSnapshotContainer` (통 + 누른 날)."""

    checked_date: date | None
    challenge_photo_id: int | None


class PlanSnapshotDto(CamelModel):
    """`PlanSnapshot`."""

    plan_id: int
    status: PlanStatus
    meal_dates: list[date]
    containers: list[PlanSnapshotContainerDto]
    my_menus: list[MyMenuSummaryDto]

    @classmethod
    def of(cls, snapshot: PlanSnapshot) -> PlanSnapshotDto:
        """판 사본에서 만듦."""
        return cls(
            plan_id=snapshot.plan_id,
            status=snapshot.status,
            meal_dates=list(snapshot.meal_dates),
            containers=[
                PlanSnapshotContainerDto(
                    **ContainerDto.of(item.container).model_dump(),
                    checked_date=item.checked_date,
                    challenge_photo_id=item.challenge_photo_id,
                )
                for item in snapshot.containers
            ],
            my_menus=[
                MyMenuSummaryDto(my_menu_id=menu.my_menu_id, name=menu.name, image_key=menu.image_key)
                for menu in snapshot.my_menus
            ],
        )


class AppNoticeDto(CamelModel):
    """`AppNotice` (오늘 날짜의 못 닿은 알림 대신 앱 안내)."""

    kind: NotificationKind
    notice_date: date

    @classmethod
    def of(cls, notice: AppNotice) -> AppNoticeDto:
        """앱 안내에서 만듦."""
        return cls(kind=notice.kind, notice_date=notice.notice_date)


# ---------------------------------------------------------------- P01


class TodayResponse(CamelModel):
    """`TodayResponse` (v1.1 칸은 null·빈 목록)."""

    status: TodayStatus
    plan_id: int | None
    today_container: ContainerDto | None
    progress: ProgressDto | None
    lunchbox_days: int | None
    plan_ordinal: int | None
    return_containers: list[ContainerDto]
    show_flavor_link: bool | None
    plan_end_summary: PlanEndSummaryDto | None
    next_plan_date: date | None
    last_plan_id: int | None
    app_notices: list[AppNoticeDto]
    challenge_id: int | None
    challenge_photo_required: bool
    challenge_bound: bool
    notification_status: ConsentStatus | None
    plan: PlanSnapshotDto | None

    @classmethod
    def of(cls, result: TodayResult) -> TodayResponse:
        """오늘 화면 값에서 만듦."""
        return cls(
            status=result.status,
            plan_id=result.plan_id,
            today_container=ContainerDto.of(result.today_container) if result.today_container else None,
            progress=ProgressDto.of(result.progress) if result.progress else None,
            lunchbox_days=None,
            plan_ordinal=None,
            return_containers=[ContainerDto.of(c) for c in result.return_containers],
            show_flavor_link=None,
            plan_end_summary=PlanEndSummaryDto.of(result.plan_end_summary) if result.plan_end_summary else None,
            next_plan_date=result.next_plan_date,
            last_plan_id=result.last_plan_id,
            app_notices=[AppNoticeDto.of(notice) for notice in result.app_notices],
            challenge_id=result.challenge_id,
            challenge_photo_required=result.challenge_photo_required,
            challenge_bound=result.challenge_bound,
            notification_status=result.notification_status,
            plan=PlanSnapshotDto.of(result.plan) if result.plan else None,
        )


# ---------------------------------------------------------------- P11


class StatusChangeRequest(RequestModel):
    """`StatusChangeRequest` (v1.1 칸 swapped·openedGuideId는 기본값만, D-04)."""

    new_status: ContainerStatus
    method: Literal["AT_THE_TIME", "CORRECTION"]
    swapped: StrictBool = False
    opened_guide_id: StrictStr | None = Field(default=None, max_length=40)
    pressed_at: IsoDateTime
    screen_opened_at: IsoDateTime | None = None

    @field_validator("swapped")
    @classmethod
    def _swapped_not_in_v1_0(cls, value: bool) -> bool:
        if value:
            raise ValueError("바꿔 먹음 표시는 다음 버전 기능이에요")
        return value

    @field_validator("opened_guide_id")
    @classmethod
    def _guide_not_in_v1_0(cls, value: str | None) -> str | None:
        if value is not None:
            raise ValueError("바꿔 먹을 때 연 안내는 다음 버전 기능이에요")
        return value


class StatusChangeResponse(CamelModel):
    """`StatusChangeResponse` (도시락 싼 날 수는 v1.1 → null)."""

    container: ContainerDto
    progress: ProgressDto
    lunchbox_days: int | None
    late_check: bool
    already_applied: bool

    @classmethod
    def of(cls, result: StatusChangeResult, already_applied: bool) -> StatusChangeResponse:
        """결과에서 만듦 (무시 판단이면 처음 키여도 이미 반영됨)."""
        return cls(
            container=ContainerDto.of(result.container),
            progress=ProgressDto.of(result.progress),
            lunchbox_days=None,
            late_check=result.late_check,
            already_applied=already_applied or not result.changed,
        )


# ---------------------------------------------------------------- P12


class BulkStatusChangeItem(RequestModel):
    """`BulkStatusChangeItem`."""

    container_id: ContainerIdInput
    new_status: DecidedStatus
    pressed_at: IsoDateTime


class BulkStatusChangeRequest(RequestModel):
    """`BulkStatusChangeRequest` (통 번호 겹침 없음)."""

    changes: list[BulkStatusChangeItem] = Field(min_length=1, max_length=28)

    @model_validator(mode="after")
    def _unique_containers(self) -> BulkStatusChangeRequest:
        _unique_container_ids([item.container_id for item in self.changes])
        return self


class BulkStatusResultItemDto(CamelModel):
    """`BulkStatusChangeResponse.results` 한 줄."""

    container_id: int
    result: Literal["APPLIED", "ALREADY_APPLIED"]


class BulkStatusChangeResponse(CamelModel):
    """`BulkStatusChangeResponse`."""

    results: list[BulkStatusResultItemDto]
    progress: ProgressDto
    lunchbox_days: int | None
    already_applied: bool

    @classmethod
    def of(cls, result: BulkChangeResult, already_applied: bool) -> BulkStatusChangeResponse:
        """결과에서 만듦."""
        return cls(
            results=[
                BulkStatusResultItemDto(container_id=cid, result="APPLIED" if changed else "ALREADY_APPLIED")
                for cid, changed in result.results
            ],
            progress=ProgressDto.of(result.progress),
            lunchbox_days=result.lunchbox_days,
            already_applied=already_applied,
        )


# ---------------------------------------------------------------- P17


class PresetReasonDto(CamelModel):
    """`PlanReviewResponse.presetReasons` 한 줄."""

    container_id: int
    reason: Reason


class ContainerAnswerDto(CamelModel):
    """`ContainerAnswer` (응답, 안 물음 NOT_ASKED 포함)."""

    container_id: int
    answer: ReasonAnswer


class ReflectionAnswersDto(CamelModel):
    """`ReflectionAnswers`."""

    container_answers: list[ContainerAnswerDto]
    portion_answer: PortionAnswer | None


class PlanReviewResponse(CamelModel):
    """`PlanReviewResponse`."""

    plan_id: int
    no_container_record: bool
    blank_containers: list[ContainerDto]
    reason_targets: list[ContainerDto]
    preset_reasons: list[PresetReasonDto]
    ask_portion: bool
    existing_answers: ReflectionAnswersDto | None

    @classmethod
    def of(cls, result: PlanReviewResult) -> PlanReviewResponse:
        """돌아보기 화면 값에서 만듦."""
        sheet = result.sheet
        existing = result.existing
        return cls(
            plan_id=sheet.plan_id,
            no_container_record=sheet.no_container_record,
            blank_containers=[ContainerDto.of(c) for c in sheet.blank_containers],
            reason_targets=[ContainerDto.of(c) for c in sheet.reason_targets],
            preset_reasons=[PresetReasonDto(container_id=cid, reason=reason) for cid, reason in sheet.preset_reasons],
            ask_portion=sheet.ask_portion,
            existing_answers=None
            if existing is None
            else ReflectionAnswersDto(
                container_answers=[
                    ContainerAnswerDto(container_id=item.container_id, answer=item.answer) for item in existing.answers
                ],
                portion_answer=existing.portion_answer,
            ),
        )


# ---------------------------------------------------------------- P18


class BlankFillItem(RequestModel):
    """`BlankFillItem`."""

    container_id: ContainerIdInput
    new_status: DecidedStatus


class BlankFillRequest(RequestModel):
    """`BlankFillRequest` (fills 목록과 allEaten 중 하나만)."""

    fills: list[BlankFillItem] | None = Field(default=None, min_length=1, max_length=28)
    all_eaten: Literal[True] | None = None

    @model_validator(mode="after")
    def _exactly_one(self) -> BlankFillRequest:
        if (self.fills is None) == (self.all_eaten is None):
            raise ValueError("fills와 allEaten 중 하나만 보내 주세요")
        if self.fills is not None:
            _unique_container_ids([item.container_id for item in self.fills])
        return self


class BlankFillResultItemDto(CamelModel):
    """`BlankFillResponse.results` 한 줄."""

    container_id: int
    result: FillResult


class BlankFillResponse(CamelModel):
    """`BlankFillResponse`."""

    results: list[BlankFillResultItemDto]
    remaining_blank_count: int
    already_applied: bool

    @classmethod
    def of(cls, result: BlankFillResult, already_applied: bool) -> BlankFillResponse:
        """결과에서 만듦."""
        return cls(
            results=[BlankFillResultItemDto(container_id=cid, result=item) for cid, item in result.results],
            remaining_blank_count=result.remaining_blank_count,
            already_applied=already_applied,
        )


# ---------------------------------------------------------------- P19


class ContainerAnswerInput(RequestModel):
    """`ContainerAnswer` (요청, 안 물음은 받지 않음)."""

    container_id: ContainerIdInput
    answer: Literal["TOO_MUCH", "SCHEDULE", "UNSURE_SAFE", "BORED", "LOOKED_SPOILED", "OTHER", "SKIPPED"]


class ReflectionRequest(RequestModel):
    """`ReflectionRequest` (containerAnswers와 sameReasonForAll 중 하나만, 글 칸 0개)."""

    container_answers: list[ContainerAnswerInput] | None = Field(default=None, max_length=28)
    same_reason_for_all: Reason | None = None
    portion_answer: PortionAnswer | None = None

    @model_validator(mode="after")
    def _at_most_one(self) -> ReflectionRequest:
        if self.container_answers is not None and self.same_reason_for_all is not None:
            raise ValueError("containerAnswers와 sameReasonForAll 중 하나만 보내 주세요")
        if self.container_answers is not None:
            _unique_container_ids([item.container_id for item in self.container_answers])
        return self


class PersonalStandardDto(CamelModel):
    """`PersonalStandard`."""

    next_container_count: int
    menu_pair: list[str] | None
    changed_reasons: list[str]
    rule_no: int
    base_plan_id: int

    @classmethod
    def of(cls, view: StandardView) -> PersonalStandardDto:
        """기준에서 만듦 (메뉴 짝이 없으면 null)."""
        return cls(
            next_container_count=view.next_container_count,
            menu_pair=list(view.menu_pair) or None,
            changed_reasons=list(view.changed_reasons),
            rule_no=view.rule_no,
            base_plan_id=view.base_plan_id,
        )


class ReflectionResponse(CamelModel):
    """`ReflectionResponse`."""

    standard_change: StandardChange
    personal_standard: PersonalStandardDto
    already_applied: bool

    @classmethod
    def of(cls, result: ReflectionResult, already_applied: bool) -> ReflectionResponse:
        """결과에서 만듦."""
        return cls(
            standard_change=result.standard_change,
            personal_standard=PersonalStandardDto.of(result.standard),
            already_applied=already_applied,
        )


# ---------------------------------------------------------------- P20


class ResultNumbersDto(CamelModel):
    """`ResultNumbers`."""

    made_count: int
    eaten_count: int
    not_eaten_count: int
    safe_discard_count: int
    blank_count: int
    completion_rate: float | None


class NextScheduleSummaryDto(CamelModel):
    """`NextScheduleSummary`."""

    default_days: int
    min_days: int
    scheduled_date: date | None
    first_days: int | None


class PlanResultResponse(CamelModel):
    """`PlanResultResponse` (챌린지 완주 여부는 묶인 판만 값, 아니면 null. 판 기간·이번 판 메뉴는 D-41)."""

    plan_id: int
    no_container_record: bool
    meal_dates: list[date]
    menus: list[ContainerMenuDto]
    numbers: ResultNumbersDto
    cheer_message_type: str
    eat_out_cost_won: int | None
    lunch_price_won: int
    personal_standard: PersonalStandardDto | None
    next_schedule: NextScheduleSummaryDto
    challenge_completed: bool | None

    @classmethod
    def of(cls, view: PlanResultView) -> PlanResultResponse:
        """판 결과 화면 값에서 만듦."""
        numbers = view.display.numbers
        return cls(
            plan_id=view.plan_id,
            no_container_record=view.no_container_record,
            meal_dates=list(view.meal_dates),
            menus=[ContainerMenuDto.of(menu) for menu in view.menus],
            numbers=ResultNumbersDto(
                made_count=numbers.made_count,
                eaten_count=numbers.eaten_count,
                not_eaten_count=numbers.not_eaten_count,
                safe_discard_count=numbers.safe_discard_count,
                blank_count=numbers.blank_count,
                completion_rate=numbers.completion_rate,
            ),
            cheer_message_type=view.display.cheer_message_type.value,
            eat_out_cost_won=view.display.eat_out_cost_won,
            lunch_price_won=view.lunch_price_won,
            personal_standard=PersonalStandardDto.of(view.standard) if view.standard is not None else None,
            next_schedule=NextScheduleSummaryDto(
                default_days=view.next_schedule.default_days,
                min_days=view.next_schedule.min_days,
                scheduled_date=view.next_schedule.scheduled_date,
                first_days=view.next_schedule.first_days,
            ),
            challenge_completed=view.challenge_completed,
        )


class ResultCorrectionRequest(RequestModel):
    """`ResultCorrectionRequest`."""

    container_id: ContainerIdInput
    new_status: DecidedStatus


class ResultCorrectionResponse(CamelModel):
    """`ResultCorrectionResponse`."""

    numbers: ResultNumbersDto
    personal_standard: PersonalStandardDto | None
    challenge_completed: bool | None
    already_applied: bool

    @classmethod
    def of(cls, result: CorrectionResult, already_applied: bool) -> ResultCorrectionResponse:
        """결과에서 만듦."""
        numbers = result.numbers
        return cls(
            numbers=ResultNumbersDto(
                made_count=numbers.made_count,
                eaten_count=numbers.eaten_count,
                not_eaten_count=numbers.not_eaten_count,
                safe_discard_count=numbers.safe_discard_count,
                blank_count=numbers.blank_count,
                completion_rate=numbers.completion_rate,
            ),
            personal_standard=PersonalStandardDto.of(result.standard) if result.standard is not None else None,
            challenge_completed=result.challenge_completed,
            already_applied=already_applied,
        )


# ---------------------------------------------------------------- P15


class NotificationConsentRequest(RequestModel):
    """`NotificationConsentRequest` (받음이면 기기 토큰 필수, D-25: 토큰 없는 기기는 화면이 부르지 않음)."""

    accepted: StrictBool
    device_token: StrictStr | None = Field(default=None, min_length=1, max_length=4096)

    @model_validator(mode="before")
    @classmethod
    def _token_key_present(cls, data: object) -> object:
        # 칸을 빼고 보내도 아래 검사가 받은 이름(deviceToken)으로 오류를 달도록 빈 값을 채워 넣음
        if isinstance(data, dict) and "deviceToken" not in data:
            return {**data, "deviceToken": None}
        return data

    @field_validator("device_token")
    @classmethod
    def _token_when_accepted(cls, value: str | None, info: ValidationInfo) -> str | None:
        # 받음인데 토큰이 없으면 칸 이름(deviceToken)을 달아 400
        if info.data.get("accepted") is True and (value is None or not value.strip()):
            raise ValueError("알림을 받으려면 기기 토큰이 필요해요")
        return value


class NotificationConsentResponse(CamelModel):
    """`NotificationConsentResponse`."""

    consent_status: Literal["ACCEPTED", "DECLINED"]
    reminders_scheduled: bool

    @classmethod
    def of(cls, result: NotificationConsentResult) -> NotificationConsentResponse:
        """저장 결과에서 만듦."""
        return cls(consent_status=result.consent_status.value, reminders_scheduled=result.reminders_scheduled)


# ---------------------------------------------------------------- P22


class NextScheduleRequest(RequestModel):
    """`NextScheduleRequest` (범위 1 ~ 60은 설정 값으로 UseCase가 봄 → 400 `OUT_OF_RANGE`)."""

    days: StrictInt


class NextScheduleResponse(CamelModel):
    """`NextScheduleResponse`."""

    scheduled_date: date
    first_days: int
    current_days: int
    postpone_count: int
    ask_notification_consent: bool

    @classmethod
    def of(cls, result: NextScheduleResult) -> NextScheduleResponse:
        """정한 일정에서 만듦."""
        return cls(
            scheduled_date=result.scheduled_date,
            first_days=result.first_days,
            current_days=result.current_days,
            postpone_count=result.postpone_count,
            ask_notification_consent=result.ask_notification_consent,
        )
