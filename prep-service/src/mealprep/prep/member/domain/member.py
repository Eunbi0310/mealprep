"""회원과 가입 동의 (members 표, 데이터 설계 3-1).

- 회원은 첫 판 시작(P06) 때만 만들어짐 (결정 3). 이름·이메일·전화번호는 받지 않음 (SC2)
- 만 14세 이상 확인이 참이고 처리방침 판 번호가 있어야 가입됨 (SC3)
- 로그인 방법(카카오·구글)마다 sub가 달라 두 방법 가입은 다른 회원 (ADR-023)
- 알림 동의·기기 토큰은 회원 단위 한 곳 (P15). 안 받음이면 기기 토큰을 지우고 "물어봄" 표시는 늘 남김
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from mealprep.prep.member.domain.errors import ConsentRequiredError


class ConsentStatus(StrEnum):
    """예정일 알림 동의 상태."""

    NOT_ASKED = "NOT_ASKED"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"


@dataclass(frozen=True)
class NotificationConsent:
    """예정일 알림 동의 답 (members 칸 notification_status·device_token·notification_answered_at·notification_asked).

    Attributes:
        status: 받음·안 받음
        device_token: 기기 토큰 (받음일 때만 값)
        answered_at: 답한 때 (UTC)
        asked: 한 번이라도 물어봤는지 (늘 True)
    """

    status: ConsentStatus
    device_token: str | None
    answered_at: datetime
    asked: bool = True

    @classmethod
    def answer(cls, accepted: bool, device_token: str | None, now: datetime) -> NotificationConsent:
        """화면이 보낸 답으로 동의 값을 만듦.

        Args:
            accepted: 받음(True) / 안 받음(False)
            device_token: 기기 토큰. 안 받음이면 무시하고 지움
            now: 답한 때

        Returns:
            저장할 동의 값

        Raises:
            ValueError: 받음인데 기기 토큰이 비었을 때 (요청 검사가 먼저 400으로 막음)
        """
        if not accepted:
            return cls(status=ConsentStatus.DECLINED, device_token=None, answered_at=now)
        if device_token is None or not device_token.strip():
            raise ValueError("알림을 받으려면 기기 토큰이 필요함")
        return cls(status=ConsentStatus.ACCEPTED, device_token=device_token, answered_at=now)


@dataclass(frozen=True)
class SignupConsentRecord:
    """가입 때 받은 동의 값.

    Attributes:
        over14_confirmed: 만 14세 이상 확인
        privacy_policy_version: 본 개인정보 처리방침 판 번호
    """

    over14_confirmed: bool
    privacy_policy_version: str


@dataclass(frozen=True)
class Member:
    """회원.

    Attributes:
        member_id: 회원 번호 (저장 전 None)
        sub: 로그인 서비스 사용자 번호
        over14_confirmed: 만 14세 이상 확인
        privacy_policy_version: 동의한 처리방침 판 번호
        agreed_at: 동의한 때 (UTC)
        notification_status: 예정일 알림 동의 상태
    """

    member_id: int | None
    sub: str
    over14_confirmed: bool
    privacy_policy_version: str
    agreed_at: datetime
    notification_status: ConsentStatus = ConsentStatus.NOT_ASKED

    @property
    def id(self) -> int:
        """저장된 회원 번호.

        Raises:
            ValueError: 저장 전 회원
        """
        if self.member_id is None:
            raise ValueError("저장 전 회원")
        return self.member_id

    @classmethod
    def sign_up(cls, sub: str, consent: SignupConsentRecord | None, now: datetime) -> Member:
        """처음 보는 sub로 회원을 만듦.

        Args:
            sub: 사용자 번호
            consent: 요청에 온 동의 값
            now: 지금 시각 (동의한 때)

        Returns:
            저장 전 회원 (member_id None)

        Raises:
            ConsentRequiredError: 동의 값이 없거나 만 14세 확인이 거짓·처리방침 판 번호가 빔
        """
        if consent is None or not consent.over14_confirmed or not consent.privacy_policy_version.strip():
            raise ConsentRequiredError()
        return cls(
            member_id=None,
            sub=sub,
            over14_confirmed=True,
            privacy_policy_version=consent.privacy_policy_version,
            agreed_at=now,
        )
