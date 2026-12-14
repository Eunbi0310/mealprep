"""밀프렙 기록 칸 저장소·규칙 값 약속 (구현은 gateway).

- 쓰기 저장소(`PlanRepository`)와 읽기 저장소(`PlanReadRepository`)는 같은 UnitOfWork 트랜잭션을 씀
- 규칙 숫자는 `PlanRulesSource`로만 받음 (설정 모듈·SQLAlchemy를 UseCase가 import 하지 않게)
"""

from abc import ABC, abstractmethod
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime

from mealprep.prep.plan.domain.container import StatusHistory
from mealprep.prep.plan.domain.next_schedule import NextSchedule
from mealprep.prep.plan.domain.notification import (
    DeliveryStatus,
    FcmSendResult,
    NotificationCandidate,
    NotificationKind,
    OutgoingNotification,
    ReservationStatus,
)
from mealprep.prep.plan.domain.personal_standard import PersonalStandard
from mealprep.prep.plan.domain.plan import ContainerCountChange, MyMenu, Plan, PreviousPlan
from mealprep.prep.plan.domain.plan_result import PlanResult
from mealprep.prep.plan.domain.portion_guide_policy import GuideBasis
from mealprep.prep.plan.domain.reflection import Reflection
from mealprep.prep.plan.domain.values import RangeLimit
from mealprep.prep.plan.usecase.read_models import (
    AppNotice,
    CalendarDayEntry,
    CalendarSummary,
    MyMenuSummary,
    NextScheduleView,
    PendingSchedule,
)


@dataclass(frozen=True)
class PlanRules:
    """판 규칙 숫자 (설정 값 `rule-config`).

    Attributes:
        rule_version: 규칙 버전
        release_no: 제품 출시 번호
        meal_days: 먹을 날 수 범위
        container_count: 통 수 범위
        guide_rule_no: 안내 규칙 번호 범위
        my_menu_name_length: 내 메뉴 이름 길이 범위
        calendar_max_weeks: 달력 한 번에 볼 가장 긴 기간(주)
        next_schedule_default_days: 다음 판 일정이 없을 때 이어 하기 판정 기본 일수 (P20 다음 판 기본 일수)
        lunch_price_won: 점심값 (사 먹었다면 든 돈)
        standard_increase_step: 나만의 기준 "모자랐음" 늘림 폭
        standard_decrease_step: 나만의 기준 "양이 많아 남음" 통 하나당 줄임 폭
    """

    rule_version: str
    release_no: str
    meal_days: RangeLimit
    container_count: RangeLimit
    guide_rule_no: RangeLimit
    my_menu_name_length: RangeLimit
    calendar_max_weeks: int
    next_schedule_default_days: int
    lunch_price_won: int
    standard_increase_step: int
    standard_decrease_step: int


class PlanRulesSource(ABC):
    """지금 판 규칙 숫자를 주는 약속."""

    @abstractmethod
    def current(self) -> PlanRules:
        """지금 규칙 숫자.

        Returns:
            판 규칙 숫자 (공급처 실패 때는 마지막으로 읽은 값)
        """


