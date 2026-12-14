"""규칙 설정 값 시험: 모양 검사, 읽기 실패 때 마지막 값 유지."""

import copy
from collections.abc import Mapping
from typing import Any

import pytest

from mealprep.common.config import ConfigProvider, ConfigUnavailableError
from mealprep.prep.settings import RuleConfig, RuleConfigReader

VALUES: dict[str, Any] = {
    "rule-config": {
        "ruleVersion": "2026.12-1",
        "releaseNo": "v1.0",
        "mealDays": {"min": 1, "max": 14},
        "containerCount": {"min": 1, "max": 28},
        "guideRuleNo": {"min": 1, "max": 5},
        "myMenuNameLength": {"min": 1, "max": 20},
        "calendarMaxWeeks": 26,
        "nextScheduleDefaultDays": 7,
        "idempotencyRetentionDays": 30,
        "lunchPriceWon": 9500,
        "standardIncreaseStep": 1,
        "standardDecreaseStep": 1,
        "nextScheduleDays": {"min": 1, "max": 60},
        "nextPlanReminderDaysBefore": 1,
        "notificationMaxRetries": 3,
        "notificationRetryWaitSeconds": 1,
        "notificationRetryMaxWaitSeconds": 8,
        "withdrawalCleanupStaleDays": 7,
        "withdrawalMarkerHoldMinutes": 60,
    }
}


class StubProvider(ConfigProvider):
    """돌려줄 값을 손으로 바꾸는 공급처 (캐시 없이 늘 다시 읽음)."""

    def __init__(self, values: Mapping[str, Any]) -> None:
        super().__init__(refresh_seconds=1)
        self.values: Mapping[str, Any] = values

    @property
    def source_name(self) -> str:
        return "stub"

    def _load(self) -> dict[str, Any]:
        return dict(self.values)

    def get(self) -> Mapping[str, Any]:
        return self._load()


def test_로컬_파일과_같은_모양은_읽힘():
    config = RuleConfig.from_values(VALUES)

    assert (config.container_count.min, config.container_count.max) == (1, 28)
    assert (config.release_no, config.calendar_max_weeks) == ("v1.0", 26)


@pytest.mark.parametrize(
    "broken",
    [
        {},
        {"rule-config": "문자"},
        {"rule-config": {"ruleVersion": "x"}},
        {"rule-config": {**VALUES["rule-config"], "mealDays": {"min": 15, "max": 14}}},
    ],
    ids=["이름 없음", "객체 아님", "칸 빠짐", "min이 큼"],
)
def test_모양이_틀리면_ConfigUnavailableError(broken):
    with pytest.raises(ConfigUnavailableError):
        RuleConfig.from_values(broken)


def test_새로_읽은_값이_틀리면_마지막으로_맞은_값을_씀():
    provider = StubProvider(VALUES)
    reader = RuleConfigReader(provider)
    assert reader.current().rule_version == "2026.12-1"

    provider.values = {"rule-config": {"ruleVersion": "깨짐"}}

    assert reader.current().rule_version == "2026.12-1"


def test_새로_읽은_값이_맞으면_바뀐_값을_씀():
    provider = StubProvider(VALUES)
    reader = RuleConfigReader(provider)
    reader.current()
    changed = copy.deepcopy(VALUES)
    changed["rule-config"]["ruleVersion"] = "2027.01-1"

    provider.values = changed

    assert reader.current().rule_version == "2027.01-1"


def test_한_번도_맞는_값을_읽지_못했으면_오류():
    with pytest.raises(ConfigUnavailableError):
        RuleConfigReader(StubProvider({})).current()
