"""JwksCache 시험: 보관·만료·모르는 kid 다시 받기·장애."""

import pytest

from mealprep.auth_verifier.jwks import JwksCache, JwksUnavailableError, build_http_fetcher

from .conftest import FakeClock, FakeJwks, TestKey


def test_처음_찾으면_한_번_받고_다음부터는_보관한_것을_씀(cache: JwksCache, jwks: FakeJwks, main_key: TestKey) -> None:
    assert cache.get_key(main_key.kid) is not None
    assert cache.get_key(main_key.kid) is not None

    assert jwks.calls == 1


def test_보관_시간이_지나면_다시_받음(cache: JwksCache, jwks: FakeJwks, clock: FakeClock, main_key: TestKey) -> None:
    cache.get_key(main_key.kid)
    clock.now += 3600

    cache.get_key(main_key.kid)

    assert jwks.calls == 2


def test_모르는_kid는_간격이_지났을_때_한_번_다시_받아_새_키를_찾음(
    cache: JwksCache, jwks: FakeJwks, clock: FakeClock, main_key: TestKey, other_key: TestKey
) -> None:
    cache.get_key(main_key.kid)
    jwks.keys = [main_key, other_key]  # Cognito가 키를 새로 돌림
    clock.now += 31

    assert cache.get_key(other_key.kid) is not None
    assert jwks.calls == 2


def test_계속_모르는_kid여도_다시_받기는_간격마다_한_번뿐(
    cache: JwksCache, jwks: FakeJwks, clock: FakeClock, main_key: TestKey
) -> None:
    cache.get_key(main_key.kid)
    clock.now += 31

    assert cache.get_key("unknown-1") is None
    assert cache.get_key("unknown-2") is None
    assert cache.get_key("unknown-3") is None

    assert jwks.calls == 2  # 처음 1번 + 모르는 kid 때문에 1번


def test_간격_안에_온_모르는_kid는_다시_받지_않고_없음(cache: JwksCache, jwks: FakeJwks, main_key: TestKey) -> None:
    cache.get_key(main_key.kid)

    assert cache.get_key("unknown") is None
    assert jwks.calls == 1


def test_받지_못하면_JwksUnavailableError(cache: JwksCache, jwks: FakeJwks, main_key: TestKey) -> None:
    jwks.fail = True

    with pytest.raises(JwksUnavailableError):
        cache.get_key(main_key.kid)


def test_장애가_풀리면_다시_받아_정상으로_돌아옴(cache: JwksCache, jwks: FakeJwks, main_key: TestKey) -> None:
    jwks.fail = True
    with pytest.raises(JwksUnavailableError):
        cache.get_key(main_key.kid)
    jwks.fail = False

    assert cache.get_key(main_key.kid) is not None


def test_keys_목록이_없는_응답은_장애로_봄(clock: FakeClock) -> None:
    cache = JwksCache(lambda: {"unexpected": []}, ttl_seconds=3600, monotonic=clock)

    with pytest.raises(JwksUnavailableError):
        cache.get_key("any")


def test_못_읽는_키_하나가_나머지를_막지_않음(clock: FakeClock, main_key: TestKey) -> None:
    broken = {"kty": "RSA", "kid": "broken"}  # n·e 없음
    cache = JwksCache(lambda: {"keys": ["not-a-dict", {"no": "kid"}, broken, main_key.jwk()]}, 3600, monotonic=clock)

    assert cache.get_key(main_key.kid) is not None
    assert cache.get_key("broken") is None


def test_https가_아닌_JWKS_주소는_거절() -> None:
    with pytest.raises(ValueError, match="https"):
        build_http_fetcher("http://example.com/jwks.json")
