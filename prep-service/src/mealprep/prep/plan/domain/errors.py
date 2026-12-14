"""밀프렙 기록 칸 오류 (API `ErrorResponse.code` 이름 그대로).

오류마다 HTTP 상태가 정해진 공통 갈래(`BadRequestError`·`NotFoundError`·`ConflictError`)를 이어받음.
`context`는 화면이 다음 동작에 쓰는 값 (camelCase 이름, API 명세 `ErrorResponse.context`).
"""

from collections.abc import Mapping, Sequence
from typing import Any

from mealprep.common.errors import BadRequestError, ConflictError, FieldError, NotFoundError
from mealprep.prep.plan.domain.container import Container
from mealprep.prep.plan.domain.values import Progress

OUT_OF_RANGE = "OUT_OF_RANGE"
PLAN_NOT_FOUND = "PLAN_NOT_FOUND"
PLAN_IN_PROGRESS_EXISTS = "PLAN_IN_PROGRESS_EXISTS"
CONTAINERS_ALREADY_RECORDED = "CONTAINERS_ALREADY_RECORDED"
CONTAINERS_NOT_RECORDED = "CONTAINERS_NOT_RECORDED"
BELOW_CHECKED_COUNT = "BELOW_CHECKED_COUNT"
PLAN_ENDED = "PLAN_ENDED"
CONTAINER_NOT_FOUND = "CONTAINER_NOT_FOUND"
ALL_CONTAINERS_CHECKED = "ALL_CONTAINERS_CHECKED"
PLAN_IN_PROGRESS = "PLAN_IN_PROGRESS"
NEXT_PLAN_STARTED = "NEXT_PLAN_STARTED"
ALREADY_ANSWERED = "ALREADY_ANSWERED"
NOT_ASKABLE_CONTAINER = "NOT_ASKABLE_CONTAINER"


class OutOfRangeError(BadRequestError):
    """400: 설정 값 범위 밖 (화면 검사를 거치지 않은 요청, SC8).

    Args:
        details: 칸별 까닭 (입력 값은 넣지 않고 기준만)
        message: 화면 문구
        context: 화면이 다음 동작에 쓰는 값 (예: P22 `minDays`, D-45). 없으면 None
    """

    def __init__(
        self,
        details: Sequence[FieldError],
        message: str = "정할 수 있는 범위를 넘었어요",
        context: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(OUT_OF_RANGE, message, details=details, context=context)


class PlanNotFoundError(NotFoundError):
    """404: 판 없음. 남의 판도 없는 판과 같게 다룸 (NFR-PREP-030)."""

    def __init__(self) -> None:
        super().__init__(PLAN_NOT_FOUND, "판을 찾을 수 없어요")


class PlanInProgressExistsError(ConflictError):
    """409: 통 기록 전·진행 중 판이 이미 있음 (한 사람에게 1개).

    Args:
        plan_id: 진행 중 판 번호
    """

    def __init__(self, plan_id: int) -> None:
        super().__init__(PLAN_IN_PROGRESS_EXISTS, "진행 중인 판이 있어요", context={"inProgressPlanId": plan_id})
        self.plan_id = plan_id


class ContainersAlreadyRecordedError(ConflictError):
    """409: 다른 기기에서 먼저 통을 기록함. controller가 지금 통 목록·진행 현황을 context에 실음.

    Args:
        containers: 지금 통 목록 (통 번호 오름차순)
        progress: 지금 진행 현황
    """

    def __init__(self, containers: Sequence[Container], progress: Progress) -> None:
        super().__init__(
            CONTAINERS_ALREADY_RECORDED,
            "이미 만든 통이 기록돼 있어요. 통 수를 고치려면 고치기를 눌러 주세요",
        )
        self.containers = tuple(containers)
        self.progress = progress


class ContainersNotRecordedError(ConflictError):
    """409: 아직 통 기록 전이라 통 수를 고칠 수 없음."""

    def __init__(self) -> None:
        super().__init__(CONTAINERS_NOT_RECORDED, "아직 만든 통이 기록되지 않았어요")


class BelowCheckedCountError(ConflictError):
    """409: 체크된 통 수보다 적게 줄이려 함.

    Args:
        checked_count: 체크된(안 정함이 아닌) 통 수
    """

    def __init__(self, checked_count: int) -> None:
        super().__init__(
            BELOW_CHECKED_COUNT,
            f"이미 체크한 {checked_count}통보다 적게는 못 줄여요",
            context={"checkedCount": checked_count},
        )
        self.checked_count = checked_count


class PlanEndedError(ConflictError):
    """409: 이미 끝난 판 (판 결과 고치기로 안내)."""

    def __init__(self) -> None:
        super().__init__(PLAN_ENDED, "이미 끝난 판이에요. 판 결과에서 고칠 수 있어요")


def progress_context(progress: Progress) -> dict[str, int]:
    """진행 현황을 오류 context 모양(camelCase)으로 바꿈."""
    return {
        "madeCount": progress.made_count,
        "eatenCount": progress.eaten_count,
        "remainingCount": progress.remaining_count,
    }


class ContainerNotFoundError(NotFoundError):
    """404: 이 판에 없는 통 번호 (통 기록 전 판 포함).

    Args:
        container_ids: 없는 통 번호 (오름차순)
    """

    def __init__(self, container_ids: Sequence[int]) -> None:
        ids = sorted(set(container_ids))
        super().__init__(CONTAINER_NOT_FOUND, "통을 찾을 수 없어요", context={"containerIds": ids})
        self.container_ids = tuple(ids)


class AllContainersCheckedError(ConflictError):
    """409: 만든 통을 모두 체크했는데 "그때 체크"로 다른 상태가 옴 (통을 넘는 체크).

    Args:
        progress: 지금 진행 현황
    """

    def __init__(self, progress: Progress) -> None:
        super().__init__(
            ALL_CONTAINERS_CHECKED,
            "만든 통을 모두 체크했어요. 바꾸려면 고치기를 눌러 주세요",
            context={"progress": progress_context(progress)},
        )
        self.progress = progress


class PlanInProgressError(ConflictError):
    """409: 판이 아직 진행 중 (끝 조건을 넘지 않음)."""

    def __init__(self) -> None:
        super().__init__(PLAN_IN_PROGRESS, "아직 진행 중인 판이에요")


class NextPlanStartedError(ConflictError):
    """409: 이 판 뒤에 다음 판을 이미 시작함 (빈칸 메우기·판 결과 고치기 막음)."""

    def __init__(self) -> None:
        super().__init__(NEXT_PLAN_STARTED, "다음 판을 이미 시작해서 고칠 수 없어요")


class AlreadyAnsweredError(ConflictError):
    """409: 이 판의 까닭·양 답을 이미 받음 (한 판에 한 번만, NFR-P5)."""

    def __init__(self) -> None:
        super().__init__(ALREADY_ANSWERED, "이 판은 이미 돌아봤어요")


class NotAskableContainerError(BadRequestError):
    """400: 까닭을 물을 수 없는 통에 답이 옴, 또는 모두 먹지 않은 판에 양 답이 옴.

    Args:
        details: 칸별 까닭 (입력 값은 넣지 않음)
    """

    def __init__(self, details: Sequence[FieldError]) -> None:
        super().__init__(NOT_ASKABLE_CONTAINER, "까닭을 물을 수 없는 통이에요", details=details)
