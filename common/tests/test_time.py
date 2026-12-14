"""KST 시계 시험: 날짜는 프로세스 시간대와 관계없이 Asia/Seoul 기준 (NFR-C9)."""

from datetime import UTC, date, datetime, time, timedelta

import pytest

from mealprep.common.time import FixedClock, SystemClock, kst_date, kst_datetime, start_of_kst_day, to_kst

DAY = date(2026, 12, 12)


def test_UTC_15시는_한국_다음날_0시():
    # Given: UTC 2026-12-11 15:00 = KST 2026-12-12 00:00
    instant = datetime(2026, 12, 11, 15, 0, tzinfo=UTC)

    # When / Then
    assert kst_date(instant) == DAY
    assert to_kst(instant).hour == 0


def test_UTC_14시59분은_아직_한국_전날():
    instant = datetime(2026, 12, 11, 14, 59, 59, tzinfo=UTC)

    assert kst_date(instant) == date(2026, 12, 11)


def test_한국_08시는_UTC_전날_23시():
    assert kst_datetime(DAY, time(8, 0)) == datetime(2026, 12, 11, 23, 0, tzinfo=UTC)


def test_한국_하루_시작은_UTC_전날_15시():
    assert start_of_kst_day(DAY) == datetime(2026, 12, 11, 15, 0, tzinfo=UTC)


def test_시간대_없는_시각은_거절():
    with pytest.raises(ValueError, match="시간대"):
        kst_date(datetime(2026, 12, 12, 8, 0))


def test_고정_시계는_마지막날_23시59분에서_1분_뒤_날짜가_바뀜():
    # Given: 판 마지막 날 23:59 KST
    clock = FixedClock(kst_datetime(DAY, time(23, 59)))
    assert clock.today() == DAY

    # When
    clock.advance(timedelta(minutes=1))

    # Then
    assert clock.today() == date(2026, 12, 13)


def test_고정_시계는_UTC로_돌려줌():
    clock = FixedClock(kst_datetime(DAY, time(8, 0)))

    assert clock.now().tzinfo == UTC


def test_고정_시계_set으로_시각을_바꿈():
    clock = FixedClock(kst_datetime(DAY, time(8, 0)))

    clock.set(kst_datetime(DAY, time(7, 59)))

    assert clock.now() == datetime(2026, 12, 11, 22, 59, tzinfo=UTC)


def test_고정_시계도_시간대_없는_시각은_거절():
    with pytest.raises(ValueError, match="시간대"):
        FixedClock(datetime(2026, 12, 12, 8, 0))


def test_시스템_시계는_UTC_시각을_돌려줌():
    now = SystemClock().now()

    assert now.tzinfo == UTC


def test_TZ가_UTC여도_한국_날짜로_셈(monkeypatch: pytest.MonkeyPatch):
    # Given: 프로세스 시간대 UTC (dev-plan 10-6 TZ=UTC)
    monkeypatch.setenv("TZ", "UTC")
    clock = FixedClock(datetime(2026, 12, 11, 23, 30, tzinfo=UTC))

    # When / Then: KST 2026-12-12 08:30
    assert clock.today() == DAY
