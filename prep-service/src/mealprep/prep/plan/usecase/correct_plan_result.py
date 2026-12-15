"""P21 판 결과 고치기 (UFR-PREP-350·340·380, 최신 값만, 다음 판 시작 전).

- 끝난 판만 (진행 중이면 409 `PLAN_IN_PROGRESS`), 다음 판을 시작했으면 409 `NEXT_PLAN_STARTED`
- 통 상태(방법 "판 결과 고침")·최신 값·완주를 한 트랜잭션으로 고침. 확정 값은 그대로 (NFR-C5)
- 나만의 기준은 통 수·메뉴 짝·답으로 정해져 통 상태에 따라 바뀌지 않으므로 지금 기준을 그대로 돌려줌
- 챌린지 판에서 사진 없는 통을 "먹음"으로 고치면 409 `PHOTO_REQUIRED` (P11·P18과 같은 규칙)
- 달력 먹은 날은 바꾸지 않음: 달력은 "판 결과 고침" 이력을 세지 않음 (D-46)
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.challenge import judge_completion
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.errors import ContainerNotFoundError, NextPlanStartedError
from mealprep.prep.plan.domain.plan_result import ResultNumbers
from mealprep.prep.plan.domain.values import ContainerStatus
from mealprep.prep.plan.usecase.interfaces import (
    PersonalStandardRepository,
    PlanLifecycleRepository,
    PlanRepository,
    PlanResultRepository,
    StatusHistoryRepository,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.plan.usecase.record_reflection import StandardView
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "correctPlanResult"
OK = 200


@dataclass(frozen=True)
class CorrectPlanResultCommand:
    """판 결과 고치기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        container_id: 고칠 통 번호
        new_status: 새 상태
    """

    sub: str
    idempotency_key: str
    plan_id: int
    container_id: int
    new_status: ContainerStatus


@dataclass(frozen=True)
class CorrectionResult:
    """판 결과 고치기 결과.

    Attributes:
        numbers: 고친 뒤 최신 값
        standard: 나만의 기준 (답하기 전이면 None)
        challenge_completed: 챌린지 판이면 완주 여부, 아니면 None
    """

    numbers: ResultNumbers
    standard: StandardView | None
    challenge_completed: bool | None

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "numbers": self.numbers.to_json(),
            "standard": self.standard.to_summary() if self.standard is not None else None,
            "challenge_completed": self.challenge_completed,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> CorrectionResult:
        """멱등 키 응답 요약에서 되살림."""
        standard = summary["standard"]
        return cls(
            numbers=ResultNumbers.from_json(summary["numbers"]),
            standard=StandardView.from_summary(standard) if standard is not None else None,
            challenge_completed=summary["challenge_completed"],
        )


class CorrectPlanResultUseCase:
    """끝난 판의 통 하나를 고치고 최신 값을 다시 셈.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        lifecycle: 판 찾기 저장소 (다음 판 시작 여부)
        histories: 상태 이력 저장소
        results: 판 결과 저장소
        standards: 나만의 기준 저장소
        judge: 판 끝 판정
        clock: 시계
        challenge: 챌린지 칸 질의 (사진 규칙·완주, 기본은 챌린지 없음)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        lifecycle: PlanLifecycleRepository,
        histories: StatusHistoryRepository,
        results: PlanResultRepository,
        standards: PersonalStandardRepository,
        judge: JudgePlanEndUseCase,
        clock: Clock,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._lifecycle = lifecycle
        self._histories = histories
        self._results = results
        self._standards = standards
        self._judge = judge
        self._clock = clock
        self._challenge = challenge or NoChallenge()

    def execute(self, command: CorrectPlanResultCommand) -> IdempotentResult[CorrectionResult]:
        """판 결과를 고침.

        Args:
            command: 요청

        Returns:
            200 결과 (이미 받은 키면 처음 결과, 이미 반영됨)

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 판이 아직 진행 중
            NextPlanStartedError: 이 판 뒤에 다음 판을 시작함
            ContainerNotFoundError: 이 판에 없는 통
            PhotoRequiredError: 챌린지 판에서 사진 없는 통을 먹음으로 고치려 함
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self._correct(command),
            to_summary=CorrectionResult.to_summary,
            from_summary=CorrectionResult.from_summary,
        )

    def _correct(self, command: CorrectPlanResultCommand) -> CorrectionResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        now = self._clock.now()
        result = self._judge.require_ended(plan, now)
        if self._lifecycle.has_later_plan(plan.id, member.id):
            raise NextPlanStartedError()
        current = plan.find_container(command.container_id)
        if current is None:
            raise ContainerNotFoundError([command.container_id])
        rule = self._challenge.photo_rule(plan.id)
        if command.new_status is ContainerStatus.EATEN and current.status is not ContainerStatus.EATEN:
            rule.ensure_photos([command.container_id])
        history = plan.correct_container_status(command.container_id, command.new_status, now)
        if history is not None:
            self._plans.save_containers(plan)
            self._histories.add_all([history])
            result.recount_latest(plan)
            self._results.save(result)
        numbers = result.latest
        standard = self._standards.find_by_plan(plan.id)
        return CorrectionResult(
            numbers=numbers,
            standard=StandardView.of(standard) if standard is not None else None,
            challenge_completed=judge_completion(numbers.made_count, numbers.blank_count) if rule.required else None,
        )
