"""로컬 백엔드 실행 도구 (dev-plan D-33: IntelliJ `.run.xml` 대신 `uv` 명령 감싸기).

- 하위 명령: `start [서비스...]`·`stop [서비스...]`·`status`·`list`·`migrate`·`worker morning`
- 서비스 목록·패키지·모듈·포트 변수 이름은 아래 `SERVICES`·`WORKER` 표 한 곳에만 둠. 포트 값은 `.env`에서 읽음 (D-06)
- 실행 단위마다 `SERVICE_NAME`을 프로세스 환경으로 덮어씀 → 로그의 서비스 이름이 실행 단위와 같음
  (뿌리 `.env`의 `SERVICE_NAME`은 하나뿐, docs/develop/환경구성기록.md 1-7 2번)
- 백그라운드 서비스의 PID·로그는 `.temp/run/{서비스}.pid`·`.log` (`.temp/`는 git에 안 올림)
- `.env` 값은 화면에 찍지 않음. 화면에 나오는 값은 포트 번호(비밀 아님, D-06)뿐
- 표준 라이브러리만 씀 → 작업공간 가상 환경 없이 `python tools/run-local.py ...`로 돎
  (Windows PowerShell·Git Bash, macOS·Linux 셸)
- 시스템 Python(3.11 이상)에서도 돌아야 하므로 3.14 전용 문법(괄호 없는 except 등)은 쓰지 않음
  (`ruff format` 대상 아님, 뿌리 pyproject `extend-exclude`)
"""

from __future__ import annotations

import argparse
import ctypes
import importlib.util
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT_DIR / ".env"
RUN_DIR = ROOT_DIR / ".temp" / "run"

LOCAL_HOST = "127.0.0.1"
HEALTH_PATH = "/health"
DEFAULT_HEALTH_TIMEOUT_SECONDS = 60.0
HEALTH_POLL_SECONDS = 0.5
STOP_WAIT_SECONDS = 10.0
SERVICE_NAME_VAR = "SERVICE_NAME"
IS_WINDOWS = os.name == "nt"


@dataclass(frozen=True)
class ServiceSpec:
    """백그라운드로 띄우는 웹 서비스 하나.

    Attributes:
        name: 서비스 이름 (`SERVICE_NAME` 값, PID·로그 파일 이름)
        package: uv 작업공간 묶음 이름 (`uv run --package`)
        app: uvicorn 앱 경로 (`모듈:이름`)
        port_var: 포트 값을 읽을 환경 변수 이름
        workdir: 실행 폴더 (뿌리 기준 상대 경로)
    """

    name: str
    package: str
    app: str
    port_var: str
    workdir: str = "."


@dataclass(frozen=True)
class WorkerSpec:
    """앞에서 한 번 돌고 끝나는 작업 실행 단위 (prep-worker).

    Attributes:
        name: 실행 단위 이름 (`SERVICE_NAME` 값)
        package: uv 작업공간 묶음 이름
        module: `python -m`으로 부를 모듈
        source_dir: 모듈 소스 뿌리 (뿌리 기준 상대 경로, 모듈이 있는지 미리 확인할 때 씀)
        jobs: 받는 작업 이름 (v1.0은 `morning`만, D-34)
    """

    name: str
    package: str
    module: str
    source_dir: str
    jobs: tuple[str, ...]


@dataclass(frozen=True)
class MigrationSpec:
    """DB 바꾸기 (Alembic, 배포 앞 일회 작업과 같은 명령).

    Attributes:
        package: uv 작업공간 묶음 이름
        workdir: `alembic.ini`가 있는 폴더 (뿌리 기준 상대 경로)
        args: alembic 인자
    """

    package: str
    workdir: str
    args: tuple[str, ...]


# 실행 단위 표 (dev-plan 10-5 기동 명령, D-06 포트 변수, D-34 작업 이름)
SERVICES: tuple[ServiceSpec, ...] = (
    ServiceSpec("prep-service", "mealprep-prep", "mealprep.prep.main:app", "PREP_SERVICE_PORT"),
    ServiceSpec("recipe-service", "mealprep-recipe", "mealprep.recipe.main:app", "RECIPE_SERVICE_PORT"),
    # v1.1: 진입점(nginx auth_request)이 부르는 토큰 확인. AUTH_VERIFIER_MODE=local-token이면 DB·Cognito 없이 서명 키만 봄
    ServiceSpec("auth-verifier", "mealprep-auth-verifier", "mealprep.auth_verifier.main:app", "AUTH_VERIFIER_PORT"),
)
WORKER = WorkerSpec("prep-worker", "mealprep-prep", "mealprep.prep.worker", "prep-service/src", ("morning",))
MIGRATION = MigrationSpec("mealprep-prep", "prep-service", ("upgrade", "head"))


