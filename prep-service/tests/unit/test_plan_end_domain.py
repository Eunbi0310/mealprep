"""B3·B4 도메인 시험: 통 상태 바꾸기 규칙, 판 끝 판정·확정 마감 경계, 판 결과 셈, 돌아보기·나만의 기준 (DB 없음)."""

from datetime import date, datetime, time, timedelta

import pytest

from mealprep.common.time import kst_datetime
from mealprep.prep.plan.domain.container import (
    Container,
    ContainerMenu,
    ContainerStatusPolicy,
    StatusChange,
    StatusHistory,
)
from mealprep.prep.plan.domain.errors import (
    AllContainersCheckedError,
    ContainerNotFoundError,
    NotAskableContainerError,
    PlanEndedError,
)
from mealprep.prep.plan.domain.personal_standard import (
    PersonalStandard,
    PersonalStandardPolicy,
    StandardChange,
    StandardRule,
)
from mealprep.prep.plan.domain.plan import FillResult, Plan
from mealprep.prep.plan.domain.plan_end_policy import PlanEndPolicy
from mealprep.prep.plan.domain.plan_result import (
    CheerMessageType,
    ConfirmedMove,
    PlanResult,
    ResultNumbers,
    confirmed_status,
)
from mealprep.prep.plan.domain.portion_guide_policy import PortionAnswer
from mealprep.prep.plan.domain.reflection import Reason, ReasonAnswer, Reflection, ReviewSheet
from mealprep.prep.plan.domain.values import (
    ChangeMethod,
    ContainerStatus,
    Continuation,
    MenuKind,
    PlanStatus,
    RangeLimit,
    StatusDecision,
)

U, E, N, D = (
    ContainerStatus.UNDECIDED,
    ContainerStatus.EATEN,
    ContainerStatus.NOT_EATEN,
    ContainerStatus.DISCARDED_SPOILED,
)
AT, FIX = ChangeMethod.AT_THE_TIME, ChangeMethod.CORRECTION
LAST_DAY = date(2026, 12, 14)
STARTED = kst_datetime(date(2026, 12, 11), time(20, 0))
MIDNIGHT_AFTER = kst_datetime(date(2026, 12, 15), time(0, 0))
POLICY = ContainerStatusPolicy()
END = PlanEndPolicy()
RULE = StandardRule(count_range=RangeLimit(1, 28), increase_step=1, decrease_step=1)


def kst(day: int, hour: int, minute: int = 0, second: int = 0) -> datetime:
    """2026-12-{day} 한국 시각."""
    return kst_datetime(date(2026, 12, day), time(hour, minute, second))


def make_plan(
    statuses: list[ContainerStatus],
    status: PlanStatus = PlanStatus.IN_PROGRESS,
    ended_at: datetime | None = None,
    menus: list[str | None] | None = None,
) -> Plan:
    """12-12 ~ 12-14 판 (통 상태 지정)."""
    names = menus or [None] * len(statuses)
    return Plan(
        plan_id=7,
        member_id=1,
        status=status,
        meal_dates=(date(2026, 12, 12), date(2026, 12, 13), LAST_DAY),
        confirmed_container_count=max(len(statuses), 3),
        suggested_container_count=3,
        kept_suggestion=True,
        guide_rule_no=1,
        release_no="v1.0",
        rule_version="2026.12-1",
        previous_plan_id=None,
        continuation=Continuation.FIRST,
        started_at=STARTED,
        ended_at=ended_at,
        last_container_id=len(statuses),
        containers=[
            Container(i, min(i, 3), s, ContainerMenu(MenuKind.MY_MENU, name, my_menu_id=i) if name else None)
            for i, (s, name) in enumerate(zip(statuses, names, strict=True), start=1)
        ],
    )


def change(new: ContainerStatus, method: ChangeMethod = AT, pressed: datetime | None = None, received=None):
    pressed_at = pressed or kst(13, 12)
    return StatusChange(new, method, pressed_at, received or pressed_at)