class PlanRepository(ABC):
    """판 애그리게이트 쓰기 저장소 약속 (판 줄 잠금 = 같은 판 쓰기를 차례로)."""

    @abstractmethod
    def find_active_plan_id(self, member_id: int) -> int | None:
        """통 기록 전·진행 중 판 번호.

        Args:
            member_id: 회원 번호

        Returns:
            판 번호, 없으면 None
        """

    @abstractmethod
    def find_last_ended(self, member_id: int) -> PreviousPlan | None:
        """본인 마지막 끝난 판 (이어 하기 판정용).

        Args:
            member_id: 회원 번호

        Returns:
            마지막 끝난 판, 없으면 None
        """

    @abstractmethod
    def add(self, plan: Plan) -> Plan:
        """새 판을 넣음.

        Args:
            plan: 저장 전 판

        Returns:
            판 번호를 채운 판
        """

    @abstractmethod
    def mark_next_started(self, previous_plan_id: int) -> None:
        """지난 판의 다음 판 일정에 "다음 판 시작함"을 남김 (일정 줄이 있을 때만).

        Args:
            previous_plan_id: 지난 판 번호
        """

    @abstractmethod
    def cancel_reserved_reminders(self, previous_plan_id: int) -> int:
        """지난 판의 보내기 전 알림 예약(예정일 하루 전·3일 쉼)을 취소함.

        Args:
            previous_plan_id: 지난 판 번호

        Returns:
            취소한 예약 수
        """

    @abstractmethod
    def lock(self, plan_id: int, member_id: int) -> Plan:
        """본인 판을 잠그고 통 목록과 함께 읽음.

        Args:
            plan_id: 판 번호
            member_id: 회원 번호 (남의 판은 없는 판과 같음)

        Returns:
            판

        Raises:
            PlanNotFoundError: 판이 없거나 남의 판
        """

    @abstractmethod
    def save_containers(self, plan: Plan) -> None:
        """판 상태·끝 시각·가장 큰 통 번호·통 목록을 저장소와 맞춤 (새 통 넣기, 빠진 통 지우기, 상태 바꾸기).

        Args:
            plan: 바뀐 판
        """

    @abstractmethod
    def add_count_change(self, change: ContainerCountChange) -> None:
        """만든 통 수 고친 이력을 남김.

        Args:
            change: 이력 한 줄
        """

    @abstractmethod
    def add_my_menu(self, my_menu: MyMenu) -> MyMenu:
        """내 메뉴를 넣음.

        Args:
            my_menu: 저장 전 내 메뉴

        Returns:
            번호를 채운 내 메뉴
        """

    @abstractmethod
    def find_my_menus(self, plan_id: int, my_menu_ids: Iterable[int]) -> Mapping[int, MyMenu]:
        """이 판의 내 메뉴 중 주어진 번호만 읽음.

        Args:
            plan_id: 판 번호
            my_menu_ids: 찾을 번호

        Returns:
            번호 → 내 메뉴 (이 판에 없는 번호는 빠짐)
        """


class PlanReadRepository(ABC):
    """읽기 전용 조회 약속 (안내 바탕·달력)."""

    @abstractmethod
    def find_guide_basis(self, member_id: int) -> GuideBasis:
        """통 수 안내 바탕.

        Args:
            member_id: 회원 번호

        Returns:
            안내 바탕
        """

    @abstractmethod
    def find_active_plan_id(self, member_id: int) -> int | None:
        """통 기록 전·진행 중 판 번호."""

    @abstractmethod
    def find_calendar(self, member_id: int, start: date, end: date) -> CalendarSummary:
        """달력 값.

        Args:
            member_id: 회원 번호
            start: 시작 날 (한국 날짜, 포함)
            end: 끝 날 (한국 날짜, 포함)

        Returns:
            첫 판 시작 날·기간 안 기록 있는 날
        """

    @abstractmethod
    def find_calendar_day(self, member_id: int, day: date) -> list[CalendarDayEntry]:
        """그날 체크한 통 목록.

        Args:
            member_id: 회원 번호
            day: 한국 날짜

        Returns:
            (판 번호, 통 번호) 오름차순 목록
        """


