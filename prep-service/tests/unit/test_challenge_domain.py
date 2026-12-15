"""챌린지 칸 도메인 시험: 초대 번호·순위·만들기 규칙·완주 판정·사진 규칙 (DB 없음)."""

from datetime import UTC, date, datetime

import pytest

from mealprep.common.errors import BadRequestError
from mealprep.prep.challenge.domain.challenge import (
    Challenge,
    ChallengeParticipation,
    ChallengeTerms,
    ParticipationStatus,
    PeriodEndOutcome,
    PeriodStatus,
    decide_period_end,
    judge_completion,
)
from mealprep.prep.challenge.domain.errors import ChallengeEndedError, PhotoRequiredError
from mealprep.prep.challenge.domain.invite_code import INVITE_ALPHABET, generate, is_well_formed, normalize
from mealprep.prep.challenge.domain.ranking import Score, rank_scores
from mealprep.prep.challenge.usecase.plan_query import PhotoRule

TODAY = date(2027, 1, 30)
NOW = datetime(2027, 1, 30, 1, 0, tzinfo=UTC)
TERMS = ChallengeTerms(
    min_days=1, max_days=14, default_days=7, start_window_days=30, invite_code_length=6, invite_code_retries=5
)


def make(start: date = date(2027, 2, 1), days: int | None = None, name: str | None = None, today: date = TODAY):
    return Challenge.create(
        host_member_id=1, start_date=start, days=days, name=name, invite_code="K7M2QX", today=today, terms=TERMS
    )


# ---------------------------------------------------------------- 초대 번호 (TC-115·TC-118)


def test_초대_번호_글자는_31개이고_헷갈리는_글자가_없음():
    assert len(INVITE_ALPHABET) == 31
    assert len(set(INVITE_ALPHABET)) == 31
    assert not set("0O1IL") & set(INVITE_ALPHABET)


def test_초대_번호는_설정_길이만큼_글자_목록에서_고름():
    picked: list[str] = []

    def choose(chars: str) -> str:
        picked.append(chars)
        return chars[len(picked) - 1]

    assert generate(6, choose) == INVITE_ALPHABET[:6]
    assert all(chars == INVITE_ALPHABET for chars in picked)


@pytest.mark.parametrize("length", [5, 11, 0])
def test_초대_번호_길이가_저장_모양을_벗어나면_거절(length):
    with pytest.raises(ValueError):
        generate(length, lambda chars: chars[0])


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("k7m2qx", "K7M2QX"), ("  K7M-2QX ", "K7M2QX"), ("k7-m2-qx", "K7M2QX"), ("\tabc def", "ABCDEF")],
)
def test_초대_번호_찾기_전_정리(raw, expected):
    assert normalize(raw) == expected


@pytest.mark.parametrize(("code", "ok"), [("K7M2QX", True), ("ABCDE", False), ("A" * 11, False), ("K7M2Q!", False)])
def test_초대_번호_모양_검사(code, ok):
    assert is_well_formed(code) is ok


# ---------------------------------------------------------------- 순위 (TC-122)


def test_순위는_완료율_다음_먹은_통_수_같으면_같은_순위_판_없는_줄은_맨_아래():
    scores = [
        Score(key=1, made_count=5, eaten_count=5),  # 가 100%
        Score(key=2, made_count=10, eaten_count=6),  # 나 60%, 먹은 통 많음
        Score(key=3, made_count=5, eaten_count=3),  # 다 60%
        Score(key=4, made_count=5, eaten_count=3),  # 라 60%
        Score(key=5, made_count=0, eaten_count=0),  # 마 판 없음
    ]

    ranked = rank_scores(scores)

    assert [(r.score.key, r.rank) for r in ranked] == [(1, 1), (2, 2), (3, 3), (4, 3), (5, None)]


def test_같은_순위_다음은_앞선_사람_수_더하기_1():
    scores = [Score(1, 4, 4), Score(2, 4, 4), Score(3, 2, 1)]

    assert [r.rank for r in rank_scores(scores)] == [1, 1, 3]


def test_순위_없는_줄은_들어온_차례를_지킴():
    scores = [Score(7, 0, 0), Score(3, 2, 2), Score(5, 0, 0)]

    ranked = rank_scores(scores)

    assert [r.score.key for r in ranked] == [3, 7, 5]
    assert [r.rank for r in ranked] == [1, None, None]


def test_완료율_비교에_나눗셈을_쓰지_않아_같은_비율이_갈리지_않음():
    # 1/3과 2/6은 부동소수점으로는 같지만, 3/7과 6/14처럼 곱셈 비교로도 같아야 같은 순위
    scores = [Score(1, 7, 3), Score(2, 14, 6)]

    ranked = rank_scores(scores)

    # 완료율 같고 먹은 통이 많은 쪽(2)이 위
    assert [(r.score.key, r.rank) for r in ranked] == [(2, 1), (1, 2)]


def test_표시용_완료율은_소수_넷째_자리_반올림이고_만든_통_0이면_없음():
    assert Score(1, 3, 1).completion_rate == 0.3333
    assert Score(1, 5, 5).completion_rate == 1.0
    assert Score(1, 0, 0).completion_rate is None


def test_빈_목록은_빈_순위():
    assert rank_scores([]) == []


# ---------------------------------------------------------------- 만들기 (TC-115·TC-116)


def test_일수를_비우면_7일이고_끝날은_시작일_더하기_6이며_이름은_기본_이름():
    challenge = make()

    assert challenge.days == 7
    assert challenge.end_date == date(2027, 2, 7)
    assert challenge.name == "우리 반 7일 완주 챌린지"
    assert challenge.host_member_id == 1


