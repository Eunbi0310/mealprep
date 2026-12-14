"""MemberRouter: P16 탈퇴 (P02 가입 약속 확인은 P03 판 시작이 함께 받음)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response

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
        user: user_dep,
        use_case: Annotated[WithdrawMemberUseCase, Depends(wiring.withdraw_member)],
    ) -> Response:
        use_case.execute(WithdrawMemberCommand(sub=user.sub))
        return Response(status_code=NO_CONTENT)

    return router
