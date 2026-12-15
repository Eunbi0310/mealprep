"""판 끝 판정 (P01·P17·P18·P19·P20 앱 쪽과 prep-worker 아침 작업이 같은 UseCase, P4·NFR-C12).

- 트랜잭션은 부른 쪽 것을 씀 (자기 트랜잭션 없음). 판은 부른 쪽이 이미 잠가 읽음
- 판 결과는 판 번호 고유 키 `ON CONFLICT DO NOTHING` → 두 번 불러도·API와 작업이 겹쳐도 1줄
- 판 끝은 알림을 보내지 않음. v1.1 챌린지 완주 판정: 이번에 판을 마칠 때 빈칸 0 + 통 기록 있음이면 완주로 묶인 참가에
  남김 (D-65). 그 뒤 빈칸 메우기·결과 고치기는 반 화면이 지금 통 상태로 다시 셈
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from mealprep.prep.challenge.domain.challenge import judge_completion
from mealprep.prep.challenge.usecase.plan_query import ChallengeCompletionRecorder, NoChallenge
from mealprep.prep.plan.domain.errors import PlanInProgressError
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.plan_end_policy import PlanEndPolicy
from mealprep.prep.plan.domain.plan_result import PlanResult
from mealprep.prep.plan.domain.values import PlanStatus
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanResultRepository


class PlanEndOutcome(StrEnum):
    """판 끝 판정 결과 (아침 작업 건수 이름과 같음)."""

    ENDED = "ended"
    ALREADY_EXISTS = "alreadyExists"
    IN_PROGRESS = "inProgress"


@dataclass(frozen=True)
class PlanEndJudgement:
    """판 끝 판정.

    Attributes:
        outcome: 이번에 마침 / 이미 끝남 / 아직 진행 중
        result: 판 결과 (진행 중이면 None)
    """

    outcome: PlanEndOutcome
    result: PlanResult | None


class JudgePlanEndUseCase:
    """판이 끝날 때가 됐으면 마치고 판 결과(확정·최신 값)를 넣음.

    Args:
        plans: 판 저장소 (판 상태·끝 시각 저장)
        results: 판 결과 저장소
        policy: 판 끝 규칙
        completion: 챌린지 완주 남기기 (기본은 챌린지 없음)
    """

    def __init__(
        self,
        plans: PlanRepository,
        results: PlanResultRepository,
        policy: PlanEndPolicy,
        *,
        completion: ChallengeCompletionRecorder | None = None,
    ) -> None:
        self._completion = completion or NoChallenge()
        self._plans = plans
        self._results = results
        self._policy = policy

    def execute(self, plan: Plan, now: datetime) -> PlanEndJudgement:
        """판 끝 판정.

        Args:
            plan: 잠가 읽은 판
            now: 지금 시각 (UTC)

        Returns:
            판정 결과
        """
        if plan.status is PlanStatus.ENDED:
            return PlanEndJudgement(PlanEndOutcome.ALREADY_EXISTS, self._ensure_result(plan))
        ended_at = self._policy.find_end_time(plan, now)
        if ended_at is None:
            return PlanEndJudgement(PlanEndOutcome.IN_PROGRESS, None)
        plan.end(ended_at)
        self._plans.save_containers(plan)
        result = PlanResult.from_plan(plan, self._policy.ended_date(plan, ended_at))
        if self._results.insert_if_absent(result):
            progress = plan.progress()
            self._completion.record_completion(plan.id, judge_completion(progress.made_count, progress.remaining_count))
            return PlanEndJudgement(PlanEndOutcome.ENDED, result)
        return PlanEndJudgement(PlanEndOutcome.ALREADY_EXISTS, self._results.find(plan.id) or result)

    def execute_by_time(self, plan: Plan, now: datetime) -> PlanEndJudgement:
        """시간 조건(마지막 먹을 날 다음 날 0시)을 넘었을 때만 판 끝 판정 (P11 통 상태 바꾸기 앞).

        모든 통 체크됨 조건으로는 마치지 않음 → 마지막 통 체크 직후 되돌리기가 409가 되지 않음.

        Args:
            plan: 잠가 읽은 판
            now: 지금 시각 (UTC)

        Returns:
            판정 결과
        """
        if plan.status is not PlanStatus.ENDED and not self._policy.is_past_last_day(plan, now):
            return PlanEndJudgement(PlanEndOutcome.IN_PROGRESS, None)
        return self.execute(plan, now)

    def require_ended(self, plan: Plan, now: datetime) -> PlanResult:
        """판 끝 판정을 거친 뒤 끝난 판의 결과를 돌려줌 (판 끝 경로 P17 ~ P20 공통).

        Args:
            plan: 잠가 읽은 판
            now: 지금 시각

        Returns:
            판 결과

        Raises:
            PlanInProgressError: 끝 조건을 아직 넘지 않음
        """
        judgement = self.execute(plan, now)
        if judgement.result is None:
            raise PlanInProgressError()
        return judgement.result

    def _ensure_result(self, plan: Plan) -> PlanResult:
        # 끝난 판에 결과 줄이 없으면(옛 자료 등) 지금 통 상태로 같은 고유 키에 넣어 맞춤
        existing = self._results.find(plan.id)
        if existing is not None:
            return existing
        ended_at = plan.ended_at or plan.started_at
        result = PlanResult.from_plan(plan, self._policy.ended_date(plan, ended_at))
        self._results.insert_if_absent(result)
        return self._results.find(plan.id) or result
