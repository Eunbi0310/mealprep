"""P07 내 메뉴 적기 (UFR-PREP-130). 본인 판에만 딸리고 보관 방법은 늘 "확인 안 됨"."""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.prep.member.usecase.interfaces import MemberRepository
from mealprep.prep.plan.domain.plan import MyMenu
from mealprep.prep.plan.usecase.interfaces import PlanRepository, PlanRulesSource
from mealprep.prep.shared.idempotency import IdempotentExecutor, IdempotentResult

OPERATION = "addMyMenu"
CREATED = 201


@dataclass(frozen=True)
class AddMyMenuCommand:
    """내 메뉴 적기 요청.

    Attributes:
        sub: 사용자 번호
        idempotency_key: 멱등 키
        plan_id: 판 번호
        name: 받은 이름 (앞뒤 빈칸 포함)
        image_key: 그림 열쇠 (선택, 모양은 요청 DTO가 검사)
    """

    sub: str
    idempotency_key: str
    plan_id: int
    name: str
    image_key: str | None = None


@dataclass(frozen=True)
class MyMenuResult:
    """내 메뉴 적기 결과.

    Attributes:
        my_menu_id: 내 메뉴 번호
        name: 다듬은 이름
        storage_info: 보관 방법 상태
        image_key: 저장된 그림 열쇠 (없으면 None)
    """

    my_menu_id: int
    name: str
    storage_info: str
    image_key: str | None = None

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약."""
        return {
            "my_menu_id": self.my_menu_id,
            "name": self.name,
            "storage_info": self.storage_info,
            "image_key": self.image_key,
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> MyMenuResult:
        """멱등 키 응답 요약에서 되살림."""
        return cls(
            my_menu_id=summary["my_menu_id"],
            name=summary["name"],
            storage_info=summary["storage_info"],
            image_key=summary.get("image_key"),  # 0004 전 멱등 기록에는 없음 → null
        )


class AddMyMenuUseCase:
    """내 메뉴를 판에 적음.

    Args:
        executor: 멱등 키 한 트랜잭션
        members: 회원 저장소
        plans: 판 저장소
        rules: 판 규칙 숫자 (이름 길이)
    """

    def __init__(
        self,
        executor: IdempotentExecutor,
        members: MemberRepository,
        plans: PlanRepository,
        rules: PlanRulesSource,
    ) -> None:
        self._executor = executor
        self._members = members
        self._plans = plans
        self._rules = rules

    def execute(self, command: AddMyMenuCommand) -> IdempotentResult[MyMenuResult]:
        """내 메뉴를 만듦.

        Args:
            command: 요청

        Returns:
            처음이면 201 결과, 이미 받은 키면 200·이미 반영됨

        Raises:
            OutOfRangeError: 앞뒤 빈칸을 뺀 이름 길이가 범위 밖
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            PlanEndedError: 판 끝남
        """
        length = self._rules.current().my_menu_name_length
        draft = MyMenu.create(command.plan_id, command.name, length.min, length.max, command.image_key)
        return self._executor.execute(
            owner_sub=command.sub,
            idempotency_key=command.idempotency_key,
            operation=OPERATION,
            status_code=CREATED,
            action=lambda: self._add(command.sub, draft),
            to_summary=MyMenuResult.to_summary,
            from_summary=MyMenuResult.from_summary,
        )

    def _add(self, sub: str, draft: MyMenu) -> MyMenuResult:
        member = self._members.require_by_sub(sub)
        plan = self._plans.lock(draft.plan_id, member.id)
        plan.ensure_not_ended()
        saved = self._plans.add_my_menu(draft)
        if saved.my_menu_id is None:
            raise ValueError("내 메뉴 번호가 채워지지 않음")
        return MyMenuResult(
            my_menu_id=saved.my_menu_id,
            name=saved.name,
            storage_info=saved.storage_info,
            image_key=saved.image_key,
        )
