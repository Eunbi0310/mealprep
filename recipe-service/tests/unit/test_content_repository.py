"""ContentRepository·ContentCache 시험: Cache-Aside 5분, 만료 때 한 요청만 다시 읽기, 실패 때 지난 사본."""

import logging
import threading
from collections.abc import Callable
from typing import Any

import pytest

from mealprep.recipe.domain.errors import ContentUnavailableError
from mealprep.recipe.repository import content_repository as content_repository_module
from mealprep.recipe.repository.content_repository import ContentCache

MakeRepository = Callable[..., Any]
FORMAT_BROKEN = b'{"version": {"value": "x", "schema_version": 2}}'


def test_캐시_적중이면_다시_읽지_않음(kit: Any, make_scripted_repository: MakeRepository, clock: Any):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))

    first = repository.get()
    clock.advance(kit.TTL_SECONDS - 1)
    second = repository.get()

    assert repository.fetch_count == 1
    assert second.content_version == first.content_version


def test_만료되면_다시_읽어_새_사본(kit: Any, make_scripted_repository: MakeRepository, clock: Any):
    repository = make_scripted_repository(
        kit.encode(kit.content_dict(kit.CONTENT_VERSION_OLD)), kit.encode(kit.content_dict(kit.CONTENT_VERSION_NEW))
    )
    repository.get()

    clock.advance(kit.TTL_SECONDS)
    content = repository.get()

    assert repository.fetch_count == 2
    assert content.content_version == kit.CONTENT_VERSION_NEW


def test_다시_읽기_실패면_지난_사본(kit: Any, make_scripted_repository: MakeRepository, clock: Any, read_error):
    repository = make_scripted_repository(kit.encode(kit.content_dict()), read_error)
    repository.get()

    clock.advance(kit.TTL_SECONDS)
    content = repository.get()

    assert content.content_version == kit.CONTENT_VERSION_OLD


def test_실패_뒤에는_한_TTL_동안_다시_두드리지_않음(
    kit: Any, make_scripted_repository: MakeRepository, clock: Any, read_error
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()), read_error)
    repository.get()
    clock.advance(kit.TTL_SECONDS)
    repository.get()

    clock.advance(kit.TTL_SECONDS - 1)
    repository.get()
    assert repository.fetch_count == 2

    clock.advance(1)
    repository.get()
    assert repository.fetch_count == 3


def test_형식_오류면_지난_사본(kit: Any, make_scripted_repository: MakeRepository, clock: Any):
    repository = make_scripted_repository(kit.encode(kit.content_dict()), FORMAT_BROKEN)
    repository.get()

    clock.advance(kit.TTL_SECONDS)
    content = repository.get()

    assert content.content_version == kit.CONTENT_VERSION_OLD


def test_사본이_없고_읽기_실패면_ContentUnavailableError(make_scripted_repository: MakeRepository, read_error):
    repository = make_scripted_repository(read_error)

    with pytest.raises(ContentUnavailableError) as caught:
        repository.get()

    assert caught.value.code == "CONTENT_UNAVAILABLE"
    assert caught.value.status_code == 503


def test_첫_읽기_실패_뒤_공급처가_살아나면_다음_요청에서_읽음(
    kit: Any, make_scripted_repository: MakeRepository, read_error
):
    repository = make_scripted_repository(read_error, kit.encode(kit.content_dict()))
    with pytest.raises(ContentUnavailableError):
        repository.get()

    content = repository.get()

    assert content.content_version == kit.CONTENT_VERSION_OLD


def test_실패_로그에는_문구를_남기지_않음(
    kit: Any,
    make_scripted_repository: MakeRepository,
    clock: Any,
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
):
    # 같은 프로세스의 다른 시험(alembic fileConfig)이 기존 로거를 꺼 둘 수 있어 이 시험 동안 켬
    monkeypatch.setattr(content_repository_module.logger, "disabled", False)
    broken = kit.content_dict()
    broken["common_storage_lines"][0]["line_no"] = 9
    repository = make_scripted_repository(kit.encode(kit.content_dict()), kit.encode(broken))
    repository.get()
    clock.advance(kit.TTL_SECONDS)

    with caplog.at_level(logging.WARNING):
        repository.get()

    assert "common_storage_lines[0].line_no" in caplog.text
    assert "공통 보관 안내" not in caplog.text


def test_만료_때_동시_요청은_한_요청만_읽고_나머지는_지난_사본(
    kit: Any, make_scripted_repository: MakeRepository, clock: Any
):
    gate = threading.Event()
    repository = make_scripted_repository(
        kit.encode(kit.content_dict(kit.CONTENT_VERSION_OLD)),
        kit.encode(kit.content_dict(kit.CONTENT_VERSION_NEW)),
        gate=gate,
    )
    gate.set()
    repository.get()
    gate.clear()
    repository.fetch_started.clear()
    clock.advance(kit.TTL_SECONDS)
    results: dict[str, str] = {}

    reader = threading.Thread(target=lambda: results.setdefault("reader", repository.get().content_version))
    reader.start()
    assert repository.fetch_started.wait(timeout=5)
    other = repository.get().content_version
    gate.set()
    reader.join(timeout=5)

    assert repository.fetch_count == 2
    assert other == kit.CONTENT_VERSION_OLD
    assert results["reader"] == kit.CONTENT_VERSION_NEW


def test_warm_up은_실패해도_예외를_던지지_않음(make_scripted_repository: MakeRepository, read_error):
    repository = make_scripted_repository(read_error)

    assert repository.warm_up() is False


def test_warm_up_성공하면_사본을_채움(kit: Any, make_scripted_repository: MakeRepository):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))

    assert repository.warm_up() is True
    repository.get()
    assert repository.fetch_count == 1


@pytest.mark.parametrize("ttl", [0, -1])
def test_캐시_TTL은_0보다_커야_함(ttl: float):
    with pytest.raises(ValueError, match="ttl_seconds"):
        ContentCache(ttl)
