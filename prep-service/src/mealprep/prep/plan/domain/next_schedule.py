"""다음 판 일정 (next_schedules 표, 지난 판 하나에 1줄, P22).

- 처음 정할 때: 처음 정한 일수 고정 + 예정일 = 마친 날 + 일수 (처음 정한 일수는 이어 하기 판정 기준, NFR-C8)
- 같은 값이 다시 오면 바뀜 없음 (PUT 멱등). 다른 값이면 예정일·지금 일수만 새 값, 처음 정한 일수·미룬 횟수는 그대로
  (미루기는 P23 v1.1만 미룬 횟수를 늘림)
- 예정일은 오늘(한국 날짜)보다 이르면 안 됨. 오늘은 됨 (D-45).
  바탕(마친 날 + 일수)은 이어 하기 마감과 같아야 해서 그대로
"""

from dataclasses import dataclass
from datetime import date, timedelta


@dataclass
class NextSchedule:
    """다음 판 일정.

    Attributes:
        plan_id: 지난 판 번호
        member_id: 회원 번호
        ended_date: 마친 날 (한국 날짜)
        first_days: 처음 정한 일수 (정하기 전 None)
        current_days: 지금 일수 (정하기 전 None)
        scheduled_date: 예정일 (정하기 전 None)
        postpone_count: 미룬 횟수
        next_started: 다음 판을 시작했는지
    """

    plan_id: int
    member_id: int
    ended_date: date
    first_days: int | None = None
    current_days: int | None = None
    scheduled_date: date | None = None
    postpone_count: int = 0
    next_started: bool = False

    @staticmethod
    def min_days(ended_date: date, today: date) -> int:
        """예정일이 오늘 이후가 되는 가장 작은 일수 = max(1, 오늘 − 마친 날) (D-45).

        Args:
            ended_date: 마친 날
            today: 오늘 (한국 날짜)

        Returns:
            가장 작은 일수
        """
        return max(1, (today - ended_date).days)

    def is_same_days(self, days: int) -> bool:
        """이미 정한 일수와 같은 값인지 (같으면 바뀜 없음, 날짜 검사도 안 함)."""
        return self.first_days is not None and self.current_days == days

    def is_past(self, days: int, today: date) -> bool:
        """이 일수로 정하면 예정일이 오늘보다 이른지.

        Args:
            days: 일수
            today: 오늘 (한국 날짜)

        Returns:
            예정일(마친 날 + 일수) < 오늘이면 True
        """
        return self.ended_date + timedelta(days=days) < today

    @classmethod
    def blank(cls, plan_id: int, member_id: int, ended_date: date) -> NextSchedule:
        """아직 정하지 않은 일정 (판 끝은 일정 줄을 만들지 않으므로 처음 정할 때 만듦).

        Args:
            plan_id: 지난 판 번호
            member_id: 회원 번호
            ended_date: 마친 날

        Returns:
            빈 일정
        """
        return cls(plan_id=plan_id, member_id=member_id, ended_date=ended_date)

    def set_days(self, days: int) -> bool:
        """다음 판까지 일수를 정함.

        Args:
            days: 일수 (범위는 부른 쪽이 설정 값으로 먼저 봄)

        Returns:
            예정일이 바뀌었으면 True (처음 정함 포함), 같은 값이면 False

        Raises:
            ValueError: 일수가 1보다 작을 때 (예정일은 마친 날보다 늦어야 함)
        """
        if days < 1:
            raise ValueError("일수는 1 이상이어야 함")
        if self.first_days is None:
            self.first_days = days
        elif self.current_days == days:
            return False
        self.current_days = days
        self.scheduled_date = self.ended_date + timedelta(days=days)
        return True
