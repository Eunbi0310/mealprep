"""P01 오늘 화면 값 (앱 열 때 판 끝 판정 포함, UFR-PREP-170·290, 결정 D-02).

- 마지막 판(가장 최근 시작)이 통 기록 전·진행 중이면 판 끝 판정(JudgePlanEndUseCase)을 먼저 함.
  GET이지만 판이 끝났으면 판 결과를 판 번호 고유 키로 넣음 (두 번 불러도 1줄)
- 상태 나눔: 판 없음 → NO_PLAN, 판 끝남 + 다음 판 예정일 있음 → NO_PLAN(예정일), 예정일 없음 → ENDED
- 판 사본(`plan`)은 통 기록 전·진행 중·판 끝남일 때. 진행 현황은 진행 중·판 끝남(지금 통 상태, 남은 = 빈칸)
- 앱 안내(`appNotices`): 오늘 날짜 알림 기록 중 닿지 않은 것 (끝내 실패·받을 수 없음·응답 없음·앱 안내, NFR-A4)
- 외부 호출 0개. v1.1 칸 중 챌린지(`challengeId`·`challengePhotoRequired`)만 채움 (참여 중 챌린지, 판이 묶였으면
  사진 필수). 도시락 싼 날 수·몇 판째·맛 바꾸기 링크는 채우지 않음.
  돌아옴 대상 지난 통(`returnContainers`)은 진행 중 판만 채움
  (오늘 앞 먹을 날 중 체크 0개인 날 수만큼 "안 정함" 통을 앞 번호부터)
"""

from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import date
from enum import StrEnum

from mealprep.common.time import Clock, kst_date
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery, NoChallenge
from mealprep.prep.member.domain.member import ConsentStatus
from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.container import Container
from mealprep.prep.plan.domain.plan import Plan, ReturnGuidePolicy
from mealprep.prep.plan.domain.plan_result import PlanEndSummary, PlanResult
from mealprep.prep.plan.domain.values import PlanStatus, Progress
from mealprep.prep.plan.usecase.interfaces import (
    NextScheduleRepository,
    NotificationRecordRepository,
    PlanLifecycleRepository,
    PlanRepository,
    StatusHistoryRepository,
)
from mealprep.prep.plan.usecase.judge_plan_end import JudgePlanEndUseCase
from mealprep.prep.plan.usecase.read_models import AppNotice, MyMenuSummary
from mealprep.prep.shared.unit_of_work import UnitOfWork


class TodayStatus(StrEnum):
    """오늘 화면 상태."""

    NO_PLAN = "NO_PLAN"
    BEFORE_RECORD = "BEFORE_RECORD"
    IN_PROGRESS = "IN_PROGRESS"
    ENDED = "ENDED"


@dataclass(frozen=True)
class SnapshotContainer:
    """판 사본의 통 하나.

    Attributes:
        container: 통
        checked_date: 지금 상태가 된 체크의 누른 날 (한국 날짜, 안 정함이면 None)
        challenge_photo_id: 반에 올린 사진 번호 (사진이 없거나 챌린지 밖 판이면 None, H-1)
    """

    container: Container
    checked_date: date | None
    challenge_photo_id: int | None = None


@dataclass(frozen=True)
class PlanSnapshot:
    """판 사본 (기기 판 사본 다시 채우기·13 이번 판 통 목록).

    Attributes:
        plan_id: 판 번호
        status: 판 상태
        meal_dates: 먹을 날 (오름차순)
        containers: 통 전체 (번호 오름차순)
        my_menus: 이 판의 내 메뉴 (번호 오름차순)
    """

    plan_id: int
    status: PlanStatus
    meal_dates: tuple[date, ...]
    containers: tuple[SnapshotContainer, ...]
    my_menus: tuple[MyMenuSummary, ...]


@dataclass(frozen=True)
class TodayResult:
    """오늘 화면 값.

    Attributes:
        status: 오늘 화면 상태
        plan_id: 마지막 판 번호 (판 없음이면 None)
        today_container: 오늘의 통 (진행 중일 때만)
        progress: 진행 현황 (진행 중·판 끝남)
        plan_end_summary: 판 끝 요약 (판 끝남)
        next_plan_date: 다음 판 예정일 (판 없음 + 예정일 있음)
        last_plan_id: 가장 최근 끝난 판 번호 (상태 상관없음)
        notification_status: 예정일 알림 동의 상태
        plan: 판 사본 (판 없음이면 None)
        app_notices: 오늘 닿지 않은 알림을 대신하는 앱 안내
        challenge_id: 참여 중 챌린지 번호 (끝난 뒤 설정 일수까지, 없으면 None)
        challenge_photo_required: 마지막 판이 참여 중 챌린지에 묶였는지 (먹음에 사진 필수)
        challenge_bound: 마지막 판이 챌린지에 묶였는지 (그만둔 챌린지 포함, 09 메뉴 이름 안내 글용)
        return_containers: 돌아옴 대상 지난 통 (진행 중 판만, 없으면 빈 값, UFR-PREP-240)
    """

    status: TodayStatus
    plan_id: int | None
    today_container: Container | None
    progress: Progress | None
    plan_end_summary: PlanEndSummary | None
    next_plan_date: date | None
    last_plan_id: int | None
    notification_status: ConsentStatus
    plan: PlanSnapshot | None
    app_notices: tuple[AppNotice, ...] = ()
    challenge_id: int | None = None
    challenge_photo_required: bool = False
    challenge_bound: bool = False
    return_containers: tuple[Container, ...] = ()


