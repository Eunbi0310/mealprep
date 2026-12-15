"""회원과 가입 동의 (members 표, 데이터 설계 3-1).

- v1.1: 회원은 `prep/auth`(A01·A03)가 만듦. sub는 서버가 만든 값이고 계정 종류는 체험판(TRIAL)·회원(MEMBER). 이메일·
  전화번호는 받지 않음 (SC2)
- 만 14세 확인은 받지 않음 (K-1). 처리방침 판 번호만 있으면 됨. 옛 `over14Confirmed` 값은 보내도 무시 (D-59)
- 알림 동의·기기 토큰은 회원 단위 한 곳 (P15). 안 받음이면 기기 토큰을 지우고 "물어봄" 표시는 늘 남김
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum


class AccountType(StrEnum):
    """계정 종류 (members.account_type)."""

    TRIAL = "TRIAL"
    MEMBER = "MEMBER"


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
class Member:
    """회원.

    Attributes:
        member_id: 회원 번호 (저장 전 None)
        sub: 서버가 만든 사용자 번호
        privacy_policy_version: 동의한 처리방침 판 번호
        agreed_at: 동의한 때 (UTC)
        notification_status: 예정일 알림 동의 상태
        account_type: 계정 종류 (체험판·회원)
    """

    member_id: int | None
    sub: str
    privacy_policy_version: str
    agreed_at: datetime
    notification_status: ConsentStatus = ConsentStatus.NOT_ASKED
    account_type: AccountType = AccountType.TRIAL

    @property
    def id(self) -> int:
        """저장된 회원 번호.

        Raises:
            ValueError: 저장 전 회원
        """
        if self.member_id is None:
            raise ValueError("저장 전 회원")
        return self.member_id
