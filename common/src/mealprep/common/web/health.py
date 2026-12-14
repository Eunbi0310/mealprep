"""상태 확인 경로 두 갈래 (dev-plan D-12, HL 6.5 5번).

- `GET /health`: 프로세스만 봄. 늘 200 `UP` (컨테이너 상태 확인용, 저장소가 잠깐 끊겨도 작업을 다시 띄우지 않음)
- `GET /health/ready`: 저장소·설정 값 등 `HealthCheck`를 모두 봄. 하나라도 실패면 503 `DOWN` (배포 뒤 점검·경보용)
- 토큰 없음, 진입점 경로에 넣지 않음, API 명세 경로 수에 안 셈 (OpenAPI 문서에도 안 넣음)
"""

import logging
from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from mealprep.common.schema import CamelModel

logger = logging.getLogger(__name__)

HealthStatus = Literal["UP", "DOWN"]
HEALTH_PATH = "/health"
READY_PATH = "/health/ready"


@dataclass(frozen=True)
class HealthCheckResult:
    """확인 하나의 결과.

    Attributes:
        name: 확인 이름 (예: `database`)
        up: 닿았는지
    """

    name: str
    up: bool


class HealthCheck(ABC):
    """준비 상태 확인 하나 (저장소 연결·설정 값 읽기 등)."""

    @property
    @abstractmethod
    def name(self) -> str:
        """응답에 보일 확인 이름 (값·주소는 넣지 않음)."""

    @abstractmethod
    def check(self) -> bool:
        """닿는지 확인함 (짧은 시간 안에 끝나야 함).

        Returns:
            닿으면 True. 예외를 던져도 실패로 셈
        """

    def run(self) -> HealthCheckResult:
        """확인을 돌리고 예외는 실패로 바꿈.

        Returns:
            확인 결과
        """
        try:
            up = bool(self.check())
        except Exception as error:  # 어떤 실패든 DOWN으로 보고해야 함
            logger.warning("준비 상태 확인 실패: %s (%s)", self.name, type(error).__name__)
            up = False
        return HealthCheckResult(name=self.name, up=up)


class HealthResponse(CamelModel):
    """상태 확인 응답.

    Attributes:
        status: 전체 상태 `UP`·`DOWN`
        checks: 확인 이름 → 상태 (`/health`는 빈 묶음)
    """

    status: HealthStatus
    checks: dict[str, HealthStatus]


class HealthRouter:
    """`/health`·`/health/ready` 두 경로를 가진 라우터를 만듦.

    Args:
        checks: `/health/ready`가 돌릴 확인 목록
    """

    def __init__(self, checks: Sequence[HealthCheck] = ()) -> None:
        self._checks = tuple(checks)
        self.router = APIRouter(tags=["health"], include_in_schema=False)
        self.router.add_api_route(HEALTH_PATH, self.health, methods=["GET"], response_model=HealthResponse)
        self.router.add_api_route(READY_PATH, self.ready, methods=["GET"], response_model=HealthResponse)

    def health(self) -> HealthResponse:
        """프로세스 상태 (늘 UP)."""
        return HealthResponse(status="UP", checks={})

    def ready(self) -> JSONResponse:
        """준비 상태. 확인이 하나라도 실패하면 503."""
        results = [check.run() for check in self._checks]
        all_up = all(result.up for result in results)
        body = HealthResponse(
            status="UP" if all_up else "DOWN",
            checks={result.name: ("UP" if result.up else "DOWN") for result in results},
        )
        return JSONResponse(status_code=200 if all_up else 503, content=body.model_dump(mode="json"))
