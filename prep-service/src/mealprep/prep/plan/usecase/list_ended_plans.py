"""P02 지난 판 목록 (UFR-PREP-050, v1.1).

- 본인의 끝난 판만, 시작 날 최근 순. 만든·먹은 통 수는 판 결과 최신 값. 개수 제한 없음 (명세 가정)
- 읽기만 함 (쓰기 없음)
"""

from abc import ABC, abstractmethod

from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.usecase.read_models import EndedPlanItem
from mealprep.prep.shared.unit_of_work import UnitOfWork


class EndedPlanReadRepository(ABC):
    """끝난 판 목록 읽기 약속."""

    @abstractmethod
    def find_ended_plans(self, member_id: int) -> list[EndedPlanItem]:
        """끝난 판을 시작 날 최근 순으로 읽음.

        Args:
            member_id: 회원 번호

        Returns:
            지난 판 목록 (없으면 빈 목록)
        """


class ListEndedPlansUseCase:
    """지난 판 목록을 읽음.

    Args:
        uow: 트랜잭션
        members: 회원 저장소
        reads: 끝난 판 읽기 저장소
    """

    def __init__(self, uow: UnitOfWork, members: MemberRepository, reads: EndedPlanReadRepository) -> None:
        self._uow = uow
        self._members = members
        self._reads = reads

    def execute(self, sub: str) -> list[EndedPlanItem]:
        """지난 판 목록.

        Args:
            sub: 사용자 번호

        Returns:
            시작 날 최근 순 목록

        Raises:
            MemberNotFoundError: 회원 없음
        """
        with self._uow:
            member = self._members.require_by_sub(sub)
            return self._reads.find_ended_plans(member.id)
