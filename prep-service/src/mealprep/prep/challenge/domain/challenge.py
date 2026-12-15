"""반 챌린지와 참가 (challenges·challenge_participations 표, 데이터 설계 3-18, 결정 D-61 ~ D-65).

- 챌린지: 앱 안에서 회원 누구나 엶. 끝날 = 시작일 + 일수 − 1. 날짜는 모두 한국 날짜
- 참가: 한 사람은 끝나지 않은 참여 챌린지 1개 (D-62). 그만둔 챌린지에 다시 참여하면 같은 줄을 JOINED로 되돌림
- 완주 판정: 빈칸 0개 + 통 기록 있음. 상해서 버림·못 먹음은 실패로 세지 않음 (D-65, UFR-PREP-380)
"""

from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from enum import StrEnum

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.prep.challenge.domain.errors import ChallengeEndedError


class ParticipationStatus(StrEnum):
    """참가 상태."""

    JOINED = "JOINED"
    QUIT = "QUIT"


class PeriodStatus(StrEnum):
    """챌린지 기간 상태 (한국 날짜 기준)."""

    BEFORE_START = "BEFORE_START"
    IN_PERIOD = "IN_PERIOD"
    ENDED = "ENDED"


class PlanStatusView(StrEnum):
    """반 화면 한 줄의 판 상태."""

    NOT_STARTED = "NOT_STARTED"
    IN_PROGRESS = "IN_PROGRESS"
    ENDED = "ENDED"


class PeriodEndOutcome(StrEnum):
    """챌린지 기간 끝남 기록 (`challenge_period_ends.outcome`)."""

    NOT_COMPLETED = "NOT_COMPLETED"
    COMPLETION_KEPT = "COMPLETION_KEPT"
    JUDGED_ON_PLAN_END = "JUDGED_ON_PLAN_END"


@dataclass(frozen=True)
class ChallengeTerms:
    """챌린지 만들기 설정 값 (규칙 설정 값에서 옴).

    Attributes:
        min_days: 가장 짧은 일수
        max_days: 가장 긴 일수
        default_days: 일수를 안 골랐을 때
        start_window_days: 시작일을 오늘부터 며칠 뒤까지 고를 수 있는지
        invite_code_length: 초대 번호 글자 수
        invite_code_retries: 번호가 겹칠 때 다시 뽑는 횟수
    """

    min_days: int
    max_days: int
    default_days: int
    start_window_days: int
    invite_code_length: int
    invite_code_retries: int


@dataclass(frozen=True)
class Challenge:
    """반 챌린지.

    Attributes:
        challenge_id: 챌린지 번호 (저장 전 None)
        name: 이름 (1 ~ 40자)
        invite_code: 초대 번호
        start_date: 시작일
        end_date: 끝날 (시작일 + 일수 − 1)
        days: 일수
        host_member_id: 만든 사람 (탈퇴하면 None)
    """

    challenge_id: int | None
    name: str
    invite_code: str
    start_date: date
    end_date: date
    days: int
    host_member_id: int | None

    @property
    def id(self) -> int:
        """저장된 챌린지 번호.

        Raises:
            ValueError: 저장 전
        """
        if self.challenge_id is None:
            raise ValueError("저장 전 챌린지")
        return self.challenge_id

    def overlaps(self, meal_dates: Iterable[date]) -> bool:
        """판의 먹을 날 중 하루라도 챌린지 기간(시작일 ~ 끝날)에 드는지 (H-1)."""
        return any(self.start_date <= day <= self.end_date for day in meal_dates)

    @classmethod
    def create(
        cls,
        *,
        host_member_id: int,
        start_date: date,
        days: int | None,
        name: str | None,
        invite_code: str,
        today: date,
        terms: ChallengeTerms,
    ) -> Challenge:
        """새 챌린지를 만듦.

        Args:
            host_member_id: 만든 사람
            start_date: 시작일 (오늘 ~ 오늘 + 설정 일수)
            days: 일수 (None이면 기본)
            name: 이름 (비었으면 "우리 반 {일수}일 완주 챌린지")
            invite_code: 뽑은 초대 번호
            today: 오늘 (한국 날짜)
            terms: 설정 값

        Returns:
            저장 전 챌린지

        Raises:
            BadRequestError: 시작일·일수가 범위 밖 (400 `VALIDATION_ERROR`, 입력 값은 넣지 않고 기준만)
        """
        count = terms.default_days if days is None else days
        errors: list[FieldError] = []
        last_start = today + timedelta(days=terms.start_window_days)
        if not today <= start_date <= last_start:
            errors.append(
                FieldError(field="startDate", reason=f"오늘부터 {terms.start_window_days}일 뒤 사이여야 해요")
            )
        if not terms.min_days <= count <= terms.max_days:
            errors.append(FieldError(field="days", reason=f"{terms.min_days} ~ {terms.max_days}일 사이여야 해요"))
        if errors:
            raise BadRequestError(details=errors)
        title = (name or "").strip() or f"우리 반 {count}일 완주 챌린지"
        return cls(
            challenge_id=None,
            name=title,
            invite_code=invite_code,
            start_date=start_date,
            end_date=start_date + timedelta(days=count - 1),
            days=count,
            host_member_id=host_member_id,
        )

    def is_open(self, today: date) -> bool:
        """오늘까지 참여할 수 있는지 (끝날 당일까지, TC-133)."""
        return today <= self.end_date

    def ensure_open(self, today: date) -> None:
        """기간이 끝났으면 막음.

        Raises:
            ChallengeEndedError: 끝날이 지남
        """
        if not self.is_open(today):
            raise ChallengeEndedError()

    def period_status(self, today: date) -> PeriodStatus:
        """오늘 기준 기간 상태."""
        if today < self.start_date:
            return PeriodStatus.BEFORE_START
        if today <= self.end_date:
            return PeriodStatus.IN_PERIOD
        return PeriodStatus.ENDED

    def covers(self, day: date) -> bool:
        """그날이 챌린지 기간 안인지 (시작일·끝날 포함, 판 묶기 기준)."""
        return self.start_date <= day <= self.end_date

    def visible_until(self, keep_days: int) -> date:
        """끝난 뒤에도 첫 화면·내 목록에 남기는 마지막 날."""
        return self.end_date + timedelta(days=keep_days)


