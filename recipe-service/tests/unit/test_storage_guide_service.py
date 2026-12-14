"""StorageGuideServiceImpl 시험: 공통 보관 안내는 늘 3자리, 빠진 줄은 UNVERIFIED."""

from collections.abc import Callable
from typing import Any

import pytest

from mealprep.recipe.domain.errors import ContentUnavailableError
from mealprep.recipe.domain.model.enums import VerificationStatus
from mealprep.recipe.domain.rule import StorageTextRule
from mealprep.recipe.service.storage_guide_service import StorageGuideServiceImpl

MakeRepository = Callable[..., Any]


def _service(repository: Any) -> StorageGuideServiceImpl:
    return StorageGuideServiceImpl(repository, StorageTextRule())


def test_세_줄이_모두_확인되면_VERIFIED_3줄과_내용_버전(kit: Any, make_scripted_repository: MakeRepository):
    service = _service(make_scripted_repository(kit.encode(kit.content_dict())))

    result = service.get_common_storage_guide()

    assert [line.line_no for line in result.lines] == [1, 2, 3]
    assert all(line.guide.status is VerificationStatus.VERIFIED for line in result.lines)
    assert result.lines[0].guide.text == "(시험) 공통 보관 안내 1번"
    assert result.content_version == kit.CONTENT_VERSION_OLD


def test_내용_파일에_없는_줄_자리는_UNVERIFIED로_채워_3자리_유지(kit: Any, make_scripted_repository: MakeRepository):
    service = _service(make_scripted_repository(kit.encode(kit.content_dict(line_count=1))))

    result = service.get_common_storage_guide()

    assert [line.line_no for line in result.lines] == [1, 2, 3]
    assert [line.guide.status for line in result.lines] == [
        VerificationStatus.VERIFIED,
        VerificationStatus.UNVERIFIED,
        VerificationStatus.UNVERIFIED,
    ]


def test_파일_줄_순서와_상관없이_줄_번호_차례(kit: Any, make_scripted_repository: MakeRepository):
    content = kit.content_dict()
    content["common_storage_lines"].reverse()
    service = _service(make_scripted_repository(kit.encode(content)))

    result = service.get_common_storage_guide()

    assert [line.guide.text for line in result.lines] == [f"(시험) 공통 보관 안내 {n}번" for n in (1, 2, 3)]


def test_출처가_빠진_줄만_UNVERIFIED(kit: Any, make_scripted_repository: MakeRepository):
    content = kit.content_dict()
    del content["common_storage_lines"][1]["guide"]["source"]["published_on"]
    service = _service(make_scripted_repository(kit.encode(content)))

    result = service.get_common_storage_guide()

    assert [line.guide.status for line in result.lines] == [
        VerificationStatus.VERIFIED,
        VerificationStatus.UNVERIFIED,
        VerificationStatus.VERIFIED,
    ]
    assert result.lines[1].guide.text is None


def test_내용이_없으면_ContentUnavailableError(make_scripted_repository: MakeRepository, read_error: Exception):
    service = _service(make_scripted_repository(read_error))

    with pytest.raises(ContentUnavailableError):
        service.get_common_storage_guide()
