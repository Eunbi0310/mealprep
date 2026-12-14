"""P17 판 돌아보기 열기 (UFR-PREP-290·300·310).

- 판이 아직 "진행 중"으로 남아 있으면 P01과 같은 판 끝 판정을 먼저 함 (마지막 통 체크 직후 바로 눌러도 같은 규칙)
- 끝 조건을 넘지 않았으면 409 `PLAN_IN_PROGRESS`. 이미 남긴 까닭·양 답이 있으면 함께 줌
"""

from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.reflection import Reflection, ReviewSheet
from mealprep.prep.plan.usecase.interfaces import PlanRepository, ReflectionRepository
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class PlanReviewResult:
    """판 돌아보기 화면 값.

    Attributes:
        sheet: 빈칸 통·까닭 물을 통·미리 정한 까닭·양 물을지
        existing: 이미 남긴 답 (없으면 None)
    """

    sheet: ReviewSheet
    existing: Reflection | None


class GetPlanReviewUseCase:
    """판 돌아보기 내용을 읽음.

    Args:
        uow: 트랜잭션 (판 끝 판정 쓰기가 있으면 확정)
        members: 회원 저장소
        plans: 판 저장소
        reflections: 돌아보기 답 저장소
        judge: 판 끝 판정
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        plans: PlanRepository,
        reflections: ReflectionRepository,
        judge: JudgePlanEndUseCase,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._plans = plans
        self._reflections = reflections
        self._judge = judge
        self._clock = clock

    def execute(self, sub: str, plan_id: int) -> PlanReviewResult:
        """판 돌아보기 내용.

        Args:
            sub: 사용자 번호
            plan_id: 판 번호

        Returns:
            돌아보기 화면 값

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 끝 조건을 아직 넘지 않음
        """
        with self._uow:
            member = self._members.require_by_sub(sub)
            plan = self._plans.lock(plan_id, member.id)
            result = self._judge.require_ended(plan, self._clock.now())
            review = PlanReviewResult(
                sheet=ReviewSheet.of(plan, result.no_container_record),
                existing=self._reflections.find(plan.id),
            )
            self._uow.commit()
            return review
