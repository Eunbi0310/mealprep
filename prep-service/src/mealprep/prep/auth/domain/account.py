"""계정 값과 규칙: 아이디·비밀번호·닉네임 검사, 로그인 잠금 판정 (dev-plan D-53·D-54).

- 아이디 `^[A-Za-z0-9_]{4,20}$` (소문자로 바꿔 저장·비교), 비밀번호 8 ~ 64자·영문과 숫자 함께·아이디와 다름,
  닉네임 `^[가-힣A-Za-z0-9]{2,10}$` (앞뒤 빈칸은 뗌, 겹쳐도 됨)
- 같은 아이디로 연달아 N번 틀리면 M분 잠금. 잠금이 풀린 뒤 첫 실패는 1번째로 다시 셈
"""

import re
from dataclasses import dataclass
from datetime import datetime, timedelta

from mealprep.common.errors import FieldError
from mealprep.prep.auth.domain.errors import AccountInputError
from mealprep.prep.member.domain.member import AccountType

LOGIN_ID_PATTERN = re.compile(r"^[A-Za-z0-9_]{4,20}$")
NICKNAME_PATTERN = re.compile(r"^[가-힣A-Za-z0-9]{2,10}$")
PASSWORD_MIN = 8
PASSWORD_MAX = 64
# v1.0 기기 체험 번호 모양 (A06이 옮길 수 있는 번호)
LEGACY_SUB_PATTERN = re.compile(r"^trial-[0-9a-f-]{36}$")
# 서버가 만드는 체험판 sub는 UUID(소문자·하이픈 36자)
TRIAL_SUB_PREFIX = "trial-"


@dataclass(frozen=True)
class SignupInput:
    """검사를 통과한 가입 값.

    Attributes:
        login_id: 소문자로 바꾼 아이디
        password: 비밀번호 (해시 전, 저장하지 않음)
        nickname: 앞뒤 빈칸을 뗀 닉네임
    """

    login_id: str
    password: str
    nickname: str

    @classmethod
    def validate(cls, login_id: str, password: str, nickname: str) -> SignupInput:
        """가입 값을 검사함. 틀린 칸을 모두 모아 한 번에 알림.

        Args:
            login_id: 아이디 (받은 그대로)
            password: 비밀번호
            nickname: 닉네임

        Returns:
            검사 통과한 값

        Raises:
            AccountInputError: 하나라도 규칙에 맞지 않음 (400 `VALIDATION_ERROR`, 입력 값은 오류에 넣지 않음)
        """
        errors: list[FieldError] = []
        if LOGIN_ID_PATTERN.fullmatch(login_id) is None:
            errors.append(FieldError(field="loginId", reason="영문·숫자·밑줄로 4 ~ 20자여야 해요"))
        errors.extend(cls._password_errors(login_id, password))
        trimmed = nickname.strip()
        if NICKNAME_PATTERN.fullmatch(trimmed) is None:
            errors.append(FieldError(field="nickname", reason="한글·영문·숫자로 2 ~ 10자여야 해요"))
        if errors:
            raise AccountInputError(errors)
        return cls(login_id=login_id.lower(), password=password, nickname=trimmed)

    @staticmethod
    def _password_errors(login_id: str, password: str) -> list[FieldError]:
        if not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
            return [FieldError(field="password", reason=f"{PASSWORD_MIN} ~ {PASSWORD_MAX}자여야 해요")]
        if not (any(c.isalpha() for c in password) and any(c.isdigit() for c in password)):
            return [FieldError(field="password", reason="영문과 숫자를 함께 넣어 주세요")]
        if password.lower() == login_id.lower():
            return [FieldError(field="password", reason="아이디와 다르게 정해 주세요")]
        return []


def normalize_login_id(login_id: str) -> str:
    """로그인 때 받은 아이디를 비교용으로 바꿈 (소문자, 앞뒤 빈칸 뗌).

    Args:
        login_id: 받은 아이디

    Returns:
        소문자 아이디
    """
    return login_id.strip().lower()


@dataclass(frozen=True)
class LoginLockPolicy:
    """로그인 실패 잠금 규칙.

    Attributes:
        max_failures: 잠기는 연속 실패 횟수
        lock_minutes: 잠금 분
    """

    max_failures: int
    lock_minutes: int

    def remaining_lock_seconds(self, locked_until: datetime | None, now: datetime) -> int:
        """지금 잠겨 있으면 남은 초.

        Args:
            locked_until: 잠금 끝 시각
            now: 지금

        Returns:
            남은 초 (잠겨 있지 않으면 0)
        """
        if locked_until is None or locked_until <= now:
            return 0
        return max(1, int((locked_until - now).total_seconds() + 0.999))

    def after_failure(
        self, failed_count: int, locked_until: datetime | None, now: datetime
    ) -> tuple[int, datetime | None]:
        """틀린 뒤 저장할 값.

        Args:
            failed_count: 지금까지 연속 실패 횟수
            locked_until: 지금 잠금 끝 시각
            now: 지금

        Returns:
            (새 실패 횟수, 새 잠금 끝 시각). 잠금이 풀린 뒤 첫 실패는 1번째로 다시 셈
        """
        previous = 0 if locked_until is not None and locked_until <= now else failed_count
        count = previous + 1
        if count >= self.max_failures:
            return count, now + timedelta(minutes=self.lock_minutes)
        return count, None


@dataclass(frozen=True)
class Account:
    """로그인에 쓰는 계정 값 (members 줄의 계정 칸).

    Attributes:
        member_id: 회원 번호
        sub: 사용자 번호 (토큰 sub)
        account_type: 계정 종류
        login_id: 아이디 (체험판은 None)
        nickname: 닉네임 (체험판은 None)
        password_hash: 비밀번호 해시 (체험판은 None)
        failed_login_count: 연속 실패 횟수
        locked_until: 잠금 끝 시각
    """

    member_id: int
    sub: str
    account_type: AccountType
    login_id: str | None
    nickname: str | None
    password_hash: str | None = None
    failed_login_count: int = 0
    locked_until: datetime | None = None

    @property
    def is_member(self) -> bool:
        """회원(MEMBER)인지."""
        return self.account_type is AccountType.MEMBER
