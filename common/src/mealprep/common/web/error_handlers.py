"""예외 → 공통 오류 응답 `{code, message, details, context}` 바꾸기 (FastAPI 예외 처리기).

- `ApiError` 갈래: 예외가 가진 상태·이름·문구 그대로
- 요청 검사 실패(`RequestValidationError`): 400 `VALIDATION_ERROR`, 칸별 까닭은 `FieldErrorMapper`
- 프레임워크 HTTP 오류(없는 경로 404·안 받는 메서드 405 등): `ErrorPolicy`의 이름표
- 그 밖 예외: 500 `INTERNAL_ERROR`. 로그에는 예외 종류와 호출 위치만 남기고 예외 문구·입력 값은 남기지 않음
  (SQL 오류 문구에는 입력 값이 들어갈 수 있음, HL 6.5 6번)
"""

import logging
import traceback
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from mealprep.common.errors import (
    INTERNAL_ERROR,
    UNAUTHORIZED,
    VALIDATION_ERROR,
    ApiError,
    ErrorResponse,
    FieldError,
)

logger = logging.getLogger(__name__)

ROUTE_NOT_FOUND = "ROUTE_NOT_FOUND"
METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"

_DEFAULT_HTTP_ERROR_CODES: Mapping[int, str] = MappingProxyType(
    {
        400: VALIDATION_ERROR,
        401: UNAUTHORIZED,
        404: ROUTE_NOT_FOUND,
        405: METHOD_NOT_ALLOWED,
    }
)
_DEFAULT_HTTP_ERROR_MESSAGES: Mapping[int, str] = MappingProxyType(
    {
        400: "입력한 값을 다시 확인해 주세요",
        401: "다시 로그인해 주세요",
        404: "찾을 수 없는 주소예요",
        405: "이 주소에서 받지 않는 요청이에요",
    }
)


@dataclass(frozen=True)
class ErrorPolicy:
    """서비스마다 다른 오류 이름표·문구 (오류 이름은 서비스 API 명세 enum 기준, dev-plan D-13).

    Attributes:
        validation_code: 요청 검사 실패 이름
        validation_message: 요청 검사 실패 문구
        internal_code: 처리 못한 예외 이름
        internal_message: 처리 못한 예외 문구
        http_error_codes: 프레임워크 HTTP 오류 상태 → 이름
        http_error_messages: 프레임워크 HTTP 오류 상태 → 문구
    """

    validation_code: str = VALIDATION_ERROR
    validation_message: str = "입력한 값을 다시 확인해 주세요"
    internal_code: str = INTERNAL_ERROR
    internal_message: str = "잠시 뒤 다시 해 주세요"
    http_error_codes: Mapping[int, str] = field(default_factory=lambda: _DEFAULT_HTTP_ERROR_CODES)
    http_error_messages: Mapping[int, str] = field(default_factory=lambda: _DEFAULT_HTTP_ERROR_MESSAGES)

    def http_error(self, status_code: int) -> tuple[str, str]:
        """프레임워크 HTTP 오류 상태에 붙일 이름·문구.

        Args:
            status_code: HTTP 상태

        Returns:
            (이름, 문구). 표에 없는 4xx는 검사 실패, 5xx는 처리 못한 예외 이름표
        """
        if status_code >= 500:
            return self.internal_code, self.internal_message
        code = self.http_error_codes.get(status_code, self.validation_code)
        message = self.http_error_messages.get(status_code, self.validation_message)
        return code, message


