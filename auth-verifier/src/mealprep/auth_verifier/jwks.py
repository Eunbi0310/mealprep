"""서명 키 목록(JWKS) 받기와 메모리 보관.

- 보관 시간(`ttl_seconds`)이 지나면 다시 받음
- 모르는 kid가 오면 다시 받아 보되, 키 회전을 따라가려는 용도이므로 마지막으로 받은 뒤 `refetch_cooldown_seconds`
  안에는 다시 받지 않음 (엉뚱한 kid를 계속 보내 Cognito를 두드리게 만드는 공격 방지)
- 못 받으면 `JwksUnavailableError` (호출한 쪽이 401로 막음)
"""

import json
import threading
import time
import urllib.request
from collections.abc import Callable
from typing import Any

import jwt

JwksFetcher = Callable[[], dict[str, Any]]

FETCH_TIMEOUT_SECONDS = 3.0
MAX_JWKS_BYTES = 256 * 1024
DEFAULT_REFETCH_COOLDOWN_SECONDS = 30.0
HTTPS_PREFIX = "https://"


class JwksUnavailableError(Exception):
    """서명 키 목록을 받지 못했거나 모양이 틀림."""


def build_http_fetcher(url: str, timeout_seconds: float = FETCH_TIMEOUT_SECONDS) -> JwksFetcher:
    """주소에서 서명 키 목록을 받아 오는 함수를 만듦.

    Args:
        url: JWKS 주소 (https만 허용)
        timeout_seconds: 받기 시간 제한 초

    Returns:
        호출하면 JWKS 딕셔너리를 돌려주는 함수. 실패하면 `JwksUnavailableError`

    Raises:
        ValueError: 주소가 https가 아닐 때
    """
    if not url.startswith(HTTPS_PREFIX):
        raise ValueError("JWKS 주소는 https여야 함")

    def fetch() -> dict[str, Any]:
        try:
            request = urllib.request.Request(url, headers={"Accept": "application/json"})  # noqa: S310 (https만 허용)
            with urllib.request.urlopen(request, timeout=timeout_seconds) as response:  # noqa: S310
                body = response.read(MAX_JWKS_BYTES + 1)
            if len(body) > MAX_JWKS_BYTES:
                raise JwksUnavailableError("JWKS 응답이 너무 큼")
            parsed = json.loads(body)
        except JwksUnavailableError:
            raise
        except (OSError, ValueError) as error:
            raise JwksUnavailableError(f"JWKS를 받지 못함: {type(error).__name__}") from error
        if not isinstance(parsed, dict):
            raise JwksUnavailableError("JWKS 모양이 틀림")
        return parsed

    return fetch


class JwksCache:
    """kid로 서명 키를 찾아 주는 메모리 보관소 (스레드 안전).

    Args:
        fetcher: 서명 키 목록을 받아 오는 함수
        ttl_seconds: 보관 시간 초
        refetch_cooldown_seconds: 모르는 kid 때문에 다시 받는 최소 간격 초
        monotonic: 시간을 재는 함수 (시험에서 바꿔 끼움)
    """

    def __init__(
        self,
        fetcher: JwksFetcher,
        ttl_seconds: float,
        refetch_cooldown_seconds: float = DEFAULT_REFETCH_COOLDOWN_SECONDS,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        self._fetcher = fetcher
        self._ttl = ttl_seconds
        self._cooldown = refetch_cooldown_seconds
        self._monotonic = monotonic
        self._lock = threading.Lock()
        self._keys: dict[str, Any] = {}
        self._fetched_at: float | None = None

    def get_key(self, kid: str) -> Any | None:
        """kid에 맞는 공개 키를 돌려줌.

        Args:
            kid: 토큰 머리의 키 번호

        Returns:
            공개 키. 목록에 없으면 None

        Raises:
            JwksUnavailableError: 필요한데 서명 키 목록을 받지 못했을 때
        """
        with self._lock:
            now = self._monotonic()
            if self._fetched_at is None or now - self._fetched_at >= self._ttl:
                self._refresh(now)
            elif kid not in self._keys and now - self._fetched_at >= self._cooldown:
                self._refresh(now)
            return self._keys.get(kid)

    def _refresh(self, now: float) -> None:
        document = self._fetcher()
        raw_keys = document.get("keys")
        if not isinstance(raw_keys, list):
            raise JwksUnavailableError("JWKS에 keys 목록이 없음")
        keys: dict[str, Any] = {}
        for raw in raw_keys:
            if not isinstance(raw, dict) or not isinstance(raw.get("kid"), str):
                continue
            try:
                keys[raw["kid"]] = jwt.PyJWK(raw).key
            except jwt.PyJWTError:
                continue  # 못 읽는 키 하나가 나머지를 막지 않게 건너뜀
        self._keys = keys
        self._fetched_at = now