def test_이름을_주면_앞뒤_빈칸을_떼고_쓰고_공백뿐이면_기본_이름():
    assert make(name="  우리 반  ").name == "우리 반"
    assert make(name="   ", days=3).name == "우리 반 3일 완주 챌린지"


def test_시작일은_오늘부터_설정_일수_뒤까지():
    assert make(start=TODAY).start_date == TODAY
    assert make(start=date(2027, 3, 1)).start_date == date(2027, 3, 1)  # 오늘 + 30
    with pytest.raises(BadRequestError):
        make(start=date(2027, 1, 29))  # 어제
    with pytest.raises(BadRequestError):
        make(start=date(2027, 3, 2))  # 오늘 + 31


@pytest.mark.parametrize("days", [0, 15, -1])
def test_일수는_1부터_14까지(days):
    with pytest.raises(BadRequestError) as error:
        make(days=days)
    assert [item.field for item in error.value.details] == ["days"]


def test_범위_밖_두_칸은_한꺼번에_알림():
    with pytest.raises(BadRequestError) as error:
        make(start=date(2027, 1, 1), days=0)
    assert sorted(item.field for item in error.value.details) == ["days", "startDate"]


def test_하루짜리_챌린지는_시작일_끝날이_같음():
    challenge = make(days=1)

    assert challenge.start_date == challenge.end_date


# ---------------------------------------------------------------- 기간 (TC-133)


def test_끝날_당일까지_열려_있고_다음_날부터_닫힘():
    challenge = make(start=date(2027, 2, 1), days=7)

    assert challenge.is_open(date(2027, 2, 7)) is True
    assert challenge.is_open(date(2027, 2, 8)) is False
    challenge.ensure_open(date(2027, 2, 7))
    with pytest.raises(ChallengeEndedError):
        challenge.ensure_open(date(2027, 2, 8))


def test_기간_상태():
    challenge = make(start=date(2027, 2, 1), days=7)

    assert challenge.period_status(date(2027, 1, 31)) is PeriodStatus.BEFORE_START
    assert challenge.period_status(date(2027, 2, 1)) is PeriodStatus.IN_PERIOD
    assert challenge.period_status(date(2027, 2, 7)) is PeriodStatus.IN_PERIOD
    assert challenge.period_status(date(2027, 2, 8)) is PeriodStatus.ENDED


def test_판_묶기_기간은_시작일과_끝날을_포함():
    challenge = make(start=date(2027, 2, 1), days=7)

    assert challenge.covers(date(2027, 2, 1)) and challenge.covers(date(2027, 2, 7))
    assert not challenge.covers(date(2027, 1, 31)) and not challenge.covers(date(2027, 2, 8))


def test_끝난_뒤_남기는_마지막_날():
    assert make(start=date(2027, 2, 1), days=7).visible_until(7) == date(2027, 2, 14)


# ---------------------------------------------------------------- 참가


def test_그만두면_QUIT이고_다시_참여하면_같은_줄이_JOINED로_돌아옴():
    joined = ChallengeParticipation.join(31, 5, NOW)

    quit_state = joined.quit(NOW)
    assert quit_state.status is ParticipationStatus.QUIT and quit_state.quit_at == NOW
    assert quit_state.quit(datetime(2027, 2, 2, tzinfo=UTC)) is quit_state  # 이미 그만뒀으면 그대로

    back = quit_state.rejoin()
    assert back.status is ParticipationStatus.JOINED and back.quit_at is None
    assert back.joined_at == joined.joined_at


# ---------------------------------------------------------------- 완주 판정 (TC-132)


@pytest.mark.parametrize(
    ("made", "blank", "expected"),
    [
        (5, 0, True),  # 4 먹음 + 1 버림, 빈칸 없음
        (0, 0, False),  # 통 기록 없음은 빈칸 0개처럼 보여도 완주 아님
        (5, 1, False),  # 빈칸이 남음
        (1, 0, True),
    ],
)
def test_완주는_통_기록이_있고_빈칸이_0개(made, blank, expected):
    assert judge_completion(made, blank) is expected


@pytest.mark.parametrize(
    ("has_plan", "plan_ended", "expected"),
    [
        (False, False, PeriodEndOutcome.NOT_COMPLETED),
        (False, True, PeriodEndOutcome.NOT_COMPLETED),
        (True, True, PeriodEndOutcome.COMPLETION_KEPT),
        (True, False, PeriodEndOutcome.JUDGED_ON_PLAN_END),
    ],
)
def test_기간_끝남_기록_갈래(has_plan, plan_ended, expected):
    assert decide_period_end(has_plan, plan_ended) is expected


# ---------------------------------------------------------------- 사진 규칙 (TC-123·TC-130)


def test_챌린지_판이_아니면_사진_없이도_먹음을_받음():
    PhotoRule.none().ensure_photos([1, 2, 3])


def test_챌린지_판은_사진_있는_통만_먹음으로_바꿀_수_있음():
    rule = PhotoRule(required=True, photo_container_ids=frozenset({1, 2}))

    rule.ensure_photos([1, 2])
    rule.ensure_photos([])
    with pytest.raises(PhotoRequiredError) as error:
        rule.ensure_photos([5, 2, 3, 3])
    assert error.value.container_ids == (3, 5)
    assert error.value.context == {"containerIds": [3, 5]}
    assert error.value.status_code == 409