class RunLocalError(RuntimeError):
    """실행 도구가 사용자에게 알려야 하는 실패 (잘못된 이름, 빈 포트 값, 포트 점유 등)."""


# ---------------------------------------------------------------------------
# 순수 함수 (pytest 대상)
# ---------------------------------------------------------------------------


def parse_env_text(text: str) -> dict[str, str]:
    """`.env` 글을 이름·값 사전으로 바꿈.

    - `#`로 시작하는 줄·빈 줄·`=` 없는 줄은 건너뜀, 앞의 `export `는 뗌
    - 값 앞뒤의 같은 따옴표 한 쌍은 뗌. 같은 이름이 여러 번 나오면 뒤의 값
    - 따옴표 없는 값의 ` #` 뒤 글은 줄 끝 주석으로 보고 뗌

    Args:
        text: `.env` 파일 글

    Returns:
        이름 → 값
    """
    values: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip()
        if not key:
            continue
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        values[key] = value
    return values


def load_env_file(path: Path) -> dict[str, str]:
    """`.env` 파일을 읽음 (없으면 빈 사전).

    Args:
        path: `.env` 경로

    Returns:
        이름 → 값
    """
    if not path.is_file():
        return {}
    return parse_env_text(path.read_text(encoding="utf-8-sig"))


def resolve_setting(name: str, dotenv: Mapping[str, str], environ: Mapping[str, str]) -> str | None:
    """설정 값 하나를 고름. 프로세스 환경이 `.env`보다 앞섬 (pydantic-settings와 같은 차례).

    Args:
        name: 환경 변수 이름
        dotenv: `.env` 값
        environ: 프로세스 환경

    Returns:
        값. 둘 다 없거나 빈 값이면 None
    """
    value = environ.get(name)
    if value:
        return value
    value = dotenv.get(name)
    return value or None


def resolve_port(spec: ServiceSpec, dotenv: Mapping[str, str], environ: Mapping[str, str]) -> int:
    """서비스 포트를 읽음.

    Args:
        spec: 서비스
        dotenv: `.env` 값
        environ: 프로세스 환경

    Returns:
        포트 번호

    Raises:
        RunLocalError: 값이 없거나 1 ~ 65535 정수가 아닐 때 (값 자체는 알림에 넣지 않음)
    """
    raw = resolve_setting(spec.port_var, dotenv, environ)
    if raw is None:
        raise RunLocalError(f"{spec.port_var}가 .env·환경 변수에 없음 (.env.example 참고)")
    try:
        port = int(raw)
    except ValueError as error:
        raise RunLocalError(f"{spec.port_var}는 정수여야 함") from error
    if not 1 <= port <= 65535:
        raise RunLocalError(f"{spec.port_var}는 1 ~ 65535 사이여야 함")
    return port


def build_process_env(environ: Mapping[str, str], unit_name: str) -> dict[str, str]:
    """실행 단위에 넘길 프로세스 환경을 만듦.

    - 지금 프로세스 환경을 그대로 물려받고 `SERVICE_NAME`만 실행 단위 이름으로 덮어씀
    - 나머지 값은 서비스가 뿌리 `.env`에서 직접 읽음 (`find_workspace_env_file`)
    - Windows 한국어 환경에서 로그가 깨지지 않게 UTF-8 입출력을 켬

    Args:
        environ: 지금 프로세스 환경
        unit_name: 실행 단위 이름 (`prep-service`·`recipe-service`·`prep-worker`)

    Returns:
        새 환경 사전 (입력은 바꾸지 않음)
    """
    env = dict(environ)
    env[SERVICE_NAME_VAR] = unit_name
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def select_services(names: Sequence[str], services: Sequence[ServiceSpec] = SERVICES) -> list[ServiceSpec]:
    """이름으로 서비스를 고름. 빈 목록이면 전부 (표 차례 그대로, 겹친 이름은 한 번).

    Args:
        names: 서비스 이름 목록
        services: 서비스 표

    Returns:
        고른 서비스

    Raises:
        RunLocalError: 표에 없는 이름이 있을 때
    """
    if not names:
        return list(services)
    by_name = {spec.name: spec for spec in services}
    unknown = [name for name in names if name not in by_name]
    if unknown:
        known = ", ".join(by_name)
        raise RunLocalError(f"모르는 서비스: {', '.join(unknown)} (가능: {known})")
    wanted = set(names)
    return [spec for spec in services if spec.name in wanted]


