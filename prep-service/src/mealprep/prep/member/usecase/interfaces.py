"""회원 칸 저장소·바깥 약속 (구현은 gateway).

- `MemberRepository`: 모든 입구가 sub → 회원 번호를 찾는 곳
- `MemberConsentRepository`: 알림 동의·기기 토큰 저장 (P15)
- `MemberWithdrawalRepository`·`PendingCleanupRepository`·`CognitoGateway`: 탈퇴(P16)와 아침 작업 탈퇴 뒷정리
- `CleanupRulesSource`: 정리 작업이 쓰는 설정 값 (멱등 키 보관 일수, 뒷정리 경고 일수)
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.member.domain.member import Member, NotificationConsent
from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult, PendingCleanup


class MemberRepository(ABC):
    """회원 저장소 약속 (모든 입구가 sub → 회원 번호를 이것으로 찾음)."""

    @abstractmethod
    def find_by_sub(self, sub: str) -> Member | None:
        """sub로 회원을 찾음.

        Args:
            sub: 사용자 번호

        Returns:
            회원, 없으면 None
        """

    @abstractmethod
    def add_if_absent(self, member: Member) -> Member | None:
        """회원을 넣음. 같은 sub가 이미 있으면 넣지 않음 (동시 첫 가입 대비).

        Args:
            member: 저장 전 회원

        Returns:
            넣은 회원(번호 채움), 이미 있어 넣지 않았으면 None
        """

    @abstractmethod
    def lock(self, member_id: int) -> None:
        """회원 줄을 잠금 (같은 회원의 판 시작이 겹칠 때 차례로 처리, 데이터 설계 7장).

        Args:
            member_id: 회원 번호
        """

    def require_by_sub(self, sub: str) -> Member:
        """sub로 회원을 찾고 없으면 401.

        Args:
            sub: 사용자 번호

        Returns:
            회원

        Raises:
            MemberNotFoundError: 회원이 없을 때 (401 `MEMBER_NOT_FOUND`)
        """
        member = self.find_by_sub(sub)
        if member is None:
            raise MemberNotFoundError()
        return member


class MemberConsentRepository(ABC):
    """알림 동의 저장 약속 (회원 줄 한 곳, P15)."""

    @abstractmethod
    def save_notification_consent(self, member_id: int, consent: NotificationConsent) -> None:
        """동의 여부·답한 때·기기 토큰·"물어봄" 표시를 갈아 끼움.

        Args:
            member_id: 회원 번호
            consent: 동의 답
        """


class MemberWithdrawalRepository(ABC):
    """탈퇴 지우기 약속 (한 트랜잭션, 데이터 설계 결정 6)."""

    @abstractmethod
    def erase_member(self, member_id: int) -> None:
        """회원 줄을 지워 개인 기록을 모두 지움 (판·통·이력·결과·까닭·기준·열람·알림 예약·알림 기록·챌린지 참가).

        Args:
            member_id: 회원 번호
        """

    @abstractmethod
    def erase_idempotency_records(self, sub: str) -> int:
        """이 sub의 멱등 키 기록을 지움 (회원 번호가 아닌 sub로 묶여 CASCADE 밖).

        Args:
            sub: 사용자 번호

        Returns:
            지운 줄 수
        """


class PendingCleanupRepository(ABC):
    """탈퇴 뒷정리 대기 약속 (pending_cleanups)."""

    @abstractmethod
    def add_if_absent(self, sub: str, now: datetime) -> int:
        """대기 줄을 넣음. 같은 sub가 이미 있으면 그 줄을 씀 (다시 부른 탈퇴).

        Args:
            sub: 사용자 번호
            now: 남긴 때

        Returns:
            대기 줄 번호
        """

    @abstractmethod
    def exists_by_sub(self, sub: str) -> bool:
        """그 sub의 대기 줄이 있는지 (탈퇴 표시를 겸함, D-43).

        Args:
            sub: 사용자 번호

        Returns:
            대기 줄이 있으면 True
        """

    @abstractmethod
    def list_all(self) -> list[PendingCleanup]:
        """남은 대기 줄 전부 (줄 번호 오름차순).

        Returns:
            대기 줄 목록
        """

    @abstractmethod
    def record_attempt(self, cleanup_id: int, now: datetime) -> None:
        """시도 횟수 + 1, 마지막 시도 때를 남김.

        Args:
            cleanup_id: 대기 줄 번호
            now: 시도한 때
        """

    @abstractmethod
    def delete(self, cleanup_id: int) -> None:
        """대기 줄을 지움 (계정 지우기 끝남).

        Args:
            cleanup_id: 대기 줄 번호
        """


class CognitoGateway(ABC):
    """Cognito 계정 지우기 약속 (트랜잭션 밖에서 부름, T8)."""

    @abstractmethod
    def delete_user(self, sub: str) -> CognitoDeleteResult:
        """sub의 Cognito 계정을 지움. 바깥 오류는 예외 대신 결과로 돌려줌.

        Args:
            sub: Cognito 사용자 번호

        Returns:
            지움 / 이미 없음 / 실패
        """


@dataclass(frozen=True)
class CleanupRules:
    """정리 작업 설정 값.

    Attributes:
        idempotency_retention_days: 멱등 키 기록 보관 일수
        withdrawal_cleanup_stale_days: 탈퇴 뒷정리 대기 경고 일수
        withdrawal_marker_hold_minutes: Cognito 지움 뒤에도 대기 줄(탈퇴 표시)을 남겨 둘 분 (접근 토큰 유효 시간, D-43)
    """

    idempotency_retention_days: int
    withdrawal_cleanup_stale_days: int
    withdrawal_marker_hold_minutes: int


class CleanupRulesSource(ABC):
    """지금 정리 작업 설정 값을 주는 약속."""

    @abstractmethod
    def current(self) -> CleanupRules:
        """지금 설정 값.

        Returns:
            정리 작업 설정 값 (공급처 실패 때는 마지막으로 읽은 값)
        """
