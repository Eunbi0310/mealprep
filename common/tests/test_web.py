"""웹 공통 부품 시험: 오류 응답 모양, 사용자 머리글, 요청 로그, 상태 확인, 앱 조립."""

import json
import logging
from pathlib import Path
from typing import Annotated

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import Field

from mealprep.common.config import BaseServiceSettings
from mealprep.common.errors import ConflictError, NotFoundError
from mealprep.common.schema import CamelModel
from mealprep.common.web import (
    AppFactory,
    AuthenticatedUser,
    CurrentUserDependency,
    ErrorPolicy,
    FieldErrorMapper,
    HealthCheck,
    JsonLogFormatter,
    hash_sub,
)
from mealprep.common.web.logging_setup import request_id_var

SUB_HEADER = "X-Mealprep-User-Sub"
GROUPS_HEADER = "X-Mealprep-User-Groups"
TEST_SUB = "test-sub-0001"
SECRET_INPUT = "비밀-입력-값-0420"
ERROR_KEYS = {"code", "message", "details", "context"}


class ItemRequest(CamelModel):
    menu_name: str = Field(min_length=1, max_length=20)


class PlanRequest(CamelModel):
    container_count: int = Field(ge=1, le=28)
    items: list[ItemRequest] = Field(default_factory=list)


class StaticCheck(HealthCheck):
    def __init__(self, name: str, up: bool | None) -> None:
        self._name = name
        self._up = up

    @property
    def name(self) -> str:
        return self._name

    def check(self) -> bool:
        if self._up is None:
            raise ConnectionError(SECRET_INPUT)
        return self._up


current_user = CurrentUserDependency(SUB_HEADER, GROUPS_HEADER)
sample_router = APIRouter()


@sample_router.post("/plans")
def create_plan(request: PlanRequest) -> dict[str, int]:
    return {"containerCount": request.container_count}


@sample_router.get("/plans/{plan_id}")
def get_plan(plan_id: int) -> dict[str, int]:
    if plan_id == 404:
        raise NotFoundError("PLAN_NOT_FOUND", "판을 찾을 수 없어요")
    raise ConflictError("PLAN_IN_PROGRESS_EXISTS", "진행 중인 판이 있어요", context={"inProgressPlanId": plan_id})


@sample_router.get("/me")
def get_me(user: Annotated[AuthenticatedUser, Depends(current_user)]) -> dict[str, object]:
    return {"sub": user.sub, "groups": list(user.groups)}


@sample_router.get("/boom")
def boom() -> None:
    raise RuntimeError(SECRET_INPUT)


def make_settings(environment: str = "local") -> BaseServiceSettings:
    if environment == "local":
        return BaseServiceSettings(
            _env_file=None,
            service_name="test-service",
            environment="local",
            config_backend="local-file",
            rule_config_file=Path("rule.json"),
        )
    return BaseServiceSettings(
        _env_file=None,
        service_name="test-service",
        environment=environment,
        config_backend="parameter-store",
        parameter_path="/mealprep/test/",
        aws_region="ap-northeast-2",
    )


def make_app(checks: list[HealthCheck] | None = None, environment: str = "local") -> FastAPI:
    factory = AppFactory(make_settings(environment), ErrorPolicy(), "test", "0.0.0", sub_header=SUB_HEADER)
    return factory.create(routers=[sample_router], health_checks=checks or [])


@pytest.fixture
def client() -> TestClient:
    return TestClient(make_app(), raise_server_exceptions=False)


# --- 상태 확인 ---


def test_health는_확인_없이_늘_UP(client: TestClient):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "UP", "checks": {}}


def test_ready는_확인이_모두_되면_200():
    client = TestClient(make_app([StaticCheck("database", True), StaticCheck("ruleConfig", True)]))

    response = client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "UP", "checks": {"database": "UP", "ruleConfig": "UP"}}


def test_ready는_하나라도_실패하면_503_DOWN이고_health는_그대로_200():
    # Given: 하나는 False, 하나는 예외
    client = TestClient(make_app([StaticCheck("database", None), StaticCheck("ruleConfig", False)]))

    # When
    ready = client.get("/health/ready")
    health = client.get("/health")

    # Then
    assert ready.status_code == 503
    assert ready.json() == {"status": "DOWN", "checks": {"database": "DOWN", "ruleConfig": "DOWN"}}
    assert SECRET_INPUT not in ready.text
    assert health.status_code == 200


def test_상태_확인_경로는_OpenAPI_문서에_넣지_않음(client: TestClient):
    paths = client.get("/openapi.json").json()["paths"]

    assert "/health" not in paths
    assert "/health/ready" not in paths


