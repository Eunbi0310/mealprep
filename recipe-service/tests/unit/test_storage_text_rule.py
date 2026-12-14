"""StorageTextRule 시험: 출처 이름·자료 발행일·확인한 날짜가 모두 있을 때만 문구를 그대로 보임."""

from datetime import date

import pytest

from mealprep.recipe.domain.content import GuideText, SourceInfo
from mealprep.recipe.domain.model.enums import VerificationStatus
from mealprep.recipe.domain.rule import StorageTextRule

FULL_SOURCE = SourceInfo(
    name="(시험) 공식 자료", url="https://example.com", published_on=date(2010, 8, 25), checked_on=date(2026, 12, 12)
)
TEXT_WITH_SPACES = "  (시험) 70℃에서 3분 이상  "


@pytest.fixture
def rule() -> StorageTextRule:
    return StorageTextRule()


def test_셋_다_있으면_문구를_한_글자도_바꾸지_않고_VERIFIED(rule: StorageTextRule):
    result = rule.to_verified_text(GuideText(text=TEXT_WITH_SPACES, source=FULL_SOURCE))

    assert result.status is VerificationStatus.VERIFIED
    assert result.text == TEXT_WITH_SPACES
    assert result.source == FULL_SOURCE


def test_주소가_없어도_셋이_있으면_VERIFIED(rule: StorageTextRule):
    source = FULL_SOURCE.model_copy(update={"url": None})

    result = rule.to_verified_text(GuideText(text="(시험) 문구", source=source))

    assert result.status is VerificationStatus.VERIFIED


@pytest.mark.parametrize(
    "guide",
    [
        None,
        GuideText(text=None, source=FULL_SOURCE),
        GuideText(text="", source=FULL_SOURCE),
        GuideText(text="   ", source=FULL_SOURCE),
        GuideText(text="(시험) 문구", source=None),
        GuideText(text="(시험) 문구", source=FULL_SOURCE.model_copy(update={"name": None})),
        GuideText(text="(시험) 문구", source=FULL_SOURCE.model_copy(update={"name": " "})),
        GuideText(text="(시험) 문구", source=FULL_SOURCE.model_copy(update={"published_on": None})),
        GuideText(text="(시험) 문구", source=FULL_SOURCE.model_copy(update={"checked_on": None})),
    ],
    ids=[
        "칸없음",
        "문구없음",
        "빈문구",
        "공백문구",
        "출처없음",
        "출처이름없음",
        "출처이름공백",
        "발행일없음",
        "확인일없음",
    ],
)
def test_하나라도_빠지면_문구와_출처_없이_UNVERIFIED(rule: StorageTextRule, guide: GuideText | None):
    result = rule.to_verified_text(guide)

    assert result.status is VerificationStatus.UNVERIFIED
    assert result.text is None
    assert result.source is None
