"""설정 값 `rule-config` → 정리 작업 설정 값 (`CleanupRulesSource` 구현)."""

from mealprep.prep.member.usecase.interfaces import CleanupRules, CleanupRulesSource
from mealprep.prep.settings import RuleConfigReader


class RuleConfigCleanupRulesSource(CleanupRulesSource):
    """규칙 설정 값 읽기(캐시 5분 + 마지막 값 유지)를 정리 작업 설정 값으로 바꿈.

    Args:
        reader: 규칙 설정 값 읽기
    """

    def __init__(self, reader: RuleConfigReader) -> None:
        self._reader = reader

    def current(self) -> CleanupRules:
        """지금 정리 작업 설정 값."""
        config = self._reader.current()
        return CleanupRules(
            idempotency_retention_days=config.idempotency_retention_days,
            withdrawal_cleanup_stale_days=config.withdrawal_cleanup_stale_days,
            withdrawal_marker_hold_minutes=config.withdrawal_marker_hold_minutes,
        )
