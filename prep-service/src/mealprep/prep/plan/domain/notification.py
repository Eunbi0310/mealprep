"""알림 예약·알림 기록·알림 고르기 규칙 (reminder_reservations·notification_records, 데이터 설계 3-16·3-17).

- 예약 상태 SENT = "알림 차례를 씀" (보냄·앱 안내로 대신함 모두). 실제 전달 결과는 알림 기록 상태 한 곳에만 둠
- 알림 기록은 보내기 전에 먼저 넣고 확정함 (회원 + 날짜 고유 = 하루 1회,
  같은 알림 두 번 0건이 놓침 0건보다 앞섬, NFR-N3)
- 고르기 규칙(NotificationPolicy)은 prep-service(예약)와 prep-worker(보내기)가 함께 씀 (P4)
- 문구는 정해 둔 권함 문구만 (후원·광고 0건, NFR-N5·N7). 광고성 여부 법률 검토 결과에 따라 바뀔 수 있음
"""

from dataclasses import dataclass
from datetime import date, timedelta
from enum import StrEnum

from mealprep.prep.member.domain.member import ConsentStatus


class NotificationKind(StrEnum):
    """알림 종류 (겹치면 앞의 것이 먼저: 예정일 하루 전 > 3일 쉼 > 저녁)."""

    NEXT_PLAN_DAY_BEFORE = "NEXT_PLAN_DAY_BEFORE"
    REST_3DAYS = "REST_3DAYS"
    EVENING_REMINDER = "EVENING_REMINDER"

    @property
    def priority(self) -> int:
        """작을수록 먼저 (하루 1회라 같은 날 겹치면 먼저 것만 보냄)."""
        return list(NotificationKind).index(self)


class ReservationStatus(StrEnum):
    """알림 예약 상태."""

    RESERVED = "RESERVED"
    CANCELLED = "CANCELLED"
    SENT = "SENT"


class FcmOutcome(StrEnum):
    """FCM 보내기 결과를 우리 말로 바꾼 4가지."""

    SENT = "SENT"
    GAVE_UP = "GAVE_UP"
    UNDELIVERABLE = "UNDELIVERABLE"
    NO_RESPONSE = "NO_RESPONSE"


class DeliveryStatus(StrEnum):
    """알림 기록 상태 (전달 결과)."""

    SENDING = "SENDING"
    SENT = "SENT"
    FAILED = "FAILED"
    UNDELIVERABLE = "UNDELIVERABLE"
    NO_RESPONSE = "NO_RESPONSE"
    APP_NOTICE = "APP_NOTICE"

    @classmethod
    def from_fcm(cls, outcome: FcmOutcome) -> DeliveryStatus:
        """FCM 결과 → 알림 기록 상태."""
        return {
            FcmOutcome.SENT: cls.SENT,
            FcmOutcome.GAVE_UP: cls.FAILED,
            FcmOutcome.UNDELIVERABLE: cls.UNDELIVERABLE,
            FcmOutcome.NO_RESPONSE: cls.NO_RESPONSE,
        }[outcome]


# 닿지 않은 알림 = 다음 접속 때 오늘 화면(P01) 앱 안내로 대신함 (NFR-A4, UFR-PREP-420)
APP_NOTICE_STATUSES = frozenset(
    {DeliveryStatus.FAILED, DeliveryStatus.UNDELIVERABLE, DeliveryStatus.NO_RESPONSE, DeliveryStatus.APP_NOTICE}
)


@dataclass(frozen=True)
class FcmSendResult:
    """FCM 보내기 결과.

    Attributes:
        outcome: 우리 말 결과
        message_id: FCM 메시지 번호 (보냄일 때만)
    """

    outcome: FcmOutcome
    message_id: str | None = None


@dataclass(frozen=True)
class FcmRetryRules:
    """FCM 다시 보내기 설정 값 (rule-config, 분명한 실패만 간격을 늘리며 다시 보냄).

    Attributes:
        max_retries: 첫 시도 뒤 다시 보내는 최대 횟수
        wait_seconds: 첫 대기 초 (지수로 늘어남)
        max_wait_seconds: 대기 상한 초
    """

    max_retries: int
    wait_seconds: float
    max_wait_seconds: float


@dataclass(frozen=True)
class NotificationMessage:
    """알림 문구와 누르면 열 화면.

    Attributes:
        text: 알림 문구 (정해 둔 권함 문구)
        open_screen: 누르면 열 화면 (uiux 10 오늘 화면 = `TODAY`)
    """

    text: str
    open_screen: str


