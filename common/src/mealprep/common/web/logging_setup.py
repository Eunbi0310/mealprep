"""구조화(JSON 한 줄) 로그 설정.

- 한 줄 = JSON 하나: 시각(UTC)·수준·서비스·요청 번호·문구 + 덧붙임 칸(`extra={"fields": {...}}`)
- 요청 본문·토큰·질의·입력 값은 남기지 않음. sub는 해시 앞 12자만 (HL 6.5 6번, dev-plan 10-3)
"""

import json
import logging
import sys
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)

_HANDLER_MARK = "_mealprep_json_handler"


class JsonLogFormatter(logging.Formatter):
    """로그 한 건을 JSON 한 줄로 바꿈.

    Args:
        service_name: 모든 줄에 붙일 서비스 이름
    """

    def __init__(self, service_name: str) -> None:
        super().__init__()
        self._service_name = service_name

    def format(self, record: logging.LogRecord) -> str:
        """JSON 한 줄을 만듦.

        Args:
            record: 로그 한 건

        Returns:
            JSON 문자열 (한글은 그대로)
        """
        entry: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "service": self._service_name,
            "logger": record.name,
            "message": record.getMessage(),
        }
        request_id = request_id_var.get()
        if request_id:
            entry["requestId"] = request_id
        fields = getattr(record, "fields", None)
        if isinstance(fields, dict):
            entry.update(fields)
        return json.dumps(entry, ensure_ascii=False, default=str)


def logging_setup(service_name: str, level: str) -> None:
    """뿌리 로거에 JSON 처리기 하나를 붙임 (여러 번 불러도 처리기는 하나).

    Args:
        service_name: 서비스 이름 (`SERVICE_NAME`)
        level: 로그 수준 (`LOG_LEVEL`)
    """
    root = logging.getLogger()
    for handler in list(root.handlers):
        if getattr(handler, _HANDLER_MARK, False):
            root.removeHandler(handler)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonLogFormatter(service_name))
    setattr(handler, _HANDLER_MARK, True)
    root.addHandler(handler)
    root.setLevel(level)
    # 접근 로그는 RequestLoggingMiddleware 하나만 씀 (Uvicorn 접근 로그는 --no-access-log로도 끔)
    logging.getLogger("uvicorn.access").disabled = True
