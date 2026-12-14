"""prep-service 앱 조립·상태 확인 시험 (DB 없이)."""

import importlib
from collections.abc import Callable
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from mealprep.prep.main import create_app
from mealprep.prep.settings import PrepSettings

MakeSettings = Callable[..., PrepSettings]


def test_health는_DB_없이도_200(make_prep_settings: MakeSettings):
    with TestClient(create_app(make_prep_settings())) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "UP", "checks": {}}


def test_ready는_DB가_닿지_않으면_503이고_설정_값은_UP(make_prep_settings: MakeSettings):
    with TestClient(create_app(make_prep_settings())) as client:
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "DOWN", "checks": {"database": "DOWN", "ruleConfig": "UP"}}


def test_ready는_규칙_설정_파일이_없으면_ruleConfig_DOWN(make_prep_settings: MakeSettings, tmp_path: Path):
    with TestClient(create_app(make_prep_settings(rule_config_file=tmp_path / "없음.json"))) as client:
        response = client.get("/health/ready")

    assert response.json()["checks"]["ruleConfig"] == "DOWN"


def test_prep_오류_모양은_네_칸(make_prep_settings: MakeSettings):
    with TestClient(create_app(make_prep_settings())) as client:
        response = client.get("/api/prep/없는-경로")

    assert response.status_code == 404
    assert set(response.json()) == {"code", "message", "details", "context"}


def test_모듈을_import해도_환경_변수를_읽지_않음():
    # Given: 환경 변수 없음 (clean_prep_env)
    module = importlib.import_module("mealprep.prep.main")

    # When / Then: app을 꺼내기 전까지는 설정을 읽지 않음
    assert callable(module.create_app)


def test_환경_변수가_없으면_app을_꺼낼_때_시작_실패(monkeypatch: pytest.MonkeyPatch):
    module = importlib.import_module("mealprep.prep.main")
    module._default_app.cache_clear()
    # 뿌리 .env도 읽지 않게 막음 (시험이 .env 내용에 따라 바뀌지 않게)
    monkeypatch.setattr(PrepSettings, "model_config", {**PrepSettings.model_config, "env_file": None})

    try:
        with pytest.raises(ValidationError):
            _ = module.app
    finally:
        module._default_app.cache_clear()