def uv_command() -> list[str]:
    """uv 실행 명령 앞부분. PATH에 `uv`가 있으면 그것, 없으면 `python -m uv`.

    Returns:
        명령 목록

    Raises:
        RunLocalError: 둘 다 없을 때
    """
    found = shutil.which("uv")
    if found:
        return [found]
    if importlib.util.find_spec("uv") is not None:
        return [sys.executable, "-m", "uv"]
    raise RunLocalError("uv를 찾지 못함 (PATH의 uv 또는 `python -m pip install uv`)")


def service_command(uv: Sequence[str], spec: ServiceSpec, port: int) -> list[str]:
    """웹 서비스 기동 명령 (dev-plan 10-5).

    Args:
        uv: uv 명령 앞부분
        spec: 서비스
        port: 포트

    Returns:
        명령 목록
    """
    return [
        *uv,
        "run",
        "--package",
        spec.package,
        "uvicorn",
        spec.app,
        "--host",
        LOCAL_HOST,
        "--port",
        str(port),
        "--no-access-log",
    ]


def worker_command(uv: Sequence[str], worker: WorkerSpec, job: str) -> list[str]:
    """작업 실행 명령 (dev-plan 10-5).

    Args:
        uv: uv 명령 앞부분
        worker: 작업 실행 단위
        job: 작업 이름

    Returns:
        명령 목록

    Raises:
        RunLocalError: 받지 않는 작업 이름일 때
    """
    if job not in worker.jobs:
        raise RunLocalError(f"모르는 작업: {job} (가능: {', '.join(worker.jobs)})")
    return [*uv, "run", "--package", worker.package, "python", "-m", worker.module, job]


def migration_command(uv: Sequence[str], migration: MigrationSpec) -> list[str]:
    """DB 바꾸기 명령 (dev-plan 10-5).

    Args:
        uv: uv 명령 앞부분
        migration: DB 바꾸기 설정

    Returns:
        명령 목록
    """
    return [*uv, "run", "--package", migration.package, "alembic", *migration.args]


def module_exists(source_root: Path, module: str) -> bool:
    """`python -m`으로 부를 모듈이 소스에 있는지 확인함 (패키지면 `__main__.py`까지).

    Args:
        source_root: 소스 뿌리 폴더
        module: 점으로 이은 모듈 이름

    Returns:
        있으면 True
    """
    relative = Path(*module.split("."))
    return (source_root / relative / "__main__.py").is_file() or (source_root / f"{relative}.py").is_file()


def pid_file(name: str, run_dir: Path = RUN_DIR) -> Path:
    """서비스 PID 파일 경로."""
    return run_dir / f"{name}.pid"


def log_file(name: str, run_dir: Path = RUN_DIR) -> Path:
    """서비스 로그 파일 경로."""
    return run_dir / f"{name}.log"


def build_parser() -> argparse.ArgumentParser:
    """명령줄 해석기를 만듦.

    Returns:
        해석기 (하위 명령 `command`는 필수)
    """
    names = [spec.name for spec in SERVICES]
    parser = argparse.ArgumentParser(
        prog="run-local.py",
        description="mealprep 로컬 백엔드 실행 도구 (uv 명령 감싸기, dev-plan D-33)",
    )
    commands = parser.add_subparsers(dest="command", required=True, metavar="command")

    start = commands.add_parser("start", help="서비스를 백그라운드로 띄우고 /health 200까지 기다림")
    start.add_argument("services", nargs="*", metavar="service", help=f"{names} (생략=전부)")
    start.add_argument(
        "--timeout",
        type=float,
        default=DEFAULT_HEALTH_TIMEOUT_SECONDS,
        help=f"/health 기다리는 초 (기본 {DEFAULT_HEALTH_TIMEOUT_SECONDS:g})",
    )

    stop = commands.add_parser("stop", help="start로 띄운 서비스를 끔")
    stop.add_argument("services", nargs="*", metavar="service", help=f"{names} (생략=전부)")

    commands.add_parser("status", help="PID·포트·/health 상태")
    commands.add_parser("list", help="실행 단위 표")
    commands.add_parser("migrate", help="alembic upgrade head (prep-service)")

    worker = commands.add_parser("worker", help="prep-worker 작업을 앞에서 한 번 돌림")
    worker.add_argument("job", choices=WORKER.jobs, help="작업 이름")
    return parser