class FieldErrorMapper:
    """pydantic 검사 오류 목록을 칸별 까닭(`FieldError`) 목록으로 바꿈.

    - 칸 이름: 받은 이름 그대로(camelCase), 목록은 `name[0].child` 모양
    - 까닭: 오류 종류별 한국어 문구. 입력 값은 넣지 않음 (HL 6.5 6번)
    """

    _LOCATION_ROOTS = frozenset({"body", "query", "path", "header", "cookie"})
    _STATIC_REASONS: Mapping[str, str] = MappingProxyType(
        {
            "missing": "꼭 넣어야 하는 값이에요",
            "int_type": "정수여야 해요",
            "int_parsing": "정수여야 해요",
            "int_from_float": "정수여야 해요",
            "float_type": "숫자여야 해요",
            "float_parsing": "숫자여야 해요",
            "bool_type": "참·거짓 값이어야 해요",
            "bool_parsing": "참·거짓 값이어야 해요",
            "string_type": "글자여야 해요",
            "date_type": "날짜(YYYY-MM-DD) 형식이어야 해요",
            "date_parsing": "날짜(YYYY-MM-DD) 형식이어야 해요",
            "date_from_datetime_parsing": "날짜(YYYY-MM-DD) 형식이어야 해요",
            "date_from_datetime_inexact": "날짜(YYYY-MM-DD) 형식이어야 해요",
            "datetime_type": "시각 형식이어야 해요",
            "datetime_parsing": "시각 형식이어야 해요",
            "datetime_from_date_parsing": "시각 형식이어야 해요",
            "timezone_aware": "시간대가 붙은 시각이어야 해요",
            "literal_error": "정해진 값 중 하나여야 해요",
            "enum": "정해진 값 중 하나여야 해요",
            "extra_forbidden": "받지 않는 칸이에요",
            "json_invalid": "JSON 형식이 맞지 않아요",
            "model_type": "객체 형식이어야 해요",
            "model_attributes_type": "객체 형식이어야 해요",
            "dict_type": "객체 형식이어야 해요",
            "list_type": "목록이어야 해요",
            "uuid_type": "UUID 형식이어야 해요",
            "uuid_parsing": "UUID 형식이어야 해요",
        }
    )
    _DEFAULT_REASON = "형식이 맞지 않아요"

    def map(self, errors: Sequence[Mapping[str, Any]]) -> list[FieldError]:
        """검사 오류 목록을 바꿈.

        Args:
            errors: `RequestValidationError.errors()` 또는 pydantic `ValidationError.errors()`

        Returns:
            칸별 까닭 목록 (같은 칸·같은 까닭은 한 번만)
        """
        mapped: list[FieldError] = []
        seen: set[tuple[str, str]] = set()
        for error in errors:
            item = FieldError(field=self._field_of(error), reason=self.reason(error))
            key = (item.field, item.reason)
            if key not in seen:
                seen.add(key)
                mapped.append(item)
        return mapped

    def _field_of(self, error: Mapping[str, Any]) -> str:
        # JSON 자체가 깨지면 위치가 글자 자리(숫자)라 칸 이름 대신 본문 전체로 봄
        if error.get("type") == "json_invalid":
            return "body"
        return self.field_name(error.get("loc", ()))

    def field_name(self, loc: Sequence[str | int]) -> str:
        """오류 위치를 칸 이름으로 바꿈 (예: `("body", "containers", 0, "menuName")` → `containers[0].menuName`).

        Args:
            loc: pydantic 오류 위치

        Returns:
            칸 이름. 위치가 요청 본문 전체면 `body`
        """
        parts = list(loc)
        root = parts[0] if parts else "body"
        if parts and parts[0] in self._LOCATION_ROOTS:
            parts = parts[1:]
        if not parts:
            return str(root)
        name = ""
        for part in parts:
            if isinstance(part, int):
                name += f"[{part}]"
            else:
                name += f".{part}" if name else str(part)
        return name

    def reason(self, error: Mapping[str, Any]) -> str:
        """오류 종류에 맞는 한국어 까닭 (입력 값 없이 기준 값만).

        Args:
            error: pydantic 오류 하나

        Returns:
            한국어 까닭
        """
        error_type = str(error.get("type", ""))
        ctx: Mapping[str, Any] = error.get("ctx") or {}
        bounded = self._bounded_reason(error_type, ctx)
        if bounded is not None:
            return bounded
        if error_type == "value_error":
            return self._value_error_reason(ctx)
        return self._STATIC_REASONS.get(error_type, self._DEFAULT_REASON)

    @staticmethod
    def _bounded_reason(error_type: str, ctx: Mapping[str, Any]) -> str | None:
        templates = {
            "greater_than_equal": ("ge", "{} 이상이어야 해요"),
            "greater_than": ("gt", "{}보다 커야 해요"),
            "less_than_equal": ("le", "{} 이하여야 해요"),
            "less_than": ("lt", "{}보다 작아야 해요"),
            "string_too_short": ("min_length", "{}자 이상이어야 해요"),
            "string_too_long": ("max_length", "{}자 이하여야 해요"),
            "too_short": ("min_length", "{}개 이상이어야 해요"),
            "too_long": ("max_length", "{}개 이하여야 해요"),
        }
        if error_type not in templates:
            return None
        key, template = templates[error_type]
        if key not in ctx:
            return None
        return template.format(ctx[key])

    def _value_error_reason(self, ctx: Mapping[str, Any]) -> str:
        # 서비스 검사기가 직접 쓴 까닭 문구(입력 값 없이 쓰는 것이 규칙)를 그대로 씀
        cause = ctx.get("error")
        text = str(cause).strip() if cause is not None else ""
        return text or self._DEFAULT_REASON


