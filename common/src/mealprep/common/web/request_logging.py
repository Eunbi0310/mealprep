"""요청 로그 미들웨어 (요청 하나에 로그 한 줄).

남기는 것: 메서드·경로 틀(`/api/prep/plans/{planId}`)·상태·지연(ms)·요청 번호·화면 앱 버전·sub 해시 앞 12자.
남기지 않는 것: 실제 경로 값·질의·본문·토큰 (HL 6.5 6·7번).
"""

import hashlib
import logging
import time
import uuid
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from mealprep.common.web.logging_setup import request_id_var

logger = logging.getLogger("mealprep.request")

REQUEST_ID_HEADER = "x-request-id"
CLIENT_VERSION_HEADER = "x-client-version"
SUB_HASH_LENGTH = 12
_MAX_HEADER_VALUE_LENGTH = 64

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]


def hash_sub(sub: str) -> str:
    """sub를 로그용으로 줄임 (SHA-256 앞 12자, 되돌릴 수 없음).

    Args:
        sub: 사용자 번호

    Returns:
        16진수 12자
    """
    return hashlib.sha256(sub.encode("utf-8")).hexdigest()[:SUB_HASH_LENGTH]


class RequestLoggingMiddleware:
    """ASGI 미들웨어: 요청 번호를 정하고 요청이 끝나면 로그 한 줄을 남김.

    - 요청 번호: `X-Request-Id` 머리글(진입점이 넣음)을 쓰고, 없으면 새로 만듦. 응답 머리글에도 실음

    Args:
        app: 감쌀 ASGI 앱
        sub_header: sub 머리글 이름. None이면 sub 해시를 남기지 않음
    """

    def __init__(self, app: ASGIApp, sub_header: str | None = None) -> None:
        self._app = app
        self._sub_header = sub_header.lower().encode("latin-1") if sub_header else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """요청 하나를 감싸 처리함."""
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        headers = {name.lower(): value for name, value in scope.get("headers", [])}
        request_id = self._header_text(headers.get(REQUEST_ID_HEADER.encode())) or uuid.uuid4().hex
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        status_holder: dict[str, int] = {"status": 500}

        async def send_with_request_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                status_holder["status"] = message["status"]
                message.setdefault("headers", [])
                message["headers"] = [*message["headers"], (REQUEST_ID_HEADER.encode(), request_id.encode("latin-1"))]
            await send(message)

        try:
            await self._app(scope, receive, send_with_request_id)
        finally:
            self._log(scope, headers, status_holder["status"], started)
            request_id_var.reset(token)

    def _log(self, scope: Scope, headers: dict[bytes, bytes], status: int, started: float) -> None:
        fields: dict[str, Any] = {
            "method": scope.get("method"),
            "path": self._route_template(scope),
            "status": status,
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
        client_version = self._header_text(headers.get(CLIENT_VERSION_HEADER.encode()))
        if client_version:
            fields["clientVersion"] = client_version
        if self._sub_header is not None:
            sub = self._header_text(headers.get(self._sub_header))
            if sub:
                fields["subHash"] = hash_sub(sub)
        logger.info("요청 처리", extra={"fields": fields})

    @staticmethod
    def _route_template(scope: Scope) -> str:
        # 경로 틀만 남김. 맞는 경로가 없으면 실제 경로 대신 고정 표시 (경로 안 값이 로그에 남지 않게)
        route = scope.get("route")
        template = getattr(route, "path", None)
        return template if isinstance(template, str) else "(맞는 경로 없음)"

    @staticmethod
    def _header_text(value: bytes | None) -> str | None:
        if not value:
            return None
        text = value.decode("latin-1").strip()
        return text[:_MAX_HEADER_VALUE_LENGTH] or None
