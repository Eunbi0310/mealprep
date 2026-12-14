"""RecipeSettings 시험: 내용 파일 공급처 고르기와 로컬 대체 막기(D-10)."""

from collections.abc import Callable

import pytest
from pydantic import ValidationError

from mealprep.recipe.settings import RecipeSettings

MakeSettings = Callable[..., RecipeSettings]
PROD = {
    "environment": "prod",
    "config_backend": "parameter-store",
    "parameter_path": "/mealprep/prod/",
    "aws_region": "ap-northeast-2",
    "rule_config_file": None,
}


def test_기본값(make_recipe_settings: MakeSettings):
    settings = make_recipe_settings()

    assert settings.service_name == "recipe-service"
    assert settings.content_cache_seconds == 300
    assert settings.s3_timeout_seconds == 2


def test_로컬이_아닌데_local_file_내용을_고르면_시작_실패(make_recipe_settings: MakeSettings):
    with pytest.raises(ValidationError, match="CONTENT_BACKEND=local-file"):
        make_recipe_settings(**PROD)


def test_s3는_버킷과_키가_필요(make_recipe_settings: MakeSettings):
    with pytest.raises(ValidationError, match="CONTENT_BUCKET"):
        make_recipe_settings(**PROD, content_backend="s3", content_key="content/recipes.json")


def test_운영_s3_설정(make_recipe_settings: MakeSettings):
    settings = make_recipe_settings(
        **PROD, content_backend="s3", content_bucket="bucket", content_key="content/recipes.json"
    )

    assert settings.content_backend == "s3"
    assert not settings.is_local


def test_local_file은_경로가_필요(make_recipe_settings: MakeSettings):
    with pytest.raises(ValidationError, match="CONTENT_FILE_PATH"):
        make_recipe_settings(content_file_path=None)


def test_s3는_AWS_지역이_필요(make_recipe_settings: MakeSettings):
    with pytest.raises(ValidationError, match="AWS_REGION"):
        make_recipe_settings(content_backend="s3", content_bucket="bucket", content_key="content/recipes.json")
