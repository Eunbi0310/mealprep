"""서비스 FastAPI 앱 조립 (두 서비스가 같은 순서로 만듦).

조립 순서: 로그 설정 → 앱(문서 경로는 로컬만) → 요청 로그 미들웨어 → 예외 처리기 → `/health` → 업무 라우터.
"""

from collections.abc import Callable, Sequence
from contextlib import AbstractAsyncContextManager

from fastapi import APIRouter, FastAPI

from mealprep.common.config.settings import BaseServiceSettings
from mealprep.common.web.error_handlers import ErrorPolicy, ExceptionHandlers
from mealprep.common.web.health import HealthCheck, HealthRouter
from mealprep.common.web.logging_setup import logging_setup
from mealprep.common.web.request_logging import RequestLoggingMiddleware


class AppFactory:
    """서비스 설정과 오류 이름표로 FastAPI 앱을 만듦.

    Args:
        settings: 서비스 설정
        policy: 서비스 오류 이름표
        title: OpenAPI 제목
        version: 서비스 버전
        sub_header: 요청 로그에 sub 해시를 남길 머리글 이름 (공개 서비스는 None)
    """

    def __init__(
        self,
        settings: BaseServiceSettings,
        policy: ErrorPolicy,
        title: str,
        version: str,
        sub_header: str | None = None,
    ) -> None:
        self._settings = settings
        self._policy = policy
        self._title = title
        self._version = version
        self._sub_header = sub_header

    def create(
        self,
        routers: Sequence[APIRouter] = (),
        health_checks: Sequence[HealthCheck] = (),
        lifespan: Callable[[FastAPI], AbstractAsyncContextManager[None]] | None = None,
    ) -> FastAPI:
        """앱을 만듦.

        Args:
            routers: 업무 라우터 목록
            health_checks: `/health/ready`가 돌릴 확인 목록
            lifespan: 시작·끝 때 할 일 (예: 연결 풀 닫기)

        Returns:
            조립된 FastAPI 앱 (`app.state.settings`에 설정을 둠)
        """
        logging_setup(self._settings.service_name, self._settings.log_level)
        docs_enabled = self._settings.is_local
        app = FastAPI(
            title=self._title,
            version=self._version,
            docs_url="/docs" if docs_enabled else None,
            redoc_url=None,
            openapi_url="/openapi.json" if docs_enabled else None,
            lifespan=lifespan,
        )
        app.state.settings = self._settings
        app.add_middleware(RequestLoggingMiddleware, sub_header=self._sub_header)
        ExceptionHandlers(self._policy).register(app)
        app.include_router(HealthRouter(health_checks).router)
        for router in routers:
            app.include_router(router)
        return app
