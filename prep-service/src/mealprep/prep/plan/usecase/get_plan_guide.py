"""P03 판 짜기 안내 조회 (UFR-PREP-070·075·340).

규칙 값은 공급처 캐시(5분)에서 읽고, 읽기 실패 때는 마지막 값으로 계속함 (`PlanRulesSource`).
메뉴 짝 안내(v1.1)·나눔 일수(v1.2)는 첫 버전에서 늘 null.
회원 줄이 없는 sub(로그인 바로 뒤 P06 가입 전)도 마친 판이 없는 사람이라 규칙 1로 200. 회원은 만들지 않음 (D-42)
"""

from dataclasses import dataclass

from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.portion_guide_policy import GuideBasis, PortionGuidePolicy
from mealprep.prep.plan.domain.values import RangeLimit
from mealprep.prep.plan.usecase.interfaces import PlanReadRepository, PlanRulesSource
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class PlanGuideResult:
    """판 짜기 안내 값.

    Attributes:
        guide_rule_no: 안내 규칙 번호 (1·2·3·5)
        base_container_count: 기준 통 수 (규칙 1이면 None)
        meal_days: 먹을 날 수 범위
        container_count: 통 수 범위
        rule_version: 규칙 버전
        in_progress_plan_id: 통 기록 전·진행 중 판 번호 (없으면 None)
    """

    guide_rule_no: int
    base_container_count: int | None
    meal_days: RangeLimit
    container_count: RangeLimit
    rule_version: str
    in_progress_plan_id: int | None


class GetPlanGuideUseCase:
    """판 짜기 안내를 만듦 (읽기만).

    Args:
        uow: 트랜잭션
        members: 회원 저장소
        reads: 읽기 저장소
        rules: 판 규칙 숫자
        policy: 안내 규칙 고르기
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        reads: PlanReadRepository,
        rules: PlanRulesSource,
        policy: PortionGuidePolicy,
    ) -> None:
        self._uow = uow
        self._members = members
        self._reads = reads
        self._rules = rules
        self._policy = policy

    def execute(self, sub: str) -> PlanGuideResult:
        """안내 값을 돌려줌.

        Args:
            sub: 사용자 번호

        Returns:
            판 짜기 안내 값

        회원 줄이 없으면 끝난 판·진행 중 판이 없는 사람으로 봄 (규칙 1, 진행 중 판 None, D-42).
        """
        rules = self._rules.current()
        with self._uow:
            member = self._members.find_by_sub(sub)
            if member is None:
                basis = GuideBasis(has_ended_plan=False)
                in_progress_plan_id = None
            else:
                basis = self._reads.find_guide_basis(member.id)
                in_progress_plan_id = self._reads.find_active_plan_id(member.id)
        decision = self._policy.decide(basis, rules.container_count)
        return PlanGuideResult(
            guide_rule_no=int(decision.rule_no),
            base_container_count=decision.base_container_count,
            meal_days=rules.meal_days,
            container_count=rules.container_count,
            rule_version=rules.rule_version,
            in_progress_plan_id=in_progress_plan_id,
        )
