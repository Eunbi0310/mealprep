"""내용 파일 저장소 약속 + 메모리 캐시 (Cache-Aside, 데이터 설계 9장·cache-db-design 2장 T13).

- 캐시 대상: 내용 파일 한 벌 (`recipe:content:current`), TTL = `CONTENT_CACHE_SECONDS`
- 만료 뒤 첫 요청 하나만 공급처(S3·로컬 파일)를 다시 읽음. 그동안 다른 요청은 지난 사본을 받음 (몰림 막기)
- 다시 읽기 실패(읽기 오류·형식 오류): 지난 사본으로 계속하고 다음 만료 때 다시 시도.
  사본이 없으면 `ContentUnavailableError` (→ 503 `CONTENT_UNAVAILABLE`, `/health/ready` DOWN)
- 갈래 클래스는 `_fetch()`(바이트 읽기)만 채움. 로컬 파일과 S3가 같은 캐시 규칙을 씀

Note:
    package-structure 5장은 `ContentCache`·`ContentSnapshot`을 `s3_content_repository.py`에 두었으나,
    로컬 대체(`LocalFileContentRepository`, D-10)도 같은 캐시를 써야 하고 S3 모듈 ↔ 이 모듈 import 순환을
    피하려고 이 파일에 둠.
"""

import logging
import threading
import time
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass

from cachetools import TTLCache

from mealprep.recipe.domain.content import ContentFile
from mealprep.recipe.domain.errors import ContentFormatError, ContentUnavailableError

logger = logging.getLogger(__name__)

CACHE_NAME = "recipe:content:current"


class ContentReadError(Exception):
    """공급처에서 내용 파일 바이트를 읽지 못함 (없는 파일·권한·시간 초과 등). 까닭 종류만 담음."""


@dataclass(frozen=True)
class ContentSnapshot:
    """메모리 사본 한 벌.

    Attributes:
        content: 읽은 내용 파일
        loaded_at: 읽은 때 (단조 시계 초)
    """

    content: ContentFile
    loaded_at: float


class ContentCache:
    """내용 파일 메모리 사본 (cachetools `TTLCache` 한 칸 + 만료와 상관없는 지난 사본 한 벌).

    Args:
        ttl_seconds: 사본을 새것으로 볼 시간(초)
        monotonic: 흐른 시간을 재는 함수 (시험에서 바꿔 끼움)

    Raises:
        ValueError: ttl_seconds가 0 이하일 때
    """

    def __init__(self, ttl_seconds: float, monotonic: Callable[[], float] = time.monotonic) -> None:
        if ttl_seconds <= 0:
            raise ValueError("ttl_seconds는 0보다 커야 함")
        self._monotonic = monotonic
        self._fresh: TTLCache[str, ContentSnapshot] = TTLCache(maxsize=1, ttl=ttl_seconds, timer=monotonic)
        self._last: ContentSnapshot | None = None
        self._lock = threading.Lock()

    def fresh(self) -> ContentSnapshot | None:
        """TTL 안의 사본.

        Returns:
            새 사본. 없거나 만료면 None
        """
        with self._lock:
            return self._fresh.get(CACHE_NAME)

    def last(self) -> ContentSnapshot | None:
        """만료와 상관없이 마지막으로 읽은 사본.

        Returns:
            지난 사본. 한 번도 못 읽었으면 None
        """
        with self._lock:
            return self._last

    def store(self, content: ContentFile) -> ContentSnapshot:
        """새로 읽은 내용을 사본으로 둠 (TTL 새로 시작).

        Args:
            content: 읽은 내용 파일

        Returns:
            새 사본
        """
        snapshot = ContentSnapshot(content=content, loaded_at=self._monotonic())
        with self._lock:
            self._fresh[CACHE_NAME] = snapshot
            self._last = snapshot
        return snapshot

    def keep_last(self) -> ContentSnapshot | None:
        """다시 읽기 실패 뒤 지난 사본을 한 TTL 더 씀 (실패한 공급처를 요청마다 두드리지 않게).

        Returns:
            지난 사본. 없으면 None
        """
        with self._lock:
            if self._last is not None:
                self._fresh[CACHE_NAME] = self._last
            return self._last


class ContentRepository(ABC):
    """내용 파일을 메모리 캐시와 함께 돌려주는 저장소 (Layered repository 층).

    Args:
        cache: 메모리 사본
    """

    def __init__(self, cache: ContentCache) -> None:
        self._cache = cache
        self._refresh_lock = threading.Lock()

    @property
    @abstractmethod
    def source_name(self) -> str:
        """로그에 남길 공급처 이름 (문구·전체 경로는 넣지 않음)."""

    @abstractmethod
    def _fetch(self) -> bytes:
        """공급처에서 내용 파일 바이트를 새로 읽음.

        Returns:
            UTF-8 JSON 바이트

        Raises:
            ContentReadError: 읽지 못했을 때
        """

    def get(self) -> ContentFile:
        """지금 쓸 내용 파일을 돌려줌 (Cache-Aside).

        처리 순서:
        1. TTL 안의 사본이 있으면 그것
        2. 만료면 한 요청만 다시 읽음. 다른 요청이 읽는 중이면 지난 사본 (사본이 없으면 읽기 끝날 때까지 기다림)
        3. 다시 읽기 실패면 지난 사본, 사본도 없으면 오류

        Returns:
            내용 파일

        Raises:
            ContentUnavailableError: 읽을 수 없고 사본도 없을 때
        """
        fresh = self._cache.fresh()
        if fresh is not None:
            return fresh.content
        stale = self._cache.last()
        if stale is None:
            self._refresh_lock.acquire()
        elif not self._refresh_lock.acquire(blocking=False):
            # 다른 요청이 다시 읽는 중: 기다리지 않고 지난 사본
            return stale.content
        try:
            fresh = self._cache.fresh()
            if fresh is not None:
                return fresh.content
            return self._reload()
        finally:
            self._refresh_lock.release()

    def warm_up(self) -> bool:
        """시작 때 한 번 읽어 사본을 채움. 실패해도 시작은 계속함 (요청 때 다시 시도, `/health/ready` DOWN).

        Returns:
            사본을 채웠으면 True
        """
        try:
            self.get()
        except ContentUnavailableError:
            logger.warning("시작 때 내용 파일을 읽지 못함: %s", self.source_name)
            return False
        return True

    def _reload(self) -> ContentFile:
        try:
            content = ContentFile.parse(self._fetch())
        except ContentReadError as error:
            return self._fall_back(f"읽기 오류 {error}")
        except ContentFormatError as error:
            return self._fall_back(f"형식 오류 칸 {', '.join(error.paths)}")
        self._cache.store(content)
        logger.info("내용 파일 읽음: %s (내용 버전 %s)", self.source_name, content.content_version)
        return content

    def _fall_back(self, reason: str) -> ContentFile:
        last = self._cache.keep_last()
        if last is None:
            logger.error("내용 파일 읽기 실패, 사본 없음: %s (%s)", self.source_name, reason)
            raise ContentUnavailableError()
        logger.warning(
            "내용 파일 읽기 실패, 지난 사본으로 계속함: %s (%s, 내용 버전 %s)",
            self.source_name,
            reason,
            last.content.content_version,
        )
        return last.content