@dataclass(frozen=True)
class NotificationCandidate:
    """보낼 후보 예약 하나 (예약 + 회원 동의 + 다음 판 시작 여부, 잠가 읽은 값).

    Attributes:
        reservation_id: 예약 번호
        member_id: 회원 번호
        plan_id: 지난 판 번호
        kind: 알림 종류
        send_date: 보낼 날 (한국 날짜)
        consent: 회원 알림 동의 상태
        device_token: 기기 토큰 (없으면 None)
        next_started: 이 판 뒤에 새 판을 이미 시작했는지
    """

    reservation_id: int
    member_id: int
    plan_id: int
    kind: NotificationKind
    send_date: date
    consent: ConsentStatus
    device_token: str | None
    next_started: bool


@dataclass(frozen=True)
class OutgoingNotification:
    """FcmGateway로 보낼 알림 하나.

    Attributes:
        record_id: 알림 기록 번호
        device_token: 기기 토큰
        kind: 알림 종류
        notice_date: 알림 날짜 (한국 날짜)
        message: 문구·열 화면
    """

    record_id: int
    device_token: str
    kind: NotificationKind
    notice_date: date
    message: NotificationMessage


class NotificationDecision(StrEnum):
    """후보 예약을 어떻게 할지 (아침 작업 건수 이름과 같음)."""

    SEND = "send"
    EXCLUDED = "excluded"
    NEXT_PLAN_STARTED = "nextPlanStarted"
    MISSED = "missed"

    @property
    def reservation_status(self) -> ReservationStatus:
        """이 판단 뒤 예약 상태 (보냄·지난 날은 차례 씀, 빼기는 취소)."""
        if self in (NotificationDecision.EXCLUDED, NotificationDecision.NEXT_PLAN_STARTED):
            return ReservationStatus.CANCELLED
        return ReservationStatus.SENT


_MESSAGES = {
    NotificationKind.NEXT_PLAN_DAY_BEFORE: NotificationMessage(text="내일 새 판을 시작해 볼까요?", open_screen="TODAY"),
    NotificationKind.REST_3DAYS: NotificationMessage(
        text="쉬어도 기록은 그대로예요. 1통만 기록해 볼까요?", open_screen="TODAY"
    ),
}


class NotificationPolicy:
    """알림 예약·고르기 규칙 한 곳."""

    @staticmethod
    def day_before_send_date(scheduled_date: date, days_before: int) -> date:
        """예정일 알림을 보낼 날.

        Args:
            scheduled_date: 다음 판 예정일
            days_before: 며칠 전 (설정 값, 1)

        Returns:
            보낼 날
        """
        return scheduled_date - timedelta(days=days_before)

    @staticmethod
    def can_reserve(send_date: date, today: date) -> bool:
        """보낼 날이 오늘 이후라 예약할 수 있는지 (지난 날은 앱 10 상태 C 예정일 안내로 대신).

        Args:
            send_date: 보낼 날
            today: 오늘 (한국 날짜)

        Returns:
            예약할 수 있으면 True
        """
        return send_date >= today

    @staticmethod
    def decide(candidate: NotificationCandidate, today: date) -> NotificationDecision:
        """후보 예약을 보낼지 정함.

        차례: 동의 없음·안 받음·기기 토큰 없음 → 빼기(취소), 새 판 이미 시작 → 빼기(취소),
        보낼 날 < 오늘 → 보내지 않고 차례만 씀 (밀린 날 몰아 처리해도 추가 알림 0건, NFR-PREP-065), 그 밖 → 보냄

        Args:
            candidate: 잠가 읽은 후보
            today: 오늘 (한국 날짜)

        Returns:
            판단
        """
        if candidate.consent is not ConsentStatus.ACCEPTED or not candidate.device_token:
            return NotificationDecision.EXCLUDED
        if candidate.next_started:
            return NotificationDecision.NEXT_PLAN_STARTED
        if candidate.send_date < today:
            return NotificationDecision.MISSED
        return NotificationDecision.SEND

    @staticmethod
    def message_for(kind: NotificationKind) -> NotificationMessage:
        """알림 종류의 정해 둔 문구.

        Args:
            kind: 예약으로 보내는 알림 종류 (예정일 하루 전·3일 쉼)

        Returns:
            문구·열 화면

        Raises:
            ValueError: 예약으로 보내지 않는 종류 (저녁 알림은 v1.1 저녁 작업)
        """
        if kind not in _MESSAGES:
            raise ValueError(f"예약으로 보내지 않는 알림 종류: {kind}")
        return _MESSAGES[kind]