# ---------------------------------------------------------------- P11 규칙 차례 (ContainerStatusPolicy)


@pytest.mark.parametrize(
    ("plan_status", "current", "new", "method", "undecided", "expected"),
    [
        (PlanStatus.IN_PROGRESS, E, E, AT, 2, StatusDecision.IGNORE_SAME),
        (PlanStatus.IN_PROGRESS, U, E, AT, 2, StatusDecision.APPLY),
        (PlanStatus.IN_PROGRESS, E, U, AT, 0, StatusDecision.APPLY),  # 되돌리기는 모든 통 체크됨이어도 받음
        (PlanStatus.IN_PROGRESS, E, N, FIX, 0, StatusDecision.APPLY),  # 지난 날 고치기
        (PlanStatus.IN_PROGRESS, E, N, AT, 0, StatusDecision.REJECT_ALL_CHECKED),
        (PlanStatus.IN_PROGRESS, E, N, AT, 1, StatusDecision.APPLY),
    ],
    ids=["같은 상태", "안 정함", "되돌리기", "고침", "모든 통 체크됨", "남은 통 있음"],
)
def test_P11_판_진행_중_규칙_차례(plan_status, current, new, method, undecided, expected):
    decision = POLICY.decide(
        plan_status=plan_status,
        current=current,
        change=change(new, method),
        undecided_count=undecided,
        plan_ended_at=None,
        confirm_deadline=None,
        last_pressed_at=None,
    )

    assert decision is expected


def test_P11_더_나중에_누른_기록이_이미_있으면_무시():
    decision = POLICY.decide(
        plan_status=PlanStatus.IN_PROGRESS,
        current=E,
        change=change(N, pressed=kst(13, 12)),
        undecided_count=1,
        plan_ended_at=None,
        confirm_deadline=None,
        last_pressed_at=kst(13, 12, 0, 1),
    )

    assert decision is StatusDecision.IGNORE_OLDER


@pytest.mark.parametrize(
    ("pressed", "received", "method", "expected"),
    [
        (kst(14, 23, 59), kst(15, 7, 59, 59), AT, StatusDecision.APPLY_LATE_CONFIRMED),  # 08:00 1초 전
        (kst(14, 23, 59), kst(15, 8, 0), AT, StatusDecision.APPLY_LATE),  # 08:00 정각 = 마감 지남
        (kst(15, 0, 0), kst(15, 1, 0), AT, StatusDecision.APPLY_LATE_CONFIRMED),  # 끝 시각과 같은 때 누름
        (kst(15, 0, 0, 1), kst(15, 1, 0), AT, StatusDecision.REJECT_PLAN_ENDED),  # 판 끝 뒤 누름
        (kst(14, 23, 59), kst(15, 1, 0), FIX, StatusDecision.REJECT_PLAN_ENDED),  # 고침은 늦은 체크 아님
    ],
    ids=["마감 1초 전", "마감 정각", "끝 시각에 누름", "끝 뒤 누름", "끝난 판 고침"],
)
def test_P11_끝난_판_늦은_체크와_확정_마감_경계(pressed, received, method, expected):
    decision = POLICY.decide(
        plan_status=PlanStatus.ENDED,
        current=U,
        change=change(E, method, pressed, received),
        undecided_count=1,
        plan_ended_at=MIDNIGHT_AFTER,
        confirm_deadline=END.confirm_deadline(MIDNIGHT_AFTER),
        last_pressed_at=None,
    )

    assert decision is expected


def test_P11_바뀜은_이력_한_줄_무시는_이력_없음():
    plan = make_plan([U, U, U])

    applied = plan.change_container_status(1, change(E), policy=POLICY, last_pressed_at=None, confirm_deadline=None)
    ignored = plan.change_container_status(1, change(E), policy=POLICY, last_pressed_at=None, confirm_deadline=None)

    assert applied.history is not None
    assert (applied.history.before_status, applied.history.after_status) == (U, E)
    assert ignored.history is None
    assert plan.progress().eaten_count == 1