# ---------------------------------------------------------------------------
# 프로세스·포트 다루기
# ---------------------------------------------------------------------------


def is_process_alive(pid: int) -> bool:
    """PID가 살아 있는지 확인함 (Windows는 `os.kill(pid, 0)`이 프로세스를 끄므로 쓰지 않음).

    Args:
        pid: 프로세스 번호

    Returns:
        살아 있으면 True
    """
    if pid <= 0:
        return False
    if IS_WINDOWS:
        process_query_limited_information = 0x1000
        still_active = 259
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.OpenProcess(process_query_limited_information, False, pid)
        if not handle:
            return False
        try:
            exit_code = ctypes.c_ulong()
            if not kernel32.GetExitCodeProcess(handle, ctypes.byref(exit_code)):
                return False
            return exit_code.value == still_active
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def is_port_open(port: int, host: str = LOCAL_HOST) -> bool:
    """포트에 누가 듣고 있는지 확인함.

    Args:
        port: 포트
        host: 주소

    Returns:
        연결되면 True
    """
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex((host, port)) == 0


def health_status(port: int, host: str = LOCAL_HOST) -> int | None:
    """`/health` 상태 코드를 읽음.

    Args:
        port: 포트
        host: 주소

    Returns:
        HTTP 상태 코드. 연결이 안 되면 None
    """
    url = f"http://{host}:{port}{HEALTH_PATH}"
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except (urllib.error.URLError, OSError):
        return None


def read_pid(name: str, run_dir: Path = RUN_DIR) -> int | None:
    """PID 파일에서 PID를 읽음 (없거나 깨졌으면 None)."""
    path = pid_file(name, run_dir)
    if not path.is_file():
        return None
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
        return int(record["pid"])
    except (ValueError, KeyError, TypeError):
        return None


