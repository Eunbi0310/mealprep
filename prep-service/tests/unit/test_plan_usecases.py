"""UseCase 시험 (메모리 가짜 저장소, DB 없음): 판 시작·달력·내 메뉴·통 기록·통 수 고치기·안내."""

from collections.abc import Iterable, Mapping
from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from mealprep.common.errors import BadRequestError
from mealprep.common.time import FixedClock
from mealprep.prep.member.domain.errors import ConsentRequiredError, MemberNotFoundError
from mealprep.prep.member.domain.member import Member, SignupConsentRecord
from mealprep.prep.member.domain.pending_cleanup import PendingCleanup
from mealprep.prep.member.usecase.interfaces import MemberRepository, PendingCleanupRepository
from mealprep.prep.plan.domain.container import ContainerSpec
from mealprep.prep.plan.domain.errors import OutOfRangeError, PlanInProgressExistsError, PlanNotFoundError
from mealprep.prep.plan.domain.plan import ContainerCountChange, MyMenu, Plan, PreviousPlan
from mealprep.prep.plan.domain.portion_guide_policy import GuideBasis, PortionGuidePolicy
from mealprep.prep.plan.domain.values import RangeLimit
from mealprep.prep.plan.usecase.add_my_menu import AddMyMenuCommand, AddMyMenuUseCase
from mealprep.prep.plan.usecase.adjust_container_count import AdjustContainerCountCommand, AdjustContainerCountUseCase
from mealprep.prep.plan.usecase.get_calendar import GetCalendarQuery, GetCalendarUseCase
from mealprep.prep.plan.usecase.get_plan_guide import GetPlanGuideUseCase
from mealprep.prep.plan.usecase.interfaces import PlanReadRepository, PlanRepository, PlanRules, PlanRulesSource
from mealprep.prep.plan.usecase.read_models import CalendarDayEntry, CalendarSummary
from mealprep.prep.plan.usecase.record_containers import RecordContainersCommand, RecordContainersUseCase
from mealprep.prep.plan.usecase.start_plan import StartPlanCommand, StartPlanUseCase
from mealprep.prep.shared.idempotency import IdempotencyRecord, IdempotencyRepository, IdempotentExecutor
from mealprep.prep.shared.unit_of_work import UnitOfWork

NOW = datetime(2026, 12, 12, 0, 0, tzinfo=UTC)
RULES = PlanRules(
    rule_version="2026.12-1",
    release_no="v1.0",
    meal_days=RangeLimit(1, 14),
    container_count=RangeLimit(1, 28),
    guide_rule_no=RangeLimit(1, 5),
    my_menu_name_length=RangeLimit(1, 20),
    calendar_max_weeks=26,
    next_schedule_default_days=7,
    lunch_price_won=9500,
    standard_increase_step=1,
    standard_decrease_step=1,
)
CONSENT = SignupConsentRecord(over14_confirmed=True, privacy_policy_version="2026-12-01")


class Uow(UnitOfWork):
    def __init__(self) -> None:
        self.began = 0

    def _begin(self) -> None:
        self.began += 1

    def _close(self) -> None:
        pass

    def commit(self) -> None:
        pass

    def rollback(self) -> None:
        pass


class Idem(IdempotencyRepository):
    def __init__(self) -> None:
        self.keys: set[tuple[str, str]] = set()

    def insert(self, record: IdempotencyRecord) -> bool:
        self.keys.add((record.owner_sub, record.idempotency_key))
        return True

    def find(self, owner_sub: str, idempotency_key: str) -> IdempotencyRecord | None:
        return None

    def save_response(self, owner_sub: str, idempotency_key: str, response_summary: Mapping[str, object]) -> None:
        pass

    def delete_created_before(self, cutoff: datetime) -> int:
        return 0


class Members(MemberRepository):
    def __init__(self) -> None:
        self.by_sub: dict[str, Member] = {}

    def find_by_sub(self, sub: str) -> Member | None:
        return self.by_sub.get(sub)

    def add_if_absent(self, member: Member) -> Member | None:
        if member.sub in self.by_sub:
            return None
        saved = replace(member, member_id=len(self.by_sub) + 1)
        self.by_sub[member.sub] = saved
        return saved

    def lock(self, member_id: int) -> None:
        pass