@dataclass(frozen=True)
class ChallengeParticipation:
    """챌린지 참가.

    Attributes:
        participation_id: 참가 번호 (저장 전 None)
        challenge_id: 챌린지 번호
        member_id: 회원 번호
        status: 참가 상태
        plan_id: 묶인 판 번호 (판 시작 때 채움)
        completed: 완주 여부 (판이 끝나기 전 None)
        joined_at: 참여한 때
        quit_at: 그만둔 때
    """

    participation_id: int | None
    challenge_id: int
    member_id: int
    status: ParticipationStatus
    plan_id: int | None
    completed: bool | None
    joined_at: datetime
    quit_at: datetime | None

    @classmethod
    def join(cls, challenge_id: int, member_id: int, now: datetime) -> ChallengeParticipation:
        """처음 참여함."""
        return cls(None, challenge_id, member_id, ParticipationStatus.JOINED, None, None, now, None)

    @property
    def is_joined(self) -> bool:
        """참여 중인지."""
        return self.status is ParticipationStatus.JOINED

    def rejoin(self) -> ChallengeParticipation:
        """그만둔 챌린지에 다시 참여 (같은 줄 JOINED, 묶인 판 그대로)."""
        return replace(self, status=ParticipationStatus.JOINED, quit_at=None)

    def quit(self, now: datetime) -> ChallengeParticipation:
        """그만둠 (이미 그만뒀으면 그대로). 판·기록은 건드리지 않음."""
        if self.status is ParticipationStatus.QUIT:
            return self
        return replace(self, status=ParticipationStatus.QUIT, quit_at=now)


def judge_completion(made_count: int, blank_count: int) -> bool:
    """완주 판정 (UFR-PREP-380): 통 기록이 있고 빈칸이 0개.

    "통 기록 없음" 판(만든 통 0)은 빈칸 0개처럼 보여도 완주가 아님. 먹음까지 요구하지 않음.

    Args:
        made_count: 만든 통 수
        blank_count: 아직 안 정한 통 수

    Returns:
        완주면 True
    """
    return made_count > 0 and blank_count == 0


def decide_period_end(has_plan: bool, plan_ended: bool) -> PeriodEndOutcome:
    """챌린지 기간이 끝났을 때 이 참가를 어떻게 남길지 (아침 작업).

    Args:
        has_plan: 챌린지 판이 묶여 있는지
        plan_ended: 묶인 판이 끝났는지 (판 결과가 있음)

    Returns:
        판이 안 묶임 → 완주 아님 / 판이 이미 끝남 → 완주 결과 그대로 / 판 진행 중 → 판이 끝날 때 따로 판정
    """
    if not has_plan:
        return PeriodEndOutcome.NOT_COMPLETED
    if plan_ended:
        return PeriodEndOutcome.COMPLETION_KEPT
    return PeriodEndOutcome.JUDGED_ON_PLAN_END
