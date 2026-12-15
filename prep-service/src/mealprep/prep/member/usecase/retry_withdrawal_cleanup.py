"""아침 작업 4단계 "탈퇴 뒷정리 다시 하기" (RETRY_WITHDRAWAL_CLEANUP, NFR-S4).

- 남은 뒷정리 대기(sub)마다 Cognito 계정 지우기. 지움·이미 없음이고 처음 남긴 지 설정 분(가정 60분)이 지났으면
  줄을 지움 (줄은 탈퇴 표시를 겸함, D-43). 그 밖에는 시도 횟수·마지막 시도 때만 남기고 다음 날 다시.
  개인 기록은 이미 없음
- 처음 남긴 때부터 설정 일수(가정 7일)보다 오래 남으면 경고 로그 "탈퇴 뒷정리 오래 남음" (sub 대신 줄 번호만)
- v1.1: 같은 sub의 사진 폴더도 지움 (없으면 성공). 폴더 지우기가 실패하면 줄을 지우지 않고 다음 날 다시
- 줄 하나 = 트랜잭션 하나. 저장소 오류 같은 예상 밖 실패는 그 줄만 `failed`로 세고 다음 줄로
"""

import logging
from datetime import date, datetime

from mealprep.prep.challenge.usecase.interfaces import PhotoFolderEraser
from mealprep.prep.member.domain.pending_cleanup import PendingCleanup
from mealprep.prep.member.usecase.interfaces import (
    CleanupRules,
    CleanupRulesSource,
    CognitoGateway,
    PendingCleanupRepository,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)

DELETED = "deleted"
KEPT = "kept"
FAILED = "failed"


class RetryWithdrawalCleanupUseCase:
    """남은 탈퇴 뒷정리를 다시 함.

    Args:
        uow: 트랜잭션 (줄마다 새로 엶)
        cleanups: 뒷정리 대기 저장소
        cognito: Cognito 계정 지우기
        rules: 정리 작업 설정 값 (경고 일수)
        photos: 사진 폴더 지우기 (없으면 폴더를 지우지 않음)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        cleanups: PendingCleanupRepository,
        cognito: CognitoGateway,
        rules: CleanupRulesSource,
        *,
        photos: PhotoFolderEraser | None = None,
    ) -> None:
        self._uow = uow
        self._cleanups = cleanups
        self._cognito = cognito
        self._rules = rules
        self._photos = photos

    def execute(self, today: date, now: datetime) -> dict[str, int]:
        """대기 줄마다 다시 지움.

        Args:
            today: 오늘 (한국 날짜, 이 단계는 쓰지 않음)
            now: 지금 시각 (마지막 시도 때)

        Returns:
            건수 {deleted, kept, failed}
        """
        counts = {DELETED: 0, KEPT: 0, FAILED: 0}
        rules = self._rules.current()
        with self._uow:
            pending = self._cleanups.list_all()
        for item in pending:
            try:
                counts[self._retry_one(item, now, rules)] += 1
            except Exception:
                # 이 줄만 실패로 세고 다음 줄로 (원인은 로그, 다음 실행 때 다시)
                logger.exception(
                    "탈퇴 뒷정리 처리 실패",
                    extra={"fields": {"event": "withdrawal_cleanup_failed", "cleanupId": item.cleanup_id}},
                )
                counts[FAILED] += 1
        return counts

    def _retry_one(self, item: PendingCleanup, now: datetime, rules: CleanupRules) -> str:
        result = self._cognito.delete_user(item.sub)
        photos_gone = self._photos is None or self._photos.erase_folder(item.sub)
        release = result.is_gone and photos_gone and item.can_release(now, rules.withdrawal_marker_hold_minutes)
        with self._uow:
            if release:
                self._cleanups.delete(item.cleanup_id)
            else:
                self._cleanups.record_attempt(item.cleanup_id, now)
            self._uow.commit()
        if release:
            return DELETED
        if not (result.is_gone and photos_gone):
            self._warn_if_stale(item, now, rules.withdrawal_cleanup_stale_days)
        return KEPT

    @staticmethod
    def _warn_if_stale(item: PendingCleanup, now: datetime, stale_days: int) -> None:
        if item.is_stale(now, stale_days):
            logger.warning(
                "탈퇴 뒷정리 오래 남음",
                extra={
                    "fields": {
                        "event": "withdrawal_cleanup_stale",
                        "cleanupId": item.cleanup_id,
                        "attemptCount": item.attempt_count + 1,
                    }
                },
            )