class PlanLifecycleRepository(ABC):
    """판 끝 판정·오늘 화면이 쓰는 판 찾기 약속 (B3·B4)."""

    @abstractmethod
    def find_latest_plan_id(self, member_id: int) -> int | None:
        """본인 가장 최근에 시작한 판 번호 (상태 상관없음).

        Args:
            member_id: 회원 번호

        Returns:
            판 번호, 판이 없으면 None
        """

    @abstractmethod
    def find_last_ended_plan_id(self, member_id: int) -> int | None:
        """본인 가장 최근에 끝난 판 번호.

        Args:
            member_id: 회원 번호

        Returns:
            판 번호, 끝난 판이 없으면 None
        """

    @abstractmethod
    def has_later_plan(self, plan_id: int, member_id: int) -> bool:
        """이 판 뒤에 시작한 본인 판이 있는지 (NEXT_PLAN_STARTED 판단).

        Args:
            plan_id: 판 번호
            member_id: 회원 번호

        Returns:
            있으면 True
        """

    @abstractmethod
    def find_due_plan_ids(self, today: date) -> list[int]:
        """끝날 때가 됐을 수 있는 판 (prep-worker). 통 기록 전·진행 중 판 중 마지막 먹을 날이 오늘보다 이르거나
        통 기록이 있고 "안 정함" 통이 0개인 판.

        Args:
            today: 오늘 (한국 날짜, 기준 시각 = 오늘 0시)

        Returns:
            판 번호 오름차순
        """

    @abstractmethod
    def lock_by_id(self, plan_id: int) -> Plan:
        """판 번호만으로 판을 잠가 읽음 (prep-worker, 회원 조건 없음).

        Args:
            plan_id: 판 번호

        Returns:
            판

        Raises:
            PlanNotFoundError: 판이 없음 (조회 뒤 탈퇴로 지워짐 등)
        """

    @abstractmethod
    def list_my_menus(self, plan_id: int) -> list[MyMenuSummary]:
        """이 판의 내 메뉴 (번호 오름차순).

        Args:
            plan_id: 판 번호

        Returns:
            내 메뉴 목록
        """


class StatusHistoryRepository(ABC):
    """통 상태 이력 약속 (container_status_histories)."""

    @abstractmethod
    def find_last_pressed_at(self, plan_id: int, container_id: int) -> datetime | None:
        """그 통의 마지막 바뀜 누른 시각.

        Args:
            plan_id: 판 번호
            container_id: 통 번호

        Returns:
            가장 늦은 누른 시각, 이력이 없으면 None
        """

    @abstractmethod
    def add_all(self, histories: Iterable[StatusHistory]) -> None:
        """이력 줄을 넣음.

        Args:
            histories: 넣을 이력 (전·후 상태가 다른 것만)
        """

    @abstractmethod
    def find_by_containers(self, plan_id: int, container_ids: Iterable[int]) -> Mapping[int, Sequence[StatusHistory]]:
        """통마다 상태 이력 (받은 차례, 확정 값 쪽 상태를 다시 밟을 때 씀).

        Args:
            plan_id: 판 번호
            container_ids: 통 번호들

        Returns:
            통 번호 → 이력 (받은 시각·이력 번호 차례, 이력이 없는 통은 빠짐)
        """

    @abstractmethod
    def find_checked_dates(self, plan_id: int) -> Mapping[int, date]:
        """통마다 마지막 이력의 누른 날 (한국 날짜, 판 사본 `checkedDate`).

        Args:
            plan_id: 판 번호

        Returns:
            통 번호 → 누른 날 (이력이 없는 통은 빠짐)
        """


class PlanResultRepository(ABC):
    """판 결과 약속 (plan_results, 판 번호 고유 키)."""

    @abstractmethod
    def find(self, plan_id: int) -> PlanResult | None:
        """판 결과.

        Args:
            plan_id: 판 번호

        Returns:
            판 결과, 없으면 None
        """

    @abstractmethod
    def insert_if_absent(self, result: PlanResult) -> bool:
        """판 결과를 넣음 (`ON CONFLICT DO NOTHING`, 판 끝 판정 두 번에도 1줄, NFR-C12).

        Args:
            result: 판 결과

        Returns:
            넣었으면 True, 이미 있어 넣지 않았으면 False
        """

    @abstractmethod
    def save(self, result: PlanResult) -> None:
        """다시 센 값·표시를 저장함.

        Args:
            result: 바뀐 판 결과
        """

    @abstractmethod
    def record_first_view(self, plan_id: int, viewed_at: datetime) -> None:
        """처음 본 시각을 남김 (이미 있으면 그대로, 지표 7).

        Args:
            plan_id: 판 번호
            viewed_at: 본 시각
        """


