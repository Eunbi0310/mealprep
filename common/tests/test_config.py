"""설정 시험: 환경 변수 설정 클래스, 로컬 대체 막기(D-10), 설정 값 공급처 캐시·실패 때 마지막 값."""

import json
from pathlib import Path

import boto3
import pytest
from botocore.stub import Stubber
from pydantic import ValidationError

from mealprep.common.config import (
    BaseServiceSettings,
    ConfigUnavailableError,
    LocalSubstituteNotAllowedError,
    build_config_provider,
    find_workspace_env_file,
    find_workspace_root,
    resolve_workspace_path,
)
from mealprep.common.config.local_file import LocalFileConfigProvider
from mealprep.common.config.parameter_store import ParameterStoreConfigProvider

REFRESH_SECONDS = 300
PARAMETER_PATH = "/mealprep/test/"
TEST_REGION = "ap-northeast-2"
SETTINGS_ENV_NAMES = (
    "SERVICE_NAME",
    "ENVIRONMENT",
    "LOG_LEVEL",
    "AWS_REGION",
    "CONFIG_BACKEND",
    "PARAMETER_PATH",
    "RULE_CONFIG_FILE",
    "CONFIG_REFRESH_SECONDS",
)


class ManualMonotonic:
    """손으로 움직이는 흐른 시간 (캐시 시험용)."""

    def __init__(self) -> None:
        self.value = 0.0

    def __call__(self) -> float:
        return self.value


@pytest.fixture(autouse=True)
def clean_settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """바깥 환경 변수가 시험에 섞이지 않게 지움."""
    for name in SETTINGS_ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


def make_settings(**overrides: object) -> BaseServiceSettings:
    values: dict[str, object] = {
        "service_name": "test-service",
        "environment": "local",
        "config_backend": "local-file",
        "rule_config_file": Path("config/rule-config.local.json"),
    }
    values.update(overrides)
    return BaseServiceSettings(_env_file=None, **values)


def write_json(path: Path, value: object) -> Path:
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    return path


# --- 설정 클래스 ---


def test_환경_변수_이름은_칸_이름의_대문자(monkeypatch: pytest.MonkeyPatch):
    # Given
    monkeypatch.setenv("SERVICE_NAME", "prep-service")
    monkeypatch.setenv("ENVIRONMENT", "local")
    monkeypatch.setenv("CONFIG_BACKEND", "local-file")
    monkeypatch.setenv("RULE_CONFIG_FILE", "config/rule-config.local.json")
    monkeypatch.setenv("CONFIG_REFRESH_SECONDS", "60")

    # When
    settings = BaseServiceSettings(_env_file=None)

    # Then
    assert settings.service_name == "prep-service"
    assert settings.config_refresh_seconds == 60
    assert settings.log_level == "INFO"
    assert settings.is_local


def test_ENVIRONMENT가_없으면_시작_실패():
    with pytest.raises(ValidationError, match="environment"):
        BaseServiceSettings(_env_file=None, service_name="x", config_backend="local-file")


@pytest.mark.parametrize("environment", ["dev", "prod"])
def test_로컬이_아닌데_local_file을_고르면_시작_실패(environment: str):
    with pytest.raises(ValidationError, match="ENVIRONMENT=local에서만"):
        make_settings(environment=environment)


def test_local_file이면_RULE_CONFIG_FILE이_필요():
    with pytest.raises(ValidationError, match="RULE_CONFIG_FILE"):
        make_settings(rule_config_file=None)


def test_parameter_store이면_경로와_지역이_필요():
    with pytest.raises(ValidationError, match="PARAMETER_PATH"):
        make_settings(environment="prod", config_backend="parameter-store", aws_region=TEST_REGION)
    with pytest.raises(ValidationError, match="AWS_REGION"):
        make_settings(environment="prod", config_backend="parameter-store", parameter_path=PARAMETER_PATH)