class GetTodayUseCase:
    """오늘 화면 값을 한 번에 채움.

    Args:
        uow: 트랜잭션 (판 끝 판정 쓰기가 있으면 확정)
        members: 회원 저장소
        plans: 판 저장소 (잠가 읽기)
        lifecycle: 판 찾기 저장소
        histories: 상태 이력 저장소 (누른 날)
        schedules: 다음 판 일정 저장소
        judge: 판 끝 판정
        clock: 시계
        notices: 알림 기록 저장소 (앱 안내)
        challenge: 챌린지 칸 질의 (기본은 챌린지 없음)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        plans: PlanRepository,
        lifecycle: PlanLifecycleRepository,
        histories: StatusHistoryRepository,
        schedules: NextScheduleRepository,
        judge: JudgePlanEndUseCase,
        clock: Clock,
        notices: NotificationRecordRepository,
        *,
        challenge: ChallengePlanQuery | None = None,
    ) -> None:
        self._uow = uow
        self._members = members
        self._plans = plans
        self._lifecycle = lifecycle
        self._histories = histories
        self._schedules = schedules
        self._judge = judge
        self._clock = clock
        self._notices = notices
        self._challenge = challenge or NoChallenge()

    def execute(self, sub: str) -> TodayResult:
        """오늘 화면 값.

        Args:
            sub: 사용자 번호

        Returns:
            오늘 화면 값

        Raises:
            MemberNotFoundError: 회원 없음 (탈퇴 뒤 남은 토큰)
        """
        with self._uow:
            member = self._members.require_by_sub(sub)
            now = self._clock.now()
            notices = tuple(self._notices.find_app_notices(member.id, kst_date(now)))
            challenge_id = self._challenge.find_active_challenge_id(member.id, kst_date(now))
            latest_id = self._lifecycle.find_latest_plan_id(member.id)
            if latest_id is None:
                return replace(
                    self._no_plan(None, None, member.notification_status),
                    app_notices=notices,
                    challenge_id=challenge_id,
                )
            plan = self._plans.lock(latest_id, member.id)
            judgement = self._judge.execute(plan, now)
            today = self._build(plan, judgement.result, member.notification_status, member.id, kst_date(now))
            self._uow.commit()
            return replace(
                today,
                app_notices=notices,
                challenge_id=challenge_id,
                challenge_photo_required=self._challenge.photo_rule(plan.id).required,
                challenge_bound=self._challenge.is_bound(plan.id),
            )

    def _build(
        self, plan: Plan, result: PlanResult | None, consent: ConsentStatus, member_id: int, today: date
    ) -> TodayResult:
        last_plan_id = self._lifecycle.find_last_ended_plan_id(member_id)
        if plan.status is PlanStatus.ENDED and result is not None:
            schedule = self._schedules.find_by_plan(plan.id)
            if schedule is not None and schedule.scheduled_date is not None:
                return self._no_plan(schedule.scheduled_date, last_plan_id, consent)
            return TodayResult(
                status=TodayStatus.ENDED,
                plan_id=plan.id,
                today_container=None,
                progress=plan.progress(),
                plan_end_summary=result.summary(),
                next_plan_date=None,
                last_plan_id=last_plan_id,
                notification_status=consent,
                plan=self._snapshot(plan),
            )
        in_progress = plan.status is PlanStatus.IN_PROGRESS
        snapshot = self._snapshot(plan)
        return TodayResult(
            status=TodayStatus(plan.status.value),
            plan_id=plan.id,
            today_container=plan.first_undecided() if in_progress else None,
            progress=plan.progress() if in_progress else None,
            plan_end_summary=None,
            next_plan_date=None,
            last_plan_id=last_plan_id,
            notification_status=consent,
            plan=snapshot,
            return_containers=self._return_containers(plan, snapshot, today),
        )

    @staticmethod
    def _no_plan(next_plan_date: date | None, last_plan_id: int | None, consent: ConsentStatus) -> TodayResult:
        return TodayResult(
            status=TodayStatus.NO_PLAN,
            plan_id=None,
            today_container=None,
            progress=None,
            plan_end_summary=None,
            next_plan_date=next_plan_date,
            last_plan_id=last_plan_id,
            notification_status=consent,
            plan=None,
        )

    @staticmethod
    def _return_containers(plan: Plan, snapshot: PlanSnapshot, today: date) -> tuple[Container, ...]:
        checked = {c.container.container_id: c.checked_date for c in snapshot.containers if c.checked_date is not None}
        return tuple(ReturnGuidePolicy.pick(plan, today, checked))

    def _snapshot(self, plan: Plan) -> PlanSnapshot:
        checked: Mapping[int, date] = self._histories.find_checked_dates(plan.id)
        photo_ids = self._challenge.photo_ids(plan.id)
        return PlanSnapshot(
            plan_id=plan.id,
            status=plan.status,
            meal_dates=plan.meal_dates,
            containers=tuple(
                SnapshotContainer(
                    container=container,
                    checked_date=checked.get(container.container_id) if container.is_checked else None,
                    challenge_photo_id=photo_ids.get(container.container_id),
                )
                for container in plan.sorted_containers()
            ),
            my_menus=tuple(self._lifecycle.list_my_menus(plan.id)),
        )
