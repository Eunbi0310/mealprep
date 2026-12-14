"""판 결과 (plan_results 표, 데이터 설계 3-11·5-2, NFR-C3·C4·C5·C10).

- 확정 값: "판 마쳐짐" 때 값 + 확정 마감 전 도착한 늦은 체크 + 판 끝 빈칸 메우기 (회사 지표).
  빈칸 메우기는 확정 값 쪽에서 아직 빈칸인 통만 더함 (D-35·D-39, 데이터 설계 5-3)
- 최신 값: 화면에 보이는 값. 늦은 체크(마감 뒤)·되돌리기(마감 뒤)·돌아보기 "상함이 보임" 바뀜도 듦
- 확정 값은 바뀐 통 하나만 옮겨 셈 (`ConfirmedMove`). 지금 통 상태 전체로 다시 세면 최신 값에만 들
  바뀜이 확정 값으로 새어 듦 (API 시험 B-1)
- 소비 완료율 = 먹음 통 ÷ 만든 통. 만든 통 0이면 계산 안 함(None). 못 먹음·버림·빈칸은 분모에만 듦
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime
from enum import StrEnum
from typing import Any

from mealprep.prep.plan.domain.container import Container, StatusHistory
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus

# 확정 마감 전에 받으면 확정 값에 드는 방법 (판 중 체크·고침, 마감 전 도착한 늦은 체크)
CONFIRMED_CHECK_METHODS = frozenset({ChangeMethod.AT_THE_TIME, ChangeMethod.CORRECTION})


def confirmed_status(
    histories: Sequence[StatusHistory], current: ContainerStatus, confirm_deadline: datetime
) -> ContainerStatus:
    """확정 값 쪽에서 본 통 하나의 상태 (이력을 받은 차례대로 다시 밟음).

    - 그때 체크·고침: 받은 시각이 확정 마감 전이면 확정 쪽에도 듦
    - 판 끝 빈칸 메우기: 확정 쪽에서 빈칸이던 통일 때만 듦
    - 돌아보기 "상함이 보임"·판 결과 고치기·마감 뒤 도착: 최신 값에만 듦

    Args:
        histories: 그 통의 상태 이력 (받은 차례)
        current: 이력이 없을 때 쓸 지금 상태 (이력 없이 넣은 통)
        confirm_deadline: 확정 마감 (판 끝 뒤 첫 08:00 KST)

    Returns:
        확정 값 쪽 상태
    """
    if not histories:
        return current
    status = histories[0].before_status
    for history in histories:
        if history.method in CONFIRMED_CHECK_METHODS and history.received_at < confirm_deadline:
            status = history.after_status
        elif history.method is ChangeMethod.PLAN_END_FILL and status is ContainerStatus.UNDECIDED:
            status = history.after_status
    return status


@dataclass(frozen=True)
class ConfirmedMove:
    """확정 값에서 통 하나를 옮김 (확정 쪽 바뀌기 전 상태 → 새 상태).

    Attributes:
        confirmed_before: 확정 값 쪽에서 본 바뀌기 전 상태 (`confirmed_status`)
        after: 새 상태
    """

    confirmed_before: ContainerStatus
    after: ContainerStatus

    @classmethod
    def of(cls, history: StatusHistory, past: Sequence[StatusHistory], confirm_deadline: datetime) -> ConfirmedMove:
        """새 이력 한 줄을 확정 값 옮김으로 바꿈.

        Args:
            history: 이번에 남길 이력 (아직 저장 전)
            past: 그 통의 지난 이력 (받은 차례)
            confirm_deadline: 확정 마감

        Returns:
            옮김
        """
        return cls(
            confirmed_before=confirmed_status(past, history.before_status, confirm_deadline),
            after=history.after_status,
        )


@dataclass(frozen=True)
class ResultNumbers:
    """판 결과 숫자 (만든 통 = 먹음 + 못 먹음 + 상해서 버림 + 빈칸).

    Attributes:
        made_count: 만든 통 수
        eaten_count: 먹음
        not_eaten_count: 못 먹음
        safe_discard_count: 상해서 버림 (안전한 버림)
        blank_count: 빈칸 (안 정함)
        completion_rate: 소비 완료율 0 ~ 1 (만든 통 0이면 None, 반올림 전 비율)
    """

    made_count: int
    eaten_count: int
    not_eaten_count: int
    safe_discard_count: int
    blank_count: int
    completion_rate: float | None

    @classmethod
    def count(cls, containers: Iterable[Container]) -> ResultNumbers:
        """통 목록의 지금 상태로 셈.

        Args:
            containers: 통 목록

        Returns:
            결과 숫자
        """
        statuses = [container.status for container in containers]
        made = len(statuses)
        eaten = statuses.count(ContainerStatus.EATEN)
        return cls(
            made_count=made,
            eaten_count=eaten,
            not_eaten_count=statuses.count(ContainerStatus.NOT_EATEN),
            safe_discard_count=statuses.count(ContainerStatus.DISCARDED_SPOILED),
            blank_count=statuses.count(ContainerStatus.UNDECIDED),
            completion_rate=eaten / made if made else None,
        )

    def moved(self, before: ContainerStatus, after: ContainerStatus) -> ResultNumbers:
        """통 하나를 `before`에서 `after`로 옮긴 숫자 (만든 통 수는 그대로).

        Args:
            before: 옮기기 전 상태
            after: 옮긴 뒤 상태

        Returns:
            새 결과 숫자
        """
        if before is after:
            return self
        counts = {
            ContainerStatus.EATEN: self.eaten_count,
            ContainerStatus.NOT_EATEN: self.not_eaten_count,
            ContainerStatus.DISCARDED_SPOILED: self.safe_discard_count,
            ContainerStatus.UNDECIDED: self.blank_count,
        }
        counts[before] -= 1
        counts[after] += 1
        eaten = counts[ContainerStatus.EATEN]
        return replace(
            self,
            eaten_count=eaten,
            not_eaten_count=counts[ContainerStatus.NOT_EATEN],
            safe_discard_count=counts[ContainerStatus.DISCARDED_SPOILED],
            blank_count=counts[ContainerStatus.UNDECIDED],
            completion_rate=eaten / self.made_count if self.made_count else None,
        )

    def to_json(self) -> dict[str, Any]:
        """JSONB 칸 모양 (snake_case, 데이터 설계 3-11)."""
        return {
            "made_count": self.made_count,
            "eaten_count": self.eaten_count,
            "not_eaten_count": self.not_eaten_count,
            "safe_discard_count": self.safe_discard_count,
            "blank_count": self.blank_count,
            "completion_rate": self.completion_rate,
        }

    @classmethod
    def from_json(cls, value: Mapping[str, Any]) -> ResultNumbers:
        """JSONB 칸에서 되살림."""
        rate = value["completion_rate"]
        return cls(
            made_count=int(value["made_count"]),
            eaten_count=int(value["eaten_count"]),
            not_eaten_count=int(value["not_eaten_count"]),
            safe_discard_count=int(value["safe_discard_count"]),
            blank_count=int(value["blank_count"]),
            completion_rate=float(rate) if rate is not None else None,
        )


@dataclass(frozen=True)
class PlanEndSummary:
    """오늘 화면의 판 끝 요약 (최신 값 기준).

    Attributes:
        ended_date: 마친 날 (한국 날짜)
        made_count: 만든 통 수
        blank_count: 빈칸 수
    """

    ended_date: date
    made_count: int
    blank_count: int


class CheerMessageType(StrEnum):
    """응원 문구 종류 (문구는 화면, 모두 먹은 끼니를 먼저 말함, 이름은 가정).

    - ALL_EATEN: 만든 통을 모두 먹음
    - EATEN_FIRST: 먹은 통이 있음 ("5통 중 4통 먹음"을 먼저)
    - NEXT_TRY: 먹은 통 0개 (다음 판이 나아질 거리로)
    - NO_CONTAINER_RECORD: 만든 통 수를 적지 않은 판 (탓하지 않는 말)
    """

    ALL_EATEN = "ALL_EATEN"
    EATEN_FIRST = "EATEN_FIRST"
    NEXT_TRY = "NEXT_TRY"
    NO_CONTAINER_RECORD = "NO_CONTAINER_RECORD"


@dataclass(frozen=True)
class ResultDisplay:
    """판 결과 화면 값 (P20).

    Attributes:
        numbers: 최신 값
        eat_out_cost_won: 사 먹었다면 약 n원 = 먹은 통 × 점심값 (먹은 통 0이면 None)
        cheer_message_type: 응원 문구 종류
    """

    numbers: ResultNumbers
    eat_out_cost_won: int | None
    cheer_message_type: CheerMessageType


@dataclass
class PlanResult:
    """판 결과 (판 하나에 1개, 판 번호 고유 키).

    Attributes:
        plan_id: 판 번호
        member_id: 회원 번호
        ended_date: 마친 날 (한국 날짜)
        no_container_record: 통 기록 없음 판 (만든 통 0)
        all_checked_in_time: 제때 다 체크 (참이면 확정 빈칸 0)
        includes_fill: 확정 값에 빈칸 메우기가 들어감
        confirmed: 확정 값
        latest: 최신 값
        first_viewed_at: 판 결과를 처음 본 시각 (지표 7)
    """

    plan_id: int
    member_id: int
    ended_date: date
    no_container_record: bool
    all_checked_in_time: bool
    includes_fill: bool
    confirmed: ResultNumbers
    latest: ResultNumbers
    first_viewed_at: datetime | None = None

    @classmethod
    def from_plan(cls, plan: Plan, ended_date: date) -> PlanResult:
        """판 마쳐짐 때 값으로 결과를 만듦 (확정 = 최신).

        Args:
            plan: 끝난 판
            ended_date: 마친 날

        Returns:
            저장 전 판 결과
        """
        numbers = ResultNumbers.count(plan.containers)
        no_record = numbers.made_count == 0
        return cls(
            plan_id=plan.id,
            member_id=plan.member_id,
            ended_date=ended_date,
            no_container_record=no_record,
            all_checked_in_time=not no_record and numbers.blank_count == 0,
            includes_fill=False,
            confirmed=numbers,
            latest=numbers,
        )

    def apply_late_confirmed(self, plan: Plan, move: ConfirmedMove) -> None:
        """확정 마감 전 도착한 늦은 체크: 그 통을 확정 값에서 옮기고 최신 값은 다시 셈 (그때 체크로 봄, NFR-C10).

        Args:
            plan: 바뀐 판
            move: 늦은 체크로 바뀐 통의 확정 값 옮김
        """
        self.confirmed = self.confirmed.moved(move.confirmed_before, move.after)
        self.latest = ResultNumbers.count(plan.containers)
        self.all_checked_in_time = (
            not self.no_container_record and not self.includes_fill and self.confirmed.blank_count == 0
        )

    def apply_fill(self, plan: Plan, moves: Iterable[ConfirmedMove]) -> None:
        """판 끝 빈칸 메우기 (UFR-PREP-300): 확정 쪽에서 빈칸이던 통만 확정 값에 옮기고 최신 값은 다시 셈.

        확정 쪽에서 이미 정해진 통(마감 뒤 되돌리기로 최신만 빈칸)은 확정 값을 바꾸지 않음.
        하나라도 옮기면 메움 포함 표시.

        Args:
            plan: 바뀐 판
            moves: 메운 통마다 확정 값 옮김
        """
        for move in moves:
            if move.confirmed_before is not ContainerStatus.UNDECIDED:
                continue
            self.confirmed = self.confirmed.moved(move.confirmed_before, move.after)
            self.includes_fill = True
        self.latest = ResultNumbers.count(plan.containers)

    def recount_latest(self, plan: Plan) -> None:
        """확정 마감 뒤 늦은 체크·돌아보기 "상함이 보임" 바뀜: 최신 값만 다시 셈 (확정 값 그대로, NFR-C5).

        Args:
            plan: 바뀐 판
        """
        self.latest = ResultNumbers.count(plan.containers)

    def summary(self) -> PlanEndSummary:
        """오늘 화면 판 끝 요약 (최신 값)."""
        return PlanEndSummary(
            ended_date=self.ended_date, made_count=self.latest.made_count, blank_count=self.latest.blank_count
        )

    def display(self, lunch_price_won: int) -> ResultDisplay:
        """판 결과 화면 값 (최신 값).

        Args:
            lunch_price_won: 점심값 (설정 값)

        Returns:
            화면 값
        """
        numbers = self.latest
        eaten = numbers.eaten_count
        return ResultDisplay(
            numbers=numbers,
            eat_out_cost_won=eaten * lunch_price_won if eaten > 0 else None,
            cheer_message_type=self._cheer_type(numbers),
        )

    def _cheer_type(self, numbers: ResultNumbers) -> CheerMessageType:
        if self.no_container_record:
            return CheerMessageType.NO_CONTAINER_RECORD
        if numbers.eaten_count == numbers.made_count:
            return CheerMessageType.ALL_EATEN
        if numbers.eaten_count > 0:
            return CheerMessageType.EATEN_FIRST
        return CheerMessageType.NEXT_TRY
