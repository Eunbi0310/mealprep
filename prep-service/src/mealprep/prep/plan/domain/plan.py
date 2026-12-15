"""판 애그리게이트 (plans·containers·my_menus·container_count_changes 표, 데이터 설계 3-5 ~ 3-9).

- 판 하나 안의 규칙은 여기서 지킴: 통 수 = 통 목록 개수(NFR-C7), 안 정함 통만 지움, 지운 번호 다시 안 씀(결정 1),
  끝난 판은 고치지 않음, 진행 현황 셈(NFR-C3)
- 판 시작 때 출시 번호·규칙 버전을 남김 (NFR-C11), 이어 하기는 지난 판의 처음 정한 일수로 판정 (NFR-C8)
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta
from enum import StrEnum

from mealprep.common.errors import FieldError
from mealprep.prep.plan.domain.container import (
    Container,
    ContainerMenu,
    ContainerSpec,
    ContainerStatusPolicy,
    StatusChange,
    StatusHistory,
)
from mealprep.prep.plan.domain.errors import (
    AllContainersCheckedError,
    BelowCheckedCountError,
    ContainerNotFoundError,
    ContainersAlreadyRecordedError,
    ContainersNotRecordedError,
    OutOfRangeError,
    PlanEndedError,
)
from mealprep.prep.plan.domain.values import (
    ChangeMethod,
    ContainerStatus,
    Continuation,
    MenuKind,
    PlanStatus,
    Progress,
    StatusDecision,
)

UNVERIFIED_STORAGE = "UNVERIFIED"


@dataclass(frozen=True)
class MyMenu:
    """내 메뉴 (본인 판에만 딸림, 보관 방법은 늘 확인 안 됨, NFR-S6·8.8 R1).

    Attributes:
        my_menu_id: 내 메뉴 번호 (저장 전 None)
        plan_id: 딸린 판 번호
        name: 앞뒤 빈칸을 뺀 이름
        storage_info: 보관 방법 상태 (늘 `UNVERIFIED`)
        image_key: 그림 열쇠 (선택, 모양만 검사한 값. 화면이 모르는 열쇠는 첫 글자 = D-83)
    """

    my_menu_id: int | None
    plan_id: int
    name: str
    storage_info: str = UNVERIFIED_STORAGE
    image_key: str | None = None

    @classmethod
    def create(
        cls, plan_id: int, raw_name: str, min_length: int, max_length: int, image_key: str | None = None
    ) -> MyMenu:
        """이름을 다듬어 내 메뉴를 만듦.

        Args:
            plan_id: 판 번호
            raw_name: 받은 이름 (앞뒤 빈칸 포함)
            min_length: 가장 짧은 길이 (설정 값)
            max_length: 가장 긴 길이 (설정 값)
            image_key: 그림 열쇠 (모양 검사는 요청 DTO가 함)

        Returns:
            저장 전 내 메뉴

        Raises:
            OutOfRangeError: 앞뒤 빈칸을 뺀 길이가 범위 밖
        """
        name = raw_name.strip()
        if not min_length <= len(name) <= max_length:
            raise OutOfRangeError(
                [FieldError(field="name", reason=f"앞뒤 빈칸을 뺀 {min_length} ~ {max_length}자여야 해요")],
                f"메뉴 이름은 {max_length}자까지 적을 수 있어요",
            )
        return cls(my_menu_id=None, plan_id=plan_id, name=name, image_key=image_key)


@dataclass(frozen=True)
class ContainerCountChange:
    """만든 통 수 고친 이력 한 줄 (같은 수면 남기지 않음).

    Attributes:
        plan_id: 판 번호
        before_count: 고치기 전 통 수
        after_count: 고친 뒤 통 수
        changed_at: 고친 시각 (UTC)
    """

    plan_id: int
    before_count: int
    after_count: int
    changed_at: datetime


@dataclass(frozen=True)
class PreviousPlan:
    """다음 판 시작 때 이어 하기 판정에 쓰는 본인 마지막 끝난 판.

    Attributes:
        plan_id: 판 번호
        ended_date: 판 끝 날짜 (한국 날짜)
        first_days: 다음 판까지 처음 정한 일수 (일정이 없으면 None)
    """

    plan_id: int
    ended_date: date
    first_days: int | None


@dataclass(frozen=True)
class StatusChangeOutcome:
    """통 상태 바꾸기 결과.

    Attributes:
        decision: 판단 (무시면 바뀜 없음)
        container: 판단 뒤 통 (바뀌지 않았으면 지금 통)
        history: 남길 상태 이력 (바뀌지 않았으면 None)
    """

    decision: StatusDecision
    container: Container
    history: StatusHistory | None


class FillResult(StrEnum):
    """빈칸 메우기 통 하나의 결과."""

    FILLED = "FILLED"
    SKIPPED_ALREADY_DECIDED = "SKIPPED_ALREADY_DECIDED"


@dataclass(frozen=True)
class BlankFillOutcome:
    """빈칸 메우기 결과.

    Attributes:
        results: (통 번호, 결과) 통 번호 오름차순
        histories: 남길 상태 이력 (메운 통만)
        remaining_blank_count: 메운 뒤 남은 빈칸 수
    """

    results: tuple[tuple[int, FillResult], ...]
    histories: tuple[StatusHistory, ...]
    remaining_blank_count: int


@dataclass
class Plan:
    """판 (애그리게이트 뿌리).

    Attributes:
        plan_id: 판 번호 (저장 전 None)
        member_id: 회원 번호
        status: 판 상태
        meal_dates: 먹을 날 (한국 날짜, 오름차순)
        confirmed_container_count: 판 시작 때 확정 통 수 (뒤에 안 바뀜, NFR-C13)
        suggested_container_count: 안내 통 수
        kept_suggestion: 안내 통 수를 그대로 썼는지
        guide_rule_no: 쓴 안내 규칙 번호
        release_no: 판 시작 때 출시 번호
        rule_version: 판 시작 때 규칙 버전
        previous_plan_id: 지난 판 번호 (첫 판이면 None)
        continuation: 이어 하기 판정
        started_at: 판 시작 시각 (UTC)
        ended_at: 판 끝 시각 (끝나기 전 None)
        last_container_id: 이 판에서 쓴 가장 큰 통 번호
        containers: 통 목록
    """

    plan_id: int | None
    member_id: int
    status: PlanStatus
    meal_dates: tuple[date, ...]
    confirmed_container_count: int
    suggested_container_count: int
    kept_suggestion: bool
    guide_rule_no: int
    release_no: str
    rule_version: str
    previous_plan_id: int | None
    continuation: Continuation
    started_at: datetime
    ended_at: datetime | None = None
    last_container_id: int = 0
    containers: list[Container] = field(default_factory=list)

    @classmethod
    def start(
        cls,
        *,
        member_id: int,
        meal_dates: Sequence[date],
        confirmed_container_count: int,
        suggested_container_count: int,
        guide_rule_no: int,
        release_no: str,
        rule_version: str,
        previous: PreviousPlan | None,
        today: date,
        default_next_days: int,
        now: datetime,
    ) -> Plan:
        """새 판을 시작함 (상태 통 기록 전).

        Args:
            member_id: 회원 번호
            meal_dates: 먹을 날 (범위·겹침 검사는 부른 쪽이 함)
            confirmed_container_count: 확정 통 수
            suggested_container_count: 안내 통 수
            guide_rule_no: 쓴 안내 규칙 번호
            release_no: 지금 출시 번호
            rule_version: 지금 규칙 버전
            previous: 본인 마지막 끝난 판, 없으면 None (첫 판)
            today: 오늘 (한국 날짜)
            default_next_days: 지난 판에 일정이 없을 때 쓰는 기본 일수
            now: 지금 시각 (UTC)

        Returns:
            저장 전 판
        """
        continuation = cls._judge_continuation(previous, today, default_next_days)
        return cls(
            plan_id=None,
            member_id=member_id,
            status=PlanStatus.BEFORE_RECORD,
            meal_dates=tuple(sorted(meal_dates)),
            confirmed_container_count=confirmed_container_count,
            suggested_container_count=suggested_container_count,
            kept_suggestion=confirmed_container_count == suggested_container_count,
            guide_rule_no=guide_rule_no,
            release_no=release_no,
            rule_version=rule_version,
            previous_plan_id=previous.plan_id if previous else None,
            continuation=continuation,
            started_at=now,
        )

    @staticmethod
    def _judge_continuation(previous: PreviousPlan | None, today: date, default_next_days: int) -> Continuation:
        # 마친 날 0일째 ~ 처음 정한 일수째 23:59 안이면 이어 감 (일정이 없으면 기본 일수, NFR-C8)
        if previous is None:
            return Continuation.FIRST
        days = previous.first_days if previous.first_days is not None else default_next_days
        if today <= previous.ended_date + timedelta(days=days):
            return Continuation.CONTINUED
        return Continuation.RETURNED_AFTER_REST

    @property
    def id(self) -> int:
        """저장된 판 번호.

        Raises:
            ValueError: 저장 전 판
        """
        if self.plan_id is None:
            raise ValueError("저장 전 판")
        return self.plan_id

    @property
    def start_date(self) -> date:
        """판 시작 날 = 첫 먹을 날."""
        return self.meal_dates[0]

    @property
    def is_active(self) -> bool:
        """통 기록 전·진행 중인지 (한 사람에게 1개)."""
        return self.status is not PlanStatus.ENDED

    def sorted_containers(self) -> list[Container]:
        """통 목록 (통 번호 오름차순)."""
        return sorted(self.containers, key=lambda container: container.container_id)

    def distinct_menus(self) -> list[ContainerMenu]:
        """이번 판 메뉴 (P20 `menus`, D-41).

        통 번호 오름차순으로 처음 나온 메뉴만 남김. 종류 + 이름이 같으면 같은 메뉴로 보고 1번만,
        메뉴 없는 통은 뺌, 개수는 자르지 않음 (화면이 4개 + "+n"). 메뉴가 없으면 빈 목록.
        """
        seen: set[tuple[MenuKind, str]] = set()
        menus: list[ContainerMenu] = []
        for container in self.sorted_containers():
            menu = container.menu
            if menu is None or (menu.kind, menu.name) in seen:
                continue
            seen.add((menu.kind, menu.name))
            menus.append(menu)
        return menus

    def progress(self) -> Progress:
        """진행 현황 (만든 통·먹음·안 정함)."""
        return Progress(
            made_count=len(self.containers),
            eaten_count=sum(1 for c in self.containers if c.status is ContainerStatus.EATEN),
            remaining_count=sum(1 for c in self.containers if c.status is ContainerStatus.UNDECIDED),
        )

    def checked_count(self) -> int:
        """체크된(안 정함이 아닌) 통 수."""
        return sum(1 for c in self.containers if c.is_checked)

    def ensure_not_ended(self) -> None:
        """끝난 판이면 고치지 않음.

        Raises:
            PlanEndedError: 판이 끝났을 때
        """
        if self.status is PlanStatus.ENDED:
            raise PlanEndedError()

    def record_containers(self, specs: Sequence[ContainerSpec], my_menus: Mapping[int, MyMenu]) -> None:
        """만든 통을 처음 기록함 → 모두 안 정함, 상태 진행 중 (P09).

        Args:
            specs: 통마다 번호·먹을 날 순서·붙일 내 메뉴 (개수 범위 검사는 부른 쪽이 함)
            my_menus: 이 판의 내 메뉴 (번호 → 내 메뉴). 요청에 온 번호만 담아 넘김

        Raises:
            PlanEndedError: 판이 끝남
            ContainersAlreadyRecordedError: 이미 통이 기록됨 (다른 기기에서 먼저)
            OutOfRangeError: 통 번호가 1 ~ n이 아님, 먹을 날 순서가 판의 먹을 날 수를 넘음, 이 판의 내 메뉴가 아님
        """
        self.ensure_not_ended()
        if self.status is PlanStatus.IN_PROGRESS:
            raise ContainersAlreadyRecordedError(self.sorted_containers(), self.progress())
        details = self._check_specs(specs, my_menus)
        if details:
            raise OutOfRangeError(details, "통 번호·먹을 날 순서·메뉴를 다시 확인해 주세요")
        self.containers = [
            Container(
                container_id=spec.container_id,
                meal_day_order=spec.meal_day_order,
                menu=self._menu_of(spec, my_menus),
            )
            for spec in sorted(specs, key=lambda item: item.container_id)
        ]
        self.last_container_id = len(self.containers)
        self.status = PlanStatus.IN_PROGRESS

    def _check_specs(self, specs: Sequence[ContainerSpec], my_menus: Mapping[int, MyMenu]) -> list[FieldError]:
        details: list[FieldError] = []
        expected_ids = set(range(1, len(specs) + 1))
        given_ids = [spec.container_id for spec in specs]
        if len(set(given_ids)) != len(given_ids) or set(given_ids) != expected_ids:
            details.append(FieldError(field="containers", reason="통 번호는 1부터 통 수까지 빠짐·겹침 없이 와야 해요"))
        day_count = len(self.meal_dates)
        for index, spec in enumerate(specs):
            if not 1 <= spec.meal_day_order <= day_count:
                details.append(
                    FieldError(
                        field=f"containers[{index}].mealDayOrder",
                        reason=f"1 ~ {day_count} 사이여야 해요 (이 판의 먹을 날 수)",
                    )
                )
            if spec.my_menu_id is not None and spec.my_menu_id not in my_menus:
                details.append(
                    FieldError(field=f"containers[{index}].menu.myMenuId", reason="이 판의 내 메뉴 번호가 아니에요")
                )
        return details

    @staticmethod
    def _menu_of(spec: ContainerSpec, my_menus: Mapping[int, MyMenu]) -> ContainerMenu | None:
        if spec.my_menu_id is None:
            return None
        my_menu = my_menus[spec.my_menu_id]
        return ContainerMenu(
            kind=MenuKind.MY_MENU, name=my_menu.name, my_menu_id=spec.my_menu_id, image_key=my_menu.image_key
        )

    def adjust_container_count(self, new_count: int, at: datetime) -> ContainerCountChange | None:
        """만든 통 수를 고침 (P10).

        - 늘릴 때: 가장 큰 번호 + 1부터 안 정함 통을 붙임, 먹을 날 순서 = 마지막 먹을 날
        - 줄일 때: 안 정함 통 중 번호가 큰 것부터 지움. 지운 번호는 다시 쓰지 않음
        - 같은 수: 바뀜 없음

        Args:
            new_count: 새 통 수 (범위 검사는 부른 쪽이 함)
            at: 고친 시각 (UTC)

        Returns:
            고친 이력, 같은 수면 None

        Raises:
            PlanEndedError: 판이 끝남
            ContainersNotRecordedError: 통 기록 전
            BelowCheckedCountError: 체크된 통 수보다 적게 줄이려 함
        """
        self.ensure_not_ended()
        if self.status is PlanStatus.BEFORE_RECORD:
            raise ContainersNotRecordedError()
        checked = self.checked_count()
        if new_count < checked:
            raise BelowCheckedCountError(checked)
        before = len(self.containers)
        if new_count == before:
            return None
        if new_count > before:
            self._append_undecided(new_count - before)
        else:
            self._remove_undecided(before - new_count)
        return ContainerCountChange(plan_id=self.id, before_count=before, after_count=new_count, changed_at=at)

    def _append_undecided(self, count: int) -> None:
        last_day_order = len(self.meal_dates)
        for _ in range(count):
            self.last_container_id += 1
            self.containers.append(Container(container_id=self.last_container_id, meal_day_order=last_day_order))

    def _remove_undecided(self, count: int) -> None:
        undecided = sorted((c for c in self.containers if not c.is_checked), key=lambda c: c.container_id, reverse=True)
        removing = {c.container_id for c in undecided[:count]}
        self.containers = [c for c in self.containers if c.container_id not in removing]

    # ------------------------------------------------------------ 끼니 체크·판 끝 (B3·B4)

    def find_container(self, container_id: int) -> Container | None:
        """통 번호로 통을 찾음 (없으면 None)."""
        return next((c for c in self.containers if c.container_id == container_id), None)

    def first_undecided(self) -> Container | None:
        """번호가 가장 작은 "안 정함" 통 (오늘의 통)."""
        return next((c for c in self.sorted_containers() if not c.is_checked), None)

    def containers_with(self, status: ContainerStatus) -> list[Container]:
        """그 상태인 통 (통 번호 오름차순)."""
        return [c for c in self.sorted_containers() if c.status is status]

    @property
    def all_eaten(self) -> bool:
        """통 기록이 있고 모든 통이 먹음인지 (양을 물을 판)."""
        return bool(self.containers) and all(c.status is ContainerStatus.EATEN for c in self.containers)

    def end(self, ended_at: datetime) -> None:
        """판을 마침 (판 끝 판정이 정한 끝 시각).

        Args:
            ended_at: 판 끝 시각 (UTC)
        """
        self.status = PlanStatus.ENDED
        self.ended_at = ended_at

    def change_container_status(
        self,
        container_id: int,
        change: StatusChange,
        *,
        policy: ContainerStatusPolicy,
        last_pressed_at: datetime | None,
        confirm_deadline: datetime | None,
    ) -> StatusChangeOutcome:
        """통 하나의 상태를 규칙대로 바꿈 (P11). 마지막 통을 체크해도 판을 끝내지 않음.

        Args:
            container_id: 통 번호
            change: 바꾸기 요청 (누른 시각은 다듬어진 값)
            policy: 받을지 정하는 규칙
            last_pressed_at: 그 통의 마지막 바뀜 누른 시각 (없으면 None)
            confirm_deadline: 확정 마감 (끝난 판일 때만)

        Returns:
            판단·통·이력

        Raises:
            ContainerNotFoundError: 이 판에 없는 통 번호
            AllContainersCheckedError: 모든 통 체크됨에 새 "그때 체크"
            PlanEndedError: 끝난 판을 늦은 체크가 아닌 방법으로 고치려 함
        """
        current = self.find_container(container_id)
        if current is None:
            raise ContainerNotFoundError([container_id])
        decision = policy.decide(
            plan_status=self.status,
            current=current.status,
            change=change,
            undecided_count=self.progress().remaining_count,
            plan_ended_at=self.ended_at,
            confirm_deadline=confirm_deadline,
            last_pressed_at=last_pressed_at,
        )
        if decision is StatusDecision.REJECT_ALL_CHECKED:
            raise AllContainersCheckedError(self.progress())
        if decision is StatusDecision.REJECT_PLAN_ENDED:
            raise PlanEndedError()
        if not decision.changes:
            return StatusChangeOutcome(decision=decision, container=current, history=None)
        changed = self._set_status(current, change.new_status)
        history = StatusHistory(
            plan_id=self.id,
            container_id=container_id,
            before_status=current.status,
            after_status=change.new_status,
            method=change.method,
            pressed_at=change.pressed_at,
            received_at=change.received_at,
            elapsed_seconds=change.elapsed_seconds,
        )
        return StatusChangeOutcome(decision=decision, container=changed, history=history)

    def fill_blanks(self, fills: Mapping[int, ContainerStatus] | None, at: datetime) -> BlankFillOutcome:
        """판 끝 빈칸 메우기 (P18): "안 정함" 통만 방법 "판 끝에 메움"으로 바꾸고 정해진 통은 건너뜀.

        Args:
            fills: 통 번호 → 새 상태. None이면 "모두 먹음" (빈칸 통 전부를 먹음으로)
            at: 메운 시각 (누른 시각 = 받은 시각)

        Returns:
            통마다 결과·이력·남은 빈칸 수

        Raises:
            ContainerNotFoundError: 이 판에 없는 통 번호
        """
        wanted = (
            {c.container_id: ContainerStatus.EATEN for c in self.containers_with(ContainerStatus.UNDECIDED)}
            if fills is None
            else dict(fills)
        )
        missing = [container_id for container_id in wanted if self.find_container(container_id) is None]
        if missing:
            raise ContainerNotFoundError(missing)
        results: list[tuple[int, FillResult]] = []
        histories: list[StatusHistory] = []
        for container_id in sorted(wanted):
            current = self.find_container(container_id)
            if current is None or current.is_checked:
                results.append((container_id, FillResult.SKIPPED_ALREADY_DECIDED))
                continue
            self._set_status(current, wanted[container_id])
            histories.append(self._history(current, wanted[container_id], ChangeMethod.PLAN_END_FILL, at))
            results.append((container_id, FillResult.FILLED))
        return BlankFillOutcome(
            results=tuple(results),
            histories=tuple(histories),
            remaining_blank_count=self.progress().remaining_count,
        )

    def correct_container_status(
        self, container_id: int, new_status: ContainerStatus, at: datetime
    ) -> StatusHistory | None:
        """끝난 판의 통 하나를 고침 (P21, 방법 "판 결과 고침"). 같은 상태면 바꾸지 않음.

        Args:
            container_id: 통 번호
            new_status: 새 상태
            at: 고친 시각 (누른 시각 = 받은 시각)

        Returns:
            남길 상태 이력 (바뀌지 않았으면 None)

        Raises:
            ContainerNotFoundError: 이 판에 없는 통 번호
        """
        current = self.find_container(container_id)
        if current is None:
            raise ContainerNotFoundError([container_id])
        if current.status is new_status:
            return None
        self._set_status(current, new_status)
        return self._history(current, new_status, ChangeMethod.RESULT_CORRECTION, at)

    def mark_spoiled(self, container_ids: Iterable[int], at: datetime) -> list[StatusHistory]:
        """돌아보기에서 "상함이 보임"을 고른 못 먹음 통을 "상해서 버림"으로 바꿈 (방법 REVIEW, FR-07-3).

        Args:
            container_ids: 바꿀 통 번호 (못 먹음이 아닌 통은 건너뜀)
            at: 바꾼 시각

        Returns:
            남길 상태 이력
        """
        histories: list[StatusHistory] = []
        for container_id in sorted(set(container_ids)):
            current = self.find_container(container_id)
            if current is None or current.status is not ContainerStatus.NOT_EATEN:
                continue
            self._set_status(current, ContainerStatus.DISCARDED_SPOILED)
            histories.append(self._history(current, ContainerStatus.DISCARDED_SPOILED, ChangeMethod.REVIEW, at))
        return histories

    def _set_status(self, current: Container, new_status: ContainerStatus) -> Container:
        changed = replace(current, status=new_status)
        self.containers = [changed if c.container_id == current.container_id else c for c in self.containers]
        return changed

    def _history(
        self, before: Container, new_status: ContainerStatus, method: ChangeMethod, at: datetime
    ) -> StatusHistory:
        return StatusHistory(
            plan_id=self.id,
            container_id=before.container_id,
            before_status=before.status,
            after_status=new_status,
            method=method,
            pressed_at=at,
            received_at=at,
        )


class ReturnGuidePolicy:
    """돌아옴 대상 지난 통을 고름 (P01, UFR-PREP-240).

    지난 먹을 날(오늘은 빼고) 중 체크가 0개인 날 수만큼 "안 정함" 통을 앞 번호부터 고름. 진행 중 판만.
    """

    @staticmethod
    def pick(plan: Plan, today: date, checked_dates: Mapping[int, date]) -> list[Container]:
        """돌아옴 대상 통.

        Args:
            plan: 판
            today: 오늘 (한국 날짜)
            checked_dates: 지금 체크된 통의 누른 날 (통 번호 → 한국 날짜)

        Returns:
            통 목록 (통 번호 오름차순, 없으면 빈 목록)
        """
        if plan.status is not PlanStatus.IN_PROGRESS:
            return []
        past_days = [day for day in plan.meal_dates if day < today]
        pressed_days = {
            checked_dates[c.container_id] for c in plan.containers if c.is_checked and c.container_id in checked_dates
        }
        empty_days = sum(1 for day in past_days if day not in pressed_days)
        # 몰아 체크의 누른 날은 오늘이라 지난 날이 계속 빈 날로 남음 → 지난 날 수에서 이미 체크한 통 수를 빼 상한을 둠
        checked_count = sum(1 for c in plan.containers if c.is_checked)
        count = max(0, min(empty_days, len(past_days) - checked_count))
        undecided = [c for c in plan.sorted_containers() if not c.is_checked]
        return undecided[:count]