def test_운영_설정은_parameter_store로_만들어짐():
    settings = make_settings(
        environment="prod", config_backend="parameter-store", parameter_path=PARAMETER_PATH, aws_region=TEST_REGION
    )

    assert not settings.is_local


def test_작업공간_뿌리와_env_파일을_서비스_폴더에서도_찾음(tmp_path: Path):
    # Given: 뿌리에 uv.lock·.env, 그 아래 서비스 폴더
    (tmp_path / "uv.lock").write_text("", encoding="utf-8")
    (tmp_path / ".env").write_text("ENVIRONMENT=local\n", encoding="utf-8")
    service_dir = tmp_path / "prep-service" / "alembic"
    service_dir.mkdir(parents=True)

    # When / Then
    assert find_workspace_root(service_dir) == tmp_path.resolve()
    assert find_workspace_env_file(service_dir) == tmp_path.resolve() / ".env"
    assert resolve_workspace_path(Path("config/a.json"), service_dir) == tmp_path.resolve() / "config" / "a.json"


def test_env_파일이_없으면_None(tmp_path: Path):
    (tmp_path / "uv.lock").write_text("", encoding="utf-8")

    assert find_workspace_env_file(tmp_path) is None


def test_절대_경로는_그대로(tmp_path: Path):
    absolute = tmp_path / "rule.json"

    assert resolve_workspace_path(absolute) == absolute


# --- 공급처 고르기 ---


def test_로컬_설정은_로컬_파일_공급처를_고름():
    provider = build_config_provider(make_settings())

    assert isinstance(provider, LocalFileConfigProvider)
    assert provider.source_name == "local-file:rule-config.local.json"


def test_운영_설정은_parameter_store_공급처를_고름():
    settings = make_settings(
        environment="prod", config_backend="parameter-store", parameter_path=PARAMETER_PATH, aws_region=TEST_REGION
    )

    provider = build_config_provider(settings)

    assert isinstance(provider, ParameterStoreConfigProvider)
    assert provider.source_name == f"parameter-store:{PARAMETER_PATH}"


def test_설정_검사를_건너뛰어도_공급처_고르기에서_로컬_대체를_막음():
    # Given: 검사 없이 만든 설정 (이중 방어 확인)
    settings = BaseServiceSettings.model_construct(
        service_name="x", environment="prod", config_backend="local-file", rule_config_file=Path("a.json")
    )

    # When / Then
    with pytest.raises(LocalSubstituteNotAllowedError):
        build_config_provider(settings)


# --- 로컬 파일 공급처 ---


def test_로컬_파일을_읽음(tmp_path: Path):
    path = write_json(tmp_path / "rule.json", {"plan_days": {"min": 1, "max": 14}})
    provider = LocalFileConfigProvider(path, REFRESH_SECONDS)

    assert provider.get() == {"plan_days": {"min": 1, "max": 14}}


def test_유지_시간_안에는_파일을_다시_읽지_않음(tmp_path: Path):
    # Given
    clock = ManualMonotonic()
    path = write_json(tmp_path / "rule.json", {"version": 1})
    provider = LocalFileConfigProvider(path, REFRESH_SECONDS, clock)
    provider.get()

    # When: 파일을 바꾸고 유지 시간 직전
    write_json(path, {"version": 2})
    clock.value = REFRESH_SECONDS - 1

    # Then
    assert provider.get() == {"version": 1}


def test_유지_시간이_지나면_새_값을_읽음(tmp_path: Path):
    clock = ManualMonotonic()
    path = write_json(tmp_path / "rule.json", {"version": 1})
    provider = LocalFileConfigProvider(path, REFRESH_SECONDS, clock)
    provider.get()

    write_json(path, {"version": 2})
    clock.value = REFRESH_SECONDS

    assert provider.get() == {"version": 2}