class Plans(PlanRepository):
    def __init__(self) -> None:
        self.plans: dict[int, Plan] = {}
        self.previous: PreviousPlan | None = None
        self.changes: list[ContainerCountChange] = []
        self.menus: dict[int, MyMenu] = {}
        self.cancelled: list[int] = []

    def find_active_plan_id(self, member_id: int) -> int | None:
        return next((p.id for p in self.plans.values() if p.member_id == member_id and p.is_active), None)

    def find_last_ended(self, member_id: int) -> PreviousPlan | None:
        return self.previous

    def add(self, plan: Plan) -> Plan:
        plan.plan_id = len(self.plans) + 100
        self.plans[plan.plan_id] = plan
        return plan

    def mark_next_started(self, previous_plan_id: int) -> None:
        pass

    def cancel_reserved_reminders(self, previous_plan_id: int) -> int:
        self.cancelled.append(previous_plan_id)
        return 1

    def lock(self, plan_id: int, member_id: int) -> Plan:
        plan = self.plans.get(plan_id)
        if plan is None or plan.member_id != member_id:
            raise PlanNotFoundError()
        return plan

    def save_containers(self, plan: Plan) -> None:
        pass

    def add_count_change(self, change: ContainerCountChange) -> None:
        self.changes.append(change)

    def add_my_menu(self, my_menu: MyMenu) -> MyMenu:
        saved = replace(my_menu, my_menu_id=len(self.menus) + 1)
        self.menus[saved.my_menu_id or 0] = saved
        return saved

    def find_my_menus(self, plan_id: int, my_menu_ids: Iterable[int]) -> Mapping[int, MyMenu]:
        return {i: m for i, m in self.menus.items() if i in set(my_menu_ids) and m.plan_id == plan_id}


class Reads(PlanReadRepository):
    def __init__(self, basis: GuideBasis) -> None:
        self.basis = basis

    def find_guide_basis(self, member_id: int) -> GuideBasis:
        return self.basis

    def find_active_plan_id(self, member_id: int) -> int | None:
        return None

    def find_calendar(self, member_id: int, start: date, end: date) -> CalendarSummary:
        return CalendarSummary(None, ())

    def find_calendar_day(self, member_id: int, day: date) -> list[CalendarDayEntry]:
        return []


class Rules(PlanRulesSource):
    def current(self) -> PlanRules:
        return RULES


class Cleanups(PendingCleanupRepository):
    """탈퇴 표시(뒷정리 대기) sub만 기억하는 시험용 저장소."""

    def __init__(self, *subs: str) -> None:
        self.subs = set(subs)

    def add_if_absent(self, sub: str, now: datetime) -> int:
        self.subs.add(sub)
        return len(self.subs)

    def exists_by_sub(self, sub: str) -> bool:
        return sub in self.subs

    def list_all(self) -> list[PendingCleanup]:
        return []

    def record_attempt(self, cleanup_id: int, now: datetime) -> None:
        return None

    def delete(self, cleanup_id: int) -> None:
        return None


@pytest.fixture
def env() -> dict[str, object]:
    uow, members, plans = Uow(), Members(), Plans()
    clock = FixedClock(NOW)
    executor = IdempotentExecutor(uow, Idem(), clock)
    return {
        "uow": uow,
        "members": members,
        "plans": plans,
        "cleanups": (cleanups := Cleanups("sub-withdrawn")),
        "start": StartPlanUseCase(executor, members, plans, Rules(), clock, cleanups),
        "menu": AddMyMenuUseCase(executor, members, plans, Rules()),
        "record": RecordContainersUseCase(executor, members, plans, Rules()),
        "adjust": AdjustContainerCountUseCase(executor, members, plans, Rules(), clock),
    }


def command(**overrides: object) -> StartPlanCommand:
    values: dict[str, object] = {
        "sub": "sub-a",
        "idempotency_key": "key-00000001",
        "meal_dates": (date(2026, 12, 13), date(2026, 12, 14)),
        "confirmed_container_count": 4,
        "suggested_container_count": 4,
        "guide_rule_no": 1,
        "consent": CONSENT,
    }
    values.update(overrides)
    return StartPlanCommand(**values)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "overrides",
    [
        {"meal_dates": ()},
        {"meal_dates": tuple(date(2026, 12, d) for d in range(13, 28))},
        {"confirmed_container_count": 0},
        {"suggested_container_count": 29},
        {"guide_rule_no": 6},
    ],
)
def test_판_시작_범위_밖은_트랜잭션_없이_거절(env, overrides):
    with pytest.raises(OutOfRangeError):
        env["start"].execute(command(**overrides))
    assert env["uow"].began == 0


