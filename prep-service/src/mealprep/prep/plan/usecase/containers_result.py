"""만든 통 기록(P09)·통 수 고치기(P10)가 함께 돌려주는 통 목록·진행 현황."""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from mealprep.prep.plan.domain.container import Container, ContainerMenu
from mealprep.prep.plan.domain.plan import Plan
from mealprep.prep.plan.domain.values import ContainerStatus, MenuKind, Progress


@dataclass(frozen=True)
class ContainersResult:
    """통 목록과 진행 현황.

    Attributes:
        containers: 통 목록 (통 번호 오름차순)
        progress: 진행 현황
    """

    containers: tuple[Container, ...]
    progress: Progress

    @classmethod
    def of(cls, plan: Plan) -> ContainersResult:
        """판의 지금 통 목록·진행 현황."""
        return cls(containers=tuple(plan.sorted_containers()), progress=plan.progress())

    def to_summary(self) -> Mapping[str, Any]:
        """멱등 키 응답 요약 (처음 응답 통 목록 그대로)."""
        return {
            "containers": [container_summary(container) for container in self.containers],
            "progress": {
                "made_count": self.progress.made_count,
                "eaten_count": self.progress.eaten_count,
                "remaining_count": self.progress.remaining_count,
            },
        }

    @classmethod
    def from_summary(cls, summary: Mapping[str, Any]) -> ContainersResult:
        """멱등 키 응답 요약에서 되살림."""
        progress = summary["progress"]
        return cls(
            containers=tuple(container_from_summary(item) for item in summary["containers"]),
            progress=Progress(
                made_count=progress["made_count"],
                eaten_count=progress["eaten_count"],
                remaining_count=progress["remaining_count"],
            ),
        )


def container_summary(container: Container) -> dict[str, Any]:
    """통 하나의 멱등 키 응답 요약 (snake_case)."""
    menu = container.menu
    return {
        "container_id": container.container_id,
        "meal_day_order": container.meal_day_order,
        "status": container.status.value,
        "menu": None
        if menu is None
        else {
            "kind": menu.kind.value,
            "name": menu.name,
            "recipe_id": menu.recipe_id,
            "recipe_version": menu.recipe_version,
            "my_menu_id": menu.my_menu_id,
            "image_key": menu.image_key,
        },
    }


def container_from_summary(item: Mapping[str, Any]) -> Container:
    """통 하나의 응답 요약에서 되살림."""
    menu = item["menu"]
    return Container(
        container_id=item["container_id"],
        meal_day_order=item["meal_day_order"],
        status=ContainerStatus(item["status"]),
        menu=None
        if menu is None
        else ContainerMenu(
            kind=MenuKind(menu["kind"]),
            name=menu["name"],
            recipe_id=menu["recipe_id"],
            recipe_version=menu["recipe_version"],
            my_menu_id=menu["my_menu_id"],
            image_key=menu.get("image_key"),  # 0004 전 멱등 기록에는 없음 → null (D-84)
        ),
    )
