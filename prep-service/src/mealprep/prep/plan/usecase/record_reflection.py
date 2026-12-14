"""P19 통별 까닭·양 답 + 나만의 기준 (UFR-PREP-310·340).

- 한 판에 한 번만 (다른 멱등 키로 또 오면 409 `ALREADY_ANSWERED`). 판 끝 판정을 거친 끝난 판만
- 못 먹음 통에 "상함이 보임" → 그 통을 "상해서 버림"으로 바꾸고(방법 REVIEW) 판 결과 최신 값을 다시 셈
  (완료율 그대로, 확정 값은 판 끝 값 그대로)
- 나만의 기준은 새 판(版)으로 넣음 (회원 줄을 잠가 판(版) 번호가 겹치지 않게)
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.errors import AlreadyAnsweredError
from mealprep.prep.plan.domain.personal_standard import (
    PersonalStandard,
    PersonalStandardPolicy,
    StandardChange,
    StandardRule,
)
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.reflection import Reason, ReasonAnswer, Reflection
from mealprep.prep.plan.usecase.interfaces import (
    PersonalStandardRepository,
    PlanRepository,
    PlanResultRepository,
    PlanRulesSource,
    ReflectionRepository,
    StatusHistoryRepository,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "recordReflection"
CREATED = 201


@dataclass(frozen=True)
class RecordReflectionCommand:
    """돌아보기 답 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        container_answers: (통 번호, 답) 요청 차례 그대로
        same_reason_for_all: 모두 같은 까닭 (없으면 None)
        portion_answer: 양 답 (없으면 None)
    """

    sub: str
    idempotency_key: str
    plan_id: int
    container_answers: Sequence[tuple[int, ReasonAnswer]]
    same_reason_for_all: Reason | None
    portion_answer: PortionAnswer | None


@dataclass(frozen=True)
class StandardView:
    """응답의 나만의 기준 (P19·P20 같은 모양).

    Attributes:
        next_container_count: 다음 판 통 수
        menu_pair: 메뉴 짝 (없으면 빈 값 → 응답 null)
        changed_reasons: 바뀐 까닭
        rule_no: 쓴 규칙 번호
        base_plan_id: 근거 판 번호
    """

    next_container_count: int
    menu_pair: tuple[str, ...]
    changed_reasons: tuple[str, ...]
    rule_no: int
    base_plan_id: int

    @classmethod
    def of(cls, standard: PersonalStandard) -> StandardView:
        """기준 판(版)에서 만듦."""
        return cls(
            next_container_count=standard.next_container_count,
            menu_pair=standard.menu_pair,
            changed_reasons=standard.changed_reasons,
            rule_no=standard.rule_no,
            base_plan_id=standard.base_plan_id,
        )

    def to_summary(self) -> dict[str, Any]:
        """응답 요약 모양."""
        return {
            "next_container_count": self.next_container_count,
            "menu_pair": list(self.menu_pair),
            "changed_reasons": list(self.changed_reasons),
            "rule_no": self.rule_no,
            "base_plan_id": self.base_plan_id,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> StandardView:
        """응답 요약에서 되살림."""
        return cls(
            next_container_count=summary["next_container_count"],
            menu_pair=tuple(summary["menu_pair"]),
            changed_reasons=tuple(summary["changed_reasons"]),
            rule_no=summary["rule_no"],
            base_plan_id=summary["base_plan_id"],
        )


@dataclass(frozen=True)
class ReflectionResult:
    """돌아보기 답 결과.

    Attributes:
        standard_change: 정해짐(SET)·고쳐짐(UPDATED)
        standard: 새 나만의 기준
    """

    standard_change: StandardChange
    standard: StandardView

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {"standard_change": self.standard_change.value, "standard": self.standard.to_summary()}

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> ReflectionResult:
        """멱등 키 응답 요약에서 되살림."""
        return cls(
            standard_change=StandardChange(summary["standard_change"]),
            standard=StandardView.from_summary(summary["standard"]),
        )


class RecordReflectionUseCase:
    """까닭·양 답을 남기고 나만의 기준을 정함.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        histories: 상태 이력 저장소
        results: 판 결과 저장소
        reflections: 돌아보기 답 저장소
        standards: 나만의 기준 저장소
        judge: 판 끝 판정
        policy: 나만의 기준 규칙
        rules: 판 규칙 숫자 (통 수 범위·늘림·줄임 폭)
        clock: 시계
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        histories: StatusHistoryRepository,
        results: PlanResultRepository,
        reflections: ReflectionRepository,
        standards: PersonalStandardRepository,
        judge: JudgePlanEndUseCase,
        policy: PersonalStandardPolicy,
        rules: PlanRulesSource,
        clock: Clock,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._histories = histories
        self._results = results
        self._reflections = reflections
        self._standards = standards
        self._judge = judge
        self._policy = policy
        self._rules = rules
        self._clock = clock

    def execute(self, command: RecordReflectionCommand) -> IdempotentResult[ReflectionResult]:
        """답을 남김.

        Args:
            command: 요청

        Returns:
            201 결과 (이미 받은 키면 200 이미 반영됨)

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 판이 아직 진행 중
            AlreadyAnsweredError: 이 판은 이미 답함
            NotAskableContainerError: 물을 수 없는 통·양 답
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._record(command),
            to_summary=ReflectionResult.to_summary,
            from_summary=ReflectionResult.from_summary,
        )

    def _record(self, command: RecordReflectionCommand) -> ReflectionResult:
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        now = self._clock.now()
        result = self._judge.require_ended(plan, now)
        if self._reflections.find(plan.id) is not None:
            raise AlreadyAnsweredError()
        reflection = Reflection.create(
            plan, command.container_answers, command.same_reason_for_all, command.portion_answer, now
        )
        histories = plan.mark_spoiled(reflection.spoiled_container_ids, now)
        if histories:
            self._plans.save_containers(plan)
            self._histories.add_all(histories)
            result.recount_latest(plan)
            self._results.save(result)
        self._reflections.add(reflection)
        self._members.lock(member.id)
        rules = self._rules.current()
        standard, change = self._policy.decide(
            plan,
            reflection,
            self._standards.find_latest(member.id),
            StandardRule(
                count_range=rules.container_count,
                increase_step=rules.standard_increase_step,
                decrease_step=rules.standard_decrease_step,
            ),
            now,
        )
        self._standards.add_version(standard)
        return ReflectionResult(standard_change=change, standard=StandardView.of(standard))
