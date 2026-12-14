"""R04 `GET /api/recipes/storage-guides/common` 시험 (행위 계약 recipe-service-보관안내조회.spec.ts 1장 it() 9개 대응).

| 행위 계약 it() | 시험 |
|---|---|
| 캐시 적중(5분 안) 같은 내용 버전 200 | test_캐시_적중이면_같은_내용_버전_200 |
| 캐시 만료 시 다시 읽고 응답 | test_캐시_만료면_다시_읽고_응답 |
| S3 읽기 성공 시 새 사본 200 | test_S3_읽기_성공이면_새_사본으로_200 |
| S3 읽기 실패(지난 사본 있음) 200 | test_S3_읽기_실패_지난_사본_있으면_지난_사본으로_200 |
| S3 읽기 실패(사본 없음) 503 | test_S3_읽기_실패_사본_없으면_503 |
| 내용 없음 오류 503 CONTENT_UNAVAILABLE | test_내용_없음이면_503_CONTENT_UNAVAILABLE |
| 내용 있음 200 {lines, contentVersion} | test_내용_있으면_200_응답_모양이_명세와_같음 |
| 셋 다 있음 → VERIFIED | test_줄마다_셋_다_있으면_문구_그대로_VERIFIED |
| 빠진 칸 있는 줄 → UNVERIFIED, 자리 3 | test_빠진_칸이_있는_줄은_UNVERIFIED_자리_수_3 |
"""

import io
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import boto3
from botocore.response import StreamingBody
from botocore.stub import Stubber
from fastapi.testclient import TestClient

from mealprep.recipe.main import create_app
from mealprep.recipe.repository.content_repository import ContentCache
from mealprep.recipe.repository.s3_content_repository import S3ContentRepository
from mealprep.recipe.settings import RecipeSettings

PATH = "/api/recipes/storage-guides/common"
BUCKET = "test-bucket"
KEY = "recipes/content.json"
MakeSettings = Callable[..., RecipeSettings]
MakeRepository = Callable[..., Any]
RESPONSE_KEYS = {"lines", "contentVersion"}
LINE_KEYS = {"lineNo", "guide"}
GUIDE_KEYS = {"status", "text", "source"}
SOURCE_KEYS = {"name", "url", "publishedOn", "checkedOn"}
ERROR_KEYS = {"code", "message", "details", "context"}


@contextmanager
def _client(settings: RecipeSettings, repository: Any) -> Iterator[TestClient]:
    with TestClient(create_app(settings, repository=repository)) as client:
        yield client


def _s3_repository(kit: Any, clock: Any) -> tuple[S3ContentRepository, Any]:
    client = boto3.client("s3", region_name="ap-northeast-2", aws_access_key_id="t", aws_secret_access_key="t")
    return S3ContentRepository(client, BUCKET, KEY, ContentCache(kit.TTL_SECONDS, clock)), client


def _s3_ok(stubber: Stubber, raw: bytes) -> None:
    stubber.add_response(
        "get_object", {"Body": StreamingBody(io.BytesIO(raw), len(raw))}, {"Bucket": BUCKET, "Key": KEY}
    )


def _assert_spec_shape(body: dict[str, Any]) -> None:
    assert set(body) == RESPONSE_KEYS
    assert isinstance(body["contentVersion"], str)
    assert [line["lineNo"] for line in body["lines"]] == [1, 2, 3]
    for line in body["lines"]:
        assert set(line) == LINE_KEYS
        guide = line["guide"]
        assert set(guide) == GUIDE_KEYS
        if guide["status"] == "VERIFIED":
            assert isinstance(guide["text"], str)
            assert set(guide["source"]) == SOURCE_KEYS
        else:
            assert guide["status"] == "UNVERIFIED"
            assert guide["text"] is None
            assert guide["source"] is None


def _assert_unavailable(response: Any) -> None:
    assert response.status_code == 503
    body = response.json()
    assert set(body) == ERROR_KEYS
    assert body["code"] == "CONTENT_UNAVAILABLE"
    assert body["details"] == []
    assert body["context"] is None


def test_캐시_적중이면_같은_내용_버전_200(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository, clock: Any
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))
    with _client(make_recipe_settings(), repository) as client:
        first = client.get(PATH)
        clock.advance(kit.TTL_SECONDS - 1)
        second = client.get(PATH)

    assert (first.status_code, second.status_code) == (200, 200)
    assert second.json()["contentVersion"] == first.json()["contentVersion"]
    assert repository.fetch_count == 1


def test_캐시_만료면_다시_읽고_응답(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository, clock: Any
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))
    with _client(make_recipe_settings(), repository) as client:
        client.get(PATH)
        clock.advance(kit.TTL_SECONDS)
        response = client.get(PATH)

    assert response.status_code == 200
    assert repository.fetch_count == 2


def test_S3_읽기_성공이면_새_사본으로_200(kit: Any, make_recipe_settings: MakeSettings, clock: Any):
    repository, s3 = _s3_repository(kit, clock)
    with Stubber(s3) as stubber:
        _s3_ok(stubber, kit.encode(kit.content_dict(kit.CONTENT_VERSION_OLD)))
        _s3_ok(stubber, kit.encode(kit.content_dict(kit.CONTENT_VERSION_NEW)))
        with _client(make_recipe_settings(), repository) as client:
            client.get(PATH)
            clock.advance(kit.TTL_SECONDS)
            response = client.get(PATH)
        stubber.assert_no_pending_responses()

    assert response.status_code == 200
    assert response.json()["contentVersion"] == kit.CONTENT_VERSION_NEW


