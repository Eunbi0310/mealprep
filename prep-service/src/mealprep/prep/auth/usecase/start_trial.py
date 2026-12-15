"""A03 체험판으로 진행: 아이디·비밀번호 없이 TRIAL 계정 + 세션 (D-55). sub는 서버가 만든 UUID."""

import uuid

from mealprep.common.time import Clock
from mealprep.prep.auth.usecase.interfaces import AccountRepository
from mealprep.prep.auth.usecase.token_session import AuthTokens, TokenSessionService
from mealprep.prep.shared.unit_of_work import UnitOfWork


class StartTrialUseCase:
    """체험판 계정을 만들고 로그인시킴.

    Args:
        uow: 트랜잭션
        accounts: 계정 저장소
        tokens: 토큰·세션
        clock: 시계
    """

    def __init__(self, uow: UnitOfWork, accounts: AccountRepository, tokens: TokenSessionService, clock: Clock) -> None:
        self._uow = uow
        self._accounts = accounts
        self._tokens = tokens
        self._clock = clock

    def execute(self, privacy_policy_version: str) -> AuthTokens:
        """체험판을 시작함.

        Args:
            privacy_policy_version: 처리방침 판 번호

        Returns:
            토큰 한 벌 (201)
        """
        now = self._clock.now()
        with self._uow:
            account = self._accounts.add_trial(
                sub=str(uuid.uuid4()), privacy_policy_version=privacy_policy_version, now=now
            )
            result = self._tokens.start(account, now)
            self._uow.commit()
        return result
