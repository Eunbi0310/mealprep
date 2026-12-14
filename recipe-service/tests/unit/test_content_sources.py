"""내용 파일 공급처 시험: 로컬 파일(D-10)·S3(boto3 Stubber, 실제 S3 호출 없음)·저장소 고르기·준비 상태 확인."""

import io
from collections.abc import Callable
from pathlib import Path
from typing import Any

import boto3
import pytest
from botocore.response import StreamingBody
from botocore.stub import Stubber

from mealprep.common.config import find_workspace_root
from mealprep.recipe.domain.errors import ContentUnavailableError
from mealprep.recipe.main import build_content_repository
from mealprep.recipe.repository.content_repository import ContentCache
from mealprep.recipe.repository.health import ContentHealthCheck
from mealprep.recipe.repository.local_content_repository import LocalFileContentRepository
from mealprep.recipe.repository.s3_content_repository import S3ContentRepository, build_s3_client
from mealprep.recipe.settings import RecipeSettings

BUCKET = "test-bucket"
KEY = "recipes/content.json"
REGION = "ap-northeast-2"
MakeSettings = Callable[..., RecipeSettings]
S3_SETTINGS = {
    "environment": "prod",
    "config_backend": "parameter-store",
    "parameter_path": "/mealprep/prod/",
    "aws_region": REGION,
    "rule_config_file": None,
    "content_backend": "s3",
    "content_bucket": BUCKET,
    "content_key": KEY,
    "content_file_path": None,
}


def _cache(kit: Any, clock: Any) -> ContentCache:
    return ContentCache(kit.TTL_SECONDS, clock)


def _s3_client() -> Any:
    return boto3.client("s3", region_name=REGION, aws_access_key_id="test", aws_secret_access_key="test")


def _body(raw: bytes) -> StreamingBody:
    return StreamingBody(io.BytesIO(raw), len(raw))


# --- 로컬 파일 ---


def test_로컬_파일을_읽음(kit: Any, clock: Any, tmp_path: Path):
    path = tmp_path / "content.json"
    path.write_bytes(kit.encode(kit.content_dict()))

    content = LocalFileContentRepository(path, _cache(kit, clock)).get()

    assert content.content_version == kit.CONTENT_VERSION_OLD


def test_로컬_파일이_없으면_ContentUnavailableError(kit: Any, clock: Any, tmp_path: Path):
    repository = LocalFileContentRepository(tmp_path / "없음.json", _cache(kit, clock))

    with pytest.raises(ContentUnavailableError):
        repository.get()


def test_로컬_파일을_고치면_TTL_뒤_반영(kit: Any, clock: Any, tmp_path: Path):
    path = tmp_path / "content.json"
    path.write_bytes(kit.encode(kit.content_dict(kit.CONTENT_VERSION_OLD)))
    repository = LocalFileContentRepository(path, _cache(kit, clock))
    repository.get()

    path.write_bytes(kit.encode(kit.content_dict(kit.CONTENT_VERSION_NEW)))
    clock.advance(kit.TTL_SECONDS)

    assert repository.get().content_version == kit.CONTENT_VERSION_NEW


def test_상대_경로는_작업공간_뿌리_기준(kit: Any, clock: Any, monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    root = find_workspace_root(kit.LOCAL_CONTENT_FILE.parent)
    assert root is not None
    monkeypatch.chdir(root / "recipe-service")

    repository = LocalFileContentRepository(Path("recipe-service/content/content.local.json"), _cache(kit, clock))

    assert repository.get().content_version
    assert repository.source_name == "local-file:content.local.json"


# --- S3 (Stubber) ---


def test_S3_객체를_읽음(kit: Any, clock: Any):
    client = _s3_client()
    raw = kit.encode(kit.content_dict())
    with Stubber(client) as stubber:
        stubber.add_response("get_object", {"Body": _body(raw)}, {"Bucket": BUCKET, "Key": KEY})

        content = S3ContentRepository(client, BUCKET, KEY, _cache(kit, clock)).get()

        stubber.assert_no_pending_responses()
    assert content.content_version == kit.CONTENT_VERSION_OLD


@pytest.mark.parametrize("error_code", ["NoSuchKey", "AccessDenied"])
def test_S3_읽기_실패_사본_없으면_ContentUnavailableError(kit: Any, clock: Any, error_code: str):
    client = _s3_client()
    with Stubber(client) as stubber:
        stubber.add_client_error("get_object", service_error_code=error_code, http_status_code=403)

        with pytest.raises(ContentUnavailableError):
            S3ContentRepository(client, BUCKET, KEY, _cache(kit, clock)).get()


def test_S3_읽기_실패_지난_사본_있으면_지난_사본(kit: Any, clock: Any):
    client = _s3_client()
    repository = S3ContentRepository(client, BUCKET, KEY, _cache(kit, clock))
    with Stubber(client) as stubber:
        stubber.add_response("get_object", {"Body": _body(kit.encode(kit.content_dict()))})
        stubber.add_client_error("get_object", service_error_code="InternalError", http_status_code=500)
        repository.get()
        clock.advance(kit.TTL_SECONDS)

        content = repository.get()

    assert content.content_version == kit.CONTENT_VERSION_OLD


def test_S3_클라이언트는_설정의_지역과_시간_제한을_씀(make_recipe_settings: MakeSettings):
    settings = make_recipe_settings(**S3_SETTINGS, s3_timeout_seconds=1.5)

    client = build_s3_client(settings)

    assert client.meta.region_name == REGION
    assert client.meta.config.connect_timeout == 1.5
    assert client.meta.config.read_timeout == 1.5
    assert client.meta.config.retries == {"total_max_attempts": 1, "mode": "standard"}


# --- 저장소 고르기 ---


def test_local_file_설정이면_로컬_저장소(make_recipe_settings: MakeSettings):
    repository = build_content_repository(make_recipe_settings())

    assert isinstance(repository, LocalFileContentRepository)


def test_s3_설정이면_S3_저장소(make_recipe_settings: MakeSettings):
    repository = build_content_repository(make_recipe_settings(**S3_SETTINGS))

    assert isinstance(repository, S3ContentRepository)
    assert repository.source_name == f"s3:{KEY}"


# --- 준비 상태 확인 ---


def test_사본이_있으면_content_UP(kit: Any, make_scripted_repository: Callable[..., Any]):
    check = ContentHealthCheck(make_scripted_repository(kit.encode(kit.content_dict())))

    result = check.run()

    assert (result.name, result.up) == ("content", True)


def test_사본이_없고_읽기_실패면_content_DOWN(make_scripted_repository: Callable[..., Any], read_error: Exception):
    check = ContentHealthCheck(make_scripted_repository(read_error))

    assert check.run().up is False