def test_S3_읽기_실패_지난_사본_있으면_지난_사본으로_200(kit: Any, make_recipe_settings: MakeSettings, clock: Any):
    repository, s3 = _s3_repository(kit, clock)
    with Stubber(s3) as stubber:
        _s3_ok(stubber, kit.encode(kit.content_dict(kit.CONTENT_VERSION_OLD)))
        stubber.add_client_error("get_object", service_error_code="InternalError", http_status_code=500)
        with _client(make_recipe_settings(), repository) as client:
            client.get(PATH)
            clock.advance(kit.TTL_SECONDS)
            response = client.get(PATH)

    assert response.status_code == 200
    assert response.json()["contentVersion"] == kit.CONTENT_VERSION_OLD


def test_S3_읽기_실패_사본_없으면_503(kit: Any, make_recipe_settings: MakeSettings, clock: Any):
    repository, s3 = _s3_repository(kit, clock)
    with Stubber(s3) as stubber:
        # 시작 때(warm_up) 한 번 + 요청 때 한 번
        stubber.add_client_error("get_object", service_error_code="NoSuchKey", http_status_code=404)
        stubber.add_client_error("get_object", service_error_code="NoSuchKey", http_status_code=404)
        with _client(make_recipe_settings(), repository) as client:
            response = client.get(PATH)

    _assert_unavailable(response)


def test_내용_없음이면_503_CONTENT_UNAVAILABLE(
    make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository, read_error: Exception
):
    with _client(make_recipe_settings(), make_scripted_repository(read_error)) as client:
        response = client.get(PATH)

    _assert_unavailable(response)
    assert response.json()["message"] == "지금은 볼 수 없어요"


def test_내용_있으면_200_응답_모양이_명세와_같음(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))
    with _client(make_recipe_settings(), repository) as client:
        response = client.get(PATH)

    assert response.status_code == 200
    _assert_spec_shape(response.json())


def test_줄마다_셋_다_있으면_문구_그대로_VERIFIED(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))
    with _client(make_recipe_settings(), repository) as client:
        body = client.get(PATH).json()

    assert [line["guide"]["status"] for line in body["lines"]] == ["VERIFIED"] * 3
    assert body["lines"][0]["guide"] == {
        "status": "VERIFIED",
        "text": "(시험) 공통 보관 안내 1번",
        "source": {
            "name": kit.SOURCE_NAME,
            "url": kit.SOURCE_URL,
            "publishedOn": kit.PUBLISHED_ON,
            "checkedOn": kit.CHECKED_ON,
        },
    }


def test_빠진_칸이_있는_줄은_UNVERIFIED_자리_수_3(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository
):
    content = kit.content_dict(line_count=2)
    del content["common_storage_lines"][0]["guide"]["source"]["checked_on"]
    repository = make_scripted_repository(kit.encode(content))
    with _client(make_recipe_settings(), repository) as client:
        body = client.get(PATH).json()

    _assert_spec_shape(body)
    assert [line["guide"]["status"] for line in body["lines"]] == ["UNVERIFIED", "VERIFIED", "UNVERIFIED"]


def test_로그인_머리글_없이_부름(
    kit: Any, make_recipe_settings: MakeSettings, make_scripted_repository: MakeRepository
):
    repository = make_scripted_repository(kit.encode(kit.content_dict()))
    with _client(make_recipe_settings(), repository) as client:
        response = client.get(PATH, headers={})

    assert response.status_code == 200


def test_저장소의_로컬_내용_파일로_조립하면_3줄_모두_VERIFIED(kit: Any, make_recipe_settings: MakeSettings):
    settings = make_recipe_settings(content_file_path=kit.LOCAL_CONTENT_FILE)
    with TestClient(create_app(settings)) as client:
        response = client.get(PATH)

    assert response.status_code == 200
    _assert_spec_shape(response.json())
    assert [line["guide"]["status"] for line in response.json()["lines"]] == ["VERIFIED"] * 3


def test_ready는_내용_파일이_있으면_200(kit: Any, make_recipe_settings: MakeSettings):
    settings = make_recipe_settings(content_file_path=kit.LOCAL_CONTENT_FILE)
    with TestClient(create_app(settings)) as client:
        response = client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "UP", "checks": {"content": "UP"}}


def test_ready는_내용_파일을_읽지_못하면_503(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings())) as client:  # 시험 설정의 내용 파일은 없음
        ready = client.get("/health/ready")
        health = client.get("/health")

    assert ready.status_code == 503
    assert ready.json() == {"status": "DOWN", "checks": {"content": "DOWN"}}
    assert health.status_code == 200


def test_없는_recipe_경로는_명세_enum_안의_RECIPE_NOT_FOUND(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings())) as client:
        response = client.get("/api/recipes/없는-경로/더")

    assert response.status_code == 404
    assert response.json()["code"] == "RECIPE_NOT_FOUND"


def test_GET_밖의_메서드는_405와_명세_enum_안의_이름(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings())) as client:
        response = client.post(PATH)

    assert response.status_code == 405
    assert response.json()["code"] == "VALIDATION_ERROR"
