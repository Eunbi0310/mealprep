"""P12 지난 통 몰아 체크 (판 끝 전만, UFR-PREP-240·220·230).

- 요청 하나 = 멱등 키 하나, 통째로 반영하거나 통째로 되돌림 (한 트랜잭션 안에서 통마다 P11 `apply_change`를 다시 씀)
- 없는 통이 하나라도 있으면 404 → 판이 끝났으면 409 `PLAN_ENDED`
  → 챌린지 판 사진 없는 "먹음"이 있으면 409 `PHOTO_REQUIRED`
- 방법은 늘 "그때". 모든 통 체크됨이 걸리는 통(다른 기기에서 먼저 정해짐)은 나중 것이 덮어쓰도록 "고침"으로 받음
- 도시락 싼 날 수는 P11처럼 첫 버전에서는 None
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.errors import AllContainersCheckedError, ContainerNotFoundError, PlanEndedError
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus, PlanStatus, Progress
from mealprep.prep.plan.usecase.change_container_status import (
    ChangeContainerStatusCommand,
    ChangeContainerStatusUseCase,
    StatusChangeResult,
)
from mealprep.prep.plan.usecase.interfaces import PlanRepository
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "bulkChangeContainerStatus"
OK = 200


@dataclass(frozen=True)
class BulkChange:
    """몰아 체크 통 하나.

    Attributes:
        container_id: 통 번호
        new_status: 새 상태
        pressed_at: 누른 시각
    """

    container_id: int
    new_status: ContainerStatus
    pressed_at: datetime


@dataclass(frozen=True)
class BulkChangeCommand:
    """몰아 체크 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        changes: 통마다 바꿀 값
    """

    sub: str
    idempotency_key: str
    plan_id: int
    changes: Sequence[BulkChange]


@dataclass(frozen=True)
class BulkChangeResult:
    """몰아 체크 결과.

    Attributes:
        results: (통 번호, 바뀜 여부) 통 번호 오름차순. 바뀌지 않았으면 이미 같은 상태
        progress: 진행 현황
        lunchbox_days: 도시락 싼 날 수 (첫 버전 None)
    """

    results: tuple[tuple[int, bool], ...]
    progress: Progress
    lunchbox_days: int | None = None

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "results": [{"container_id": cid, "changed": changed} for cid, changed in self.results],
            "progress": {
                "made_count": self.progress.made_count,
                "eaten_count": self.progress.eaten_count,
                "remaining_count": self.progress.remaining_count,
            },
            "lunchbox_days": self.lunchbox_days,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> BulkChangeResult:
        """멱등 키 응답 요약에서 되살림."""
        progress = summary["progress"]
        return cls(
            results=tuple((item["container_id"], item["changed"]) for item in summary["results"]),
            progress=Progress(
                made_count=progress["made_count"],
                eaten_count=progress["eaten_count"],
                remaining_count=progress["remaining_count"],
            ),
            lunchbox_days=summary["lunchbox_days"],
        )


class BulkChangeContainerStatusUseCase:
    """지난 통 여러 개를 한 번에 체크함.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        judge: 판 끝 판정 (시간 조건)
        status: 통 상태 바꾸기 (같은 트랜잭션을 쓰는 P11 UseCase)
        clock: 시계
        challenge: 챌린지 칸 질의 (사진 규칙, 기본은 챌린지 없음)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        judge: JudgePlanEndUseCase,
        status: ChangeContainerStatusUseCase,
        clock: Clock,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._judge = judge
        self._status = status
        self._clock = clock
        self._challenge = challenge or NoChallenge()

    def execute(self, command: BulkChangeCommand) -> IdempotentResult[BulkChangeResult]:
        """통을 몰아서 체크함.

        Args:
            command: 요청

        Returns:
            200 결과 (이미 받은 키면 처음 결과, 이미 반영됨)

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            ContainerNotFoundError: 이 판에 없는 통이 하나라도 있음
            PlanEndedError: 판이 이미 끝남 (빈칸 메우기로 안내)
            PhotoRequiredError: 챌린지 판에서 사진 없는 통을 먹음으로 바꾸려 함
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self._apply(command),
            to_summary=BulkChangeResult.to_summary,
            from_summary=BulkChangeResult.from_summary,
        )

    def _apply(self, command: BulkChangeCommand) -> BulkChangeResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        missing = [c.container_id for c in command.changes if plan.find_container(c.container_id) is None]
        if missing:
            raise ContainerNotFoundError(missing)
        self._judge.execute_by_time(plan, self._clock.now())
        if plan.status is PlanStatus.ENDED:
            raise PlanEndedError()
        self._challenge.photo_rule(plan.id).ensure_photos(
            c.container_id
            for c in command.changes
            if c.new_status is ContainerStatus.EATEN and _current(plan, c.container_id) is not ContainerStatus.EATEN
        )
        results: list[tuple[int, bool]] = []
        progress = plan.progress()
        for change in sorted(command.changes, key=lambda c: c.container_id):
            applied = self._change_one(command, change)
            results.append((change.container_id, applied.changed))
            progress = applied.progress
        return BulkChangeResult(results=tuple(results), progress=progress)

    def _change_one(self, command: BulkChangeCommand, change: BulkChange) -> StatusChangeResult:
        try:
            return self._call(command, change, ChangeMethod.AT_THE_TIME)
        except AllContainersCheckedError:
            return self._call(command, change, ChangeMethod.CORRECTION)

    def _call(self, command: BulkChangeCommand, change: BulkChange, method: ChangeMethod) -> StatusChangeResult:
        return self._status.apply_change(
            ChangeContainerStatusCommand(
                sub=command.sub,
                idempotency_key=command.idempotency_key,
                plan_id=command.plan_id,
                container_id=change.container_id,
                new_status=change.new_status,
                method=method,
                pressed_at=change.pressed_at,
            )
        )


def _current(plan: Plan, container_id: int) -> ContainerStatus | None:
    container = plan.find_container(container_id)
    return container.status if container is not None else None
