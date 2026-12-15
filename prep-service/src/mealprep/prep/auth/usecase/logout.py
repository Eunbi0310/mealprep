"""A05 로그아웃: 쿠키의 세션 줄을 지움 (없어도 됨, 멱등). 쿠키 지우기는 controller."""

from mealprep.prep.auth.usecase.interfaces import RefreshTokenFactory, SessionRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork


class LogoutUseCase:
    """세션을 지움.

    Args:
        uow: 트랜잭션
        sessions: 세션 저장소
        refresh_tokens: 갱신 토큰 해시
    """

    def __init__(self, uow: UnitOfWork, sessions: SessionRepository, refresh_tokens: RefreshTokenFactory) -> None:
        self._uow = uow
        self._sessions = sessions
        self._refresh_tokens = refresh_tokens

    def execute(self, refresh_token: str | None) -> None:
        """로그아웃함.

        Args:
            refresh_token: 쿠키 값 (없으면 할 일 없음)
        """
        if not refresh_token:
            return
        with self._uow:
            self._sessions.delete_by_hash(self._refresh_tokens.hash(refresh_token))
            self._uow.commit()
