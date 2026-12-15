"""AuthRouter: A01 ~ A07 (`/api/auth/*`, 쿠키·본문만 읽고 사용자 머리글은 읽지 않음) +
AccountRouter: P28 체험판 → 회원, P29 내 계정 (`/api/prep/members/me/*`, 진입점이 확인한 sub 머리글).

P28·P29를 이 칸에 둔 까닭: 인증 조립(`AuthWiring`)을 쓰고 `prep/main.py`를 한 줄만 고치기 위함 (dev-plan 15-5).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.auth.controller.dto import (
    AccountResponse,
    AuthTokenResponse,
    LegacyClaimRequest,
    LoginRequest,
    SignupRequest,
    TrialRequest,
)
from mealprep.prep.auth.domain.errors import RefreshTokenInvalidError
from mealprep.prep.auth.usecase.claim_legacy_trial import ClaimLegacyTrialUseCase
from mealprep.prep.auth.usecase.convert_trial import ConvertTrialCommand, ConvertTrialUseCase
from mealprep.prep.auth.usecase.get_my_account import GetMyAccountUseCase
from mealprep.prep.auth.usecase.login import LoginCommand, LoginUseCase
from mealprep.prep.auth.usecase.logout import LogoutUseCase
from mealprep.prep.auth.usecase.refresh_token import RefreshTokenUseCase
from mealprep.prep.auth.usecase.signup import SignupCommand, SignupUseCase
from mealprep.prep.auth.usecase.start_trial import StartTrialUseCase
from mealprep.prep.auth.usecase.token_session import AuthTokens
from mealprep.prep.auth.wiring import AuthWiring
from mealprep.prep.profile.controller.dto import ProfileImageDto
from mealprep.prep.profile.domain.profile_image import ProfileImage

AUTH_PREFIX = "/api/auth"
ACCOUNT_PREFIX = "/api/prep/members/me"
NO_CONTENT = 204
# 토큰이 든 응답은 어디에도 저장하지 않음
NO_STORE = {"Cache-Control": "no-store"}


def build_auth_router(wiring: AuthWiring) -> APIRouter:
    """인증 경로(A01 ~ A07)와 계정 경로(P28·P29)를 만듦.

    Args:
        wiring: 인증 의존 조립

    Returns:
        라우터
    """
    router = APIRouter()
    auth = APIRouter(prefix=AUTH_PREFIX, tags=["Auth"])
    account = APIRouter(prefix=ACCOUNT_PREFIX, tags=["Account"])
    cookie = wiring.cookie

    def token_response(tokens: AuthTokens, status_code: int) -> JSONResponse:
        response = JSONResponse(
            AuthTokenResponse.of(tokens).model_dump(mode="json", by_alias=True),
            status_code=status_code,
            headers=NO_STORE,
        )
        cookie.set(response, tokens.refresh_token, tokens.refresh_max_age_seconds)
        return response

    def refresh_cookie_value(request: Request) -> str | None:
        return request.cookies.get(cookie.name)

    @auth.post("/signup", operation_id="signup", status_code=201, response_model=AuthTokenResponse)
    def signup(body: SignupRequest, use_case: Annotated[SignupUseCase, Depends(wiring.signup)]) -> JSONResponse:
        return token_response(
            use_case.execute(SignupCommand(body.login_id, body.password, body.nickname, body.privacy_policy_version)),
            201,
        )

    @auth.post("/login", operation_id="login", response_model=AuthTokenResponse)
    def login(body: LoginRequest, use_case: Annotated[LoginUseCase, Depends(wiring.login)]) -> JSONResponse:
        return token_response(use_case.execute(LoginCommand(body.login_id, body.password)), 200)

    @auth.post("/login/check", operation_id="checkLogin", status_code=NO_CONTENT)
    def check_login(body: LoginRequest, use_case: Annotated[LoginUseCase, Depends(wiring.login)]) -> Response:
        # 쿠키를 건드리지 않음: 체험판에서 "닫기"를 눌러도 체험판이 그대로 남게 (H-5)
        use_case.check(LoginCommand(body.login_id, body.password))
        return Response(status_code=NO_CONTENT)

    @auth.post("/trial", operation_id="startTrial", status_code=201, response_model=AuthTokenResponse)
    def start_trial(
        body: TrialRequest, use_case: Annotated[StartTrialUseCase, Depends(wiring.start_trial)]
    ) -> JSONResponse:
        return token_response(use_case.execute(body.privacy_policy_version), 201)

    @auth.post("/token/refresh", operation_id="refreshToken", response_model=AuthTokenResponse)
    def refresh_token(
        request: Request, use_case: Annotated[RefreshTokenUseCase, Depends(wiring.refresh_token)]
    ) -> JSONResponse:
        try:
            return token_response(use_case.execute(refresh_cookie_value(request)), 200)
        except RefreshTokenInvalidError as error:
            # 쓸 수 없는 쿠키는 브라우저에서도 지움
            response = JSONResponse(
                error.to_response().model_dump(mode="json", by_alias=True), status_code=error.status_code
            )
            cookie.clear(response)
            return response

    @auth.post("/logout", operation_id="logout", status_code=NO_CONTENT)
    def logout(request: Request, use_case: Annotated[LogoutUseCase, Depends(wiring.logout)]) -> Response:
        use_case.execute(refresh_cookie_value(request))
        response = Response(status_code=NO_CONTENT)
        cookie.clear(response)
        return response

    @auth.post("/trial/claim", operation_id="claimLegacyTrial", response_model=AuthTokenResponse)
    def claim_legacy_trial(
        body: LegacyClaimRequest, use_case: Annotated[ClaimLegacyTrialUseCase, Depends(wiring.claim_legacy_trial)]
    ) -> JSONResponse:
        return token_response(use_case.execute(body.legacy_sub), 200)

    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]
    key_dep = Annotated[str, Depends(wiring.idempotency_key)]

    @account.post("/account", operation_id="convertTrialToMember", response_model=AccountResponse)
    def convert_trial_to_member(
        body: SignupRequest,
        user: user_dep,
        key: key_dep,
        use_case: Annotated[ConvertTrialUseCase, Depends(wiring.convert_trial)],
    ) -> AccountResponse:
        outcome = use_case.execute(ConvertTrialCommand(user.sub, key, body.login_id, body.password, body.nickname))
        summary = outcome.value
        return AccountResponse(
            account_type=summary.account_type,  # type: ignore[arg-type]
            login_id=summary.login_id,
            nickname=summary.nickname,
            profile=ProfileImageDto.of(ProfileImage.empty()),  # 방금 회원이 된 계정은 두 칸 모두 null
            already_applied=outcome.already_applied,
        )

    @account.get("/profile", operation_id="getMyAccount", response_model=AccountResponse)
    def get_my_account(
        user: user_dep, use_case: Annotated[GetMyAccountUseCase, Depends(wiring.get_my_account)]
    ) -> AccountResponse:
        mine = use_case.execute(user.sub)
        summary = mine.summary
        return AccountResponse(
            account_type=summary.account_type,  # type: ignore[arg-type]
            login_id=summary.login_id,
            nickname=summary.nickname,
            profile=ProfileImageDto.of(mine.profile),
            already_applied=False,
        )

    router.include_router(auth)
    router.include_router(account)
    return router
