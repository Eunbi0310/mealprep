"""아침 작업 5단계 "멱등 키 정리" (PURGE_IDEMPOTENCY, 데이터 설계 10장 1번).

기준 시각 = 지금 - 보관 일수(설정 값, 가정 30일). 기준 시각 하나로 한 번에 지우므로 밀린 날·두 번 실행에도 결과가 같음.
30일 지나 다시 온 요청은 도메인 규칙(같은 상태 무시·진행 중 판 1개·판 결과 고유)이 막음.
"""

from datetime import date, datetime, timedelta

from mealprep.prep.member.usecase.interfaces import CleanupRulesSource
from mealprep.prep.shared.idempotency import IdempotencyRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork

DELETED = "deleted"


class PurgeExpiredIdempotencyRecordsUseCase:
    """보관 기간이 지난 멱등 키 기록을 지움.

    Args:
        uow: 트랜잭션
        records: 멱등 키 저장소
        rules: 정리 작업 설정 값 (보관 일수)
    """

    def __init__(self, uow: UnitOfWork, records: IdempotencyRepository, rules: CleanupRulesSource) -> None:
        self._uow = uow
        self._records = records
        self._rules = rules

    def execute(self, today: date, now: datetime) -> dict[str, int]:
        """기준 시각보다 먼저 만든 기록을 지움.

        Args:
            today: 오늘 (한국 날짜, 이 단계는 쓰지 않음)
            now: 지금 시각

        Returns:
            건수 {deleted}
        """
        cutoff = now - timedelta(days=self._rules.current().idempotency_retention_days)
        with self._uow:
            deleted = self._records.delete_created_before(cutoff)
            self._uow.commit()
        return {DELETED: deleted}
