"""P09 만든 통 기록 (UFR-PREP-150). 판 하나에 처음 한 번, 모든 통 "안 정함"으로 시작.

- 통 수 = 통 목록 개수 (NFR-C7). 통 번호는 1 ~ n, 판의 가장 큰 통 번호 = n
- v1.0 메뉴는 내 메뉴만 붙임 (레시피 메뉴는 D-04·D-29로 controller가 400)
"""

from dataclasses import dataclass

from mealprep.common.errors import FieldError
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.container import ContainerSpec
from mealprep.prep.plan.domain.errors import OutOfRangeError
from mealprep.prep.plan.usecase.containers_result import ContainersResult
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanRulesSource
from mealprep.prep.plan.usecase.rule_checks import RangeChecker, container_count_message
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "recordContainers"
CREATED = 201


@dataclass(frozen=True)
class RecordContainersCommand:
    """만든 통 기록 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        container_count: 만든 통 수
        containers: 통마다 번호·먹을 날 순서·내 메뉴
    """

    sub: str
    idempotency_key: str
    plan_id: int
    container_count: int
    containers: tuple[ContainerSpec, ...]


class RecordContainersUseCase:
    """만든 통을 기록함.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        rules: 판 규칙 숫자 (통 수 범위)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        rules: PlanRulesSource,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._rules = rules

    def execute(self, command: RecordContainersCommand) -> IdempotentResult[ContainersResult]:
        """통을 기록함.

        Args:
            command: 요청

        Returns:
            처음이면 201 결과, 이미 받은 키면 200·이미 반영됨

        Raises:
            OutOfRangeError: 통 수 범위 밖, 통 목록 개수가 통 수와 다름, 번호·먹을 날 순서·내 메뉴가 틀림
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanEndedError: 판 끝남
            ContainersAlreadyRecordedError: 이미 통이 기록됨
        """
        limit = self._rules.current().container_count
        RangeChecker().check(
            "containerCount", command.container_count, limit, container_count_message(limit)
        ).raise_if_any()
        if len(command.containers) != command.container_count:
            raise OutOfRangeError(
                [FieldError(field="containers", reason="통 목록 개수가 통 수와 같아야 해요")],
                "통 번호·먹을 날 순서·메뉴를 다시 확인해 주세요",
            )
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._record(command),
            to_summary=ContainersResult.to_summary,
            from_summary=ContainersResult.from_summary,
        )

    def _record(self, command: RecordContainersCommand) -> ContainersResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        menu_ids = {spec.my_menu_id for spec in command.containers if spec.my_menu_id is not None}
        my_menus = self._plans.find_my_menus(plan.id, menu_ids) if menu_ids else {}
        plan.record_containers(command.containers, my_menus)
        self._plans.save_containers(plan)
        return ContainersResult.of(plan)
