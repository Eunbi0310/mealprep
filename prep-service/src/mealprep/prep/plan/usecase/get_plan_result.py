"""P20 판 결과 보기 (UFR-PREP-320·330·340·400).

- 화면 값은 최신 값 (회사 지표는 확정 값). 완료율 = 먹음 ÷ 만든 통, 만든 통 0이면 None
- 사 먹었다면 약 n원 = 먹은 통 × 점심값(설정 값), 먹은 통 0이면 None
- 처음 본 시각을 남김 (판 번호 고유, 처음만, 지표 7)
- v1.1 챌린지 완주 여부(`challenge_completed`): 참여 중 챌린지에 묶인 판이면 지금 통 상태로 셈
  (만든 통 > 0 이고 빈칸 0, 빈칸 메우기·결과 고치기 뒤에도 최신 값). 묶이지 않은 판은 None
- 판 기간(먹을 날)·이번 판 메뉴를 함께 줌 (D-41). 판을 잠글 때 통도 함께 읽으므로 DB 읽기는 늘지 않음
- 다음 판 가장 작은 일수 `minDays` = max(1, 오늘 − 마친 날)를 늘 채움 (화면 18 숫자 맞추기 최소, D-45)
"""

from dataclasses import dataclass
from datetime import date

from mealprep.common.time import Clock, kst_date
from mealprep.prep.challenge.domain.challenge import judge_completion
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.container import ContainerMenu
from mealprep.prep.plan.domain.next_schedule import NextSchedule
from mealprep.prep.plan.domain.plan_result import ResultDisplay
from mealprep.prep.plan.usecase.interfaces import (
    NextScheduleRepository,
    PersonalStandardRepository,
    PlanRepository,
    PlanResultRepository,
    PlanRulesSource,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.plan.usecase.record_reflection import StandardView
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class NextScheduleSummary:
    """다음 판 일정 요약.

    Attributes:
        default_days: 다음 판 기본 일수 (설정 값)
        scheduled_date: 예정일 (정하기 전 None)
        first_days: 처음 정한 일수 (정하기 전 None)
        min_days: 예정일이 오늘 이후가 되는 가장 작은 일수 (max(1, 오늘 − 마친 날), D-45)
    """

    default_days: int
    scheduled_date: date | None
    first_days: int | None
    min_days: int


@dataclass(frozen=True)
class PlanResultView:
    """판 결과 화면 값.

    Attributes:
        plan_id: 판 번호
        no_container_record: 통 기록 없음 판
        meal_dates: 먹을 날 (오름차순, 1 ~ 14개, D-41)
        menus: 이번 판 메뉴 (통 번호 차례로 처음 나온 것, 종류 + 이름 겹침 없이, 없으면 빈 목록, D-41)
        display: 최신 값·사 먹었다면 금액·응원 문구 종류
        lunch_price_won: 셈에 쓴 점심값
        standard: 이 판에서 정해진 나만의 기준 (답하기 전 None)
        next_schedule: 다음 판 일정
        challenge_completed: 챌린지 판이면 완주 여부, 아니면 None
    """

    plan_id: int
    no_container_record: bool
    meal_dates: tuple[date, ...]
    menus: tuple[ContainerMenu, ...]
    display: ResultDisplay
    lunch_price_won: int
    standard: StandardView | None
    next_schedule: NextScheduleSummary
    challenge_completed: bool | None = None


class GetPlanResultUseCase:
    """판 결과를 읽고 처음 본 시각을 남김.

    Args:
        uow: 트랜잭션 (처음 본 시각·판 끝 판정 쓰기 확정)
        members: 회원 저장소
        plans: 판 저장소
        results: 판 결과 저장소
        standards: 나만의 기준 저장소
        schedules: 다음 판 일정 저장소
        judge: 판 끝 판정
        rules: 판 규칙 숫자 (점심값·기본 일수)
        clock: 시계
        challenge: 챌린지 칸 질의 (완주 여부, 기본은 챌린지 없음)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        plans: PlanRepository,
        results: PlanResultRepository,
        standards: PersonalStandardRepository,
        schedules: NextScheduleRepository,
        judge: JudgePlanEndUseCase,
        rules: PlanRulesSource,
        clock: Clock,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._challenge = challenge or NoChallenge()
        self._uow = uow
        self._members = members
        self._plans = plans
        self._results = results
        self._standards = standards
        self._schedules = schedules
        self._judge = judge
        self._rules = rules
        self._clock = clock

    def execute(self, sub: str, plan_id: int) -> PlanResultView:
        """판 결과.

        Args:
            sub: 사용자 번호
            plan_id: 판 번호

        Returns:
            판 결과 화면 값

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanInProgressError: 판이 아직 진행 중
        """
        rules = self._rules.current()
        with self._uow:
            member = self._members.require_by_sub(sub)
            plan = self._plans.lock(plan_id, member.id)
            now = self._clock.now()
            result = self._judge.require_ended(plan, now)
            standard = self._standards.find_by_plan(plan.id)
            schedule = self._schedules.find_by_plan(plan.id)
            self._results.record_first_view(plan.id, now)
            display = result.display(rules.lunch_price_won)
            view = PlanResultView(
                plan_id=plan.id,
                no_container_record=result.no_container_record,
                meal_dates=plan.meal_dates,
                menus=tuple(plan.distinct_menus()),
                display=display,
                lunch_price_won=rules.lunch_price_won,
                standard=StandardView.of(standard) if standard is not None else None,
                next_schedule=NextScheduleSummary(
                    default_days=rules.next_schedule_default_days,
                    scheduled_date=schedule.scheduled_date if schedule is not None else None,
                    first_days=schedule.first_days if schedule is not None else None,
                    min_days=NextSchedule.min_days(result.ended_date, kst_date(now)),
                ),
                challenge_completed=self._completed(plan.id, display),
            )
            self._uow.commit()
            return view

    def _completed(self, plan_id: int, display: ResultDisplay) -> bool | None:
        if not self._challenge.photo_rule(plan_id).required:
            return None
        numbers = display.numbers
        return judge_completion(numbers.made_count, numbers.blank_count)
