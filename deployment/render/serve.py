"""무료 서버(Render)용: prep-service·recipe-service·auth-verifier를 프로세스 하나에서 돌림.

메모리 512MB·CPU 0.1에 맞춤 (따로 띄우면 같은 라이브러리를 세 번 읽음). 포트와 앱은 compose 배포와 같고,
셋 다 127.0.0.1에서만 받음. 밖에서는 같은 컨테이너의 nginx가 토큰을 확인한 요청만 넘김.
"""

import asyncio
import contextlib
import signal
from collections.abc import Iterator

import uvicorn
from alembic import command
from alembic.config import Config

ALEMBIC_INI = "/app/prep-service/alembic.ini"

APPS = {
    "mealprep.prep.main:app": 8001,
    "mealprep.recipe.main:app": 8000,
    "mealprep.auth_verifier.main:app": 8002,
}


class QuietSignalServer(uvicorn.Server):
    """신호는 main이 한 번에 받음 (서버마다 받으면 마지막 하나만 꺼짐)."""

    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        yield


async def main() -> None:
    servers = [
        QuietSignalServer(uvicorn.Config(app, host="127.0.0.1", port=port, access_log=False))
        for app, port in APPS.items()
    ]

    def stop() -> None:
        for server in servers:
            server.should_exit = True

    loop = asyncio.get_running_loop()
    for number in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(number, stop)
    tasks = [asyncio.create_task(server.serve()) for server in servers]
    # 하나라도 끝나면 모두 끝냄 → 컨테이너가 꺼지고 Render가 다시 켬
    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    stop()
    await asyncio.gather(*tasks)


if __name__ == "__main__":
    # DB 모양 맞추기 (이미 맞으면 바로 끝남). 실패하면 서버를 켜지 않음
    command.upgrade(Config(ALEMBIC_INI), "head")
    asyncio.run(main())
