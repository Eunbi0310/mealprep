"""P06 판 시작 (+ 첫 가입) (UFR-PREP-020·060·100, 결정 3).

한 트랜잭션: 멱등 키 넣기 → (처음 보는 sub면 동의 확인 후 회원 만들기) → 회원 줄 잠금 → 진행 중 판 확인 →
지난 판 찾기·이어 하기 판정 → 판 넣기(상태 통 기록 전, 출시 번호·규칙 버전 남김) → 지난 판 다음 판 시작 표시·
보내기 전 알림 예약 취소 → 응답 요약 남기고 확정.

- 이미 가입한 회원이 동의 값을 보내도 처음 동의 기록을 다시 쓰지 않음
- 1통 지름길·챌린지 묶기는 v1.1 (D-04: 지름길 true는 controller가 400으로 막음, 챌린지 칸은 만들지 않음)
"""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.member.domain.member import Member, SignupConsentRecord
from mealprep.prep.member.usecase.interfaces import MemberRepository, PendingCleanupRepository
from mealprep.prep.plan.domain.errors import PlanInProgressExistsError
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanRules, PlanRulesSource
from mealprep.prep.plan.usecase.rule_checks import (
    RangeChecker,
    container_count_message,
    guide_rule_message,
    meal_days_message,
)
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "startPlan"
CREATED = 201


@dataclass(frozen=True)
class StartPlanCommand:
    """판 시작 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        meal_dates: 먹을 날 (겹침 없음)
        confirmed_container_count: 확정 통 수
        suggested_container_count: 안내 통 수
        guide_rule_no: 쓴 안내 규칙 번호
        consent: 첫 가입 동의 값 (없으면 None)
    """

    sub: str
    idempotency_key: str
    meal_dates: tuple[date, ...]
    confirmed_container_count: int
    suggested_container_count: int
    guide_rule_no: int
    consent: SignupConsentRecord | None = None


@dataclass(frozen=True)
class StartPlanResult:
    """판 시작 결과.

    Attributes:
        plan_id: 새 판 번호
        member_created: 이 요청으로 회원을 새로 만들었는지
        start_date: 판 시작 날 (첫 먹을 날)
        container_id: 1통 지름길로 만든 통 번호 (v1.0은 늘 None)
        previous_plan_id: 본인 마지막 끝난 판 번호 (첫 판이면 None)
    """

    plan_id: int
    member_created: bool
    start_date: date
    container_id: int | None
    previous_plan_id: int | None

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "plan_id": self.plan_id,
            "member_created": self.member_created,
            "start_date": self.start_date.isoformat(),
            "container_id": self.container_id,
            "previous_plan_id": self.previous_plan_id,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> StartPlanResult:
        """멱등 키 응답 요약에서 되살림."""
        return cls(
            plan_id=summary["plan_id"],
            member_created=summary["member_created"],
            start_date=date.fromisoformat(summary["start_date"]),
            container_id=summary["container_id"],
            previous_plan_id=summary["previous_plan_id"],
        )


class StartPlanUseCase:
    """판을 시작함 (처음 보는 sub면 회원도 만듦).

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        rules: 판 규칙 숫자
        clock: 시계
        cleanups: 탈퇴 뒷정리 대기 저장소 (탈퇴 표시, D-43)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        rules: PlanRulesSource,
        clock: Clock,
        cleanups: PendingCleanupRepository,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._cleanups = cleanups
        self._rules = rules
        self._clock = clock

    def execute(self, command: StartPlanCommand) -> IdempotentResult[StartPlanResult]:
        """판을 시작함.

        Args:
            command: 판 시작 요청

        Returns:
            처음이면 201 결과, 이미 받은 키면 200·이미 반영됨

        Raises:
            OutOfRangeError: 먹을 날 수·통 수·안내 규칙 번호가 설정 범위 밖
            MemberNotFoundError: 처음 보는 sub인데 탈퇴 표시(뒷정리 대기 줄)가 있음 (동의 검사보다 먼저, D-43)
            ConsentRequiredError: 첫 가입인데 동의 값이 없거나 만 14세 확인 안 됨
            PlanInProgressExistsError: 통 기록 전·진행 중 판이 이미 있음
        """
        rules = self._rules.current()
        self._check_ranges(command, rules)
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._start(command, rules),
            to_summary=StartPlanResult.to_summary,
            from_summary=StartPlanResult.from_summary,
        )

    @staticmethod
    def _check_ranges(command: StartPlanCommand, rules: PlanRules) -> None:
        (
            RangeChecker()
            .check("mealDates", len(command.meal_dates), rules.meal_days, meal_days_message(rules.meal_days))
            .check(
                "confirmedContainerCount",
                command.confirmed_container_count,
                rules.container_count,
                container_count_message(rules.container_count),
            )
            .check(
                "suggestedContainerCount",
                command.suggested_container_count,
                rules.container_count,
                container_count_message(rules.container_count),
            )
            .check("guideRuleNo", command.guide_rule_no, rules.guide_rule_no, guide_rule_message(rules.guide_rule_no))
            .raise_if_any()
        )

    def _start(self, command: StartPlanCommand, rules: PlanRules) -> StartPlanResult:
        now = self._clock.now()
        member, created = self._find_or_sign_up(command)
        self._members.lock(member.id)
        in_progress = self._plans.find_active_plan_id(member.id)
        if in_progress is not None:
            raise PlanInProgressExistsError(in_progress)
        previous = self._plans.find_last_ended(member.id)
        plan = self._plans.add(
            Plan.start(
                member_id=member.id,
                meal_dates=command.meal_dates,
                confirmed_container_count=command.confirmed_container_count,
                suggested_container_count=command.suggested_container_count,
                guide_rule_no=command.guide_rule_no,
                release_no=rules.release_no,
                rule_version=rules.rule_version,
                previous=previous,
                today=self._clock.today(),
                default_next_days=rules.next_schedule_default_days,
                now=now,
            )
        )
        if previous is not None:
            self._plans.mark_next_started(previous.plan_id)
            self._plans.cancel_reserved_reminders(previous.plan_id)
        return StartPlanResult(
            plan_id=plan.id,
            member_created=created,
            start_date=plan.start_date,
            container_id=None,
            previous_plan_id=plan.previous_plan_id,
        )

    def _find_or_sign_up(self, command: StartPlanCommand) -> tuple[Member, bool]:
        existing = self._members.find_by_sub(command.sub)
        if existing is not None:
            return existing, False
        if self._cleanups.exists_by_sub(command.sub):
            # 탈퇴 뒤 남은 토큰: 동의 검사보다 먼저 막아 같은 sub로 다시 가입하지 않게 함 (D-43)
            raise MemberNotFoundError()
        inserted = self._members.add_if_absent(Member.sign_up(command.sub, command.consent, self._clock.now()))
        if inserted is None:
            # 같은 sub의 첫 가입이 다른 요청에서 먼저 확정됨 → 그 회원으로 이어 감
            return self._members.require_by_sub(command.sub), False
        return inserted, True