def kill_process_tree(pid: int) -> None:
    """프로세스와 그 자식(uv → uvicorn)을 끔.

    Args:
        pid: 맨 위 프로세스 번호 (`uv run`)
    """
    if IS_WINDOWS:
        subprocess.run(  # noqa: S603 - 고정 명령과 정수 PID만 넘김
            ["taskkill", "/PID", str(pid), "/T", "/F"],  # noqa: S607 - Windows 기본 명령
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        return
    try:
        os.killpg(pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    deadline = time.monotonic() + STOP_WAIT_SECONDS
    while time.monotonic() < deadline and is_process_alive(pid):
        time.sleep(0.2)
    if is_process_alive(pid):
        try:
            os.killpg(pid, signal.SIGKILL)
        except ProcessLookupError:
            return


def spawn_background(command: Sequence[str], env: Mapping[str, str], cwd: Path, log_path: Path) -> int:
    """명령을 터미널과 떨어진 백그라운드로 띄움 (출력은 로그 파일).

    Args:
        command: 명령 목록
        env: 프로세스 환경
        cwd: 실행 폴더
        log_path: 표준 출력·오류를 받을 파일 (덮어씀)

    Returns:
        띄운 프로세스 PID
    """
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("wb") as log:
        options: dict[str, object] = {
            "cwd": str(cwd),
            "env": dict(env),
            "stdin": subprocess.DEVNULL,
            "stdout": log,
            "stderr": subprocess.STDOUT,
            "close_fds": True,
        }
        if not IS_WINDOWS:
            process = subprocess.Popen(list(command), start_new_session=True, **options)  # noqa: S603
            return process.pid
        base_flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        try:
            # 부른 셸이 끝날 때 함께 꺼지지 않게 작업 묶음(job)에서 빠져나감. 허용 안 되면 그냥 띄움
            process = subprocess.Popen(  # noqa: S603
                list(command), creationflags=base_flags | subprocess.CREATE_BREAKAWAY_FROM_JOB, **options
            )
        except OSError:
            process = subprocess.Popen(list(command), creationflags=base_flags, **options)  # noqa: S603
        return process.pid


# ---------------------------------------------------------------------------
# 하위 명령
# ---------------------------------------------------------------------------


def stop_service(spec: ServiceSpec, run_dir: Path = RUN_DIR) -> str:
    """서비스 하나를 PID로 끔.

    Args:
        spec: 서비스
        run_dir: PID 폴더

    Returns:
        결과 한 줄
    """
    pid = read_pid(spec.name, run_dir)
    path = pid_file(spec.name, run_dir)
    if pid is None:
        path.unlink(missing_ok=True)
        return f"{spec.name}: 띄운 기록 없음"
    if not is_process_alive(pid):
        path.unlink(missing_ok=True)
        return f"{spec.name}: 이미 꺼짐 (PID {pid} 기록 지움)"
    kill_process_tree(pid)
    deadline = time.monotonic() + STOP_WAIT_SECONDS
    while time.monotonic() < deadline and is_process_alive(pid):
        time.sleep(0.2)
    if is_process_alive(pid):
        return f"{spec.name}: PID {pid} 끄기 실패"
    path.unlink(missing_ok=True)
    return f"{spec.name}: 끔 (PID {pid})"


def wait_for_port_free(port: int, timeout: float) -> bool:
    """포트가 빌 때까지 기다림.

    Args:
        port: 포트
        timeout: 기다릴 초

    Returns:
        비면 True
    """
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not is_port_open(port):
            return True
        time.sleep(0.2)
    return not is_port_open(port)


def wait_for_health(pid: int, port: int, timeout: float) -> int | None:
    """`/health` 200이나 프로세스 종료·시간 초과까지 기다림.

    Args:
        pid: 띄운 프로세스
        port: 포트
        timeout: 기다릴 초

    Returns:
        마지막 상태 코드 (200이면 성공). 응답이 한 번도 없으면 None
    """
    deadline = time.monotonic() + timeout
    status: int | None = None
    while time.monotonic() < deadline:
        status = health_status(port)
        if status == 200:
            return status
        if not is_process_alive(pid):
            return status
        time.sleep(HEALTH_POLL_SECONDS)
    return status


def start_service(
    spec: ServiceSpec,
    dotenv: Mapping[str, str],
    environ: Mapping[str, str],
    timeout: float,
    run_dir: Path = RUN_DIR,
) -> str:
    """서비스 하나를 (이미 떠 있으면 끄고) 띄운 뒤 `/health` 200까지 기다림.

    Args:
        spec: 서비스
        dotenv: `.env` 값
        environ: 프로세스 환경
        timeout: `/health` 기다리는 초
        run_dir: PID·로그 폴더

    Returns:
        결과 한 줄

    Raises:
        RunLocalError: 포트를 다른 프로세스가 쓰거나, 프로세스가 죽거나, 시간 안에 200이 아닐 때
    """
    port = resolve_port(spec, dotenv, environ)
    previous = read_pid(spec.name, run_dir)
    if previous is not None:
        print(stop_service(spec, run_dir))
    if not wait_for_port_free(port, STOP_WAIT_SECONDS):
        raise RunLocalError(f"{spec.name}: 포트 {port}를 다른 프로세스가 씀 (이 도구가 띄운 것 아님, 직접 확인)")

    command = service_command(uv_command(), spec, port)
    log_path = log_file(spec.name, run_dir)
    pid = spawn_background(command, build_process_env(environ, spec.name), ROOT_DIR / spec.workdir, log_path)
    record = {
        "pid": pid,
        "service": spec.name,
        "port": port,
        "startedAt": datetime.now(UTC).isoformat(timespec="seconds"),
        "log": str(log_path),
    }
    pid_file(spec.name, run_dir).write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")

    status = wait_for_health(pid, port, timeout)
    if status == 200:
        return f"{spec.name}: UP http://{LOCAL_HOST}:{port}{HEALTH_PATH} 200 (PID {pid}, 로그 {log_path})"
    alive = is_process_alive(pid)
    if alive:
        stop_service(spec, run_dir)
    reason = "시간 초과" if alive else "프로세스 끝남"
    raise RunLocalError(f"{spec.name}: {HEALTH_PATH} 200 아님 ({reason}, 마지막 상태 {status}). 로그 {log_path} 확인")


def command_start(names: Sequence[str], timeout: float) -> int:
    """`start` 하위 명령."""
    dotenv = load_env_file(ENV_FILE)
    failures = 0
    for spec in select_services(names):
        try:
            print(start_service(spec, dotenv, os.environ, timeout))
        except RunLocalError as error:
            failures += 1
            print(f"실패 - {error}", file=sys.stderr)
    return 1 if failures else 0


def command_stop(names: Sequence[str]) -> int:
    """`stop` 하위 명령."""
    dotenv = load_env_file(ENV_FILE)
    failures = 0
    for spec in select_services(names):
        message = stop_service(spec)
        print(message)
        if "실패" in message:
            failures += 1
            continue
        port = resolve_port(spec, dotenv, os.environ)
        if is_port_open(port):
            print(f"  주의: 포트 {port}에 아직 누가 들음 (이 도구가 띄운 것 아님)")
    return 1 if failures else 0


def command_status() -> int:
    """`status` 하위 명령."""
    dotenv = load_env_file(ENV_FILE)
    print(f"{'service':<16}{'port':>6}  {'pid':<18}{'listening':<11}health")
    for spec in SERVICES:
        port = resolve_port(spec, dotenv, os.environ)
        pid = read_pid(spec.name)
        if pid is None:
            pid_text = "-"
        else:
            pid_text = f"{pid} ({'alive' if is_process_alive(pid) else 'dead'})"
        listening = is_port_open(port)
        health = health_status(port) if listening else None
        print(f"{spec.name:<16}{port:>6}  {pid_text:<18}{'yes' if listening else 'no':<11}{health or '-'}")
    return 0


def command_list() -> int:
    """`list` 하위 명령."""
    dotenv = load_env_file(ENV_FILE)
    print(f"{'unit':<16}{'kind':<9}{'package':<17}{'entry':<34}port")
    for spec in SERVICES:
        try:
            port_text = f"{spec.port_var}={resolve_port(spec, dotenv, os.environ)}"
        except RunLocalError:
            port_text = f"{spec.port_var}=(없음)"
        print(f"{spec.name:<16}{'service':<9}{spec.package:<17}{spec.app:<34}{port_text}")
    jobs = "|".join(WORKER.jobs)
    print(f"{WORKER.name:<16}{'worker':<9}{WORKER.package:<17}{f'{WORKER.module} {jobs}':<34}-")
    print(f"{'migrate':<16}{'once':<9}{MIGRATION.package:<17}{'alembic ' + ' '.join(MIGRATION.args):<34}-")
    return 0


def command_migrate() -> int:
    """`migrate` 하위 명령 (앞에서 돌고 alembic 출력을 그대로 보여 줌)."""
    command = migration_command(uv_command(), MIGRATION)
    env = build_process_env(os.environ, SERVICES[0].name)
    return subprocess.run(command, cwd=ROOT_DIR / MIGRATION.workdir, env=env, check=False).returncode  # noqa: S603


def command_worker(job: str) -> int:
    """`worker` 하위 명령 (앞에서 한 번 돌고 끝남)."""
    if not module_exists(ROOT_DIR / WORKER.source_dir, WORKER.module):
        raise RunLocalError(f"{WORKER.module} 모듈이 아직 없음 ({WORKER.source_dir} 아래, Phase 2 작업 묶음에서 만듦)")
    command = worker_command(uv_command(), WORKER, job)
    env = build_process_env(os.environ, WORKER.name)
    return subprocess.run(command, cwd=ROOT_DIR, env=env, check=False).returncode  # noqa: S603


def main(argv: Sequence[str] | None = None) -> int:
    """입구.

    Args:
        argv: 인자 (None이면 `sys.argv[1:]`)

    Returns:
        종료 코드 (0 성공, 1 실패, 2 잘못된 사용)
    """
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    args = build_parser().parse_args(argv)
    try:
        if args.command == "start":
            return command_start(args.services, args.timeout)
        if args.command == "stop":
            return command_stop(args.services)
        if args.command == "status":
            return command_status()
        if args.command == "list":
            return command_list()
        if args.command == "migrate":
            return command_migrate()
        return command_worker(args.job)
    except RunLocalError as error:
        print(f"실패 - {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