class ReflectionRepository(ABC):
    """판 돌아보기 답 약속 (reflections·container_reflections)."""

    @abstractmethod
    def find(self, plan_id: int) -> Reflection | None:
        """이 판의 돌아보기 답.

        Args:
            plan_id: 판 번호

        Returns:
            답, 없으면 None
        """

    @abstractmethod
    def add(self, reflection: Reflection) -> None:
        """답을 넣음.

        Args:
            reflection: 돌아보기 답
        """


class PersonalStandardRepository(ABC):
    """나만의 기준 약속 (판(版)마다 새 줄, 지난 기준은 지우지 않음)."""

    @abstractmethod
    def find_latest(self, member_id: int) -> PersonalStandard | None:
        """회원의 가장 큰 판(版) 기준.

        Args:
            member_id: 회원 번호

        Returns:
            기준, 없으면 None
        """

    @abstractmethod
    def find_by_plan(self, plan_id: int) -> PersonalStandard | None:
        """이 판을 근거로 정한 기준.

        Args:
            plan_id: 판 번호

        Returns:
            기준, 없으면 None
        """

    @abstractmethod
    def add_version(self, standard: PersonalStandard) -> None:
        """새 판(版)을 넣음.

        Args:
            standard: 새 기준
        """


class NextScheduleRepository(ABC):
    """다음 판 일정 약속 (읽기 P01·P20, 정하기 P22)."""

    @abstractmethod
    def find_by_plan(self, plan_id: int) -> NextScheduleView | None:
        """지난 판의 다음 판 일정.

        Args:
            plan_id: 지난 판 번호

        Returns:
            일정, 없으면 None
        """

    @abstractmethod
    def find_for_update(self, plan_id: int) -> NextSchedule | None:
        """지난 판의 일정을 잠가 읽음 (P22 정하기, 판 줄은 부른 쪽이 이미 잠금).

        Args:
            plan_id: 지난 판 번호

        Returns:
            일정, 없으면 None
        """

    @abstractmethod
    def save(self, schedule: NextSchedule) -> None:
        """일정을 넣거나 고침 (판 번호 고유).

        Args:
            schedule: 일정
        """


@dataclass(frozen=True)
class NextScheduleRules:
    """다음 판 일정·예정일 알림 설정 값.

    Attributes:
        days: 다음 판까지 일수 범위 (1 ~ 60)
        reminder_days_before: 예정일 알림을 며칠 전에 보낼지 (1)
    """

    days: RangeLimit
    reminder_days_before: int


class NextScheduleRulesSource(ABC):
    """지금 다음 판 일정 설정 값을 주는 약속."""

    @abstractmethod
    def current(self) -> NextScheduleRules:
        """지금 설정 값.

        Returns:
            다음 판 일정 설정 값 (공급처 실패 때는 마지막으로 읽은 값)
        """


