"""인증 칸 의존 조립 (요청마다 UnitOfWork 하나 = 트랜잭션 하나, 저장소들은 같은 UnitOfWork를 받음).

`PrepWiring`을 고치지 않고 따로 둠 (같이 일하는 갈래와 파일이 겹치지 않게, dev-plan 15-5).
"""

from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.common.web import CurrentUserDependency
from mealprep.prep.auth.domain.account import LoginLockPolicy
from mealprep.prep.auth.gateway.account_repository import SqlAlchemyAccountRepository
from mealprep.prep.auth.gateway.password_hasher import Argon2PasswordHasher
from mealprep.prep.auth.gateway.session_repository import SqlAlchemySessionRepository
from mealprep.prep.auth.gateway.token_issuer import Hs256AccessTokenIssuer, RandomRefreshTokenFactory
from mealprep.prep.auth.usecase.claim_legacy_trial import ClaimLegacyTrialUseCase
from mealprep.prep.auth.usecase.convert_trial import ConvertTrialUseCase
from mealprep.prep.auth.usecase.get_my_account import GetMyAccountUseCase
from mealprep.prep.auth.usecase.login import LoginUseCase
from mealprep.prep.auth.usecase.logout import LogoutUseCase
from mealprep.prep.auth.usecase.refresh_token import RefreshTokenUseCase
from mealprep.prep.auth.usecase.signup import SignupUseCase
from mealprep.prep.auth.usecase.start_trial import StartTrialUseCase
from mealprep.prep.auth.usecase.token_session import AuthRules, TokenSessionService
from mealprep.prep.profile.gateway.profile_repository import SqlAlchemyProfileRepository
from mealprep.prep.settings import PrepSettings
from mealprep.prep.shared.db import DatabaseSessionFactory, SqlAlchemyIdempotencyRepository, SqlAlchemyUnitOfWork
from mealprep.prep.shared.idempotency import IdempotentExecutor
from mealprep.prep.shared.web import IdempotencyKeyDependency


@dataclass(frozen=True)
class RefreshCookiePolicy:
    """갱신 토큰 쿠키 모양 (HttpOnly, SameSite=Strict, Path=/api/auth).

    Attributes:
        name: 쿠키 이름 (`AUTH_REFRESH_COOKIE_NAME`)
        secure: Secure 표시 (`AUTH_COOKIE_SECURE`)
    """

    name: str
    secure: bool

    PATH = "/api/auth"

    def set(self, response: object, token: str, max_age_seconds: int) -> None:
        """응답에 갱신 쿠키를 붙임."""
        response.set_cookie(  # type: ignore[attr-defined]
            self.name,
            token,
            max_age=max_age_seconds,
            path=self.PATH,
            secure=self.secure,
            httponly=True,
            samesite="strict",
        )

    def clear(self, response: object) -> None:
        """응답에 쿠키를 지우는 `Set-Cookie`를 붙임."""
        response.delete_cookie(  # type: ignore[attr-defined]
            self.name, path=self.PATH, secure=self.secure, httponly=True, samesite="strict"
        )


class AuthWiring:
    """인증 칸 의존 조립.

    Args:
        settings: prep 설정 (`AUTH_*`·`PASSWORD_HASH_*`)
        session_factory: 세션 공장
        clock: 시계
        current_user: 사용자 머리글 의존성 (P28·P29만 씀)

    Raises:
        ValueError: `AUTH_TOKEN_SECRET`이 없을 때
    """

    def __init__(
        self,
        settings: PrepSettings,
        session_factory: DatabaseSessionFactory,
        clock: Clock,
        current_user: CurrentUserDependency,
    ) -> None:
        if settings.auth_token_secret is None:
            raise ValueError("AUTH_TOKEN_SECRET이 필요함 (prep-service는 접근 토큰을 서명함, 32바이트 이상 무작위 값)")
        self._session_factory = session_factory
        self._clock = clock
        self._enabled_legacy = settings.legacy_trial_claim_enabled
        self._hasher = Argon2PasswordHasher(
            settings.password_hash_time_cost,
            settings.password_hash_memory_kib,
            settings.password_hash_parallelism,
            settings.password_hash_max_concurrent,
        )
        self._access_tokens = Hs256AccessTokenIssuer(
            settings.auth_token_secret.get_secret_value(),
            settings.auth_token_issuer,
            settings.auth_token_audience,
            settings.auth_access_token_ttl_seconds,
        )
        self._refresh_tokens = RandomRefreshTokenFactory()
        self._rules = AuthRules(settings.auth_refresh_token_ttl_days, settings.auth_max_sessions_per_member)
        self._lock_policy = LoginLockPolicy(settings.auth_login_max_failures, settings.auth_login_lock_minutes)
        self.cookie = RefreshCookiePolicy(settings.auth_refresh_cookie_name, settings.auth_cookie_secure)
        self.current_user = current_user
        self.idempotency_key = IdempotencyKeyDependency()

    def _uow(self) -> SqlAlchemyUnitOfWork:
        return SqlAlchemyUnitOfWork(self._session_factory)

    def _token_service(self, uow: SqlAlchemyUnitOfWork) -> TokenSessionService:
        return TokenSessionService(
            SqlAlchemySessionRepository(uow), self._access_tokens, self._refresh_tokens, self._rules
        )

    def signup(self) -> SignupUseCase:
        """A01 UseCase."""
        uow = self._uow()
        return SignupUseCase(uow, SqlAlchemyAccountRepository(uow), self._hasher, self._token_service(uow), self._clock)

    def login(self) -> LoginUseCase:
        """A02 UseCase."""
        uow = self._uow()
        return LoginUseCase(
            uow,
            SqlAlchemyAccountRepository(uow),
            self._hasher,
            self._token_service(uow),
            self._lock_policy,
            self._clock,
        )

    def start_trial(self) -> StartTrialUseCase:
        """A03 UseCase."""
        uow = self._uow()
        return StartTrialUseCase(uow, SqlAlchemyAccountRepository(uow), self._token_service(uow), self._clock)

    def refresh_token(self) -> RefreshTokenUseCase:
        """A04 UseCase."""
        uow = self._uow()
        return RefreshTokenUseCase(
            uow,
            SqlAlchemyAccountRepository(uow),
            SqlAlchemySessionRepository(uow),
            self._refresh_tokens,
            self._token_service(uow),
            self._rules,
            self._clock,
        )

    def logout(self) -> LogoutUseCase:
        """A05 UseCase."""
        uow = self._uow()
        return LogoutUseCase(uow, SqlAlchemySessionRepository(uow), self._refresh_tokens)

    def claim_legacy_trial(self) -> ClaimLegacyTrialUseCase:
        """A06 UseCase."""
        uow = self._uow()
        return ClaimLegacyTrialUseCase(
            uow,
            SqlAlchemyAccountRepository(uow),
            self._token_service(uow),
            self._clock,
            enabled=self._enabled_legacy,
        )

    def convert_trial(self) -> ConvertTrialUseCase:
        """P28 UseCase."""
        uow = self._uow()
        executor = IdempotentExecutor(uow, SqlAlchemyIdempotencyRepository(uow), self._clock)
        return ConvertTrialUseCase(executor, SqlAlchemyAccountRepository(uow), self._hasher, self._clock)

    def get_my_account(self) -> GetMyAccountUseCase:
        """P29 UseCase."""
        uow = self._uow()
        return GetMyAccountUseCase(uow, SqlAlchemyAccountRepository(uow), SqlAlchemyProfileRepository(uow))
