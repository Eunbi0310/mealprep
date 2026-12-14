"""판 끝 판정 규칙 (P01·P17·prep-worker가 같은 함수, P4·NFR-C12, ADR-020).

- 끝 조건 (먼저 오는 것, 한국 시간): 1) 통 기록이 있고 "안 정함" 통 0개 2) 마지막 먹을 날 다음 날 0시가 지남
- 통 기록 없이 2)를 넘으면 "통 기록 없음" 판 (만든 통 0, 완료율 계산 안 함)
- 끝 시각: 2)를 넘었으면 다음 날 0시, 아니면 1)을 확인한 지금. 판 시작보다 이르면 판 시작 시각으로 맞춤
- 마친 날: 끝 시각의 한국 날짜와 마지막 먹을 날 중 이른 날 (다음 날 0시에 끝나면 마지막 먹을 날)
- 확정 마감: 판 끝 시각 뒤 처음 오는 08:00 KST. 아침 작업 시각과 같게 사용자 팀이 정한 규칙이라 설정 값을 쓰지 않음
"""

from datetime import date, datetime, time, timedelta

from mealprep.common.time import kst_date, kst_datetime, start_of_kst_day
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.values import PlanStatus

CONFIRM_DEADLINE_TIME = time(8, 0)
ONE_DAY = timedelta(days=1)


class PlanEndPolicy:
    """판이 끝날 때인지, 끝 시각·마친 날·확정 마감을 정함."""

    def find_end_time(self, plan: Plan, now: datetime) -> datetime | None:
        """판 끝 시각.

        Args:
            plan: 판 (통 목록 포함)
            now: 지금 시각 (UTC)

        Returns:
            끝 조건을 넘었으면 끝 시각, 아직 진행 중이면 None (이미 끝난 판도 None)
        """
        if plan.status is PlanStatus.ENDED:
            return None
        deadline = self.next_day_midnight(plan.meal_dates[-1])
        if now >= deadline:
            return max(deadline, plan.started_at)
        if plan.status is PlanStatus.IN_PROGRESS and plan.containers and plan.progress().remaining_count == 0:
            return max(now, plan.started_at)
        return None

    def is_past_last_day(self, plan: Plan, now: datetime) -> bool:
        """마지막 먹을 날 다음 날 0시(KST)를 지났는지 (시간 조건만, 모든 통 체크됨 조건은 보지 않음).

        Args:
            plan: 판
            now: 지금 시각 (UTC)

        Returns:
            지났으면 True
        """
        return now >= self.next_day_midnight(plan.meal_dates[-1])

    @staticmethod
    def next_day_midnight(day: date) -> datetime:
        """그날 다음 날 0시 (한국 시간)."""
        return start_of_kst_day(day + ONE_DAY)

    @staticmethod
    def ended_date(plan: Plan, ended_at: datetime) -> date:
        """마친 날 (한국 날짜).

        Args:
            plan: 판
            ended_at: 판 끝 시각 (UTC)

        Returns:
            끝 시각의 한국 날짜와 마지막 먹을 날 중 이른 날
        """
        return min(kst_date(ended_at), plan.meal_dates[-1])

    @staticmethod
    def confirm_deadline(ended_at: datetime) -> datetime:
        """확정 마감 = 판 끝 시각 뒤 처음 오는 08:00 KST (같은 시각이면 다음 날 08:00).

        Args:
            ended_at: 판 끝 시각 (UTC)

        Returns:
            확정 마감 (UTC 비교 가능한 시각)
        """
        candidate = kst_datetime(kst_date(ended_at), CONFIRM_DEADLINE_TIME)
        if candidate <= ended_at:
            candidate = kst_datetime(kst_date(ended_at) + ONE_DAY, CONFIRM_DEADLINE_TIME)
        return candidate
