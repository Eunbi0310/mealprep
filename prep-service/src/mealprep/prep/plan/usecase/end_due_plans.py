"""아침 작업 1단계 "판 끝 판정" (prep-worker 전용, UFR-PREP-290·NFR-PREP-065).

- 기준 시각 = 오늘 0시 KST. 밀린 날이 있어도 "기준 시각 이전" 한 번의 조회로 모두 잡힘. 마친 날은 판마다 규칙으로 셈
- 판 하나 = 트랜잭션 하나. 한 판의 실패가 다른 판을 막지 않음 (실패 1건 세고 다음 판, 다음 실행 때 같은 고유 키로 다시)
- 판 끝 규칙은 앱 열 때(P01)와 같은 JudgePlanEndUseCase. 판 끝은 알림을 보내지 않음
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime

from mealprep.prep.plan.usecase.interfaces import PlanLifecycleRepository, PlanRepository
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase, PlanEndOutcome
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)

FAILED = "failed"


@dataclass(frozen=True)
class PlanEndScope:
    """판 하나를 판정할 트랜잭션 묶음 (같은 UnitOfWork를 쓰는 저장소·판정).

    Attributes:
        uow: 트랜잭션
        plans: 판 저장소
        lifecycle: 판 찾기 저장소
        judge: 판 끝 판정
    """

    uow: UnitOfWork
    plans: PlanRepository
    lifecycle: PlanLifecycleRepository
    judge: JudgePlanEndUseCase


class EndDuePlansUseCase:
    """끝날 때가 된 판을 모두 마침.

    Args:
        scope_factory: 새 트랜잭션 묶음을 만드는 함수 (판마다 하나)
    """

    def __init__(self, scope_factory: Callable[[], PlanEndScope]) -> None:
        self._scope_factory = scope_factory

    def execute(self, today: date, now: datetime) -> dict[str, int]:
        """대상 판마다 판 끝 판정.

        Args:
            today: 오늘 (한국 날짜, 기준 시각 = 오늘 0시)
            now: 지금 시각 (UTC)

        Returns:
            건수 {ended, alreadyExists, inProgress, failed}
        """
        counts = {outcome.value: 0 for outcome in PlanEndOutcome}
        counts[FAILED] = 0
        finder = self._scope_factory()
        with finder.uow:
            plan_ids = finder.lifecycle.find_due_plan_ids(today)
        for plan_id in plan_ids:
            try:
                outcome = self._judge_one(plan_id, now)
            except Exception:
                # 이 판만 되돌리고 다음 판으로 (원인은 로그, 다음 실행 때 다시)
                logger.exception("판 끝 판정 실패", extra={"fields": {"event": "plan_end_failed", "planId": plan_id}})
                counts[FAILED] += 1
                continue
            counts[outcome.value] += 1
        return counts

    def _judge_one(self, plan_id: int, now: datetime) -> PlanEndOutcome:
        scope = self._scope_factory()
        with scope.uow:
            plan = scope.lifecycle.lock_by_id(plan_id)
            judgement = scope.judge.execute(plan, now)
            scope.uow.commit()
            return judgement.outcome
