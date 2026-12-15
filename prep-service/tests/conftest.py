"""prep-service 시험 공통 준비: 바깥 환경 변수를 막고 시험 설정을 만듦."""

import json
from collections.abc import Callable
from pathlib import Path

import pytest
import yaml
from jsonschema import Draft202012Validator, FormatChecker

from mealprep.prep.settings import PrepSettings

# 닫힌 포트(1번)라 바로 연결 거절됨 → DB 없이 /health/ready DOWN 갈래를 시험
UNREACHABLE_DATABASE_URL = "postgresql://tester:test-password@127.0.0.1:1/prep_test"
PREP_ENV_NAMES = (
    "SERVICE_NAME",
    "ENVIRONMENT",
    "LOG_LEVEL",
    "AWS_REGION",
    "CONFIG_BACKEND",
    "PARAMETER_PATH",
    "RULE_CONFIG_FILE",
    "CONFIG_REFRESH_SECONDS",
    "DATABASE_URL",
    "DB_POOL_SIZE",
    "DB_MAX_OVERFLOW",
    "DB_POOL_TIMEOUT_SECONDS",
    "DB_STATEMENT_TIMEOUT_MS",
    "DB_LOCK_TIMEOUT_MS",
    "AUTH_SUB_HEADER",
    "AUTH_GROUPS_HEADER",
    "COGNITO_BACKEND",
    "COGNITO_USER_POOL_ID",
    "FCM_BACKEND",
    "FCM_CREDENTIALS_PARAMETER",
    "MORNING_JOB_LEASE_MINUTES",
    "COGNITO_TIMEOUT_SECONDS",
    "FCM_TIMEOUT_SECONDS",
    "AUTH_TOKEN_SECRET",
    "AUTH_TOKEN_ISSUER",
    "AUTH_TOKEN_AUDIENCE",
    "AUTH_ACCESS_TOKEN_TTL_SECONDS",
    "AUTH_REFRESH_TOKEN_TTL_DAYS",
    "AUTH_REFRESH_COOKIE_NAME",
    "AUTH_COOKIE_SECURE",
    "AUTH_MAX_SESSIONS_PER_MEMBER",
    "AUTH_LOGIN_MAX_FAILURES",
    "AUTH_LOGIN_LOCK_MINUTES",
    "PASSWORD_HASH_TIME_COST",
    "PASSWORD_HASH_MEMORY_KIB",
    "PASSWORD_HASH_PARALLELISM",
    "LEGACY_TRIAL_CLAIM_ENABLED",
)

# 시험용 서명 키 (32바이트 이상, 시험 안에서만 씀)
TEST_AUTH_TOKEN_SECRET = "test-only-secret-key-for-unit-tests-0123456789"


@pytest.fixture(autouse=True)
def clean_prep_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """바깥 환경 변수가 시험에 섞이지 않게 지움 (TEST_DATABASE_URL은 남김)."""
    for name in PREP_ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


# 작업공간의 로컬 규칙 설정 파일 (시험도 같은 값을 씀 → 파일 모양이 틀리면 시험이 먼저 깨짐)
LOCAL_RULE_CONFIG = Path(__file__).resolve().parents[2] / "config" / "rule-config.local.json"


def load_rule_config_values() -> dict[str, object]:
    """로컬 규칙 설정 파일 내용 (설정 이름 → 값)."""
    return json.loads(LOCAL_RULE_CONFIG.read_text(encoding="utf-8"))


@pytest.fixture
def rule_config_file(tmp_path: Path) -> Path:
    """시험용 규칙 설정 파일 (로컬 파일을 복사, 시험이 바꿔 써도 원본은 그대로)."""
    path = tmp_path / "rule-config.test.json"
    path.write_text(json.dumps(load_rule_config_values()), encoding="utf-8")
    return path


@pytest.fixture
def make_prep_settings(rule_config_file: Path) -> Callable[..., PrepSettings]:
    """로컬 시험 설정을 만드는 함수 (칸을 덮어쓸 수 있음)."""

    def factory(**overrides: object) -> PrepSettings:
        values: dict[str, object] = {
            "environment": "local",
            "config_backend": "local-file",
            "rule_config_file": rule_config_file,
            "database_url": UNREACHABLE_DATABASE_URL,
            "cognito_backend": "local",
            "fcm_backend": "log",
            "auth_token_secret": TEST_AUTH_TOKEN_SECRET,
            "auth_cookie_secure": False,
            # 시험은 해시를 가볍게 (운영 값은 설정 시험이 따로 확인)
            "password_hash_time_cost": 1,
            "password_hash_memory_kib": 1024,
        }
        values.update(overrides)
        return PrepSettings(_env_file=None, **values)

    return factory


# API 명세 (설계 문서, 시험은 읽기만 함). 응답 모양이 명세와 어긋나면 시험이 깨짐 (D-41부터)
PREP_API_SPEC = Path(__file__).resolve().parents[2] / "docs" / "design" / "api" / "prep-service-api.yaml"


def _to_json_schema(node: object) -> object:
    """OpenAPI 3.0 스키마 조각을 JSON Schema 2020-12로 바꿈 (`nullable: true` → null 허용)."""
    if isinstance(node, list):
        return [_to_json_schema(item) for item in node]
    if not isinstance(node, dict):
        return node
    converted = {key: _to_json_schema(value) for key, value in node.items() if key not in ("nullable", "example")}
    if node.get("nullable") is not True:
        return converted
    if "type" in converted:
        converted["type"] = [converted["type"], "null"]
        if "enum" in converted:
            converted["enum"] = [*converted["enum"], None]
        return converted
    return {"anyOf": [converted, {"type": "null"}]}


@pytest.fixture(scope="session")
def prep_api_schema() -> Callable[[str, object], list[str]]:
    """명세의 `components/schemas/{이름}`으로 응답 본문을 검사하는 함수 (어긋난 곳 목록, 없으면 빈 목록).

    명세에 없는 칸이 응답에 있어도 어긋남으로 셈 (맨 위 칸만).
    """
    spec = yaml.safe_load(PREP_API_SPEC.read_text(encoding="utf-8"))
    schemas = _to_json_schema(spec["components"]["schemas"])

    def check(schema_name: str, body: object) -> list[str]:
        root = {"$ref": f"#/components/schemas/{schema_name}", "components": {"schemas": schemas}}
        validator = Draft202012Validator(root, format_checker=FormatChecker())
        errors = [
            f"{'/'.join(map(str, error.absolute_path))}: {error.message}" for error in validator.iter_errors(body)
        ]
        if isinstance(body, dict):
            known = set(schemas[schema_name].get("properties", {}))
            errors += [f"{name}: 명세에 없는 칸" for name in sorted(set(body) - known)]
        return errors

    return check
