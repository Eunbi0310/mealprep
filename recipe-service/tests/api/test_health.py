"""recipe-service 앱 조립·상태 확인 시험."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from mealprep.common.web import HealthCheck
from mealprep.recipe.main import create_app
from mealprep.recipe.settings import RecipeSettings

MakeSettings = Callable[..., RecipeSettings]


class DownCheck(HealthCheck):
    @property
    def name(self) -> str:
        return "content"

    def check(self) -> bool:
        return False


def test_health는_200(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings())) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "UP", "checks": {}}


def test_ready는_넘긴_확인이_실패하면_503(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings(), health_checks=[DownCheck()])) as client:
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "DOWN", "checks": {"content": "DOWN"}}


def test_recipe_오류_모양은_네_칸(make_recipe_settings: MakeSettings):
    with TestClient(create_app(make_recipe_settings())) as client:
        response = client.get("/api/recipes/없는-경로")

    assert response.status_code == 404
    assert set(response.json()) == {"code", "message", "details", "context"}
