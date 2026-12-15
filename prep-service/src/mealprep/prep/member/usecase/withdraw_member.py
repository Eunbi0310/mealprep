"""P16 탈퇴 (UFR-PREP-040, SC4·NFR-S4).

1. 한 트랜잭션: 회원 줄이 있으면 잠그고 개인 기록을 모두 지움 → 멱등 키 기록을 sub로 지움 → 뒷정리 대기(sub) 남김
2. 트랜잭션 밖(T8): Cognito 계정 지우기. 지움·이미 없음이어도 뒷정리 대기 줄은 탈퇴 표시로 남김 (D-43, 아침 작업이
   접근 토큰 유효 시간 뒤 지움). 실패면 시도 횟수만 남김 (아침 작업이 다시 함). 어느 쪽이든 기록 지움은 끝났으므로 204
- v1.1: 확정 뒤 사진 폴더도 지움 (D-70). 지우기에 실패해도 204, 아침 작업 뒷정리 단계가 같은 sub 폴더를 다시 지움
- DELETE라 멱등 키 없음. 회원이 이미 없어도(다시 부름·로그인만 한 사람) 지울 기록 없이 2로 감
- 로그에는 sub 대신 뒷정리 대기 번호만 남김
"""

import logging
from dataclasses import dataclass

from mealprep.common.time import Clock
from mealprep.prep.challenge.usecase.interfaces import PhotoFolderEraser
from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult
from mealprep.prep.member.usecase.interfaces import (
    CognitoGateway,
    MemberRepository,
    MemberWithdrawalRepository,
    PendingCleanupRepository,
)
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class WithdrawMemberCommand:
    """탈퇴 요청.

    Attributes:
        sub: 사용자 번호 (진입점이 검증한 토큰에서)
    """

    sub: str


@dataclass(frozen=True)
class WithdrawMemberResult:
    """탈퇴 결과 (응답은 늘 204, 시험·로그용).

    Attributes:
        member_existed: 지운 회원 줄이 있었는지
        cognito: Cognito 지우기 결과
        cleanup_id: 뒷정리 대기 번호
    """

    member_existed: bool
    cognito: CognitoDeleteResult
    cleanup_id: int


class WithdrawMemberUseCase:
    """기록을 모두 지우고 Cognito 계정을 지움.

    Args:
        uow: 트랜잭션 (지우기 한 번, 뒷정리 대기 고치기 한 번)
        members: 회원 저장소
        withdrawal: 탈퇴 지우기 저장소
        cleanups: 뒷정리 대기 저장소
        cognito: Cognito 계정 지우기
        clock: 시계
        photos: 사진 폴더 지우기 (없으면 폴더를 지우지 않음)
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: MemberRepository,
        withdrawal: MemberWithdrawalRepository,
        cleanups: PendingCleanupRepository,
        cognito: CognitoGateway,
        clock: Clock,
        *,
        photos: PhotoFolderEraser | None = None,
    ) -> None:
        self._uow = uow
        self._members = members
        self._withdrawal = withdrawal
        self._cleanups = cleanups
        self._cognito = cognito
        self._clock = clock
        self._photos = photos

    def execute(self, command: WithdrawMemberCommand) -> WithdrawMemberResult:
        """탈퇴.

        Args:
            command: 요청

        Returns:
            결과 (Cognito 실패여도 기록 지움은 끝남)

        Raises:
            sqlalchemy.exc.SQLAlchemyError: 저장소 지우기 실패·시간 초과 (되돌림, 500)
        """
        with self._uow:
            member = self._members.find_by_sub(command.sub)
            if member is not None:
                self._members.lock(member.id)
                self._withdrawal.erase_member(member.id)
            self._withdrawal.erase_idempotency_records(command.sub)
            cleanup_id = self._cleanups.add_if_absent(command.sub, self._clock.now())
            self._uow.commit()

        if self._photos is not None and not self._photos.erase_folder(command.sub):
            logger.warning(
                "탈퇴 사진 폴더 지우기 실패, 아침 작업이 다시 함",
                extra={"fields": {"event": "withdrawal_photo_cleanup_pending", "cleanupId": cleanup_id}},
            )
        result = self._cognito.delete_user(command.sub)
        if not result.is_gone:
            # 지움·이미 없음이어도 줄은 탈퇴 표시로 남김. 아침 작업이 접근 토큰 유효 시간 뒤 지움 (D-43)
            with self._uow:
                self._cleanups.record_attempt(cleanup_id, self._clock.now())
                self._uow.commit()
        if not result.is_gone:
            logger.warning(
                "탈퇴 Cognito 지우기 실패, 뒷정리 대기 남김",
                extra={"fields": {"event": "withdrawal_cleanup_pending", "cleanupId": cleanup_id}},
            )
        return WithdrawMemberResult(member_existed=member is not None, cognito=result, cleanup_id=cleanup_id)
