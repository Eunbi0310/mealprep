"""시계와 한국 시간(KST) 날짜 셈.

- 시각은 모두 시간대가 붙은 UTC `datetime`으로 다룸 (저장 칸 `TIMESTAMPTZ`)
- 날짜(먹을 날·판 끝 날 등)는 프로세스 시간대(`TZ`)와 관계없이 늘 Asia/Seoul 기준으로 셈 (NFR-C9)
- 업무 코드는 `datetime.now()`를 직접 부르지 않고 `Clock`을 받아 씀 → 시험에서 `FixedClock`으로 시간 고정
"""

from abc import ABC, abstractmethod
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")


def _require_aware(value: datetime, name: str) -> None:
    """시간대 없는 `datetime`을 막음 (어느 시간대인지 모르는 값은 날짜 셈을 틀리게 함)."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{name}에는 시간대가 붙은 datetime이 필요함")


def to_kst(value: datetime) -> datetime:
    """시각을 한국 시간으로 바꿈.

    Args:
        value: 시간대가 붙은 시각

    Returns:
        같은 순간의 Asia/Seoul 시각

    Raises:
        ValueError: 시간대 없는 값일 때
    """
    _require_aware(value, "value")
    return value.astimezone(KST)


def kst_date(value: datetime) -> date:
    """시각이 한국 시간으로 며칟날인지 돌려줌.

    Args:
        value: 시간대가 붙은 시각

    Returns:
        Asia/Seoul 기준 날짜 (예: UTC 2026-12-11 15:00 → 2026-12-12)
    """
    return to_kst(value).date()


def kst_datetime(day: date, at: time) -> datetime:
    """한국 날짜와 시각을 UTC 시각으로 바꿈.

    Args:
        day: Asia/Seoul 기준 날짜
        at: 그날의 시각 (시간대 없이)

    Returns:
        그 순간의 UTC 시각 (예: 2026-12-12 08:00 KST → 2026-12-11 23:00 UTC)
    """
    return datetime.combine(day, at, tzinfo=KST).astimezone(UTC)


def start_of_kst_day(day: date) -> datetime:
    """한국 날짜의 0시를 UTC 시각으로 돌려줌 (판 끝 판정 0시 KST 기준)."""
    return kst_datetime(day, time.min)


class Clock(ABC):
    """지금 시각을 알려 주는 약속."""

    @abstractmethod
    def now(self) -> datetime:
        """지금 시각.

        Returns:
            시간대가 붙은 UTC 시각
        """

    def today(self) -> date:
        """오늘이 한국 시간으로 며칟날인지.

        Returns:
            Asia/Seoul 기준 오늘 날짜
        """
        return kst_date(self.now())


class SystemClock(Clock):
    """운영 시계. 컴퓨터 시각을 UTC로 읽음."""

    def now(self) -> datetime:
        """컴퓨터의 지금 시각 (UTC)."""
        return datetime.now(UTC)


class FixedClock(Clock):
    """시험용 시계. 정한 시각에 멈춰 있고 손으로만 움직임.

    Args:
        instant: 멈춰 둘 시각 (시간대 필수)

    Example:
        >>> clock = FixedClock(kst_datetime(date(2026, 12, 12), time(23, 59)))
        >>> clock.today()
        datetime.date(2026, 12, 12)
        >>> clock.advance(timedelta(minutes=1)).today()
        datetime.date(2026, 12, 13)
    """

    def __init__(self, instant: datetime) -> None:
        self._instant = self._normalize(instant)

    @staticmethod
    def _normalize(instant: datetime) -> datetime:
        _require_aware(instant, "instant")
        return instant.astimezone(UTC)

    def now(self) -> datetime:
        """멈춰 둔 시각 (UTC)."""
        return self._instant

    def set(self, instant: datetime) -> FixedClock:
        """시각을 바꿔 멈춤.

        Args:
            instant: 새 시각 (시간대 필수)

        Returns:
            이어 부르기 위한 자기 자신
        """
        self._instant = self._normalize(instant)
        return self

    def advance(self, delta: timedelta) -> FixedClock:
        """시각을 앞(또는 뒤)으로 옮김.

        Args:
            delta: 옮길 만큼

        Returns:
            이어 부르기 위한 자기 자신
        """
        self._instant = self._instant + delta
        return self
