"""P18 판 끝 빈칸 메우기 (UFR-PREP-300, 방법 "판 끝에 메움").

- 판 끝 뒤·다음 판 시작 전만. "안 정함" 통만 바꾸고 이미 정해진 통은 건너뜀 (응답 200, 통마다 결과)
- 확정 값 = 판 마쳐짐 때 값 + 판 끝 빈칸 메우기 (API 명세). 확정 쪽에서 빈칸이던 통만 확정 값에 옮기고
  최신 값은 다시 셈. 확정 마감 뒤 늦은 체크·되돌리기·"상함이 보임"은 확정 값에 새어 들지 않음 (B-1, D-35·D-39)
- v1.1: 챌린지 판에서 사진 없는 통을 "먹음"으로 메우면 409 `PHOTO_REQUIRED` ("모두 먹음" 포함, D-67). 완주는 반 화면이
  지금 통 상태로 다시 셈
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.container import StatusHistory
from mealprep.prep.plan.domain.errors import NextPlanStartedError
from mealprep.prep.plan.domain.plan import FillResult, Plan
from mealprep.prep.plan.domain.plan_end_policy import PlanEndPolicy
from mealprep.prep.plan.domain.plan_result import ConfirmedMove
from mealprep.prep.plan.domain.values import ContainerStatus
from mealprep.prep.plan.usecase.interfaces import (
    PlanLifecycleRepository,
    PlanRepository,
    PlanResultRepository,
    StatusHistoryRepository,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "fillBlanks"
OK = 200


@dataclass(frozen=True)
class FillBlanksCommand:
    """빈칸 메우기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        fills: 통 번호 → 새 상태. None이면 "모두 먹음"
    """

    sub: str
    idempotency_key: str
    plan_id: int
    fills: Mapping[int, ContainerStatus] | None


@dataclass(frozen=True)
class BlankFillResult:
    """빈칸 메우기 결과.

    Attributes:
        results: (통 번호, 결과) 통 번호 오름차순
        remaining_blank_count: 남은 빈칸 수
    """

    results: tuple[tuple[int, FillResult], ...]
    remaining_blank_count: int

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "results": [{"container_id": cid, "result": result.value} for cid, result in self.results],
            "remaining_blank_count": self.remaining_blank_count,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> BlankFillResult:
        """멱등 키 응답 요약에서 되살림."""
        return cls(
            results=tuple((item["container_id"], FillResult(item["result"])) for item in summary["results"]),
            remaining_blank_count=summary["remaining_blank_count"],
        )


class FillBlanksUseCase:
    """끝난 판의 빈칸을 메움.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        lifecycle: 판 찾기 저장소 (다음 판 시작 여부)
        histories: 상태 이력 저장소
        results: 판 결과 저장소
        judge: 판 끝 판정
        end_policy: 판 끝 규칙 (확정 마감)
        clock: 시계 (메운 시각)
        challenge: 챌린지 칸 질의 (사진 규칙, 기본은 챌린지 없음)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        lifecycle: PlanLifecycleRepository,
        histories: StatusHistoryRepository,
        results: PlanResultRepository,
        judge: JudgePlanEndUseCase,
        end_policy: PlanEndPolicy,
        clock: Clock,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._challenge = challenge or NoChallenge()
        self._executor = executor
        self._members = members
        self._plans = plans
        self._lifecycle = lifecycle
        self._histories = histories
        self._results = results
        self._judge = judge
        self._end_policy = end_policy
        self._clock = clock

    def execute(self, command: FillBlanksCommand) -> IdempotentResult[BlankFillResult]:
        """빈칸을 메움.

        Args:
            command: 요청

        Returns:
            200 결과 (이미 받은 키면 이미 반영됨)

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 판이 아직 진행 중
            NextPlanStartedError: 이 판 뒤에 다음 판을 시작함
            ContainerNotFoundError: 이 판에 없는 통 번호
            PhotoRequiredError: 챌린지 판에서 사진 없는 통을 먹음으로 메우려 함
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self._fill(command),
            to_summary=BlankFillResult.to_summary,
            from_summary=BlankFillResult.from_summary,
        )

    def _fill(self, command: FillBlanksCommand) -> BlankFillResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        now = self._clock.now()
        result = self._judge.require_ended(plan, now)
        if self._lifecycle.has_later_plan(plan.id, member.id):
            raise NextPlanStartedError()
        self._ensure_photos(plan, command)
        outcome = plan.fill_blanks(command.fills, now)
        if outcome.histories:
            moves = self._confirmed_moves(plan, outcome.histories)
            self._plans.save_containers(plan)
            self._histories.add_all(outcome.histories)
            result.apply_fill(plan, moves)
            self._results.save(result)
        return BlankFillResult(results=outcome.results, remaining_blank_count=outcome.remaining_blank_count)

    def _ensure_photos(self, plan: Plan, command: FillBlanksCommand) -> None:
        rule = self._challenge.photo_rule(plan.id)
        if not rule.required:
            return
        eaten_targets = [
            container.container_id
            for container in plan.containers_with(ContainerStatus.UNDECIDED)
            if command.fills is None or command.fills.get(container.container_id) is ContainerStatus.EATEN
        ]
        rule.ensure_photos(eaten_targets)

    def _confirmed_moves(self, plan: Plan, histories: tuple[StatusHistory, ...]) -> list[ConfirmedMove]:
        # 새 이력을 넣기 전에 지난 이력으로 확정 쪽 상태를 다시 밟음
        if plan.ended_at is None:
            raise ValueError("끝난 판만 빈칸을 메움")
        deadline = self._end_policy.confirm_deadline(plan.ended_at)
        past = self._histories.find_by_containers(plan.id, [history.container_id for history in histories])
        return [ConfirmedMove.of(history, past.get(history.container_id, ()), deadline) for history in histories]
