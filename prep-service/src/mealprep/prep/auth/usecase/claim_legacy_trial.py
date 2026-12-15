"""A06 v1.0 기기 체험 번호(`trial-{UUID}`)를 한 번만 새 토큰으로 옮김 (D-56)."""

from mealprep.common.time import Clock
from mealprep.prep.auth.domain.account import LEGACY_SUB_PATTERN
from mealprep.prep.auth.domain.errors import FeatureDisabledError, InvalidCredentialsError
from mealprep.prep.auth.usecase.interfaces import AccountRepository
from mealprep.prep.auth.usecase.token_session import AuthTokens, TokenSessionService
from mealprep.prep.shared.unit_of_work import UnitOfWork

NOT_FOUND_MESSAGE = "이전 체험 기록을 찾지 못했어요"


class ClaimLegacyTrialUseCase:
    """옛 체험 번호를 토큰으로 옮김 (번호 모양·없음·이미 옮김은 같은 401).

    Args:
        uow: 트랜잭션
        accounts: 계정 저장소
        tokens: 토큰·세션
        clock: 시계
        enabled: 옮김 기간인지 (`LEGACY_TRIAL_CLAIM_ENABLED`)
    """

    def __init__(
        self, uow: UnitOfWork, accounts: AccountRepository, tokens: TokenSessionService, clock: Clock, *, enabled: bool
    ) -> None:
        self._uow = uow
        self._accounts = accounts
        self._tokens = tokens
        self._clock = clock
        self._enabled = enabled

    def execute(self, legacy_sub: str) -> AuthTokens:
        """옮김.

        Args:
            legacy_sub: v1.0 기기 번호

        Returns:
            토큰 한 벌 (계정 종류 TRIAL 그대로)

        Raises:
            FeatureDisabledError: 옮김 기간이 끝남 (404)
            InvalidCredentialsError: 모양이 틀림·없음·이미 옮김
        """
        if not self._enabled:
            raise FeatureDisabledError()
        if LEGACY_SUB_PATTERN.fullmatch(legacy_sub) is None:
            raise InvalidCredentialsError(NOT_FOUND_MESSAGE)
        now = self._clock.now()
        with self._uow:
            account = self._accounts.claim_legacy(legacy_sub)
            if account is None:
                raise InvalidCredentialsError(NOT_FOUND_MESSAGE)
            result = self._tokens.start(account, now)
            self._uow.commit()
        return result
