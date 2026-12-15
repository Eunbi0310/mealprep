"""인증 칸 요청·응답 모델 (명세 SignupRequest·LoginRequest·TrialRequest·LegacyClaimRequest·AuthTokenResponse·
AccountResponse). 아이디·비밀번호·닉네임의 모양 검사는 domain이 칸별 까닭과 함께 함 (400 `VALIDATION_ERROR`)."""

from typing import Annotated, Literal

from pydantic import ConfigDict, Field, StringConstraints

from mealprep.common.schema import CamelModel
from mealprep.prep.auth.usecase.token_session import AccountSummary, AuthTokens
from mealprep.prep.profile.controller.dto import ProfileImageDto

PolicyVersion = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]


class _Request(CamelModel):
    model_config = CamelModel.model_config | ConfigDict(extra="forbid")


class SignupRequest(_Request):
    """A01·P28 요청."""

    login_id: str = Field(max_length=64)
    password: str = Field(max_length=256)
    nickname: str = Field(max_length=64)
    privacy_policy_version: PolicyVersion


class LoginRequest(_Request):
    """A02·A07 요청."""

    login_id: str = Field(min_length=1, max_length=20)
    password: str = Field(min_length=1, max_length=64)


class TrialRequest(_Request):
    """A03 요청."""

    privacy_policy_version: PolicyVersion


class LegacyClaimRequest(_Request):
    """A06 요청."""

    legacy_sub: str = Field(max_length=64)


class AccountInfo(CamelModel):
    """계정 요약 (명세 `AccountInfo`)."""

    account_type: Literal["TRIAL", "MEMBER"]
    login_id: str | None
    nickname: str | None

    @classmethod
    def of(cls, summary: AccountSummary) -> AccountInfo:
        """유스케이스 값에서 만듦."""
        return cls(account_type=summary.account_type, login_id=summary.login_id, nickname=summary.nickname)  # type: ignore[arg-type]


class AuthTokenResponse(CamelModel):
    """A01·A02·A03·A04·A06 응답."""

    access_token: str
    token_type: Literal["Bearer"] = "Bearer"  # noqa: S105
    expires_in: int
    account: AccountInfo

    @classmethod
    def of(cls, tokens: AuthTokens) -> AuthTokenResponse:
        """토큰 한 벌에서 만듦 (갱신 토큰은 쿠키로만 나감)."""
        return cls(
            access_token=tokens.access_token, expires_in=tokens.expires_in, account=AccountInfo.of(tokens.account)
        )


class AccountResponse(AccountInfo):
    """P28·P29 응답. P29는 `alreadyApplied`가 늘 거짓. `profile`은 이 응답에만 있음 (로그인 응답에는 없음, D-75)."""

    profile: ProfileImageDto
    already_applied: bool
