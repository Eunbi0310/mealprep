"""A02 로그인·A07 계정 확인 (D-54): 같은 아이디로 연달아 틀리면 잠금. 없는 아이디·틀린 비밀번호는 같은 401."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from mealprep.common.time import Clock
from mealprep.prep.auth.domain.account import Account, LoginLockPolicy, normalize_login_id
from mealprep.prep.auth.domain.errors import InvalidCredentialsError, LoginLockedError
from mealprep.prep.auth.usecase.interfaces import AccountRepository, PasswordHasher
from mealprep.prep.auth.usecase.token_session import AuthTokens, TokenSessionService
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class LoginCommand:
    """로그인 요청.

    Attributes:
        login_id: 아이디 (받은 그대로, 소문자로 바꿔 찾음)
        password: 비밀번호
    """

    login_id: str
    password: str


class LoginUseCase:
    """아이디·비밀번호로 로그인시킴.

    Args:
        uow: 트랜잭션
        accounts: 계정 저장소
        hasher: 비밀번호 해시
        tokens: 토큰·세션
        lock_policy: 잠금 규칙
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        accounts: AccountRepository,
        hasher: PasswordHasher,
        tokens: TokenSessionService,
        lock_policy: LoginLockPolicy,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._accounts = accounts
        self._hasher = hasher
        self._tokens = tokens
        self._lock_policy = lock_policy
        self._clock = clock

    def execute(self, command: LoginCommand) -> AuthTokens:
        """로그인함.

        Args:
            command: 요청

        Returns:
            토큰 한 벌

        Raises:
            LoginLockedError: 잠금 중 (맞는 비밀번호여도)
            InvalidCredentialsError: 없는 아이디 또는 틀린 비밀번호 (틀린 횟수는 확정해 둠)
        """
        return self._verified(command, self._tokens.start)

    def check(self, command: LoginCommand) -> None:
        """아이디·비밀번호가 맞는지만 봄 (A07). 세션·토큰을 만들지 않고, 틀린 횟수·잠금은 로그인과 똑같이 셈.

        Args:
            command: 요청

        Raises:
            LoginLockedError: 잠금 중 (맞는 비밀번호여도)
            InvalidCredentialsError: 없는 아이디 또는 틀린 비밀번호
        """
        self._verified(command, lambda _account, _now: None)

    def _verified[T](self, command: LoginCommand, on_success: Callable[[Account, datetime], T]) -> T:
        login_id = normalize_login_id(command.login_id)
        now = self._clock.now()
        with self._uow:
            account = self._accounts.find_by_login_id(login_id, for_update=True)
            if account is None or account.password_hash is None:
                self._hasher.burn_time(command.password)
                raise InvalidCredentialsError()
            remaining = self._lock_policy.remaining_lock_seconds(account.locked_until, now)
            if remaining > 0:
                raise LoginLockedError(remaining)
            if self._hasher.verify(account.password_hash, command.password):
                if account.failed_login_count or account.locked_until is not None:
                    self._accounts.record_login_success(account.member_id)
                result = on_success(account, now)
                self._uow.commit()
                return result
            count, locked_until = self._lock_policy.after_failure(account.failed_login_count, account.locked_until, now)
            self._accounts.record_login_failure(account.member_id, count, locked_until)
            self._uow.commit()
        raise InvalidCredentialsError()
