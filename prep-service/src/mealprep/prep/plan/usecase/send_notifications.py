"""아침 작업 3단계 "알림 보내기" (SEND_NOTIFICATIONS, UFR-PREP-425·430, NFR-N3·NFR-A4).

0. 지난 실행에서 "보내는 중"으로 멈춘 기록 → 다시 보내지 않고 "앱 안내"로 고침 (닿았을 수 있음, 중복 0 > 놓침 0)
1. 보낼 날이 오늘이거나 지난 보내기 전 예약을 회원 차례(같은 회원은 먼저 보낼 종류부터)로 하나씩:
   - 잠가 읽고 다시 확인: 동의 없음·토큰 없음·다음 판 시작 → 취소, 지난 날 → 보내지 않고 차례만 씀
   - "보내는 중" 기록을 먼저 넣음 (회원 + 날짜 고유). 이미 있으면 오늘 알림은 끝났으므로 예약 차례만 씀
   - 예약 SENT와 기록을 함께 확정한 뒤 트랜잭션 밖에서 FCM으로 보냄 → 새 트랜잭션에서 전달 결과를 남김
2. 닿지 않은 결과(끝내 실패·받을 수 없음·응답 없음)는 다음 접속 때 오늘 화면 앱 안내로 대신 보임 (P01)
- 예약 하나 처리 중 예상 밖 오류는 그 예약만 `failed`로 세고 다음 예약으로 (job_records에 단계 실패로 남음)
- 저녁 알림은 v1.1 저녁 작업 (D-34)
"""

import logging
from datetime import date, datetime

from mealprep.common.time import Clock
from mealprep.prep.plan.domain.notification import (
    DeliveryStatus,
    FcmOutcome,
    NotificationDecision,
    NotificationPolicy,
    OutgoingNotification,
    ReservationStatus,
)
from mealprep.prep.plan.usecase.interfaces import (
    FcmGateway,
    NotificationRecordRepository,
    ReminderReservationRepository,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)

STALE_RECOVERED = "staleRecovered"
ALREADY_NOTIFIED = "alreadyNotified"
FAILED = "failed"
_OUTCOME_COUNTS = {
    FcmOutcome.SENT: "sent",
    FcmOutcome.GAVE_UP: "gaveUp",
    FcmOutcome.UNDELIVERABLE: "undeliverable",
    FcmOutcome.NO_RESPONSE: "noResponse",
}
_DECISION_COUNTS = {
    NotificationDecision.EXCLUDED: "excluded",
    NotificationDecision.NEXT_PLAN_STARTED: "nextPlanStarted",
    NotificationDecision.MISSED: "missed",
}


def _empty_counts() -> dict[str, int]:
    names = [STALE_RECOVERED, *_OUTCOME_COUNTS.values(), *_DECISION_COUNTS.values(), ALREADY_NOTIFIED, FAILED]
    return dict.fromkeys(names, 0)


class SendNotificationsUseCase:
    """예약된 알림을 하루 1회 규칙으로 보냄.

    Args:
        uow: 트랜잭션 (예약마다 새로 엶)
        reservations: 알림 예약 저장소
        records: 알림 기록 저장소
        fcm: FCM 알림 보내기
        clock: 시계 (전달 결과 남긴 때)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        reservations: ReminderReservationRepository,
        records: NotificationRecordRepository,
        fcm: FcmGateway,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._reservations = reservations
        self._records = records
        self._fcm = fcm
        self._clock = clock

    def execute(self, today: date, now: datetime) -> dict[str, int]:
        """오늘 보낼 알림을 보냄.

        Args:
            today: 오늘 (한국 날짜)
            now: 이번 실행 시각 (이보다 먼저 넣은 "보내는 중"은 멈춘 것)

        Returns:
            건수 {staleRecovered, sent, gaveUp, undeliverable, noResponse, excluded, nextPlanStarted, missed,
            alreadyNotified, failed}
        """
        counts = _empty_counts()
        with self._uow:
            counts[STALE_RECOVERED] = self._records.recover_stale_sending(now, now)
            due_ids = self._reservations.find_due_ids(today)
            self._uow.commit()
        for reservation_id in due_ids:
            try:
                name = self._process(reservation_id, today, now)
            except Exception:
                # 이 예약만 실패로 세고 다음 예약으로 (원인은 로그, 예약이 RESERVED로 남으면 다음 실행 때 다시)
                logger.exception(
                    "알림 예약 처리 실패",
                    extra={"fields": {"event": "notification_send_failed", "reservationId": reservation_id}},
                )
                name = FAILED
            if name is not None:
                counts[name] += 1
        return counts

    def _process(self, reservation_id: int, today: date, now: datetime) -> str | None:
        with self._uow:
            candidate = self._reservations.lock_candidate(reservation_id)
            if candidate is None:
                # 겹친 실행이 이미 처리함
                return None
            decision = NotificationPolicy.decide(candidate, today)
            if decision is not NotificationDecision.SEND:
                self._reservations.mark(reservation_id, decision.reservation_status)
                self._uow.commit()
                return _DECISION_COUNTS[decision]
            record_id = self._records.insert_sending(candidate.member_id, today, candidate.kind, reservation_id, now)
            self._reservations.mark(reservation_id, ReservationStatus.SENT)
            self._uow.commit()
        if record_id is None:
            return ALREADY_NOTIFIED
        outgoing = OutgoingNotification(
            record_id=record_id,
            device_token=candidate.device_token,
            kind=candidate.kind,
            notice_date=today,
            message=NotificationPolicy.message_for(candidate.kind),
        )
        result = self._fcm.send(outgoing)
        with self._uow:
            self._records.finish(record_id, DeliveryStatus.from_fcm(result.outcome), self._clock.now())
            self._uow.commit()
        return _OUTCOME_COUNTS[result.outcome]
