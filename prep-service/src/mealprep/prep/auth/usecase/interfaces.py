"""인증 칸 저장소·바깥 약속 (구현은 gateway).

- `AccountRepository`: members 줄의 계정 칸 (아이디·해시·닉네임·잠금)
- `SessionRepository`: auth_sessions (갱신 토큰의 SHA-256만)
- `PasswordHasher`: 비밀번호 해시 (argon2id)
- `AccessTokenIssuer`·`RefreshTokenFactory`: 접근 토큰(JWT HS256) 발급, 갱신 토큰 무작위 값·해시
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from mealprep.prep.auth.domain.account import Account


class AccountRepository(ABC):
    """계정 저장소 약속."""

    @abstractmethod
    def find_by_sub(self, sub: str) -> Account | None:
        """sub로 찾음 (없으면 None)."""

    @abstractmethod
    def find_by_member_id(self, member_id: int) -> Account | None:
        """회원 번호로 찾음 (없으면 None)."""

    @abstractmethod
    def find_by_login_id(self, login_id: str, *, for_update: bool = False) -> Account | None:
        """소문자 아이디로 찾음.

        Args:
            login_id: 소문자 아이디
            for_update: 줄을 잠금 (로그인 실패 횟수를 차례로 셈)

        Returns:
            계정, 없으면 None
        """

    @abstractmethod
    def add_member(
        self,
        *,
        sub: str,
        login_id: str,
        password_hash: str,
        nickname: str,
        privacy_policy_version: str,
        now: datetime,
    ) -> Account | None:
        """회원(MEMBER) 줄을 넣음. 아이디가 이미 있으면 넣지 않음.

        Returns:
            넣은 계정, 아이디가 겹쳐 넣지 못했으면 None
        """

    @abstractmethod
    def add_trial(self, *, sub: str, privacy_policy_version: str, now: datetime) -> Account:
        """체험판(TRIAL) 줄을 넣음."""

    @abstractmethod
    def convert_to_member(
        self, *, member_id: int, login_id: str, password_hash: str, nickname: str, now: datetime
    ) -> bool:
        """체험판 줄에 계정 칸을 채워 회원으로 바꿈 (같은 줄, 기록 그대로).

        Returns:
            바꿨으면 True, 아이디가 겹치면 False

        Raises:
            AlreadyMemberError: 이미 회원인 줄
        """

    @abstractmethod
    def record_login_failure(self, member_id: int, failed_count: int, locked_until: datetime | None) -> None:
        """로그인 실패 횟수·잠금 끝을 저장함."""

    @abstractmethod
    def record_login_success(self, member_id: int) -> None:
        """실패 횟수를 0으로, 잠금을 지움."""

    @abstractmethod
    def claim_legacy(self, sub: str) -> Account | None:
        """`legacy_claimable`인 v1.0 체험 줄을 한 번만 옮김 (표시를 거짓으로).

        Returns:
            옮긴 계정, 옮길 수 없으면 None
        """


class SessionRepository(ABC):
    """로그인 세션 저장소 약속 (갱신 토큰의 SHA-256만)."""

    @abstractmethod
    def add(self, member_id: int, token_hash: str, now: datetime, expires_at: datetime) -> None:
        """세션을 넣음."""

    @abstractmethod
    def trim_oldest(self, member_id: int, keep: int) -> None:
        """가장 최근에 쓴 `keep`개만 남기고 오래된 세션을 지움."""

    @abstractmethod
    def rotate(self, old_hash: str, new_hash: str, now: datetime, expires_at: datetime) -> int | None:
        """만료 전 세션의 갱신 토큰 해시를 새 값으로 바꾸고 만료를 늘림 (한 문장, 옛 값은 바로 못 씀).

        Returns:
            회원 번호, 없거나 만료면 None
        """

    @abstractmethod
    def delete_by_hash(self, token_hash: str) -> None:
        """그 해시의 세션을 지움 (없어도 됨)."""


class PasswordHasher(ABC):
    """비밀번호 해시 약속."""

    @abstractmethod
    def hash(self, password: str) -> str:
        """해시를 만듦 (소금 포함 문자열)."""

    @abstractmethod
    def verify(self, password_hash: str, password: str) -> bool:
        """맞는지 확인함 (해시가 깨졌어도 예외 없이 False)."""

    @abstractmethod
    def burn_time(self, password: str) -> None:
        """없는 아이디일 때 해시 계산 한 번의 시간을 맞춤."""


@dataclass(frozen=True)
class IssuedAccessToken:
    """발급한 접근 토큰.

    Attributes:
        token: JWT 문자열
        expires_in: 남은 초
    """

    token: str
    expires_in: int


class AccessTokenIssuer(ABC):
    """접근 토큰 발급 약속."""

    @abstractmethod
    def issue(self, sub: str, now: datetime) -> IssuedAccessToken:
        """접근 토큰을 만듦."""


class RefreshTokenFactory(ABC):
    """갱신 토큰 약속 (무작위 값과 저장용 해시)."""

    @abstractmethod
    def new_token(self) -> str:
        """무작위 갱신 토큰 (32바이트, base64url)."""

    @abstractmethod
    def hash(self, token: str) -> str:
        """저장용 SHA-256 16진수 64자."""
