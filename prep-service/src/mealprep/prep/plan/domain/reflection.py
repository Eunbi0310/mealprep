"""판 돌아보기 (reflections·container_reflections 표, UFR-PREP-300·310, NFR-C14·NFR-P5·NFR-S1).

- 까닭 물을 통 = 못 먹음 통. 상해서 버림 통은 "상함이 보임"으로 미리 정해 묻지 않음. 양은 모두 먹은 판에만 물음
- 통마다 남기는 답: 못 먹음 → 고른 까닭 또는 건너뜀(SKIPPED), 상해서 버림 → 상함이 보임,
  빈칸(안 정함) → 안 물음(NOT_ASKED). 먹음 통은 줄을 남기지 않음 (물을 대상이 아님)
- 못 먹음 통에 "상함이 보임"이면 그 통을 "상해서 버림"으로 바꿈 (FR-07-3)
- 글을 쓰는 칸 0개 ("기타"는 고르기만)
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from mealprep.common.errors import FieldError
from mealprep.prep.plan.domain.container import Container
from mealprep.prep.plan.domain.errors import NotAskableContainerError
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.values import ContainerStatus


class Reason(StrEnum):
    """못 먹은 까닭 6개 (비즈니스가치 고객 1 이름)."""

    TOO_MUCH = "TOO_MUCH"
    SCHEDULE = "SCHEDULE"
    UNSURE_SAFE = "UNSURE_SAFE"
    BORED = "BORED"
    LOOKED_SPOILED = "LOOKED_SPOILED"
    OTHER = "OTHER"


class ReasonAnswer(StrEnum):
    """통 하나의 답 (까닭 6개 + 건너뜀 + 안 물음)."""

    TOO_MUCH = "TOO_MUCH"
    SCHEDULE = "SCHEDULE"
    UNSURE_SAFE = "UNSURE_SAFE"
    BORED = "BORED"
    LOOKED_SPOILED = "LOOKED_SPOILED"
    OTHER = "OTHER"
    SKIPPED = "SKIPPED"
    NOT_ASKED = "NOT_ASKED"

    @property
    def reason(self) -> Reason | None:
        """까닭이면 까닭, 건너뜀·안 물음이면 None."""
        return Reason(self.value) if self.value in Reason.__members__ else None


@dataclass(frozen=True)
class ReviewSheet:
    """판 돌아보기 화면 값 (P17).

    Attributes:
        plan_id: 판 번호
        no_container_record: 통 기록 없이 끝난 판
        blank_containers: 빈칸 통 ("안 정함")
        reason_targets: 까닭 물을 통 (못 먹음)
        preset_reasons: 까닭을 미리 정한 통 (통 번호, 까닭)
        ask_portion: 양을 물을지 (모두 먹은 판)
    """

    plan_id: int
    no_container_record: bool
    blank_containers: tuple[Container, ...]
    reason_targets: tuple[Container, ...]
    preset_reasons: tuple[tuple[int, Reason], ...]
    ask_portion: bool

    @classmethod
    def of(cls, plan: Plan, no_container_record: bool) -> ReviewSheet:
        """끝난 판의 지금 통 상태로 만듦."""
        return cls(
            plan_id=plan.id,
            no_container_record=no_container_record,
            blank_containers=tuple(plan.containers_with(ContainerStatus.UNDECIDED)),
            reason_targets=tuple(plan.containers_with(ContainerStatus.NOT_EATEN)),
            preset_reasons=tuple(
                (c.container_id, Reason.LOOKED_SPOILED) for c in plan.containers_with(ContainerStatus.DISCARDED_SPOILED)
            ),
            ask_portion=plan.all_eaten,
        )


@dataclass(frozen=True)
class ContainerReflection:
    """통 하나의 답.

    Attributes:
        container_id: 통 번호
        answer: 답
    """

    container_id: int
    answer: ReasonAnswer


@dataclass(frozen=True)
class Reflection:
    """판 하나의 돌아보기 답 (판 하나에 1번).

    Attributes:
        plan_id: 판 번호
        answers: 통마다 답 (통 번호 오름차순, 먹음 통 빠짐)
        portion_answer: 양 답 (모두 먹은 판만, 없으면 None)
        answered_at: 답한 시각 (UTC)
        spoiled_container_ids: 못 먹음 → 상해서 버림으로 바꿀 통 번호
    """

    plan_id: int
    answers: tuple[ContainerReflection, ...]
    portion_answer: PortionAnswer | None
    answered_at: datetime
    spoiled_container_ids: tuple[int, ...] = ()

    @classmethod
    def create(
        cls,
        plan: Plan,
        given: Sequence[tuple[int, ReasonAnswer]],
        same_reason_for_all: Reason | None,
        portion_answer: PortionAnswer | None,
        now: datetime,
    ) -> Reflection:
        """받은 답을 검사해 돌아보기를 만듦.

        Args:
            plan: 끝난 판 (통 상태는 "상함이 보임" 바꾸기 전)
            given: 통마다 받은 답 (통 번호, 답) 요청 차례 그대로
            same_reason_for_all: "모두 같은 까닭" (못 먹음 통마다 펼침), 없으면 None
            portion_answer: 양 답, 없으면 None
            now: 지금 시각

        Returns:
            저장 전 돌아보기

        Raises:
            NotAskableContainerError: 먹음·빈칸·없는 통에 까닭이 옴, 버림 통에 다른 까닭이 옴,
                모두 먹지 않은 판에 양 답이 옴
        """
        details: list[FieldError] = []
        answers: dict[int, ReasonAnswer] = {}
        for index, (container_id, answer) in enumerate(given):
            reason = cls._askable_reason(plan.find_container(container_id), answer)
            if reason is None:
                details.append(
                    FieldError(field=f"containerAnswers[{index}].containerId", reason="까닭을 물을 수 없는 통이에요")
                )
                continue
            answers[container_id] = reason
        if same_reason_for_all is not None:
            for container in plan.containers_with(ContainerStatus.NOT_EATEN):
                answers[container.container_id] = ReasonAnswer(same_reason_for_all.value)
        if portion_answer is not None and not plan.all_eaten:
            details.append(FieldError(field="portionAnswer", reason="모두 먹은 판에만 양을 물어요"))
        if details:
            raise NotAskableContainerError(details)
        stored = tuple(cls._stored_answers(plan, answers))
        spoiled = tuple(
            container.container_id
            for container in plan.containers_with(ContainerStatus.NOT_EATEN)
            if answers.get(container.container_id) is ReasonAnswer.LOOKED_SPOILED
        )
        return cls(
            plan_id=plan.id,
            answers=stored,
            portion_answer=portion_answer,
            answered_at=now,
            spoiled_container_ids=spoiled,
        )

    @staticmethod
    def _askable_reason(container: Container | None, answer: ReasonAnswer) -> ReasonAnswer | None:
        # 못 먹음 통은 까닭·건너뜀을 받음. 버림 통은 미리 정한 "상함이 보임"과 같은 답만 받음
        if container is None or answer is ReasonAnswer.NOT_ASKED:
            return None
        if container.status is ContainerStatus.NOT_EATEN:
            return answer
        if container.status is ContainerStatus.DISCARDED_SPOILED and answer is ReasonAnswer.LOOKED_SPOILED:
            return answer
        return None

    @staticmethod
    def _stored_answers(plan: Plan, answers: dict[int, ReasonAnswer]) -> list[ContainerReflection]:
        stored: list[ContainerReflection] = []
        for container in plan.sorted_containers():
            if container.status is ContainerStatus.NOT_EATEN:
                answer = answers.get(container.container_id, ReasonAnswer.SKIPPED)
            elif container.status is ContainerStatus.DISCARDED_SPOILED:
                answer = ReasonAnswer.LOOKED_SPOILED
            elif container.status is ContainerStatus.UNDECIDED:
                answer = ReasonAnswer.NOT_ASKED
            else:
                continue
            stored.append(ContainerReflection(container_id=container.container_id, answer=answer))
        return stored

    def reasons(self) -> list[Reason]:
        """고른(또는 미리 정한) 까닭 (까닭 차례, 겹침 없음)."""
        chosen = {item.answer.reason for item in self.answers if item.answer.reason is not None}
        return [reason for reason in Reason if reason in chosen]

    def count_of(self, reason: Reason) -> int:
        """그 까닭을 고른 통 수."""
        return sum(1 for item in self.answers if item.answer.reason is reason)

    @property
    def all_skipped(self) -> bool:
        """까닭·양을 모두 건너뜀 (까닭 0개 + 양 답 없음·건너뜀)."""
        return not self.reasons() and self.portion_answer in (None, PortionAnswer.SKIPPED)
