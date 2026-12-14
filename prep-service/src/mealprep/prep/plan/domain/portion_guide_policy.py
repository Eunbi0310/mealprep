"""통 수 안내 규칙 고르기 (P03, UFR-PREP-070·075·340).

규칙 번호 뜻 (API `PlanGuideResponse.guideRuleNo`):
- 1 첫 판: 끝난 판이 없음 → 기준 통 수 없음 (화면이 먹을 날 수만큼 안내)
- 2 나만의 기준: 지난 기준 통 수
- 3 모자랐음 +1: 지난 판 양 답이 "모자랐음" → 나만의 기준 (P19가 기준을 정할 때 이미 늘림 폭만큼 늘려 둠,
  여기서 또 더하지 않음: 두 번 늘지 않게. 통 수 범위를 넘지 않음)
- 4 불러오기 실패: 화면이 고름 (서버는 돌려주지 않음)
- 5 모두 건너뜀: 지난 판 까닭·양 답을 모두 건너뜀 → 통 수를 줄이지 않고 나만의 기준 그대로
"""

from collections.abc import Sequence
from dataclasses import dataclass
from enum import IntEnum, StrEnum

from mealprep.prep.plan.domain.values import RangeLimit


class GuideRule(IntEnum):
    """통 수 안내 규칙 번호."""

    FIRST_PLAN = 1
    PERSONAL_STANDARD = 2
    NOT_ENOUGH_PLUS_ONE = 3
    LOAD_FAILED = 4
    ALL_SKIPPED = 5


class PortionAnswer(StrEnum):
    """판 돌아보기 양 답."""

    NOT_ENOUGH = "NOT_ENOUGH"
    JUST_RIGHT = "JUST_RIGHT"
    TOO_MUCH = "TOO_MUCH"
    SKIPPED = "SKIPPED"


SKIPPED_CONTAINER_ANSWERS = frozenset({"SKIPPED", "NOT_ASKED"})


@dataclass(frozen=True)
class GuideBasis:
    """안내 바탕 = 본인 마지막 끝난 판의 돌아보기 답과 지금 나만의 기준.

    Attributes:
        has_ended_plan: 끝난 판이 하나라도 있는지
        standard_count: 지금 나만의 기준 통 수 (없으면 None)
        reflection_answered: 마지막 끝난 판에 돌아보기 답이 있는지
        portion_answer: 마지막 끝난 판의 양 답 (없으면 None)
        container_answers: 마지막 끝난 판의 통별 까닭 답
    """

    has_ended_plan: bool
    standard_count: int | None = None
    reflection_answered: bool = False
    portion_answer: str | None = None
    container_answers: Sequence[str] = ()


@dataclass(frozen=True)
class PlanGuideDecision:
    """안내 규칙 결정.

    Attributes:
        rule_no: 규칙 번호
        base_container_count: 기준 통 수 (규칙 1이면 None)
    """

    rule_no: GuideRule
    base_container_count: int | None


class PortionGuidePolicy:
    """안내 바탕에서 규칙 번호와 기준 통 수를 고름."""

    def decide(self, basis: GuideBasis, container_range: RangeLimit) -> PlanGuideDecision:
        """규칙을 고름.

        나만의 기준이 아직 없으면(끝난 판은 있으나 돌아보기 전) 규칙 1과 같게 기준 통 수 없이 안내함 (가정).

        Args:
            basis: 안내 바탕
            container_range: 통 수 범위 (설정 값)

        Returns:
            규칙 결정
        """
        if not basis.has_ended_plan or basis.standard_count is None:
            return PlanGuideDecision(GuideRule.FIRST_PLAN, None)
        standard = basis.standard_count
        if basis.portion_answer == PortionAnswer.NOT_ENOUGH:
            return PlanGuideDecision(GuideRule.NOT_ENOUGH_PLUS_ONE, container_range.clamp(standard))
        if basis.reflection_answered and self._all_skipped(basis):
            return PlanGuideDecision(GuideRule.ALL_SKIPPED, container_range.clamp(standard))
        return PlanGuideDecision(GuideRule.PERSONAL_STANDARD, container_range.clamp(standard))

    @staticmethod
    def _all_skipped(basis: GuideBasis) -> bool:
        portion_skipped = basis.portion_answer in (None, PortionAnswer.SKIPPED)
        return portion_skipped and all(answer in SKIPPED_CONTAINER_ANSWERS for answer in basis.container_answers)
