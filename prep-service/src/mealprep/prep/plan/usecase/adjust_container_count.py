"""P10 만든 통 수 고치기 (UFR-PREP-160). 같은 수면 바뀜·이력 없음, 응답은 늘 200."""

from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.usecase.containers_result import ContainersResult
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanRulesSource
from mealprep.prep.plan.usecase.rule_checks import RangeChecker, container_count_message
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "adjustContainerCount"
OK = 200


@dataclass(frozen=True)
class AdjustContainerCountCommand:
    """통 수 고치기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        container_count: 새 통 수
    """

    sub: str
    idempotency_key: str
    plan_id: int
    container_count: int


class AdjustContainerCountUseCase:
    """만든 통 수를 고침.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        rules: 판 규칙 숫자 (통 수 범위)
        clock: 시계 (고친 시각)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        rules: PlanRulesSource,
        clock: Clock,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._rules = rules
        self._clock = clock

    def execute(self, command: AdjustContainerCountCommand) -> IdempotentResult[ContainersResult]:
        """통 수를 고침.

        Args:
            command: 요청

        Returns:
            200 결과 (이미 받은 키면 이미 반영됨)

        Raises:
            OutOfRangeError: 통 수 범위 밖
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanEndedError: 판 끝남
            ContainersNotRecordedError: 통 기록 전
            BelowCheckedCountError: 체크된 통 수보다 적게 줄이려 함
        """
        limit = self._rules.current().container_count
        RangeChecker().check(
            "containerCount", command.container_count, limit, container_count_message(limit)
        ).raise_if_any()
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self._adjust(command),
            to_summary=ContainersResult.to_summary,
            from_summary=ContainersResult.from_summary,
        )

    def _adjust(self, command: AdjustContainerCountCommand) -> ContainersResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        change = plan.adjust_container_count(command.container_count, self._clock.now())
        if change is not None:
            self._plans.save_containers(plan)
            self._plans.add_count_change(change)
        return ContainersResult.of(plan)
