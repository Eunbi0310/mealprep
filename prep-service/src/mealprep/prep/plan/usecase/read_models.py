"""읽기 전용 경로가 돌려주는 값 (도메인 대상이 아닌 조회 결과)."""

from dataclasses import dataclass
from datetime import date

from mealprep.prep.plan.domain.notification import NotificationKind
from mealprep.prep.plan.domain.values import ContainerStatus


@dataclass(frozen=True)
class CalendarDayEntry:
    """그날 체크한 통 하나 (P05).

    Attributes:
        plan_id: 판 번호
        container_id: 통 번호
        menu_name: 통에 복사해 둔 메뉴 이름 (없으면 None)
        menu_image_key: 통에 복사해 둔 메뉴 그림 열쇠 (없으면 None)
        status: 그날 마지막으로 누른 상태
    """

    plan_id: int
    container_id: int
    menu_name: str | None
    menu_image_key: str | None
    status: ContainerStatus


@dataclass(frozen=True)
class MenuLabel:
    """메뉴 이름 + 그림 열쇠 (보이기만 하는 곳, G-4).

    Attributes:
        name: 이름
        image_key: 그림 열쇠 (없으면 None)
    """

    name: str
    image_key: str | None


@dataclass(frozen=True)
class EndedPlanItem:
    """지난 판 한 줄 (P02).

    Attributes:
        plan_id: 판 번호
        start_date: 시작 날 (먹을 날 첫 날)
        end_date: 끝난 날 (판 결과의 끝난 날)
        menus: 통에 복사된 메뉴 (이름은 겹침 없이 통 번호 차례, 이름이 같으면 앞선 통의 그림)
        made_count: 만든 통 수 (판 결과 최신 값)
        eaten_count: 먹은 통 수 (판 결과 최신 값)
    """

    plan_id: int
    start_date: date
    end_date: date
    menus: tuple[MenuLabel, ...]
    made_count: int
    eaten_count: int


@dataclass(frozen=True)
class CalendarSummary:
    """달력 값 (P04).

    Attributes:
        first_plan_start_date: 첫 판 시작 날 (판이 없으면 None)
        recorded_dates: 기간 안 기록 있는 날 (오름차순, 겹침 없음)
    """

    first_plan_start_date: date | None
    recorded_dates: tuple[date, ...]


@dataclass(frozen=True)
class NextScheduleView:
    """다음 판 일정 한 줄 (지난 판 하나에 1줄, P01 예정일·P20 다음 판 일정).

    Attributes:
        plan_id: 지난 판 번호
        ended_date: 판 끝 날짜
        first_days: 처음 정한 일수 (정하기 전 None)
        current_days: 지금 일수 (정하기 전 None)
        scheduled_date: 예정일 (정하기 전 None)
        next_started: 다음 판을 시작했는지
    """

    plan_id: int
    ended_date: date
    first_days: int | None
    current_days: int | None
    scheduled_date: date | None
    next_started: bool


@dataclass(frozen=True)
class MyMenuSummary:
    """판 사본의 내 메뉴 하나 (P01 `plan.myMenus`).

    Attributes:
        my_menu_id: 내 메뉴 번호
        name: 이름
        image_key: 그림 열쇠 (없으면 None)
    """

    my_menu_id: int
    name: str
    image_key: str | None


@dataclass(frozen=True)
class PendingSchedule:
    """아직 시작 안 한 다음 판 예정일 (P15 받음일 때 예약할 곳).

    Attributes:
        plan_id: 지난 판 번호
        scheduled_date: 예정일
    """

    plan_id: int
    scheduled_date: date


@dataclass(frozen=True)
class AppNotice:
    """닿지 않은 알림을 대신하는 앱 안내 (P01 `appNotices`).

    Attributes:
        kind: 알림 종류
        notice_date: 알림 날짜
    """

    kind: NotificationKind
    notice_date: date
