"""FastAPI 의존 공통 부품 (오류 처리기·사용자 머리글·요청 로그·상태 확인·앱 조립).

controller·main만 import 함. usecase·domain은 이 패키지를 import 하지 않음 (package-structure 3장).
"""

from mealprep.common.web.app_factory import AppFactory
from mealprep.common.web.auth import AuthenticatedUser, CurrentUserDependency
from mealprep.common.web.error_handlers import ErrorPolicy, ExceptionHandlers, FieldErrorMapper
from mealprep.common.web.health import HealthCheck, HealthCheckResult, HealthResponse, HealthRouter
from mealprep.common.web.logging_setup import JsonLogFormatter, logging_setup
from mealprep.common.web.request_logging import RequestLoggingMiddleware, hash_sub

__all__ = [
    "AppFactory",
    "AuthenticatedUser",
    "CurrentUserDependency",
    "ErrorPolicy",
    "ExceptionHandlers",
    "FieldErrorMapper",
    "HealthCheck",
    "HealthCheckResult",
    "HealthResponse",
    "HealthRouter",
    "JsonLogFormatter",
    "RequestLoggingMiddleware",
    "hash_sub",
    "logging_setup",
]
