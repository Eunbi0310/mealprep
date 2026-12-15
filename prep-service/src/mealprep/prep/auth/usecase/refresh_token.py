"""A04 접근 토큰 다시 받기 (D-50): 갱신 토큰을 돌려 바꿈. 옛 값은 바로 못 씀."""

from datetime import timedelta

from mealprep.common.time import Clock
from mealprep.prep.auth.domain.errors import RefreshTokenInvalidError
from mealprep.prep.auth.usecase.interfaces import AccountRepository, RefreshTokenFactory, SessionRepository
from mealprep.prep.auth.usecase.token_session import AuthRules, AuthTokens, TokenSessionService
from mealprep.prep.shared.unit_of_work import UnitOfWork


class RefreshTokenUseCase:
    """쿠키의 갱신 토큰으로 새 토큰 한 벌을 줌.

    Args:
        uow: 트랜잭션
        accounts: 계정 저장소
        sessions: 세션 저장소
        refresh_tokens: 갱신 토큰 만들기
        tokens: 토큰·세션
        rules: 인증 설정 값
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        accounts: AccountRepository,
        sessions: SessionRepository,
        refresh_tokens: RefreshTokenFactory,
        tokens: TokenSessionService,
        rules: AuthRules,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._accounts = accounts
        self._sessions = sessions
        self._refresh_tokens = refresh_tokens
        self._tokens = tokens
        self._rules = rules
        self._clock = clock

    def execute(self, refresh_token: str | None) -> AuthTokens:
        """갱신함.

        Args:
            refresh_token: 쿠키 값 (없으면 None)

        Returns:
            새 토큰 한 벌 (새 갱신 토큰 포함)

        Raises:
            RefreshTokenInvalidError: 쿠키 없음·모름·만료·회원 없음
        """
        if not refresh_token:
            raise RefreshTokenInvalidError()
        now = self._clock.now()
        new_token = self._refresh_tokens.new_token()
        with self._uow:
            member_id = self._sessions.rotate(
                self._refresh_tokens.hash(refresh_token),
                self._refresh_tokens.hash(new_token),
                now,
                now + timedelta(days=self._rules.refresh_ttl_days),
            )
            account = self._accounts.find_by_member_id(member_id) if member_id is not None else None
            if account is None:
                raise RefreshTokenInvalidError()
            result = self._tokens.tokens_for(account, new_token, now)
            self._uow.commit()
        return result
