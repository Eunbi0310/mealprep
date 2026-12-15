"""P28 체험판을 회원으로 바꾸기 (A-3): 같은 회원 줄에 계정 칸을 채워 판·체크 기록이 그대로 이어짐."""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.common.time import Clock
from mealprep.prep.auth.domain.account import SignupInput
from mealprep.prep.auth.domain.errors import AlreadyMemberError, LoginIdTakenError
from mealprep.prep.auth.usecase.interfaces import AccountRepository, PasswordHasher
from mealprep.prep.auth.usecase.token_session import AccountSummary
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "convertTrialToMember"
OK = 200


@dataclass(frozen=True)
class ConvertTrialCommand:
    """전환 요청.

    Attributes:
        sub: 사용자 번호 (진입점이 확인한 토큰에서)
        idempotency_key: 멱등 키
        login_id: 아이디
        password: 비밀번호
        nickname: 닉네임
    """

    sub: str
    idempotency_key: str
    login_id: str
    password: str
    nickname: str


def _to_summary(account: AccountSummary) -> Mapping[str, Any]:
    return {"account_type": account.account_type, "login_id": account.login_id, "nickname": account.nickname}


def _from_summary(summary: Mapping[str, Any]) -> AccountSummary:
    return AccountSummary(summary["account_type"], summary["login_id"], summary["nickname"])


class ConvertTrialUseCase:
    """체험판을 회원으로 바꿈.

    Args:
        executor: 멱등 키 한 트랜잭션
        accounts: 계정 저장소
        hasher: 비밀번호 해시
        clock: 시계
    """

    def __init__(
        self, executor: IdempotentExecutor, accounts: AccountRepository, hasher: PasswordHasher, clock: Clock
    ) -> None:
        self._executor = executor
        self._accounts = accounts
        self._hasher = hasher
        self._clock = clock

    def execute(self, command: ConvertTrialCommand) -> IdempotentResult[AccountSummary]:
        """바꿈.

        Args:
            command: 요청

        Returns:
            바뀐 계정 요약 (같은 키 다시면 처음 결과, already_applied 참)

        Raises:
            AccountInputError: 값이 규칙에 맞지 않음
            MemberNotFoundError: 회원 줄 없음 (탈퇴 뒤 남은 토큰)
            AlreadyMemberError: 이미 회원
            LoginIdTakenError: 아이디가 이미 있음
        """
        valid = SignupInput.validate(command.login_id, command.password, command.nickname)
        password_hash = self._hasher.hash(valid.password)
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=OK,
            action=lambda: self._convert(command.sub, valid, password_hash),
            to_summary=_to_summary,
            from_summary=_from_summary,
        )

    def _convert(self, sub: str, valid: SignupInput, password_hash: str) -> AccountSummary:
        account = self._accounts.find_by_sub(sub)
        if account is None:
            raise MemberNotFoundError()
        if account.is_member:
            raise AlreadyMemberError()
        changed = self._accounts.convert_to_member(
            member_id=account.member_id,
            login_id=valid.login_id,
            password_hash=password_hash,
            nickname=valid.nickname,
            now=self._clock.now(),
        )
        if not changed:
            raise LoginIdTakenError()
        return AccountSummary("MEMBER", valid.login_id, valid.nickname)