# --- 오류 응답 모양 ---


def test_ApiError는_상태와_네_칸_본문으로_바뀜(client: TestClient):
    response = client.get("/plans/7")

    assert response.status_code == 409
    assert response.json() == {
        "code": "PLAN_IN_PROGRESS_EXISTS",
        "message": "진행 중인 판이 있어요",
        "details": [],
        "context": {"inProgressPlanId": 7},
    }


def test_없는_판은_404_네_칸(client: TestClient):
    response = client.get("/plans/404")

    assert response.status_code == 404
    assert response.json()["code"] == "PLAN_NOT_FOUND"
    assert set(response.json()) == ERROR_KEYS


def test_요청_검사_실패는_400_VALIDATION_ERROR와_칸별_까닭(client: TestClient):
    # Given: 통 수 0(최소 1), 메뉴 이름 21자(최대 20)
    payload = {"containerCount": 0, "items": [{"menuName": "가" * 21}]}

    # When
    response = client.post("/plans", json=payload)

    # Then
    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert body["context"] is None
    assert body["details"] == [
        {"field": "containerCount", "reason": "1 이상이어야 해요"},
        {"field": "items[0].menuName", "reason": "20자 이하여야 해요"},
    ]


def test_검사_실패_본문에_입력_값을_넣지_않음(client: TestClient):
    response = client.post("/plans", json={"containerCount": SECRET_INPUT})

    assert response.status_code == 400
    assert SECRET_INPUT not in response.text
    assert response.json()["details"] == [{"field": "containerCount", "reason": "정수여야 해요"}]


def test_빠진_칸은_꼭_넣어야_하는_값(client: TestClient):
    response = client.post("/plans", json={})

    assert response.json()["details"] == [{"field": "containerCount", "reason": "꼭 넣어야 하는 값이에요"}]


