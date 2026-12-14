"""recipe-service 시험 공통 준비: 바깥 환경 변수를 막고 시험 설정·시험용 내용 파일·대역 저장소를 만듦."""

import copy
import json
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from mealprep.recipe.repository.content_repository import ContentCache, ContentReadError, ContentRepository
from mealprep.recipe.settings import RecipeSettings

RECIPE_ENV_NAMES = (
    "SERVICE_NAME",
    "ENVIRONMENT",
    "LOG_LEVEL",
    "AWS_REGION",
    "CONFIG_BACKEND",
    "PARAMETER_PATH",
    "RULE_CONFIG_FILE",
    "CONFIG_REFRESH_SECONDS",
    "CONTENT_BACKEND",
    "CONTENT_BUCKET",
    "CONTENT_KEY",
    "CONTENT_FILE_PATH",
    "CONTENT_CACHE_SECONDS",
    "S3_TIMEOUT_SECONDS",
)

SERVICE_ROOT = Path(__file__).resolve().parents[1]
LOCAL_CONTENT_FILE = SERVICE_ROOT / "content" / "content.local.json"
CONTENT_SCHEMA_FILE = SERVICE_ROOT / "content" / "content.schema-1.json"

TTL_SECONDS = 300
CONTENT_VERSION_OLD = "2026.12.11-01"
CONTENT_VERSION_NEW = "2026.12.12-01"
SOURCE_NAME = "(시험) 공식 자료 이름"
SOURCE_URL = "https://example.com/source"
PUBLISHED_ON = "2010-08-25"
CHECKED_ON = "2026-12-12"

_GUIDE: dict[str, Any] = {
    "text": "(시험) 공통 보관 안내",
    "source": {"name": SOURCE_NAME, "url": SOURCE_URL, "published_on": PUBLISHED_ON, "checked_on": CHECKED_ON},
    "authored_by": {"kind": "person", "name": "인사이트"},
}


def guide(text: str) -> dict[str, Any]:
    """출처 세 칸이 모두 있는 문구 한 칸 (내용 파일 모양)."""
    value = copy.deepcopy(_GUIDE)
    value["text"] = text
    return value


def content_dict(version: str = CONTENT_VERSION_OLD, line_count: int = 3) -> dict[str, Any]:
    """CI 스키마를 통과하는 시험용 내용 파일 (공통 줄 `line_count`개, 나머지는 빈 목록·null)."""
    return {
        "version": {"value": version, "schema_version": 1, "published_at": "2026-12-12T00:00:00Z"},
        "recipes": [],
        "common_storage_lines": [
            {"line_no": n, "guide": guide(f"(시험) 공통 보관 안내 {n}번")} for n in range(1, line_count + 1)
        ],
        "sauce_guides": [],
        "sauces": [],
        "safety_first_line": None,
        "general_flavor": None,
    }


def encode(content: dict[str, Any]) -> bytes:
    """내용 파일 dict → UTF-8 JSON 바이트."""
    return json.dumps(content, ensure_ascii=False).encode("utf-8")


class ContentKit:
    """시험 파일이 쓰는 시험용 내용 파일 도구 묶음 (`kit` 고정물로 꺼냄)."""

    LOCAL_CONTENT_FILE = LOCAL_CONTENT_FILE
    CONTENT_SCHEMA_FILE = CONTENT_SCHEMA_FILE
    TTL_SECONDS = TTL_SECONDS
    CONTENT_VERSION_OLD = CONTENT_VERSION_OLD
    CONTENT_VERSION_NEW = CONTENT_VERSION_NEW
    SOURCE_NAME = SOURCE_NAME
    SOURCE_URL = SOURCE_URL
    PUBLISHED_ON = PUBLISHED_ON
    CHECKED_ON = CHECKED_ON
    guide = staticmethod(guide)
    content_dict = staticmethod(content_dict)
    encode = staticmethod(encode)


class ManualClock:
    """시험에서 손으로 돌리는 단조 시계 (초)."""

    def __init__(self) -> None:
        self.now = 1_000.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        """시계를 앞으로 돌림."""
        self.now += seconds


class ScriptedContentRepository(ContentRepository):
    """정해 둔 차례대로 바이트를 주거나 읽기 오류를 내는 대역 저장소 (마지막 응답은 계속 되풀이).

    Args:
        responses: 차례대로 돌려줄 바이트 또는 낼 예외
        cache: 메모리 사본
        gate: 주어지면 읽기 중에 이 이벤트가 켜질 때까지 기다림 (동시 요청 시험용)
    """

    def __init__(
        self, responses: list[bytes | Exception], cache: ContentCache, gate: threading.Event | None = None
    ) -> None:
        super().__init__(cache)
        self._responses = list(responses)
        self._gate = gate
        self.fetch_count = 0
        self.fetch_started = threading.Event()

    @property
    def source_name(self) -> str:
        return "scripted"

    def _fetch(self) -> bytes:
        self.fetch_count += 1
        self.fetch_started.set()
        if self._gate is not None:
            self._gate.wait(timeout=5)
        response = self._responses.pop(0) if len(self._responses) > 1 else self._responses[0]
        if isinstance(response, Exception):
            raise response
        return response


@pytest.fixture(autouse=True)
def clean_recipe_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """바깥 환경 변수가 시험에 섞이지 않게 지움."""
    for name in RECIPE_ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def make_recipe_settings(tmp_path: Path) -> Callable[..., RecipeSettings]:
    """로컬 시험 설정을 만드는 함수 (칸을 덮어쓸 수 있음)."""

    def factory(**overrides: object) -> RecipeSettings:
        values: dict[str, object] = {
            "environment": "local",
            "config_backend": "local-file",
            "rule_config_file": tmp_path / "rule-config.test.json",
            "content_backend": "local-file",
            "content_file_path": tmp_path / "content.test.json",
        }
        values.update(overrides)
        return RecipeSettings(_env_file=None, **values)

    return factory


@pytest.fixture
def kit() -> ContentKit:
    """시험용 내용 파일 도구 묶음."""
    return ContentKit()


@pytest.fixture
def clock() -> ManualClock:
    """손으로 돌리는 시계."""
    return ManualClock()


@pytest.fixture
def make_scripted_repository(clock: ManualClock) -> Callable[..., ScriptedContentRepository]:
    """대역 저장소를 만드는 함수 (TTL 300초, 시계는 `clock`)."""

    def factory(*responses: bytes | Exception, gate: threading.Event | None = None) -> ScriptedContentRepository:
        return ScriptedContentRepository(list(responses), ContentCache(TTL_SECONDS, clock), gate)

    return factory


@pytest.fixture
def read_error() -> ContentReadError:
    """공급처 읽기 오류 하나."""
    return ContentReadError("시험 읽기 오류")