def test_P11_없는_통_404_모든_통_체크됨_409_끝난_판_고침_409():
    plan = make_plan([E, N])
    with pytest.raises(ContainerNotFoundError):
        plan.change_container_status(9, change(E), policy=POLICY, last_pressed_at=None, confirm_deadline=None)
    with pytest.raises(AllContainersCheckedError):
        plan.change_container_status(2, change(D), policy=POLICY, last_pressed_at=None, confirm_deadline=None)
    ended = make_plan([E, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    with pytest.raises(PlanEndedError):
        ended.change_container_status(
            2,
            change(E, FIX),
            policy=POLICY,
            last_pressed_at=None,
            confirm_deadline=END.confirm_deadline(MIDNIGHT_AFTER),
        )


@pytest.mark.parametrize(
    ("opened", "pressed", "expected"),
    [(kst(13, 12), kst(13, 12, 0, 4), 4), (None, kst(13, 12), None), (kst(13, 12, 1), kst(13, 12), None)],
    ids=["4초", "화면 시각 없음", "화면이 누름보다 늦음"],
)
def test_P11_걸린_초(opened, pressed, expected):
    assert StatusChange(E, AT, pressed, pressed, opened).elapsed_seconds == expected


# ---------------------------------------------------------------- 판 끝 판정 (KST 0시·08:00 경계)


@pytest.mark.parametrize(
    ("now", "statuses", "status", "expected"),
    [
        (kst(14, 23, 59, 59), [E, U, U], PlanStatus.IN_PROGRESS, None),  # 마지막 날 23:59:59
        (kst(15, 0, 0), [E, U, U], PlanStatus.IN_PROGRESS, MIDNIGHT_AFTER),  # 다음 날 0시 정각
        (kst(17, 8, 0), [E, U, U], PlanStatus.IN_PROGRESS, MIDNIGHT_AFTER),  # 밀린 날: 끝 시각은 그때 0시
        (kst(15, 0, 0), [], PlanStatus.BEFORE_RECORD, MIDNIGHT_AFTER),  # 통 기록 없음 판도 마침
        (kst(13, 9, 0), [E, E, N], PlanStatus.IN_PROGRESS, kst(13, 9, 0)),  # 모든 통 체크됨 → 지금
        (kst(13, 9, 0), [], PlanStatus.BEFORE_RECORD, None),
    ],
    ids=["23:59:59", "0시 정각", "밀린 날", "통 기록 없음", "모든 통 체크됨", "기록 전 진행 중"],
)
def test_판_끝_시각(now, statuses, status, expected):
    assert END.find_end_time(make_plan(statuses, status), now) == expected


def test_판_끝_시각은_판_시작보다_이르지_않음():
    plan = make_plan([U], PlanStatus.IN_PROGRESS)
    plan.started_at = kst(16, 10)  # 지난 날짜로 시작한 판

    assert END.find_end_time(plan, kst(16, 11)) == kst(16, 10)


@pytest.mark.parametrize(
    ("ended_at", "deadline"),
    [
        (MIDNIGHT_AFTER, kst(15, 8, 0)),
        (kst(13, 7, 59), kst(13, 8, 0)),
        (kst(13, 8, 0), kst(14, 8, 0)),  # 08:00 정각에 끝나면 다음 날 08:00
        (kst(13, 21, 0), kst(14, 8, 0)),
    ],
)
def test_확정_마감은_판_끝_뒤_첫_08시(ended_at, deadline):
    assert END.confirm_deadline(ended_at) == deadline


@pytest.mark.parametrize(
    ("ended_at", "expected"),
    [(MIDNIGHT_AFTER, LAST_DAY), (kst(13, 9, 0), date(2026, 12, 13))],
    ids=["0시에 끝남 → 마지막 날", "모두 체크 → 그날"],
)
def test_마친_날(ended_at, expected):
    assert END.ended_date(make_plan([E]), ended_at) == expected


# ---------------------------------------------------------------- 판 결과 셈 (완료율 = 먹음 ÷ 만든 통)


@pytest.mark.parametrize(
    ("statuses", "made", "eaten", "rate"),
    [
        ([], 0, 0, None),  # 통 0개 → 완료율 없음
        ([E, E, E, E], 4, 4, 1.0),
        ([E, U, U], 3, 1, 0.333),  # 빈칸도 분모
        ([E, D, N], 3, 1, 0.333),  # 상해서 버림도 분모
        ([E, E, N, D, U, U, U], 7, 2, 0.286),
    ],
)
def test_완료율(statuses, made, eaten, rate):
    numbers = ResultNumbers.count(make_plan(statuses).containers)

    assert (numbers.made_count, numbers.eaten_count) == (made, eaten)
    assert numbers.completion_rate == (pytest.approx(rate, abs=0.001) if rate is not None else None)
    assert numbers.made_count == (
        numbers.eaten_count + numbers.not_eaten_count + numbers.safe_discard_count + numbers.blank_count
    )


def test_판_결과_처음_값과_통_기록_없음():
    empty = PlanResult.from_plan(make_plan([], PlanStatus.ENDED, MIDNIGHT_AFTER), LAST_DAY)
    full = PlanResult.from_plan(make_plan([E, E, E], PlanStatus.ENDED, MIDNIGHT_AFTER), LAST_DAY)
    blank = PlanResult.from_plan(make_plan([E, U, E], PlanStatus.ENDED, MIDNIGHT_AFTER), LAST_DAY)

    assert (empty.no_container_record, empty.all_checked_in_time) == (True, False)
    assert (full.no_container_record, full.all_checked_in_time) == (False, True)
    assert blank.all_checked_in_time is False
    assert full.confirmed == full.latest


def test_되돌리기_뒤_늦은_체크는_최신_값만_다시_셈():
    plan = make_plan([E, U, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    result = PlanResult.from_plan(plan, LAST_DAY)
    plan.change_container_status(
        2,
        change(E, AT, kst(14, 23, 0), kst(15, 9, 0)),
        policy=POLICY,
        last_pressed_at=None,
        confirm_deadline=END.confirm_deadline(MIDNIGHT_AFTER),
    )

    result.recount_latest(plan)

    assert (result.confirmed.eaten_count, result.latest.eaten_count) == (1, 2)


def test_빈칸_메우기는_확정_최신_모두_다시_세고_제때_다_체크_아님():
    plan = make_plan([E, U, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    result = PlanResult.from_plan(plan, LAST_DAY)

    outcome = plan.fill_blanks({2: E, 1: N}, kst(15, 10))
    result.apply_fill(plan, [ConfirmedMove(confirmed_before=U, after=E)])

    assert outcome.results == ((1, FillResult.SKIPPED_ALREADY_DECIDED), (2, FillResult.FILLED))
    assert outcome.remaining_blank_count == 1
    assert outcome.histories[0].method is ChangeMethod.PLAN_END_FILL
    assert (result.confirmed.eaten_count, result.latest.blank_count) == (2, 1)
    assert (result.includes_fill, result.all_checked_in_time) == (True, False)


# ---------------------------------------------------------------- 확정 값 (B-1, D-35·D-39, 데이터 설계 5-3)

DEADLINE = END.confirm_deadline(MIDNIGHT_AFTER)  # 12-15 08:00 KST
REVIEW, FILL = ChangeMethod.REVIEW, ChangeMethod.PLAN_END_FILL


def history(container_id: int, before, after, method, received: datetime) -> StatusHistory:
    """이력 한 줄 (누른 시각 = 받은 시각)."""
    return StatusHistory(7, container_id, before, after, method, received, received)


def test_확정_쪽_상태_이력이_없으면_지금_상태():
    assert confirmed_status([], E, DEADLINE) is E


@pytest.mark.parametrize(
    ("histories", "expected"),
    [
        ([history(1, U, E, AT, kst(14, 20))], E),
        ([history(1, U, E, AT, kst(15, 7, 59, 59))], E),
        ([history(1, U, E, AT, kst(15, 8))], U),
        ([history(1, U, E, AT, kst(14, 20)), history(1, E, U, AT, kst(15, 9))], E),
        ([history(1, N, D, REVIEW, kst(15, 1))], N),
        ([history(1, U, N, FILL, kst(15, 9))], N),
        ([history(1, U, E, AT, kst(14, 20)), history(1, E, U, AT, kst(15, 9)), history(1, U, N, FILL, kst(15, 10))], E),
        ([history(1, U, E, AT, kst(15, 9)), history(1, E, U, AT, kst(15, 9, 1))], U),
    ],
    ids=[
        "판 중 체크",
        "마감 1초 전 도착",
        "마감 정각 도착은 최신만",
        "마감 뒤 되돌리기는 최신만",
        "상함이 보임은 최신만",
        "빈칸 메우기",
        "마감 때 먹음이던 통 메우기는 안 듦",
        "마감 뒤 체크·되돌리기 모두 최신만",
    ],
)
def test_확정_쪽_상태는_이력을_받은_차례대로_다시_밟음(histories, expected):
    assert confirmed_status(histories, U, DEADLINE) is expected


def test_빈칸_메우기는_확정_쪽에서_빈칸이던_통만_확정에_더함():
    plan = make_plan([E, N, U, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    result = PlanResult.from_plan(plan, LAST_DAY)
    plan.change_container_status(
        3, change(E, AT, kst(14, 23), kst(15, 9)), policy=POLICY, last_pressed_at=None, confirm_deadline=DEADLINE
    )
    result.recount_latest(plan)
    plan.fill_blanks({4: E}, kst(15, 10))

    result.apply_fill(plan, [ConfirmedMove(confirmed_before=U, after=E)])

    assert (result.confirmed.eaten_count, result.confirmed.blank_count) == (2, 1)
    assert result.confirmed.completion_rate == pytest.approx(2 / 4)
    assert (result.latest.eaten_count, result.latest.blank_count) == (3, 0)
    assert result.includes_fill is True


def test_마감_때_정해진_통을_메우면_확정_값은_그대로_메움_표시도_안_함():
    plan = make_plan([E, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    result = PlanResult.from_plan(plan, LAST_DAY)
    before = result.confirmed
    plan.fill_blanks({2: N}, kst(15, 10))

    result.apply_fill(plan, [ConfirmedMove(confirmed_before=E, after=N)])

    assert result.confirmed == before
    assert result.includes_fill is False
    assert result.latest.not_eaten_count == 1


def test_마감_전_늦은_체크는_그_통만_확정에_옮기고_상함이_보임은_그대로():
    plan = make_plan([E, N, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    result = PlanResult.from_plan(plan, LAST_DAY)
    plan.mark_spoiled([2], kst(15, 1))
    result.recount_latest(plan)
    plan.change_container_status(
        3, change(E, AT, kst(14, 23), kst(15, 7)), policy=POLICY, last_pressed_at=None, confirm_deadline=DEADLINE
    )

    result.apply_late_confirmed(plan, ConfirmedMove(confirmed_before=U, after=E))

    assert (result.confirmed.eaten_count, result.confirmed.not_eaten_count) == (2, 1)
    assert (result.confirmed.safe_discard_count, result.confirmed.blank_count) == (0, 0)
    assert (result.latest.safe_discard_count, result.latest.not_eaten_count) == (1, 0)
    assert result.all_checked_in_time is True


def test_확정_값_옮김은_만든_통_수를_바꾸지_않음():
    numbers = ResultNumbers.count(make_plan([U, U]).containers)

    moved = numbers.moved(U, E)

    assert (moved.made_count, moved.eaten_count, moved.blank_count, moved.completion_rate) == (2, 1, 1, 0.5)
    assert numbers.moved(E, E) == numbers


def test_모두_먹음_메우기와_없는_통():
    plan = make_plan([E, U, U], PlanStatus.ENDED, MIDNIGHT_AFTER)
    with pytest.raises(ContainerNotFoundError):
        plan.fill_blanks({9: E}, kst(15, 10))

    outcome = plan.fill_blanks(None, kst(15, 10))

    assert outcome.remaining_blank_count == 0
    assert plan.all_eaten


@pytest.mark.parametrize(
    ("statuses", "cheer", "cost"),
    [
        ([E, E], CheerMessageType.ALL_EATEN, 19000),
        ([E, N], CheerMessageType.EATEN_FIRST, 9500),
        ([N, U], CheerMessageType.NEXT_TRY, None),
        ([], CheerMessageType.NO_CONTAINER_RECORD, None),
    ],
)
def test_판_결과_표시_사먹었다면_금액(statuses, cheer, cost):
    result = PlanResult.from_plan(make_plan(statuses, PlanStatus.ENDED, MIDNIGHT_AFTER), LAST_DAY)

    display = result.display(9500)

    assert (display.cheer_message_type, display.eat_out_cost_won) == (cheer, cost)


# ---------------------------------------------------------------- 돌아보기 (P17·P19)


def test_돌아보기_화면_빈칸_까닭_물을_통_미리_정한_까닭():
    sheet = ReviewSheet.of(make_plan([E, N, D, U], PlanStatus.ENDED, MIDNIGHT_AFTER), False)

    assert [c.container_id for c in sheet.blank_containers] == [4]
    assert [c.container_id for c in sheet.reason_targets] == [2]
    assert sheet.preset_reasons == ((3, Reason.LOOKED_SPOILED),)
    assert sheet.ask_portion is False
    assert ReviewSheet.of(make_plan([E, E], PlanStatus.ENDED, MIDNIGHT_AFTER), False).ask_portion is True


def test_돌아보기_저장_줄과_상함이_보임_통():
    plan = make_plan([E, N, N, D, U], PlanStatus.ENDED, MIDNIGHT_AFTER)

    reflection = Reflection.create(
        plan, [(2, ReasonAnswer.LOOKED_SPOILED), (3, ReasonAnswer.TOO_MUCH)], None, None, kst(15, 10)
    )

    assert [(a.container_id, a.answer) for a in reflection.answers] == [
        (2, ReasonAnswer.LOOKED_SPOILED),
        (3, ReasonAnswer.TOO_MUCH),
        (4, ReasonAnswer.LOOKED_SPOILED),
        (5, ReasonAnswer.NOT_ASKED),
    ]
    assert reflection.spoiled_container_ids == (2,)
    histories = plan.mark_spoiled(reflection.spoiled_container_ids, kst(15, 10))
    assert [(h.container_id, h.after_status, h.method) for h in histories] == [(2, D, ChangeMethod.REVIEW)]


def test_돌아보기_답_안_함은_SKIPPED_모두_같은_까닭은_못_먹음_통에만():
    plan = make_plan([N, N, D], PlanStatus.ENDED, MIDNIGHT_AFTER)

    skipped = Reflection.create(make_plan([N, N], PlanStatus.ENDED, MIDNIGHT_AFTER), [], None, None, kst(15, 10))
    preset_only = Reflection.create(plan, [], None, None, kst(15, 10))
    same = Reflection.create(plan, [], Reason.SCHEDULE, None, kst(15, 10))

    assert [a.answer for a in skipped.answers] == [ReasonAnswer.SKIPPED, ReasonAnswer.SKIPPED]
    assert skipped.all_skipped is True
    assert preset_only.all_skipped is False  # 버림 통의 미리 정한 까닭(상함이 보임)은 고른 까닭으로 셈
    assert [a.answer for a in same.answers] == [
        ReasonAnswer.SCHEDULE,
        ReasonAnswer.SCHEDULE,
        ReasonAnswer.LOOKED_SPOILED,
    ]


@pytest.mark.parametrize(
    ("statuses", "given", "portion", "field"),
    [
        ([E, N], [(1, ReasonAnswer.TOO_MUCH)], None, "containerAnswers[0].containerId"),  # 먹음 통
        ([U, N], [(1, ReasonAnswer.TOO_MUCH)], None, "containerAnswers[0].containerId"),  # 빈칸 통
        ([D, N], [(1, ReasonAnswer.BORED)], None, "containerAnswers[0].containerId"),  # 버림 통에 다른 까닭
        ([E, N], [(9, ReasonAnswer.BORED)], None, "containerAnswers[0].containerId"),  # 없는 통
        ([E, N], [], PortionAnswer.JUST_RIGHT, "portionAnswer"),  # 모두 먹지 않은 판에 양 답
    ],
)
def test_돌아보기_물을_수_없는_답은_400(statuses, given, portion, field):
    plan = make_plan(statuses, PlanStatus.ENDED, MIDNIGHT_AFTER)

    with pytest.raises(NotAskableContainerError) as raised:
        Reflection.create(plan, given, None, portion, kst(15, 10))

    assert raised.value.details[0].field == field


# ---------------------------------------------------------------- 나만의 기준


def decide(statuses, given=(), portion=None, previous=None, menus=None):
    plan = make_plan(statuses, PlanStatus.ENDED, MIDNIGHT_AFTER, menus)
    reflection = Reflection.create(plan, list(given), None, portion, kst(15, 10))
    return PersonalStandardPolicy().decide(plan, reflection, previous, RULE, kst(15, 10))


def previous_standard(count: int) -> PersonalStandard:
    return PersonalStandard(1, 3, count, (), (), 2, 3, kst(10, 10))


def test_나만의_기준_모두_먹고_모자랐음이면_만든_통_더하기_1_규칙_3():
    standard, change_kind = decide(
        [E, E, E, E], portion=PortionAnswer.NOT_ENOUGH, menus=["카레", "카레", "덮밥", "볶음"]
    )

    assert (standard.next_container_count, standard.rule_no, change_kind) == (5, 3, StandardChange.SET)
    assert standard.changed_reasons == ("NOT_ENOUGH",)
    assert standard.menu_pair == ("카레", "덮밥")
    assert standard.version == 1


def test_나만의_기준_너무_많았음_통마다_1개_줄임_규칙_2():
    standard, change_kind = decide(
        [E, N, N, E],
        given=[(2, ReasonAnswer.TOO_MUCH), (3, ReasonAnswer.TOO_MUCH)],
        previous=previous_standard(6),
    )

    assert (standard.next_container_count, standard.rule_no, change_kind) == (2, 2, StandardChange.UPDATED)
    assert standard.version == 4


def test_나만의_기준_모두_답_안_함이면_지난_기준_그대로_규칙_5():
    standard, _ = decide([E, N], previous=previous_standard(6))

    assert (standard.next_container_count, standard.rule_no, standard.changed_reasons) == (6, 5, ("ALL_SKIPPED",))


def test_나만의_기준은_통_수_범위_안():
    standard, _ = decide([N], given=[(1, ReasonAnswer.TOO_MUCH)])

    assert standard.next_container_count == 1


def test_통_기록_없는_판의_기준은_판_시작_확정_통_수():
    plan = make_plan([], PlanStatus.ENDED, MIDNIGHT_AFTER)
    plan.confirmed_container_count = 4
    reflection = Reflection.create(plan, [], None, None, kst(15, 10))

    standard, _ = PersonalStandardPolicy().decide(plan, reflection, None, RULE, kst(15, 10))

    assert standard.next_container_count == 4


def test_판_끝은_판_상태와_시각을_바꿈():
    plan = make_plan([E])

    plan.end(MIDNIGHT_AFTER)

    assert (plan.status, plan.ended_at) == (PlanStatus.ENDED, MIDNIGHT_AFTER)
    assert MIDNIGHT_AFTER - timedelta(seconds=1) < END.confirm_deadline(MIDNIGHT_AFTER)
