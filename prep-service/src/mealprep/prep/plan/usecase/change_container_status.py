"""P11 통 상태 바꾸기 (먹음·못 먹음·상해서 버림·되돌리기·지난 날 고치기, UFR-PREP-180 ~ 230).

- 규칙 차례는 ContainerStatusPolicy (같은 상태 → 더 나중 기록 → 판 끝남 → 안 정함 → 고침 → 모든 통 체크됨)
- 누른 시각이 받은 시각보다 미래이거나 판 시작보다 이르면 받은 시각으로 바꿈 (HL 5.2)
- 바꿀 때만 상태 이력 한 줄. 무시(같은 상태·더 나중 기록)는 바뀜 없이 200 "이미 반영됨"
- 판 끝 뒤 늦게 온 체크: 확정 마감 전 도착 → 그 통만 확정 값에 옮기고 최신 값 다시 셈,
  그 뒤 → 최신 값만 (`lateCheck` true). 돌아보기 "상함이 보임"(최신만)은 확정 값에 새어 들지 않음 (B-1, D-39)
- 마지막 통을 체크해도 판을 바로 끝내지 않음 (직후 되돌리기가 409가 되지 않게).
  다만 마지막 먹을 날 다음 날 0시를 지났으면 먼저 판을 마치고(판 끝 판정) 늦게 온 체크 규칙을 씀
"""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.container import Container, ContainerStatusPolicy, StatusChange, StatusHistory
from mealprep.prep.plan.domain.errors import ContainerNotFoundError
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.plan_end_policy import PlanEndPolicy
from mealprep.prep.plan.domain.plan_result import ConfirmedMove, PlanResult
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus, Progress, StatusDecision
from mealprep.prep.plan.usecase.containers_result import container_from_summary, container_summary
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanResultRepository, StatusHistoryRepository
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "changeContainerStatus"
OK = 200


@dataclass(frozen=True)
class ChangeContainerStatusCommand:
    """통 상태 바꾸기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        container_id: 통 번호
        new_status: 새 상태
        method: 그때 체크 / 고침
        pressed_at: 누른 시각 (기기 시각)
        screen_opened_at: 화면 열린 시각 (없으면 None)
    """

    sub: str
    idempotency_key: str
    plan_id: int
    container_id: int
    new_status: ContainerStatus
    method: ChangeMethod
    pressed_at: datetime
    screen_opened_at: datetime | None = None


@dataclass(frozen=True)
class StatusChangeResult:
    """통 상태 바꾸기 결과.

    Attributes:
        container: 판단 뒤 통 (서버 값, 화면이 이 값으로 맞춤)
        progress: 진행 현황
        late_check: 확정 마감 뒤 도착한 늦은 체크라 최신 값에만 들었는지
        changed: 통 상태가 바뀌었는지 (무시면 False → 이미 반영됨)
    """

    container: Container
    progress: Progress
    late_check: bool
    changed: bool

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "container": container_summary(self.container),
            "progress": {
                "made_count": self.progress.made_count,
                "eaten_count": self.progress.eaten_count,
                "remaining_count": self.progress.remaining_count,
            },
            "late_check": self.late_check,
            "changed": self.changed,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> StatusChangeResult:
        """멱등 키 응답 요약에서 되살림."""
        progress = summary["progress"]
        return cls(
            container=container_from_summary(summary["container"]),
            progress=Progress(
                made_count=progress["made_count"],
                eaten_count=progress["eaten_count"],
                remaining_count=progress["remaining_count"],
            ),
            late_check=summary["late_check"],
            changed=summary["changed"],
        )