class ExceptionHandlers:
    """FastAPI 앱에 공통 예외 처리기를 붙임.

    Args:
        policy: 서비스 오류 이름표
        mapper: 칸별 까닭 바꾸기
    """

    def __init__(self, policy: ErrorPolicy, mapper: FieldErrorMapper | None = None) -> None:
        self._policy = policy
        self._mapper = mapper or FieldErrorMapper()

    def register(self, app: FastAPI) -> None:
        """처리기 4개(ApiError·요청 검사·HTTP 오류·그 밖 예외)를 붙임.

        Args:
            app: 붙일 앱
        """
        app.add_exception_handler(ApiError, self.handle_api_error)
        app.add_exception_handler(RequestValidationError, self.handle_validation_error)
        app.add_exception_handler(StarletteHTTPException, self.handle_http_error)
        app.add_exception_handler(Exception, self.handle_unexpected_error)

    @staticmethod
    def _respond(status_code: int, body: ErrorResponse, headers: Mapping[str, str] | None = None) -> JSONResponse:
        return JSONResponse(status_code=status_code, content=body.model_dump(mode="json"), headers=headers)

    async def handle_api_error(self, request: Request, exc: Exception) -> JSONResponse:
        """`ApiError` 갈래 → 예외가 가진 상태·본문."""
        if not isinstance(exc, ApiError):
            return await self.handle_unexpected_error(request, exc)
        if exc.status_code >= 500:
            self._log_unexpected(exc, exc.code)
        else:
            logger.info("요청 거절: %s %s", exc.status_code, exc.code)
        return self._respond(exc.status_code, exc.to_response())

    async def handle_validation_error(self, request: Request, exc: Exception) -> JSONResponse:
        """요청 검사 실패 → 400 검사 실패 이름표 + 칸별 까닭."""
        errors = exc.errors() if isinstance(exc, RequestValidationError) else []
        body = ErrorResponse(
            code=self._policy.validation_code,
            message=self._policy.validation_message,
            details=self._mapper.map(errors),
            context=None,
        )
        logger.info("요청 검사 실패: 칸 %d개", len(body.details))
        return self._respond(400, body)

    async def handle_http_error(self, request: Request, exc: Exception) -> JSONResponse:
        """프레임워크 HTTP 오류(없는 경로·안 받는 메서드 등) → 정책 이름표."""
        status_code = exc.status_code if isinstance(exc, StarletteHTTPException) else 500
        headers = exc.headers if isinstance(exc, StarletteHTTPException) else None
        code, message = self._policy.http_error(status_code)
        body = ErrorResponse(code=code, message=message, details=[], context=None)
        return self._respond(status_code, body, headers)

    async def handle_unexpected_error(self, request: Request, exc: Exception) -> JSONResponse:
        """그 밖 예외 → 500 처리 못한 예외 이름표."""
        self._log_unexpected(exc, self._policy.internal_code)
        body = ErrorResponse(
            code=self._policy.internal_code, message=self._policy.internal_message, details=[], context=None
        )
        return self._respond(500, body)

    @staticmethod
    def _log_unexpected(exc: BaseException, code: str) -> None:
        # 예외 문구에는 SQL 값 등 입력 값이 섞일 수 있어 종류와 호출 위치만 남김
        frames = "".join(traceback.format_tb(exc.__traceback__)) if exc.__traceback__ else ""
        logger.error("처리 못한 예외: %s (%s)\n%s", type(exc).__name__, code, frames)