def test_처음_보는_sub는_회원을_만들고_판은_통_기록_전(env):
    result = env["start"].execute(command())

    assert result.value.member_created is True
    assert result.status_code == 201
    plan = env["plans"].plans[result.value.plan_id]
    assert (plan.release_no, plan.rule_version) == ("v1.0", "2026.12-1")


def test_동의가_없으면_회원도_판도_없음(env):
    with pytest.raises(ConsentRequiredError):
        env["start"].execute(command(consent=None))
    assert env["members"].by_sub == {}


def test_탈퇴_표시_sub는_동의_검사보다_먼저_회원_없음_D43(env):
    with pytest.raises(MemberNotFoundError):
        env["start"].execute(command(sub="sub-withdrawn", consent=None))
    assert env["members"].by_sub == {}


def test_진행_중_판이_있으면_거절(env):
    first = env["start"].execute(command())

    with pytest.raises(PlanInProgressExistsError) as caught:
        env["start"].execute(command(idempotency_key="key-00000002"))
    assert caught.value.plan_id == first.value.plan_id


def test_지난_판이_있으면_예약을_취소하고_지난_판_번호를_줌(env):
    env["plans"].previous = PreviousPlan(plan_id=7, ended_date=date(2026, 12, 10), first_days=7)

    result = env["start"].execute(command())

    assert result.value.previous_plan_id == 7
    assert env["plans"].cancelled == [7]


def test_내_메뉴_통_기록_통_수_고치기_흐름(env):
    plan_id = env["start"].execute(command()).value.plan_id
    menu = env["menu"].execute(AddMyMenuCommand("sub-a", "key-menu-0001", plan_id, " 제육 ")).value
    specs = (ContainerSpec(1, 1, menu.my_menu_id), ContainerSpec(2, 2))

    recorded = env["record"].execute(RecordContainersCommand("sub-a", "key-rec-00001", plan_id, 2, specs)).value
    adjusted = env["adjust"].execute(AdjustContainerCountCommand("sub-a", "key-adj-00001", plan_id, 3))

    assert menu.name == "제육"
    assert recorded.containers[0].menu is not None and recorded.containers[0].menu.name == "제육"
    assert adjusted.status_code == 200
    assert adjusted.value.progress.made_count == 3
    assert env["plans"].changes[0].after_count == 3


def test_통_목록_개수가_통_수와_다르면_범위_밖(env):
    plan_id = env["start"].execute(command()).value.plan_id

    with pytest.raises(OutOfRangeError):
        env["record"].execute(RecordContainersCommand("sub-a", "key-rec-00002", plan_id, 3, (ContainerSpec(1, 1),)))


def test_회원이_없으면_MEMBER_NOT_FOUND(env):
    with pytest.raises(MemberNotFoundError):
        env["menu"].execute(AddMyMenuCommand("sub-none", "key-menu-0002", 1, "제육"))


def test_달력_기간_검사():
    members = Members()
    members.add_if_absent(Member.sign_up("sub-a", CONSENT, NOW))
    use_case = GetCalendarUseCase(Uow(), members, Reads(GuideBasis(False)), Rules())

    with pytest.raises(BadRequestError):
        use_case.get_calendar(GetCalendarQuery("sub-a", date(2026, 12, 2), date(2026, 12, 1)))
    with pytest.raises(OutOfRangeError):
        use_case.get_calendar(GetCalendarQuery("sub-a", date(2026, 12, 1), date(2027, 6, 1)))
    assert use_case.get_calendar(GetCalendarQuery("sub-a", date(2026, 12, 1), date(2027, 5, 31))).recorded_dates == ()


def test_안내는_규칙_값과_결정을_합침():
    members = Members()
    members.add_if_absent(Member.sign_up("sub-a", CONSENT, NOW))
    basis = GuideBasis(True, 4, True, "NOT_ENOUGH", ())
    use_case = GetPlanGuideUseCase(Uow(), members, Reads(basis), Rules(), PortionGuidePolicy())

    result = use_case.execute("sub-a")

    # 규칙 3: 나만의 기준(P19가 이미 만든 통 + 1로 정함) 그대로
    assert (result.guide_rule_no, result.base_container_count, result.rule_version) == (3, 4, "2026.12-1")


def test_안내는_회원_줄이_없어도_규칙_1_진행_중_판_없음_D42():
    use_case = GetPlanGuideUseCase(Uow(), Members(), Reads(GuideBasis(True, 4)), Rules(), PortionGuidePolicy())

    result = use_case.execute("sub-before-signup")

    assert (result.guide_rule_no, result.base_container_count, result.in_progress_plan_id) == (1, None, None)
