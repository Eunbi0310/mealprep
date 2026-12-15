"""토큰 한 벌(접근 토큰 + 갱신 토큰) 발급과 세션 저장. 가입·로그인·체험판·옮기기·갱신이 함께 씀."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from mealprep.prep.auth.domain.account import Account
from mealprep.prep.auth.usecase.interfaces import (
    AccessTokenIssuer,
    RefreshTokenFactory,
    SessionRepository,
)


@dataclass(frozen=True)
class AuthRules:
    """인증 설정 값.

    Attributes:
        refresh_ttl_days: 갱신 토큰 유효 일
        max_sessions: 한 사람 세션 수
    """

    refresh_ttl_days: int
    max_sessions: int

    @property
    def refresh_max_age_seconds(self) -> int:
        """갱신 쿠키 Max-Age 초."""
        return self.refresh_ttl_days * 24 * 3600


@dataclass(frozen=True)
class AccountSummary:
    """응답에 싣는 계정 요약 (명세 `AccountInfo`).

    Attributes:
        account_type: TRIAL·MEMBER
        login_id: 아이디 (체험판 None)
        nickname: 닉네임 (체험판 None)
    """

    account_type: str
    login_id: str | None
    nickname: str | None

    @classmethod
    def of(cls, account: Account) -> AccountSummary:
        """계정에서 만듦."""
        return cls(account.account_type.value, account.login_id, account.nickname)


@dataclass(frozen=True)
class AuthTokens:
    """로그인 결과 (응답 본문 + 갱신 쿠키 값).

    Attributes:
        access_token: 접근 토큰
        expires_in: 접근 토큰 남은 초
        refresh_token: 갱신 토큰 (쿠키로만 내보냄)
        refresh_max_age_seconds: 쿠키 Max-Age
        account: 계정 요약
    """

    access_token: str
    expires_in: int
    refresh_token: str
    refresh_max_age_seconds: int
    account: AccountSummary


class TokenSessionService:
    """새 세션을 만들며 토큰 한 벌을 줌 (부른 쪽 트랜잭션 안에서).

    Args:
        sessions: 세션 저장소
        access_tokens: 접근 토큰 발급
        refresh_tokens: 갱신 토큰 만들기
        rules: 인증 설정 값
    """

    def __init__(
        self,
        sessions: SessionRepository,
        access_tokens: AccessTokenIssuer,
        refresh_tokens: RefreshTokenFactory,
        rules: AuthRules,
    ) -> None:
        self._sessions = sessions
        self._access_tokens = access_tokens
        self._refresh_tokens = refresh_tokens
        self._rules = rules

    def start(self, account: Account, now: datetime) -> AuthTokens:
        """세션을 넣고 토큰 한 벌을 만듦 (세션 수가 넘으면 오래된 것을 지움).

        Args:
            account: 계정
            now: 지금

        Returns:
            토큰 한 벌
        """
        refresh = self._refresh_tokens.new_token()
        expires_at = now + timedelta(days=self._rules.refresh_ttl_days)
        self._sessions.add(account.member_id, self._refresh_tokens.hash(refresh), now, expires_at)
        self._sessions.trim_oldest(account.member_id, self._rules.max_sessions)
        return self.tokens_for(account, refresh, now)

    def tokens_for(self, account: Account, refresh_token: str, now: datetime) -> AuthTokens:
        """이미 정해진 갱신 토큰으로 응답 값을 만듦 (갱신에서 씀)."""
        access = self._access_tokens.issue(account.sub, now)
        return AuthTokens(
            access_token=access.token,
            expires_in=access.expires_in,
            refresh_token=refresh_token,
            refresh_max_age_seconds=self._rules.refresh_max_age_seconds,
            account=AccountSummary.of(account),
        )
