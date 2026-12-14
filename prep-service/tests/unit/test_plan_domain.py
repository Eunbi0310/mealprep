"""판 애그리게이트·내 메뉴·안내 규칙 시험 (도메인, DB 없음)."""

from datetime import UTC, date, datetime

import pytest

from mealprep.prep.plan.domain.container import Container, ContainerMenu, ContainerSpec
from mealprep.prep.plan.domain.errors import (
    BelowCheckedCountError,
    ContainersAlreadyRecordedError,
    ContainersNotRecordedError,
    OutOfRangeError,
    PlanEndedError,
)
from mealprep.prep.plan.domain.plan import MyMenu, Plan, PreviousPlan
from mealprep.prep.plan.domain.portion_guide_policy import GuideBasis, GuideRule, PortionGuidePolicy
from mealprep.prep.plan.domain.values import ContainerStatus, Continuation, MenuKind, PlanStatus, RangeLimit

NOW = datetime(2026, 12, 12, 0, 0, tzinfo=UTC)
TODAY = date(2026, 12, 12)
U, E, N, D = (
    ContainerStatus.UNDECIDED,
    ContainerStatus.EATEN,
    ContainerStatus.NOT_EATEN,
    ContainerStatus.DISCARDED_SPOILED,
)
CONTAINERS = RangeLimit(1, 28)


def start(previous: PreviousPlan | None = None, confirmed: int = 5, suggested: int = 5) -> Plan:
    return Plan.start(
        member_id=1,
        meal_dates=[date(2026, 12, 14), date(2026, 12, 13)],
        confirmed_container_count=confirmed,
        suggested_container_count=suggested,
        guide_rule_no=1,
        release_no="v1.0",
        rule_version="2026.12-1",
        previous=previous,
        today=TODAY,
        default_next_days=7,
        now=NOW,
    )


def plan_with(statuses: list[ContainerStatus], status: PlanStatus = PlanStatus.IN_PROGRESS, days: int = 3) -> Plan:
    plan = start()
    plan.plan_id = 10
    plan.meal_dates = tuple(date(2026, 12, 12 + n) for n in range(days))
    plan.status = status
    plan.containers = [Container(i, min(i, days), s) for i, s in enumerate(statuses, start=1)]
    plan.last_container_id = len(statuses)
    return plan


# ---------------------------------------------------------------- 판 시작


def test_판_시작은_통_기록_전_날짜_정렬_첫_판():
    plan = start()

    assert plan.status is PlanStatus.BEFORE_RECORD
    assert plan.meal_dates == (date(2026, 12, 13), date(2026, 12, 14))
    assert plan.start_date == date(2026, 12, 13)
    assert (plan.continuation, plan.previous_plan_id, plan.last_container_id) == (Continuation.FIRST, None, 0)


@pytest.mark.parametrize(("confirmed", "kept"), [(5, True), (4, False)])
def test_안내_통_수를_그대로_썼는지_남김(confirmed, kept):
    assert start(confirmed=confirmed, suggested=5).kept_suggestion is kept


@pytest.mark.parametrize(
    ("ended", "first_days", "expected"),
    [
        (date(2026, 12, 12), 1, Continuation.CONTINUED),  # 마친 날 당일
        (date(2026, 12, 5), 7, Continuation.CONTINUED),  # 7일째 마지막 날
        (date(2026, 12, 4), 7, Continuation.RETURNED_AFTER_REST),
        (date(2026, 12, 5), None, Continuation.CONTINUED),  # 기본 7일
        (date(2026, 12, 4), None, Continuation.RETURNED_AFTER_REST),
        (date(2026, 10, 13), 60, Continuation.CONTINUED),
    ],
)
def test_이어_하기는_처음_정한_일수_안이면_이어_감(ended, first_days, expected):
    plan = start(PreviousPlan(plan_id=7, ended_date=ended, first_days=first_days))

    assert (plan.continuation, plan.previous_plan_id) == (expected, 7)


# ---------------------------------------------------------------- 내 메뉴


@pytest.mark.parametrize("name", ["", "   ", "가" * 21])
def test_내_메뉴_이름은_빈칸_뺀_1_20자(name):
    with pytest.raises(OutOfRangeError):
        MyMenu.create(1, name, 1, 20)


