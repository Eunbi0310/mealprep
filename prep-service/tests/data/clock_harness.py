"""API 시험(Phase 3/Step 3)용 시계 바꿔 끼우기 실행기.

- 서버 코드는 그대로 두고 `create_app(clock=...)`·`build_morning_runner(..., clock)`의 시계 인자만 바꿔 끼움
- 시계는 `QA_CLOCK_FILE` 파일에 적힌 ISO 8601 시각을 매번 읽음. 파일이 없거나 비어 있으면 컴퓨터 시각
- 마지막 날 23:59·확정 마감 08:00 앞뒤처럼 컴퓨터 시계로 만들 수 없는 경계를 진입점(8080)을 거쳐 시험할 때만 씀

사용 (뿌리에서):
    python -m uv run --package mealprep-prep python prep-service/tests/data/clock_harness.py serve 8001
    python -m uv run --package mealprep-prep python prep-service/tests/data/clock_harness.py morning
"""

import os
import sys
from datetime import UTC, datetime
from pathlib import Path

from mealprep.common.time import Clock

CLOCK_FILE_VAR = "QA_CLOCK_FILE"


class FileClock(Clock):
    """파일에 적힌 시각을 돌려주는 시험 시계 (파일이 비면 컴퓨터 시각).

    Args:
        path: 시각을 적어 둔 파일
    """

    def __init__(self, path: Path) -> None:
        self._path = path

    def now(self) -> datetime:
        """지금 시각 (UTC)."""
        try:
            text = self._path.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            text = ""
        if not text:
            return datetime.now(UTC)
        return datetime.fromisoformat(text).astimezone(UTC)


def _clock() -> FileClock:
    return FileClock(Path(os.environ[CLOCK_FILE_VAR]))


def serve(port: int) -> None:
    """prep-service를 시험 시계로 띄움 (127.0.0.1만)."""
    import uvicorn

    from mealprep.prep.main import create_app

    uvicorn.run(create_app(clock=_clock()), host="127.0.0.1", port=port, access_log=False)


def morning() -> int:
    """아침 작업을 시험 시계로 한 번 돌림 (종료 코드는 실제 워커와 같음)."""
    from mealprep.common.web.logging_setup import logging_setup
    from mealprep.prep.settings import PrepSettings
    from mealprep.prep.shared.db import DatabaseSessionFactory, build_engine
    from mealprep.prep.worker.__main__ import build_morning_runner

    settings = PrepSettings()
    logging_setup(settings.service_name, settings.log_level)
    session_factory = DatabaseSessionFactory(build_engine(settings))
    try:
        return build_morning_runner(settings, session_factory, _clock()).run().exit_code
    finally:
        session_factory.dispose()


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "serve":
        serve(int(sys.argv[2]))
    elif len(sys.argv) >= 2 and sys.argv[1] == "morning":
        sys.exit(morning())
    else:
        sys.exit(2)
