"""recipe-service FastAPI 입구.

- 시작: `uvicorn mealprep.recipe.main:app --port $RECIPE_SERVICE_PORT --no-access-log` (dev-plan 10-5)
- `app`은 처음 꺼낼 때 만듦 → 이 모듈을 import 해도 환경 변수를 읽지 않음 (시험은 `create_app(settings)`)
- 공개 GET만 있는 서비스라 요청 로그에 sub 해시를 남기지 않음 (진입점이 사용자 머리글을 지움)
- 조립: 설정 → 내용 파일 저장소(로컬 파일·S3 + 메모리 캐시) → 서비스 → 라우터, 시작 때 내용 파일을 한 번 읽음
"""

import time
from collections.abc import AsyncIterator, Callable, Sequence
from contextlib import asynccontextmanager
from functools import cache
from importlib.metadata import version
from types import MappingProxyType

from fastapi import FastAPI

from mealprep.common.errors import VALIDATION_ERROR
from mealprep.common.web import AppFactory, ErrorPolicy, HealthCheck
from mealprep.recipe.controller.router import RecipeRouter
from mealprep.recipe.domain.rule import StorageTextRule
from mealprep.recipe.repository.content_repository import ContentCache, ContentRepository
from mealprep.recipe.repository.health import ContentHealthCheck
from mealprep.recipe.repository.local_content_repository import LocalFileContentRepository
from mealprep.recipe.repository.s3_content_repository import S3ContentRepository, build_s3_client
from mealprep.recipe.service.storage_guide_service import StorageGuideServiceImpl
from mealprep.recipe.settings import RecipeSettings

DISTRIBUTION_NAME = "mealprep-recipe"
APP_TITLE = "recipe-service"
RECIPE_NOT_FOUND = "RECIPE_NOT_FOUND"

# 오류 이름은 recipe API 명세 ErrorResponse.code enum 안에서만 씀 (dev-plan D-13).
# 표에 없는 4xx(405 등)는 VALIDATION_ERROR, 5xx는 INTERNAL_ERROR
RECIPE_ERROR_POLICY = ErrorPolicy(
    http_error_codes=MappingProxyType({400: VALIDATION_ERROR, 404: RECIPE_NOT_FOUND}),
    http_error_messages=MappingProxyType({400: "입력한 값을 다시 확인해 주세요", 404: "찾을 수 없어요"}),
)


def build_content_repository(
    settings: RecipeSettings, monotonic: Callable[[], float] = time.monotonic
) -> ContentRepository:
    """설정의 내용 파일 공급처에 맞는 저장소를 만듦.

    Args:
        settings: recipe 설정
        monotonic: 캐시 만료를 재는 함수 (시험에서 바꿔 끼움)

    Returns:
        `local-file`이면 `LocalFileContentRepository`, `s3`이면 `S3ContentRepository`
    """
    content_cache = ContentCache(settings.content_cache_seconds, monotonic)
    if settings.content_backend == "local-file" and settings.content_file_path is not None:
        return LocalFileContentRepository(settings.content_file_path, content_cache)
    return S3ContentRepository(
        build_s3_client(settings), str(settings.content_bucket), str(settings.content_key), content_cache
    )


def create_app(
    settings: RecipeSettings | None = None,
    repository: ContentRepository | None = None,
    health_checks: Sequence[HealthCheck] | None = None,
) -> FastAPI:
    """recipe-service 앱을 조립함.

    Args:
        settings: 설정. None이면 환경 변수·뿌리 `.env`에서 읽음
        repository: 내용 파일 저장소. None이면 설정으로 만듦
        health_checks: `/health/ready`가 돌릴 확인 목록. None이면 `ContentHealthCheck` 하나

    Returns:
        FastAPI 앱 (시작 때 내용 파일을 한 번 읽음, 실패해도 시작은 계속)
    """
    resolved = settings or RecipeSettings()
    content_repository = repository or build_content_repository(resolved)
    checks = list(health_checks) if health_checks is not None else [ContentHealthCheck(content_repository)]
    service = StorageGuideServiceImpl(content_repository, StorageTextRule())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        content_repository.warm_up()
        yield

    factory = AppFactory(resolved, RECIPE_ERROR_POLICY, title=APP_TITLE, version=version(DISTRIBUTION_NAME))
    return factory.create(routers=[RecipeRouter(service).router], health_checks=checks, lifespan=lifespan)


@cache
def _default_app() -> FastAPI:
    return create_app()


def __getattr__(name: str) -> FastAPI:
    # uvicorn이 `mealprep.recipe.main:app`을 꺼낼 때 처음 한 번 만듦 (PEP 562)
    if name == "app":
        return _default_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
