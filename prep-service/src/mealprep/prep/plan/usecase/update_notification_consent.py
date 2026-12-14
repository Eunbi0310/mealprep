"""P15 알림 동의 저장 (UFR-PREP-420, NFR-S3·NFR-N7).

- 받음: 동의·답한 때·기기 토큰 저장 → 아직 시작 안 한 다음 판 예정일이 있으면 하루 전 예약을 넣음
  (보낼 날이 오늘보다 앞이면 넣지 않음). 넣었을 때만 `remindersScheduled` = True
- 안 받음: 기기 토큰을 지우고 회원의 보내기 전 예약을 모두 취소함
- 어느 쪽이든 "물어봄" 표시를 남겨 다시 묻지 않음. PUT이라 같은 답을 다시 보내도 결과가 같음 (멱등 키 없음)
- 기기 토큰이 없는 기기는 화면이 이 API를 부르지 않음 (D-25). 받음인데 토큰이 없으면 요청 검사가 400으로 막음
"""

from dataclasses import dataclass

from mealprep.common.time import Clock, kst_date
from mealprep.prep.member.domain.member import ConsentStatus, NotificationConsent
from mealprep.prep.member.usecase.interfaces import MemberConsentRepository, MemberRepository
from mealprep.prep.plan.domain.notification import NotificationKind, NotificationPolicy
from mealprep.prep.plan.usecase.interfaces import NextScheduleRulesSource, ReminderReservationRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class UpdateNotificationConsentCommand:
    """알림 동의 저장 요청.

    Attributes:
        sub: 사용자 번호
        accepted: 받음(True) / 안 받음(False)
        device_token: 기기 토큰 (받음일 때만)
    """

    sub: str
    accepted: bool
    device_token: str | None


@dataclass(frozen=True)
class NotificationConsentResult:
    """저장 결과.

    Attributes:
        consent_status: 받음·안 받음
        reminders_scheduled: 이번에 예정일 알림을 예약했는지
    """

    consent_status: ConsentStatus
    reminders_scheduled: bool


class UpdateNotificationConsentUseCase:
    """알림 동의를 저장하고 예약을 맞춤.

    Args:
        uow: 트랜잭션
        members: 회원 저장소 (찾기·잠금)
        consents: 알림 동의 저장소
        reservations: 알림 예약 저장소
        rules: 다음 판 일정 설정 값 (며칠 전 알림)
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        consents: MemberConsentRepository,
        reservations: ReminderReservationRepository,
        rules: NextScheduleRulesSource,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._consents = consents
        self._reservations = reservations
        self._rules = rules
        self._clock = clock

    def execute(self, command: UpdateNotificationConsentCommand) -> NotificationConsentResult:
        """알림 동의를 저장함.

        Args:
            command: 요청

        Returns:
            저장 결과

        Raises:
            MemberNotFoundError: 회원 없음
        """
        days_before = self._rules.current().reminder_days_before
        with self._uow:
            member = self._members.require_by_sub(command.sub)
            self._members.lock(member.id)
            now = self._clock.now()
            consent = NotificationConsent.answer(command.accepted, command.device_token, now)
            self._consents.save_notification_consent(member.id, consent)
            scheduled = False
            if consent.status is ConsentStatus.ACCEPTED:
                scheduled = self._reserve_pending(member.id, kst_date(now), days_before)
            else:
                self._reservations.cancel_reserved_by_member(member.id)
            self._uow.commit()
        return NotificationConsentResult(consent_status=consent.status, reminders_scheduled=scheduled)

    def _reserve_pending(self, member_id: int, today, days_before: int) -> bool:
        pending = self._reservations.find_pending_schedule(member_id)
        if pending is None:
            return False
        send_date = NotificationPolicy.day_before_send_date(pending.scheduled_date, days_before)
        if not NotificationPolicy.can_reserve(send_date, today):
            return False
        return self._reservations.reserve_if_absent(
            member_id, pending.plan_id, NotificationKind.NEXT_PLAN_DAY_BEFORE, send_date
        )