def test_깨진_JSON은_body_칸(client: TestClient):
    response = client.post("/plans", content=b"{broken", headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    assert response.json()["details"] == [{"field": "body", "reason": "JSON 형식이 맞지 않아요"}]


def test_없는_경로는_404_ROUTE_NOT_FOUND_네_칸(client: TestClient):
    response = client.get("/없는-경로")

    assert response.status_code == 404
    assert response.json() == {
        "code": "ROUTE_NOT_FOUND",
        "message": "찾을 수 없는 주소예요",
        "details": [],
        "context": None,
    }


def test_안_받는_메서드는_405(client: TestClient):
    response = client.delete("/plans")

    assert response.status_code == 405
    assert response.json()["code"] == "METHOD_NOT_ALLOWED"


def test_처리_못한_예외는_500_INTERNAL_ERROR이고_로그에_예외_문구를_남기지_않음(
    client: TestClient, caplog: pytest.LogCaptureFixture
):
    # When
    with caplog.at_level(logging.INFO):
        response = client.get("/boom")

    # Then
    assert response.status_code == 500
    assert response.json() == {
        "code": "INTERNAL_ERROR",
        "message": "잠시 뒤 다시 해 주세요",
        "details": [],
        "context": None,
    }
    assert "RuntimeError" in caplog.text
    assert SECRET_INPUT not in caplog.text


def test_서비스가_정한_이름표를_씀():
    policy = ErrorPolicy(http_error_codes={404: "RECIPE_NOT_FOUND"}, http_error_messages={404: "레시피가 없어요"})

    assert policy.http_error(404) == ("RECIPE_NOT_FOUND", "레시피가 없어요")
    assert policy.http_error(502) == ("INTERNAL_ERROR", "잠시 뒤 다시 해 주세요")
    assert policy.http_error(415)[0] == "VALIDATION_ERROR"


def test_칸_이름_바꾸기():
    mapper = FieldErrorMapper()

    assert mapper.field_name(("body", "containers", 0, "menu", "name")) == "containers[0].menu.name"
    assert mapper.field_name(("query", "date")) == "date"
    assert mapper.field_name(("body",)) == "body"


def test_서비스_검사기_문구는_그대로_까닭이_됨():
    mapper = FieldErrorMapper()
    error = {"type": "value_error", "loc": ("body", "eatDates"), "ctx": {"error": ValueError("먹을 날이 겹쳐요")}}

    assert mapper.map([error])[0].reason == "먹을 날이 겹쳐요"


# --- 사용자 머리글 ---


def test_sub_머리글이_없으면_401_UNAUTHORIZED(client: TestClient):
    response = client.get("/me")

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"
    assert set(response.json()) == ERROR_KEYS


def test_sub_머리글이_비어도_401(client: TestClient):
    response = client.get("/me", headers={SUB_HEADER: "  "})

    assert response.status_code == 401


def _limited_client(max_sub_length: int) -> TestClient:
    limited = CurrentUserDependency(SUB_HEADER, GROUPS_HEADER, max_sub_length=max_sub_length)
    router = APIRouter()

    @router.get("/limited")
    def get_limited(user: Annotated[AuthenticatedUser, Depends(limited)]) -> dict[str, str]:
        return {"sub": user.sub}

    factory = AppFactory(make_settings("local"), ErrorPolicy(), "test", "0.0.0", sub_header=SUB_HEADER)
    return TestClient(factory.create(routers=[router], health_checks=[]), raise_server_exceptions=False)


def test_sub가_저장_칸_길이를_넘으면_401_UNAUTHORIZED():
    client = _limited_client(8)

    over = client.get("/limited", headers={SUB_HEADER: "s" * 9})
    edge = client.get("/limited", headers={SUB_HEADER: "s" * 8})

    assert (over.status_code, over.json()["code"]) == (401, "UNAUTHORIZED")
    assert set(over.json()) == ERROR_KEYS
    assert (edge.status_code, edge.json()) == (200, {"sub": "s" * 8})


def test_sub_길이_상한은_1_이상이어야_함():
    with pytest.raises(ValueError):
        CurrentUserDependency(SUB_HEADER, GROUPS_HEADER, max_sub_length=0)


def test_sub와_그룹을_머리글에서_꺼냄(client: TestClient):
    response = client.get("/me", headers={SUB_HEADER: TEST_SUB, GROUPS_HEADER: "operators, , testers"})

    assert response.json() == {"sub": TEST_SUB, "groups": ["operators", "testers"]}


# --- 요청 로그 ---


def _request_log_fields(caplog: pytest.LogCaptureFixture) -> dict[str, object]:
    records = [record for record in caplog.records if record.name == "mealprep.request"]
    assert len(records) == 1
    return records[0].fields  # type: ignore[attr-defined]


def test_요청_로그는_경로_틀과_sub_해시만_남김(client: TestClient, caplog: pytest.LogCaptureFixture):
    # When
    with caplog.at_level(logging.INFO, logger="mealprep.request"):
        response = client.get(
            "/plans/404", headers={SUB_HEADER: TEST_SUB, "X-Request-Id": "req-1", "X-Client-Version": "0.1.0"}
        )

    # Then
    fields = _request_log_fields(caplog)
    assert response.headers["X-Request-Id"] == "req-1"
    assert fields["path"] == "/plans/{plan_id}"
    assert fields["status"] == 404
    assert fields["subHash"] == hash_sub(TEST_SUB)
    assert len(str(fields["subHash"])) == 12
    assert fields["clientVersion"] == "0.1.0"
    assert TEST_SUB not in caplog.text


def test_요청_번호가_없으면_새로_만들어_응답에_실음(client: TestClient):
    response = client.get("/health")

    assert len(response.headers["X-Request-Id"]) == 32


def test_맞는_경로가_없으면_실제_경로를_로그에_남기지_않음(client: TestClient, caplog: pytest.LogCaptureFixture):
    with caplog.at_level(logging.INFO, logger="mealprep.request"):
        client.get(f"/{SECRET_INPUT}")

    assert _request_log_fields(caplog)["path"] == "(맞는 경로 없음)"
    assert SECRET_INPUT not in caplog.text


def test_JSON_로그_한_줄에_서비스와_요청_번호가_들어감():
    # Given
    formatter = JsonLogFormatter("prep-service")
    record = logging.LogRecord("t", logging.INFO, __file__, 1, "판 시작", None, None)
    record.fields = {"status": 201}
    token = request_id_var.set("req-9")

    # When
    try:
        line = json.loads(formatter.format(record))
    finally:
        request_id_var.reset(token)

    # Then
    assert line["service"] == "prep-service"
    assert line["requestId"] == "req-9"
    assert line["message"] == "판 시작"
    assert line["status"] == 201
    assert line["level"] == "INFO"


# --- 앱 조립 ---


def test_로컬이_아니면_API_문서_경로를_열지_않음():
    client = TestClient(make_app(environment="prod"))

    assert client.get("/openapi.json").status_code == 404
    assert client.get("/docs").status_code == 404
    assert client.get("/health").status_code == 200


def test_앱에_설정을_둠():
    app = make_app()

    assert app.state.settings.service_name == "test-service"
