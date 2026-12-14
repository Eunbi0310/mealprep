"""나만의 기준 (personal_standards 표, UFR-PREP-340, FR-07-7).

- 다음 판 통 수: 이번 판 만든 통 수에서 시작 (통 기록 없음 판이면 판 시작 때 확정 통 수)
  - "양이 많아 남음" 통 하나마다 줄임 폭만큼 줄임 (예: 5통 중 1통 → 4통)
  - 양 답 "모자랐음" → 늘림 폭만큼 늘림 (규칙 3). 늘린 값이 곧 기준이라 통 수 안내는 더 늘리지 않음
  - 그 밖의 까닭(일정·약속, 애매함, 질림, 상함, 기타)은 통 수를 바꾸지 않고 바뀐 까닭으로만 남김
- 까닭·양을 모두 건너뜀(규칙 5): 통 수를 줄이지 않음. 지난 기준 그대로, 첫 판이면 이번 판 통 수. 메뉴 짝 없음
- 통 수 범위(설정 값 1 ~ 28)를 넘지 않음. 메뉴 짝은 통에 메뉴가 붙은 판에서만 (메뉴 이름 앞 2개)
- 기준은 판(版)마다 새 줄. 지난 기준은 지우지 않음
"""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.portion_guide_policy import GuideRule, PortionAnswer
from mealprep.prep.plan.domain.reflection import Reason, Reflection
from mealprep.prep.plan.domain.values import RangeLimit

NOT_ENOUGH_REASON = "NOT_ENOUGH"
ALL_SKIPPED_REASON = "ALL_SKIPPED"
MENU_PAIR_SIZE = 2


class StandardChange(StrEnum):
    """기준이 처음 정해졌는지(SET), 고쳐졌는지(UPDATED)."""

    SET = "SET"
    UPDATED = "UPDATED"


@dataclass(frozen=True)
class StandardRule:
    """기준 셈 숫자 (설정 값).

    Attributes:
        count_range: 통 수 범위
        increase_step: "모자랐음" 늘림 폭
        decrease_step: "양이 많아 남음" 통 하나당 줄임 폭
    """

    count_range: RangeLimit
    increase_step: int
    decrease_step: int


@dataclass(frozen=True)
class PersonalStandard:
    """나만의 기준 한 판(版).

    Attributes:
        member_id: 회원 번호
        version: 판(版) 번호 (1부터)
        next_container_count: 다음 판 통 수
        menu_pair: 메뉴 짝 (메뉴 없는 판이면 빈 값)
        changed_reasons: 바뀐 까닭 (통 수 안내가 읽음)
        rule_no: 쓴 규칙 번호 (모두 건너뜀이면 5)
        base_plan_id: 근거 판 번호
        decided_at: 정한 시각 (UTC)
    """

    member_id: int
    version: int
    next_container_count: int
    menu_pair: tuple[str, ...]
    changed_reasons: tuple[str, ...]
    rule_no: int
    base_plan_id: int
    decided_at: datetime


class PersonalStandardPolicy:
    """돌아보기 답으로 다음 기준을 정함."""

    def decide(
        self,
        plan: Plan,
        reflection: Reflection,
        previous: PersonalStandard | None,
        rule: StandardRule,
        now: datetime,
    ) -> tuple[PersonalStandard, StandardChange]:
        """새 기준을 정함.

        Args:
            plan: 끝난 판 (돌아보기 바뀜 반영 뒤)
            reflection: 이 판의 돌아보기 답
            previous: 지금 기준 (없으면 첫 기준)
            rule: 기준 셈 숫자
            now: 지금 시각

        Returns:
            새 기준 판(版)과 정해짐·고쳐짐
        """
        made = len(plan.containers)
        base = made if made > 0 else plan.confirmed_container_count
        if reflection.all_skipped:
            count = previous.next_container_count if previous is not None else base
            menu_pair: tuple[str, ...] = ()
            reasons: tuple[str, ...] = (ALL_SKIPPED_REASON,)
            rule_no = GuideRule.ALL_SKIPPED
        else:
            count, reasons, rule_no = self._counted(base, reflection, rule)
            menu_pair = self._menu_pair(plan)
        standard = PersonalStandard(
            member_id=plan.member_id,
            version=previous.version + 1 if previous is not None else 1,
            next_container_count=rule.count_range.clamp(count),
            menu_pair=menu_pair,
            changed_reasons=reasons,
            rule_no=int(rule_no),
            base_plan_id=plan.id,
            decided_at=now,
        )
        return standard, StandardChange.SET if previous is None else StandardChange.UPDATED

    @staticmethod
    def _counted(base: int, reflection: Reflection, rule: StandardRule) -> tuple[int, tuple[str, ...], GuideRule]:
        reasons = [reason.value for reason in reflection.reasons()]
        if reflection.portion_answer is PortionAnswer.NOT_ENOUGH:
            return base + rule.increase_step, (*reasons, NOT_ENOUGH_REASON), GuideRule.NOT_ENOUGH_PLUS_ONE
        count = base - reflection.count_of(Reason.TOO_MUCH) * rule.decrease_step
        return count, tuple(reasons), GuideRule.PERSONAL_STANDARD

    @staticmethod
    def _menu_pair(plan: Plan) -> tuple[str, ...]:
        names: list[str] = []
        for container in plan.sorted_containers():
            if container.menu is not None and container.menu.name not in names:
                names.append(container.menu.name)
        return tuple(names[:MENU_PAIR_SIZE])