def test_다시_읽기가_실패하면_마지막_값으로_계속함(tmp_path: Path):
    # Given
    clock = ManualMonotonic()
    path = write_json(tmp_path / "rule.json", {"version": 1})
    provider = LocalFileConfigProvider(path, REFRESH_SECONDS, clock)
    provider.get()

    # When: 파일이 깨지고 유지 시간이 지남
    path.write_text("{깨진 JSON", encoding="utf-8")
    clock.value = REFRESH_SECONDS + 1

    # Then
    assert provider.get() == {"version": 1}


def test_한_번도_못_읽었으면_ConfigUnavailableError(tmp_path: Path):
    provider = LocalFileConfigProvider(tmp_path / "없는파일.json", REFRESH_SECONDS)

    with pytest.raises(ConfigUnavailableError, match=r"없는파일\.json"):
        provider.get()


def test_맨_위가_객체가_아니면_ConfigUnavailableError(tmp_path: Path):
    path = write_json(tmp_path / "rule.json", [1, 2, 3])

    with pytest.raises(ConfigUnavailableError, match="JSON 객체"):
        LocalFileConfigProvider(path, REFRESH_SECONDS).get()


def test_돌려준_값은_바꿀_수_없음(tmp_path: Path):
    path = write_json(tmp_path / "rule.json", {"version": 1})
    values = LocalFileConfigProvider(path, REFRESH_SECONDS).get()

    with pytest.raises(TypeError):
        values["version"] = 2  # type: ignore[index]


def test_유지_시간이_0이하면_거절(tmp_path: Path):
    with pytest.raises(ValueError, match="refresh_seconds"):
        LocalFileConfigProvider(tmp_path / "rule.json", 0)


# --- Parameter Store 공급처 (boto3 Stubber, 네트워크 없음) ---


@pytest.fixture
def ssm_client():
    return boto3.client(
        "ssm", region_name=TEST_REGION, aws_access_key_id="test-access-key", aws_secret_access_key="test-secret-key"
    )


def test_parameter_store_경로_뒤_이름으로_값을_읽고_JSON은_풂(ssm_client):
    # Given
    with Stubber(ssm_client) as stubber:
        stubber.add_response(
            "get_parameters_by_path",
            {
                "Parameters": [
                    {"Name": f"{PARAMETER_PATH}rule-config", "Value": '{"plan_days": {"min": 1, "max": 14}}'},
                    {"Name": f"{PARAMETER_PATH}release-no", "Value": "3"},
                    {"Name": f"{PARAMETER_PATH}greeting", "Value": "안녕"},
                ]
            },
            {"Path": PARAMETER_PATH, "Recursive": True, "WithDecryption": True},
        )
        provider = ParameterStoreConfigProvider(ssm_client, PARAMETER_PATH.rstrip("/"), REFRESH_SECONDS)

        # When
        values = provider.get()

    # Then
    assert values == {"rule-config": {"plan_days": {"min": 1, "max": 14}}, "release-no": 3, "greeting": "안녕"}


def test_parameter_store_읽기_실패는_ConfigUnavailableError(ssm_client):
    with Stubber(ssm_client) as stubber:
        stubber.add_client_error("get_parameters_by_path", service_error_code="AccessDeniedException")
        provider = ParameterStoreConfigProvider(ssm_client, PARAMETER_PATH, REFRESH_SECONDS)

        with pytest.raises(ConfigUnavailableError, match="Parameter Store 읽기 실패"):
            provider.get()


def test_parameter_store_경로에_값이_없으면_ConfigUnavailableError(ssm_client):
    with Stubber(ssm_client) as stubber:
        stubber.add_response("get_parameters_by_path", {"Parameters": []})
        provider = ParameterStoreConfigProvider(ssm_client, PARAMETER_PATH, REFRESH_SECONDS)

        with pytest.raises(ConfigUnavailableError, match="값이 없음"):
            provider.get()


def test_parameter_store_경로는_슬래시로_시작해야_함(ssm_client):
    with pytest.raises(ValueError, match="/로 시작"):
        ParameterStoreConfigProvider(ssm_client, "mealprep/test", REFRESH_SECONDS)
