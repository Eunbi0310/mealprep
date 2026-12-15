"""아침 작업 "챌린지 기간 끝남" 단계 (END_CHALLENGE_PERIOD, UFR-PREP-390, prep-worker 전용).

- 끝날이 지났는데(끝날 < 오늘) 끝남 기록이 없는 JOINED 참가마다 1줄을 남김 (몰아 돌아도 참가당 1개)
- 판이 안 묶임 → NOT_COMPLETED, 묶인 판이 이미 끝남 → COMPLETION_KEPT(완주 결과 그대로), 판 진행 중 →
  JUDGED_ON_PLAN_END (완주 판정은 판이 끝날 때 따로)
- 참가 하나 = 트랜잭션 하나. 예상 밖 실패는 그 참가만 `failed`로 세고 다음으로
"""

import logging
from datetime import date, datetime

from mealprep.prep.challenge.domain.challenge import decide_period_end
from mealprep.prep.challenge.usecase.interfaces import PeriodEndRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)

RECORDED = "recorded"
FAILED = "failed"


class EndChallengePeriodUseCase:
    """기간이 끝난 참가에 끝남 기록을 남김.

    Args:
        uow: 트랜잭션 (참가마다 새로 엶)
        repository: 끝남 기록 저장소
    """

    def __init__(self, uow: UnitOfWork, repository: PeriodEndRepository) -> None:
        self._uow = uow
        self._repository = repository

    def execute(self, today: date, now: datetime) -> dict[str, int]:
        """끝남 기록을 남김.

        Args:
            today: 오늘 (한국 날짜)
            now: 지금 시각 (쓰지 않음, 단계 모양 맞춤)

        Returns:
            건수 {recorded, failed}
        """
        counts = {RECORDED: 0, FAILED: 0}
        with self._uow:
            targets = list(self._repository.list_unrecorded(today))
        for target in targets:
            outcome = decide_period_end(target.plan_id is not None, target.plan_ended)
            try:
                with self._uow:
                    if self._repository.record(target.participation_id, outcome.value, target.challenge_end_date):
                        counts[RECORDED] += 1
                    self._uow.commit()
            except Exception:
                logger.exception(
                    "챌린지 기간 끝남 기록 실패",
                    extra={
                        "fields": {"event": "challenge_period_end_failed", "participationId": target.participation_id}
                    },
                )
                counts[FAILED] += 1
        return counts