def test_내_메뉴는_앞뒤_빈칸을_빼고_확인_안_됨():
    menu = MyMenu.create(1, "  엄마표 제육 ", 1, 20)

    assert (menu.name, menu.storage_info) == ("엄마표 제육", "UNVERIFIED")


# ---------------------------------------------------------------- 만든 통 기록


def test_통_기록은_모두_안_정함_진행_중_가장_큰_번호_n():
    plan = plan_with([], PlanStatus.BEFORE_RECORD)

    plan.record_containers([ContainerSpec(2, 3), ContainerSpec(1, 1)], {})

    assert [(c.container_id, c.meal_day_order, c.status) for c in plan.containers] == [(1, 1, U), (2, 3, U)]
    assert (plan.status, plan.last_container_id) == (PlanStatus.IN_PROGRESS, 2)
    assert plan.progress().made_count == 2


@pytest.mark.parametrize(
    "specs",
    [
        [ContainerSpec(1, 1), ContainerSpec(3, 1)],
        [ContainerSpec(1, 1), ContainerSpec(1, 1)],
        [ContainerSpec(0, 1)],
        [ContainerSpec(1, 4)],
        [ContainerSpec(1, 0)],
        [ContainerSpec(1, 1, my_menu_id=5)],
    ],
)
def test_통_번호_먹을_날_내_메뉴가_틀리면_범위_밖(specs):
    plan = plan_with([], PlanStatus.BEFORE_RECORD)

    with pytest.raises(OutOfRangeError):
        plan.record_containers(specs, {})
    assert plan.status is PlanStatus.BEFORE_RECORD


def test_내_메뉴를_붙이면_이름을_복사():
    plan = plan_with([], PlanStatus.BEFORE_RECORD)
    menu = MyMenu(my_menu_id=5, plan_id=10, name="제육")

    plan.record_containers([ContainerSpec(1, 1, my_menu_id=5)], {5: menu})

    assert plan.containers[0].menu is not None
    assert (plan.containers[0].menu.name, plan.containers[0].menu.my_menu_id) == ("제육", 5)


def test_이미_기록된_판은_지금_통_목록과_함께_거절():
    plan = plan_with([U, E])

    with pytest.raises(ContainersAlreadyRecordedError) as caught:
        plan.record_containers([ContainerSpec(1, 1)], {})
    assert len(caught.value.containers) == 2
    assert caught.value.progress.eaten_count == 1


def test_끝난_판은_기록_고치기_모두_거절():
    plan = plan_with([E], PlanStatus.ENDED)

    with pytest.raises(PlanEndedError):
        plan.record_containers([ContainerSpec(1, 1)], {})
    with pytest.raises(PlanEndedError):
        plan.adjust_container_count(2, NOW)


# ---------------------------------------------------------------- 통 수 고치기


def test_늘리면_가장_큰_번호_더하기_1부터_마지막_먹을_날():
    plan = plan_with([E] * 5)

    change = plan.adjust_container_count(6, NOW)

    assert change is not None and (change.before_count, change.after_count) == (5, 6)
    assert plan.containers[-1] == Container(6, 3, U)
    assert plan.progress().made_count == 6 and plan.progress().eaten_count == 5 and plan.progress().remaining_count == 1


def test_줄이면_안_정함_중_큰_번호부터_지우고_가장_큰_번호는_그대로():
    plan = plan_with([E, U, U, U])

    plan.adjust_container_count(2, NOW)

    assert [c.container_id for c in plan.containers] == [1, 2]
    assert plan.last_container_id == 4
    plan.adjust_container_count(3, NOW)
    assert [c.container_id for c in plan.containers] == [1, 2, 5]


def test_체크된_통_수보다_적게는_못_줄임():
    plan = plan_with([E, N, D, U])

    with pytest.raises(BelowCheckedCountError) as caught:
        plan.adjust_container_count(2, NOW)
    assert caught.value.checked_count == 3
    assert plan.adjust_container_count(3, NOW) is not None


def test_같은_수면_바뀜_없음():
    plan = plan_with([E, U])

    assert plan.adjust_container_count(2, NOW) is None
    assert len(plan.containers) == 2


def test_통_기록_전에는_고칠_수_없음():
    with pytest.raises(ContainersNotRecordedError):
        plan_with([], PlanStatus.BEFORE_RECORD).adjust_container_count(2, NOW)