class ReminderReservationRepository(ABC):
    """알림 예약 약속 (reminder_reservations). 예약 줄은 "보낼 후보"일 뿐, 보낼 때 다시 확인함."""

    @abstractmethod
    def find_pending_schedule(self, member_id: int) -> PendingSchedule | None:
        """아직 시작 안 한 다음 판 예정일 (마지막 끝난 판의 일정, 진행 중 판 없음).

        Args:
            member_id: 회원 번호

        Returns:
            지난 판 번호·예정일, 없으면 None
        """

    @abstractmethod
    def reserve_if_absent(self, member_id: int, plan_id: int, kind: NotificationKind, send_date: date) -> bool:
        """예약을 넣음. 같은 판·종류·보낼 날의 살아 있는 예약이 있으면 넣지 않음 (부분 고유 색인).

        Args:
            member_id: 회원 번호
            plan_id: 지난 판 번호
            kind: 알림 종류
            send_date: 보낼 날

        Returns:
            넣었으면 True
        """

    @abstractmethod
    def cancel_reserved_by_member(self, member_id: int) -> int:
        """회원의 보내기 전 예약을 모두 취소함 (알림 안 받음).

        Args:
            member_id: 회원 번호

        Returns:
            취소한 수
        """

    @abstractmethod
    def cancel_reserved_by_plan(self, plan_id: int) -> int:
        """판의 보내기 전 예약을 모두 취소함 (예정일 바뀜).

        Args:
            plan_id: 지난 판 번호

        Returns:
            취소한 수
        """

    @abstractmethod
    def find_due_ids(self, today: date) -> list[int]:
        """보낼 날이 오늘이거나 지난 보내기 전 예약 번호 (회원 차례, 같은 회원은 먼저 보낼 종류부터).

        Args:
            today: 오늘 (한국 날짜)

        Returns:
            예약 번호 목록
        """

    @abstractmethod
    def lock_candidate(self, reservation_id: int) -> NotificationCandidate | None:
        """예약 줄을 잠그고 회원 동의·다음 판 시작 여부와 함께 읽음.

        Args:
            reservation_id: 예약 번호

        Returns:
            후보, 예약이 없거나 이미 보내기 전이 아니면 None
        """

    @abstractmethod
    def mark(self, reservation_id: int, status: ReservationStatus) -> None:
        """예약 상태를 바꿈.

        Args:
            reservation_id: 예약 번호
            status: 새 상태
        """


class NotificationRecordRepository(ABC):
    """알림 기록 약속 (notification_records, 회원 + 날짜 고유 = 하루 1회)."""

    @abstractmethod
    def insert_sending(
        self, member_id: int, notice_date: date, kind: NotificationKind, reservation_id: int, now: datetime
    ) -> int | None:
        """ "보내는 중" 기록을 먼저 넣음 (`ON CONFLICT DO NOTHING`).

        Args:
            member_id: 회원 번호
            notice_date: 알림 날짜 (한국 날짜)
            kind: 알림 종류
            reservation_id: 예약 번호
            now: 넣은 때

        Returns:
            기록 번호, 오늘 이미 알림 기록이 있으면 None
        """

    @abstractmethod
    def finish(self, record_id: int, status: DeliveryStatus, now: datetime) -> None:
        """전달 결과를 남김.

        Args:
            record_id: 기록 번호
            status: 전달 결과 (SENDING 말고)
            now: 결과 남긴 때
        """

    @abstractmethod
    def recover_stale_sending(self, before: datetime, now: datetime) -> int:
        """지난 실행에서 "보내는 중"으로 멈춘 기록을 다시 보내지 않고 "앱 안내"로, 그 예약을 SENT로 고침.

        Args:
            before: 이 시각보다 먼저 넣은 기록만 (이번 실행 시작 시각)
            now: 결과 남긴 때

        Returns:
            고친 기록 수
        """

    @abstractmethod
    def find_app_notices(self, member_id: int, notice_date: date) -> list[AppNotice]:
        """그날 닿지 않은 알림 (앱 안내로 대신 보일 것).

        Args:
            member_id: 회원 번호
            notice_date: 알림 날짜 (오늘, 한국 날짜)

        Returns:
            앱 안내 목록 (종류 차례)
        """


class FcmGateway(ABC):
    """FCM 알림 보내기 약속 (prep-worker만 부름, 요청 경로 밖)."""

    @abstractmethod
    def send(self, notification: OutgoingNotification) -> FcmSendResult:
        """알림 하나를 보냄. 바깥 오류는 예외 대신 우리 말 4가지로 돌려줌.

        분명한 실패(일시 불가·요청 많음)만 간격을 늘리며 다시 보내고, 응답 없음(시간 초과·끊김)은 닿았을 수 있어
        다시 보내지 않음 (중복 0 > 놓침 0).

        Args:
            notification: 보낼 알림

        Returns:
            보냄 / 끝내 실패 / 받을 수 없는 기기 / 응답 없음
        """
