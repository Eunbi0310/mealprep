"""MemberRouter: P16 탈퇴 (응답에 갱신 토큰 쿠키 지우기, v1.1). P28·P29는 `prep/auth`의 AccountRouter."""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from mealprep.common.web import AuthenticatedUser
from mealprep.prep.member.usecase.withdraw_member import WithdrawMemberCommand, WithdrawMemberUseCase
from mealprep.prep.wiring import PrepWiring

PREFIX = "/api/prep"
NO_CONTENT = 204


def build_member_router(wiring: PrepWiring) -> APIRouter:
    """회원 경로를 만듦.

    Args:
        wiring: 의존 조립

    Returns:
        라우터
    """
    router = APIRouter(prefix=PREFIX, tags=["Member"])
    user_dep = Annotated[AuthenticatedUser, Depends(wiring.current_user)]

    @router.delete("/members/me", operation_id="withdrawMember", status_code=NO_CONTENT)
    def withdraw_member(
        request: Request,
        user: user_dep,
        use_case: Annotated[WithdrawMemberUseCase, Depends(wiring.withdraw_member)],
    ) -> Response:
        use_case.execute(WithdrawMemberCommand(sub=user.sub))
        response = Response(status_code=NO_CONTENT)
        # 세션 줄은 회원과 함께 지워졌으므로 브라우저의 갱신 쿠키도 지움 (인증 조립은 앱 상태에서 꺼냄)
        request.app.state.auth_wiring.cookie.clear(response)
        return response

    return router
