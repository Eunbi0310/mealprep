"""통과 통에 붙인 메뉴 (containers 표, 데이터 설계 3-6).

- 통 번호는 판 안 번호 1부터. 지운 번호는 다시 쓰지 않음 (`Plan.last_container_id`, 결정 1)
- 메뉴는 이름 문구를 통에 복사해 둠 → 원본이 바뀌어도 이 판의 이름은 그대로 (NFR-A3)
- 통 상태 바꾸기 규칙(ContainerStatusPolicy)은 P11 한 경로와 판 끝 빈칸 메우기·돌아보기가 함께 씀
"""

from dataclasses import dataclass
from datetime import datetime

from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus, MenuKind, PlanStatus, StatusDecision


@dataclass(frozen=True)
class ContainerMenu:
    """통에 복사해 둔 메뉴.

    Attributes:
        kind: 메뉴 종류 (v1.0은 내 메뉴만 붙임, D-04·D-29)
        name: 이름 문구
        recipe_id: 레시피 번호 (RECIPE일 때)
        recipe_version: 레시피 버전 (RECIPE일 때)
        my_menu_id: 내 메뉴 번호 (MY_MENU일 때)
        image_key: 메뉴 그림 열쇠 (없으면 None = 화면이 첫 글자·이름으로 그림, D-82)
    """

    kind: MenuKind
    name: str
    recipe_id: str | None = None
    recipe_version: int | None = None
    my_menu_id: int | None = None
    image_key: str | None = None


@dataclass(frozen=True)
class Container:
    """통 하나.

    Attributes:
        container_id: 판 안 통 번호 (1부터)
        meal_day_order: 먹을 날 순서 (1 = 판의 첫 먹을 날)
        status: 지금 상태 (하나만)
        menu: 붙인 메뉴, 없으면 None
    """

    container_id: int
    meal_day_order: int
    status: ContainerStatus = ContainerStatus.UNDECIDED
    menu: ContainerMenu | None = None

    @property
    def is_checked(self) -> bool:
        """안 정함이 아닌지 (먹음·못 먹음·상해서 버림)."""
        return self.status is not ContainerStatus.UNDECIDED


@dataclass(frozen=True)
class ContainerSpec:
    """만든 통 기록 요청의 통 하나 (P09).

    Attributes:
        container_id: 판 안 통 번호
        meal_day_order: 먹을 날 순서
        my_menu_id: 붙일 내 메뉴 번호, 없으면 None
    """

    container_id: int
    meal_day_order: int
    my_menu_id: int | None = None


@dataclass(frozen=True)
class StatusChange:
    """통 상태 바꾸기 요청 하나 (누른 시각은 UseCase가 이미 다듬어 넘김).

    Attributes:
        new_status: 새 상태
        method: 바꾼 방법
        pressed_at: 누른 시각 (UTC)
        received_at: 서버가 받은 시각 (UTC)
        screen_opened_at: 화면 열린 시각, 없으면 None (걸린 초 셈)
    """

    new_status: ContainerStatus
    method: ChangeMethod
    pressed_at: datetime
    received_at: datetime
    screen_opened_at: datetime | None = None

    @property
    def elapsed_seconds(self) -> int | None:
        """걸린 초 = 누른 시각 − 화면 열린 시각 (화면 시각이 없거나 누른 시각보다 늦으면 None, NFR-P1 지표)."""
        if self.screen_opened_at is None or self.screen_opened_at > self.pressed_at:
            return None
        return int((self.pressed_at - self.screen_opened_at).total_seconds())


@dataclass(frozen=True)
class StatusHistory:
    """통 상태 이력 한 줄 (바뀔 때만 남김, 전·후 상태는 늘 다름).

    Attributes:
        plan_id: 판 번호
        container_id: 통 번호
        before_status: 바뀌기 전 상태
        after_status: 바뀐 뒤 상태
        method: 바꾼 방법
        pressed_at: 누른 시각 (UTC)
        received_at: 받은 시각 (UTC)
        elapsed_seconds: 걸린 초 (없으면 None)
    """

    plan_id: int
    container_id: int
    before_status: ContainerStatus
    after_status: ContainerStatus
    method: ChangeMethod
    pressed_at: datetime
    received_at: datetime
    elapsed_seconds: int | None = None


class ContainerStatusPolicy:
    """통 상태 바꾸기를 받을지 정함 (P11 규칙 차례 1 → 1-1 → 2 → 3 → 4 → 5, NFR-C1·C2·C6·C10)."""

    def decide(
        self,
        *,
        plan_status: PlanStatus,
        current: ContainerStatus,
        change: StatusChange,
        undecided_count: int,
        plan_ended_at: datetime | None,
        confirm_deadline: datetime | None,
        last_pressed_at: datetime | None,
    ) -> StatusDecision:
        """판단.

        Args:
            plan_status: 판 상태
            current: 통의 지금 상태
            change: 바꾸기 요청
            undecided_count: 판의 "안 정함" 통 수
            plan_ended_at: 판 끝 시각 (끝나기 전 None)
            confirm_deadline: 확정 마감 (판 끝 뒤 첫 08:00 KST, 끝나기 전 None)
            last_pressed_at: 그 통의 마지막 바뀜 누른 시각 (이력이 없으면 None)

        Returns:
            판단 결과
        """
        if current is change.new_status:
            return StatusDecision.IGNORE_SAME
        if last_pressed_at is not None and change.pressed_at < last_pressed_at:
            return StatusDecision.IGNORE_OLDER
        if plan_status is PlanStatus.ENDED:
            return self._decide_ended(change, plan_ended_at, confirm_deadline)
        if current is ContainerStatus.UNDECIDED:
            return StatusDecision.APPLY
        if change.method is ChangeMethod.CORRECTION or change.new_status is ContainerStatus.UNDECIDED:
            return StatusDecision.APPLY
        if undecided_count == 0:
            return StatusDecision.REJECT_ALL_CHECKED
        return StatusDecision.APPLY

    @staticmethod
    def _decide_ended(
        change: StatusChange, plan_ended_at: datetime | None, confirm_deadline: datetime | None
    ) -> StatusDecision:
        # 판 끝 전에 누른 "그때 체크"만 늦게 온 체크로 받음. 받은 시각이 확정 마감 전이면 확정 값에도 듦
        if (
            change.method is ChangeMethod.AT_THE_TIME
            and plan_ended_at is not None
            and confirm_deadline is not None
            and change.pressed_at <= plan_ended_at
        ):
            if change.received_at < confirm_deadline:
                return StatusDecision.APPLY_LATE_CONFIRMED
            return StatusDecision.APPLY_LATE
        return StatusDecision.REJECT_PLAN_ENDED
