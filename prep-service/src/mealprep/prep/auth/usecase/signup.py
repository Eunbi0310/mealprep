"""A01 회원가입: 값 검사 → 비밀번호 해시 → 회원 줄 + 세션 한 트랜잭션 → 토큰 (UFR 가입, D-53)."""

import uuid
from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.auth.domain.account import SignupInput
from mealprep.prep.auth.domain.errors import LoginIdTakenError
from mealprep.prep.auth.usecase.interfaces import AccountRepository, PasswordHasher
from mealprep.prep.auth.usecase.token_session import AuthTokens, TokenSessionService
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class SignupCommand:
    """가입 요청.

    Attributes:
        login_id: 아이디 (받은 그대로)
        password: 비밀번호
        nickname: 닉네임
        privacy_policy_version: 처리방침 판 번호
    """

    login_id: str
    password: str
    nickname: str
    privacy_policy_version: str


class SignupUseCase:
    """회원을 만들고 바로 로그인시킴.

    Args:
        uow: 트랜잭션
        accounts: 계정 저장소
        hasher: 비밀번호 해시
        tokens: 토큰·세션
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        accounts: AccountRepository,
        hasher: PasswordHasher,
        tokens: TokenSessionService,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._accounts = accounts
        self._hasher = hasher
        self._tokens = tokens
        self._clock = clock

    def execute(self, command: SignupCommand) -> AuthTokens:
        """가입함.

        Args:
            command: 요청

        Returns:
            토큰 한 벌 (201)

        Raises:
            AccountInputError: 아이디·비밀번호·닉네임이 규칙에 맞지 않음 (회원 0줄)
            LoginIdTakenError: 이미 있는 아이디 (대소문자만 달라도)
        """
        valid = SignupInput.validate(command.login_id, command.password, command.nickname)
        password_hash = self._hasher.hash(valid.password)
        now = self._clock.now()
        with self._uow:
            account = self._accounts.add_member(
                sub=str(uuid.uuid4()),
                login_id=valid.login_id,
                password_hash=password_hash,
                nickname=valid.nickname,
                privacy_policy_version=command.privacy_policy_version,
                now=now,
            )
            if account is None:
                raise LoginIdTakenError()
            result = self._tokens.start(account, now)
            self._uow.commit()
        return result
