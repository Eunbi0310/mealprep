"""진입점이 넣은 사용자 머리글 읽기 (서비스는 토큰을 직접 검증하지 않음, ADR-010).

- 운영: API Gateway JWT 인증기가 토큰을 검증한 뒤 `X-Mealprep-User-Sub`를 덮어씀
- 로컬: nginx 진입점 흉내가 `Bearer dev-{sub}`에서 sub를 뽑아 같은 머리글로 덮어씀 (dev-plan 10-3)
- 사용자 번호(sub)는 경로·본문으로 받지 않음. 회원 없음 401 `MEMBER_NOT_FOUND`는 서비스(회원 저장소)가 판정
- 서비스가 sub 저장 칸 길이(`max_sub_length`)를 주면 그보다 긴 sub는 틀린 토큰으로 보고 401 `UNAUTHORIZED`
  (DB 칸 길이 넘침으로 500이 나지 않게, API 시험 B-2)
"""

from dataclasses import dataclass

from fastapi import Request

from mealprep.common.errors import UnauthorizedError


@dataclass(frozen=True)
class AuthenticatedUser:
    """진입점이 확인한 사용자.

    Attributes:
        sub: 로그인 서비스(Cognito) 사용자 번호
        groups: 사용자 그룹 이름들 (없으면 빈 묶음)
    """

    sub: str
    groups: tuple[str, ...] = ()


class CurrentUserDependency:
    """FastAPI 의존성: 요청 머리글에서 `AuthenticatedUser`를 꺼냄.

    Args:
        sub_header: sub 머리글 이름 (`AUTH_SUB_HEADER`)
        groups_header: 그룹 머리글 이름 (`AUTH_GROUPS_HEADER`), 쉼표로 나눈 값
        max_sub_length: sub 최대 글자 수 (서비스의 sub 저장 칸 길이). None이면 길이를 보지 않음

    Example:
        >>> current_user = CurrentUserDependency("X-Mealprep-User-Sub", "X-Mealprep-User-Groups")
        >>> # @router.get("/api/prep/today")
        >>> # def get_today(user: AuthenticatedUser = Depends(current_user)): ...
    """

    def __init__(self, sub_header: str, groups_header: str, *, max_sub_length: int | None = None) -> None:
        if not sub_header or not groups_header:
            raise ValueError("머리글 이름이 비어 있음")
        if max_sub_length is not None and max_sub_length < 1:
            raise ValueError("sub 최대 글자 수는 1 이상이어야 함")
        self._sub_header = sub_header
        self._groups_header = groups_header
        self._max_sub_length = max_sub_length

    def __call__(self, request: Request) -> AuthenticatedUser:
        """머리글을 읽음.

        Args:
            request: 지금 요청

        Returns:
            sub와 그룹을 담은 사용자

        Raises:
            UnauthorizedError: sub 머리글이 없거나 비었거나 최대 글자 수를 넘을 때 (401 `UNAUTHORIZED`)
        """
        sub = (request.headers.get(self._sub_header) or "").strip()
        if not sub:
            raise UnauthorizedError()
        if self._max_sub_length is not None and len(sub) > self._max_sub_length:
            raise UnauthorizedError()
        raw_groups = request.headers.get(self._groups_header) or ""
        groups = tuple(group.strip() for group in raw_groups.split(",") if group.strip())
        return AuthenticatedUser(sub=sub, groups=groups)