class ChangeContainerStatusUseCase:
    """통 하나의 상태를 규칙대로 바꿈.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        histories: 상태 이력 저장소
        results: 판 결과 저장소 (늦게 온 체크 다시 셈)
        judge: 판 끝 판정 (끝난 판의 결과 줄 맞춤)
        policy: 상태 바꾸기 규칙
        end_policy: 판 끝 규칙 (확정 마감)
        clock: 시계 (받은 시각)
        challenge: 챌린지 칸 질의 (사진 규칙, 기본은 챌린지 없음)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        histories: StatusHistoryRepository,
        results: PlanResultRepository,
        judge: JudgePlanEndUseCase,
        policy: ContainerStatusPolicy,
        end_policy: PlanEndPolicy,
        clock: Clock,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._histories = histories
        self._results = results
        self._judge = judge
        self._policy = policy
        self._end_policy = end_policy
        self._clock = clock
        self._challenge = challenge or NoChallenge()

    def execute(self, command: ChangeContainerStatusCommand) -> IdempotentResult[StatusChangeResult]:
        """통 상태를 바꿈.

        Args:
            command: 요청

        Returns:
            200 결과 (이미 받은 키면 이미 반영됨)

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            ContainerNotFoundError: 이 판에 없는 통 (통 기록 전 판 포함)
            AllContainersCheckedError: 모든 통 체크됨에 새 "그때 체크"
            PlanEndedError: 끝난 판을 늦은 체크가 아닌 방법으로 고치려 함
            PhotoRequiredError: 챌린지 판에서 사진 없는 통을 먹음으로 바꾸려 함
        """
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self.apply_change(command),
            to_summary=StatusChangeResult.to_summary,
            from_summary=StatusChangeResult.from_summary,
        )

    def apply_change(self, command: ChangeContainerStatusCommand) -> StatusChangeResult:
        """부른 쪽 트랜잭션 안에서 통 상태를 바꿈 (멱등 키·확정은 부른 쪽 몫, P11과 P32가 함께 씀).

        Args:
            command: 요청 (`idempotency_key`는 쓰지 않음)

        Returns:
            바꾼 결과

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            ContainerNotFoundError: 이 판에 없는 통
            PhotoRequiredError: 챌린지 판에서 사진 없는 통을 먹음으로 바꾸려 함
            AllContainersCheckedError: 모든 통 체크됨에 새 "그때 체크"
            PlanEndedError: 끝난 판을 늦은 체크가 아닌 방법으로 고치려 함
        """
        member = self._members.require_by_sub(command.sub)
        plan = self._plans.lock(command.plan_id, member.id)
        current = plan.find_container(command.container_id)
        if current is None:
            raise ContainerNotFoundError([command.container_id])
        # 이미 먹은 통은 사진 없이도 그대로 둠 (연결 전에 먹은 통, H-1). 바뀌는 먹음만 사진을 요구
        if command.new_status is ContainerStatus.EATEN and current.status is not ContainerStatus.EATEN:
            self._challenge.photo_rule(plan.id).ensure_photos([command.container_id])
        received_at = self._clock.now()
        change = StatusChange(
            new_status=command.new_status,
            method=command.method,
            pressed_at=self._trusted_pressed_at(plan, command.pressed_at, received_at),
            received_at=received_at,
            screen_opened_at=command.screen_opened_at,
        )
        result = self._judge.execute_by_time(plan, received_at).result
        confirm_deadline = self._end_policy.confirm_deadline(plan.ended_at) if plan.ended_at is not None else None
        outcome = plan.change_container_status(
            command.container_id,
            change,
            policy=self._policy,
            last_pressed_at=self._histories.find_last_pressed_at(plan.id, command.container_id),
            confirm_deadline=confirm_deadline,
        )
        if outcome.history is not None:
            move = self._confirmed_move(plan, outcome.decision, outcome.history, confirm_deadline)
            self._plans.save_containers(plan)
            self._histories.add_all([outcome.history])
            self._recount(plan, outcome.decision, result, move)
        return StatusChangeResult(
            container=outcome.container,
            progress=plan.progress(),
            late_check=outcome.decision is StatusDecision.APPLY_LATE,
            changed=outcome.history is not None,
        )

    @staticmethod
    def _trusted_pressed_at(plan: Plan, pressed_at: datetime, received_at: datetime) -> datetime:
        # 기기 시각이 틀렸을 때(미래·판 시작 전) 받은 시각을 씀
        if pressed_at > received_at or pressed_at < plan.started_at:
            return received_at
        return pressed_at

    def _confirmed_move(
        self, plan: Plan, decision: StatusDecision, history: StatusHistory, confirm_deadline: datetime | None
    ) -> ConfirmedMove | None:
        # 마감 전 늦은 체크만 확정 값을 옮김. 새 이력을 넣기 전에 지난 이력으로 확정 쪽 상태를 다시 밟음
        if decision is not StatusDecision.APPLY_LATE_CONFIRMED or confirm_deadline is None:
            return None
        past = self._histories.find_by_containers(plan.id, [history.container_id]).get(history.container_id, ())
        return ConfirmedMove.of(history, past, confirm_deadline)

    def _recount(
        self, plan: Plan, decision: StatusDecision, result: PlanResult | None, move: ConfirmedMove | None
    ) -> None:
        if result is None:
            return
        if decision is StatusDecision.APPLY_LATE_CONFIRMED and move is not None:
            result.apply_late_confirmed(plan, move)
        elif decision is StatusDecision.APPLY_LATE:
            result.recount_latest(plan)
        else:
            return
        self._results.save(result)
