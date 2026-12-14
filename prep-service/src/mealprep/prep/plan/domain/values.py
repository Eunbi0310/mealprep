"""밀프렙 기록 칸 값·열거형 (여러 도메인 파일이 함께 씀, package-structure 7-3)."""

from dataclasses import dataclass
from enum import StrEnum


class PlanStatus(StrEnum):
    """판 상태. 통 기록 전 → 진행 중 → 끝남."""

    BEFORE_RECORD = "BEFORE_RECORD"
    IN_PROGRESS = "IN_PROGRESS"
    ENDED = "ENDED"


class ContainerStatus(StrEnum):
    """통 상태. 통 하나는 늘 상태 하나 (NFR-C1)."""

    UNDECIDED = "UNDECIDED"
    EATEN = "EATEN"
    NOT_EATEN = "NOT_EATEN"
    DISCARDED_SPOILED = "DISCARDED_SPOILED"


class MenuKind(StrEnum):
    """통에 붙인 메뉴 종류."""

    RECIPE = "RECIPE"
    MY_MENU = "MY_MENU"


class Continuation(StrEnum):
    """이어 하기 판정 (지난 판과의 관계, NFR-C8)."""

    FIRST = "FIRST"
    CONTINUED = "CONTINUED"
    RETURNED_AFTER_REST = "RETURNED_AFTER_REST"


@dataclass(frozen=True)
class Progress:
    """진행 현황 (만든 통 = 소비 완료율의 분모, NFR-C3).

    Attributes:
        made_count: 만든 통 수 (= 통 목록 개수)
        eaten_count: 먹음 통 수 (분자)
        remaining_count: 안 정함 통 수
    """

    made_count: int
    eaten_count: int
    remaining_count: int


@dataclass(frozen=True)
class RangeLimit:
    """설정 값에서 받은 정수 범위 (도메인이 설정 모듈을 import 하지 않게 따로 둠).

    Attributes:
        min: 가장 작은 값
        max: 가장 큰 값
    """

    min: int
    max: int

    def contains(self, value: int) -> bool:
        """값이 범위 안인지."""
        return self.min <= value <= self.max

    def clamp(self, value: int) -> int:
        """값을 범위 안으로 맞춤."""
        return max(self.min, min(self.max, value))

    @property
    def reason(self) -> str:
        """오류 까닭 문구 (입력 값 없이 기준만)."""
        return f"{self.min} ~ {self.max} 사이여야 함"


class ChangeMethod(StrEnum):
    """통 상태를 바꾼 방법 (상태 이력 `method`, 지표 2 "그때 체크만으로 다 참" 나눠 세기)."""

    AT_THE_TIME = "AT_THE_TIME"
    CORRECTION = "CORRECTION"
    PLAN_END_FILL = "PLAN_END_FILL"
    REVIEW = "REVIEW"
    RESULT_CORRECTION = "RESULT_CORRECTION"


class StatusDecision(StrEnum):
    """통 상태 바꾸기 판단 (ContainerStatusPolicy 결과).

    - APPLY: 바꿈
    - APPLY_LATE_CONFIRMED: 판 끝 뒤 늦게 온 체크, 확정 마감 전 도착 → 확정·최신 값 모두 다시 셈
    - APPLY_LATE: 판 끝 뒤 늦게 온 체크, 확정 마감 뒤 도착 → 최신 값만 다시 셈
    - IGNORE_SAME: 같은 상태 (두 번 누름)
    - IGNORE_OLDER: 더 나중에 누른 기록이 있음 (두 기기·늦은 재전송)
    - REJECT_PLAN_ENDED: 판 끝 뒤 고치기 → 409
    - REJECT_ALL_CHECKED: 모든 통 체크됨에 새 체크 → 409
    """

    APPLY = "APPLY"
    APPLY_LATE_CONFIRMED = "APPLY_LATE_CONFIRMED"
    APPLY_LATE = "APPLY_LATE"
    IGNORE_SAME = "IGNORE_SAME"
    IGNORE_OLDER = "IGNORE_OLDER"
    REJECT_PLAN_ENDED = "REJECT_PLAN_ENDED"
    REJECT_ALL_CHECKED = "REJECT_ALL_CHECKED"

    @property
    def changes(self) -> bool:
        """통 상태가 바뀌는 판단인지."""
        return self in (StatusDecision.APPLY, StatusDecision.APPLY_LATE_CONFIRMED, StatusDecision.APPLY_LATE)


DECIDED_STATUSES = frozenset({ContainerStatus.EATEN, ContainerStatus.NOT_EATEN, ContainerStatus.DISCARDED_SPOILED})
