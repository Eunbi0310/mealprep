"""설정 값 범위 검사 (화면 검사를 거치지 않은 요청, SC8 → 400 `OUT_OF_RANGE`).

오류 까닭에는 입력 값을 넣지 않고 기준만 넣음 (NFR-S10).
"""

from mealprep.common.errors import FieldError
from mealprep.prep.plan.domain.errors import OutOfRangeError
from mealprep.prep.plan.domain.values import RangeLimit


def container_count_message(limit: RangeLimit) -> str:
    """통 수 범위 안내 문구."""
    return f"통 수는 {limit.min}통부터 {limit.max}통까지 정할 수 있어요"


def meal_days_message(limit: RangeLimit) -> str:
    """먹을 날 수 범위 안내 문구."""
    return f"먹을 날은 {limit.min}일부터 {limit.max}일까지 고를 수 있어요"


def guide_rule_message(limit: RangeLimit) -> str:
    """안내 규칙 번호 범위 안내 문구."""
    return f"안내 규칙 번호는 {limit.min}부터 {limit.max}까지예요"


class RangeChecker:
    """여러 칸의 범위를 한 번에 보고 모아서 오류를 냄 (첫 칸 문구를 대표 문구로 씀)."""

    def __init__(self) -> None:
        self._details: list[FieldError] = []
        self._message: str | None = None

    def check(self, field: str, value: int, limit: RangeLimit, message: str) -> RangeChecker:
        """값이 범위 밖이면 모아 둠.

        Args:
            field: API 칸 이름 (camelCase)
            value: 볼 값
            limit: 범위
            message: 이 칸이 첫 오류일 때 쓸 화면 문구

        Returns:
            자기 자신 (이어 부르기)
        """
        if not limit.contains(value):
            self._details.append(FieldError(field=field, reason=limit.reason))
            if self._message is None:
                self._message = message
        return self

    def raise_if_any(self) -> None:
        """모은 오류가 있으면 냄.

        Raises:
            OutOfRangeError: 범위 밖 칸이 하나라도 있을 때
        """
        if self._details:
            raise OutOfRangeError(self._details, self._message or "정할 수 있는 범위를 넘었어요")
