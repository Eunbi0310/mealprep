"""챌린지·사진 통합 시험 준비 (백B): 사진 폴더가 시험 폴더인 앱, 챌린지 표 비우기.

형제 파일 import가 안 되는 방식(`--import-mode=importlib`)이라 이 폴더를 import 경로에 올려 `challenge_support`를 씀.
"""

import sys
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

sys.path.insert(0, str(Path(__file__).parent))

from challenge_support import Api

from mealprep.common.time import FixedClock
from mealprep.prep.main import create_app
from mealprep.prep.settings import PrepSettings

CLEAN_CHALLENGE_SQL = "TRUNCATE prep.challenges RESTART IDENTITY CASCADE"


@pytest.fixture
def photo_dir(tmp_path: Path) -> Path:
    """시험 사진 폴더 (`PHOTO_STORAGE_DIR`)."""
    return tmp_path / "photos"


@pytest.fixture
def clean_challenges(clean_db: Engine) -> Engine:
    """챌린지 표까지 비움 (회원 비움은 참가·사진을 CASCADE로 지움)."""
    with clean_db.begin() as connection:
        connection.execute(text(CLEAN_CHALLENGE_SQL))
    return clean_db


@pytest.fixture
def capp(
    make_prep_settings: Callable[..., PrepSettings],
    migrated_database_url: str,
    clean_challenges: Engine,
    clock: FixedClock,
    photo_dir: Path,
) -> Iterator[TestClient]:
    """사진 폴더가 시험 폴더인 앱."""
    settings = make_prep_settings(database_url=migrated_database_url, photo_storage_dir=photo_dir)
    with TestClient(create_app(settings, clock=clock), raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture
def capi(capp: TestClient) -> Api:
    """사용자 머리글을 붙이는 시험 클라이언트."""
    return Api(capp)