# ---------------------------------------------------------------- 안내 규칙


@pytest.mark.parametrize(
    ("basis", "expected"),
    [
        (GuideBasis(has_ended_plan=False), (GuideRule.FIRST_PLAN, None)),
        (GuideBasis(has_ended_plan=True, standard_count=None), (GuideRule.FIRST_PLAN, None)),
        (
            GuideBasis(True, 5, True, "SKIPPED", ("SKIPPED", "NOT_ASKED")),
            (GuideRule.ALL_SKIPPED, 5),
        ),
        (GuideBasis(True, 5, True, None, ()), (GuideRule.ALL_SKIPPED, 5)),
        (GuideBasis(True, 5, True, "NOT_ENOUGH", ()), (GuideRule.NOT_ENOUGH_PLUS_ONE, 5)),
        (GuideBasis(True, 28, True, "NOT_ENOUGH", ()), (GuideRule.NOT_ENOUGH_PLUS_ONE, 28)),
        (GuideBasis(True, 4, True, "SKIPPED", ("TOO_MUCH",)), (GuideRule.PERSONAL_STANDARD, 4)),
        (GuideBasis(True, 4, True, "JUST_RIGHT", ()), (GuideRule.PERSONAL_STANDARD, 4)),
        (GuideBasis(True, 4, False), (GuideRule.PERSONAL_STANDARD, 4)),
    ],
    ids=[
        "첫 판",
        "기준 없음",
        "모두 건너뜀",
        "양 답 없음 까닭 없음",
        "모자랐음",
        "모자랐음 28",
        "까닭 있음",
        "딱 맞음",
        "답 전",
    ],
)
def test_안내_규칙_고르기(basis, expected):
    decision = PortionGuidePolicy().decide(basis, CONTAINERS)

    assert (decision.rule_no, decision.base_container_count) == expected


# ---------------------------------------------------------------- 이번 판 메뉴 (P20 menus, D-41)


def my_menu(name: str, my_menu_id: int) -> ContainerMenu:
    return ContainerMenu(MenuKind.MY_MENU, name, my_menu_id=my_menu_id)


def recipe(name: str, recipe_id: str) -> ContainerMenu:
    return ContainerMenu(MenuKind.RECIPE, name, recipe_id=recipe_id, recipe_version=1)


def plan_with_menus(menus: list[ContainerMenu | None], container_ids: list[int] | None = None) -> Plan:
    plan = plan_with([U] * len(menus))
    ids = container_ids or list(range(1, len(menus) + 1))
    plan.containers = [Container(i, 1, U, menu) for i, menu in zip(ids, menus, strict=True)]
    return plan


def test_이번_판_메뉴는_통_번호_차례로_처음_나온_것만_같은_종류_이름은_한_번():
    curry, salad = my_menu("닭가슴살 카레", 1), my_menu("두부 샐러드", 2)
    plan = plan_with_menus([curry, my_menu("닭가슴살 카레", 3), salad, my_menu("닭가슴살 카레", 4)])

    assert plan.distinct_menus() == [curry, salad]


def test_이번_판_메뉴는_통_목록_순서가_아니라_통_번호_순서():
    first, second = my_menu("첫째 통 메뉴", 1), my_menu("셋째 통 메뉴", 3)
    plan = plan_with_menus([second, None, first], container_ids=[3, 2, 1])

    assert plan.distinct_menus() == [first, second]


def test_이번_판_메뉴는_이름이_같아도_종류가_다르면_따로():
    mine, theirs = my_menu("카레", 1), recipe("카레", "rcp-012")
    plan = plan_with_menus([mine, theirs, recipe("카레", "rcp-099")])

    assert plan.distinct_menus() == [mine, theirs]


def test_이번_판_메뉴는_메뉴_없는_통을_빼고_개수를_자르지_않음():
    menus = [my_menu(f"메뉴 {n}", n) for n in range(1, 7)]
    plan = plan_with_menus([None, *menus, None])

    assert plan.distinct_menus() == menus


@pytest.mark.parametrize("menus", [[None, None], []], ids=["메뉴 없는 통만", "통 기록 없음"])
def test_이번_판_메뉴가_없으면_빈_목록(menus):
    assert plan_with_menus(menus).distinct_menus() == []
