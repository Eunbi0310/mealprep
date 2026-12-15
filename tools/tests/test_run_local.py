"""`tools/run-local.py` 시험 (인자 해석·실행 단위 표·환경 덮어쓰기·명령 만들기).

- 파일 이름에 `-`가 있어 import 문 대신 경로로 불러옴
- 프로세스를 띄우는 부분(start·stop 실제 동작)은 결과 문서의 실제 실행 확인으로 갈음함
"""

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

import pytest

ROOT_DIR = Path(__file__).resolve().parents[2]
TOOL_PATH = ROOT_DIR / "tools" / "run-local.py"


def _load_tool() -> ModuleType:
    spec = importlib.util.spec_from_file_location("run_local", TOOL_PATH)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    # dataclass가 sys.modules에서 모듈을 찾으므로 실행 전에 등록함
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


run_local = _load_tool()
UV = ["uv"]


# --- .env 읽기 ---------------------------------------------------------------


def test_env_글_주석_빈줄_등호없는줄은_건너뜀():
    text = "# 설명\n\nNO_EQUALS\nA=1\n  # 들여쓴 주석\nB = two \n"
    assert run_local.parse_env_text(text) == {"A": "1", "B": "two"}


def test_env_글_따옴표_export_줄끝주석을_정리함():
    text = "export A=1\nB=\"x y\"\nC='z # 안 뗌'\nD=plain # 줄 끝 주석\nE=a#b\n"
    assert run_local.parse_env_text(text) == {"A": "1", "B": "x y", "C": "z # 안 뗌", "D": "plain", "E": "a#b"}


def test_env_글_같은_이름은_뒤의_값():
    assert run_local.parse_env_text("A=1\nA=2\n") == {"A": "2"}


def test_env_글_빈_값과_빈_이름():
    assert run_local.parse_env_text("A=\n=x\n") == {"A": ""}


def test_env_파일이_없으면_빈_사전(tmp_path):
    assert run_local.load_env_file(tmp_path / ".env") == {}


def test_env_파일_BOM이_있어도_이름이_맞음(tmp_path):
    path = tmp_path / ".env"
    path.write_text("A=1\n", encoding="utf-8-sig")
    assert run_local.load_env_file(path) == {"A": "1"}


# --- 설정 값 고르기·포트 -------------------------------------------------------


def test_프로세스_환경이_env보다_앞섬():
    assert run_local.resolve_setting("P", {"P": "1"}, {"P": "2"}) == "2"


def test_프로세스_환경이_비면_env_값():
    assert run_local.resolve_setting("P", {"P": "1"}, {"P": ""}) == "1"


def test_둘_다_없으면_None():
    assert run_local.resolve_setting("P", {"P": ""}, {}) is None


def test_포트를_env에서_읽음():
    spec = run_local.SERVICES[0]
    assert run_local.resolve_port(spec, {spec.port_var: "8001"}, {}) == 8001


@pytest.mark.parametrize(
    ("raw", "hint"),
    [(None, "없음"), ("abc-secret", "정수"), ("0", "65535"), ("70000", "65535")],
)
def test_포트_값이_틀리면_값을_드러내지_않고_실패(raw, hint):
    spec = run_local.SERVICES[0]
    dotenv = {} if raw is None else {spec.port_var: raw}
    with pytest.raises(run_local.RunLocalError) as caught:
        run_local.resolve_port(spec, dotenv, {})
    assert hint in str(caught.value)
    assert spec.port_var in str(caught.value)
    if raw is not None:
        assert raw not in str(caught.value)


# --- 환경 덮어쓰기 -------------------------------------------------------------


def test_SERVICE_NAME을_실행_단위_이름으로_덮어씀():
    environ = {"SERVICE_NAME": "prep-service", "OTHER": "keep"}
    env = run_local.build_process_env(environ, "recipe-service")
    assert env["SERVICE_NAME"] == "recipe-service"
    assert env["OTHER"] == "keep"
    assert env["PYTHONUTF8"] == "1"


def test_환경_덮어쓰기는_입력을_바꾸지_않음():
    environ = {"SERVICE_NAME": "prep-service"}
    run_local.build_process_env(environ, "prep-worker")
    assert environ == {"SERVICE_NAME": "prep-service"}


def test_SERVICE_NAME이_없어도_넣음():
    assert run_local.build_process_env({}, "prep-worker")["SERVICE_NAME"] == "prep-worker"


# --- 실행 단위 표 --------------------------------------------------------------


def test_서비스_표_이름과_포트_변수가_겹치지_않음():
    names = [spec.name for spec in run_local.SERVICES]
    port_vars = [spec.port_var for spec in run_local.SERVICES]
    assert names == ["prep-service", "recipe-service", "auth-verifier"]
    assert len(set(port_vars)) == len(port_vars)


def test_서비스_표_포트_변수가_env_example에_있음():
    example = run_local.load_env_file(ROOT_DIR / ".env.example")
    for spec in run_local.SERVICES:
        assert spec.port_var in example


def test_서비스_표_앱_모듈이_소스에_있음():
    sources = {
        "mealprep-prep": "prep-service/src",
        "mealprep-recipe": "recipe-service/src",
        "mealprep-auth-verifier": "auth-verifier/src",
    }
    for spec in run_local.SERVICES:
        module = spec.app.split(":", 1)[0]
        assert run_local.module_exists(ROOT_DIR / sources[spec.package], module), spec.app


def test_작업은_morning만_받음():
    assert run_local.WORKER.name == "prep-worker"
    assert run_local.WORKER.jobs == ("morning",)


def test_DB_바꾸기_폴더에_alembic_ini가_있음():
    assert (ROOT_DIR / run_local.MIGRATION.workdir / "alembic.ini").is_file()
    assert run_local.MIGRATION.args == ("upgrade", "head")


# --- 서비스 고르기 -------------------------------------------------------------


def test_이름이_없으면_전부():
    assert run_local.select_services([]) == list(run_local.SERVICES)


def test_고른_이름은_표_차례대로_한_번씩():
    chosen = run_local.select_services(["recipe-service", "prep-service", "recipe-service"])
    assert [spec.name for spec in chosen] == ["prep-service", "recipe-service"]


def test_모르는_이름이면_실패():
    with pytest.raises(run_local.RunLocalError, match="bogus"):
        run_local.select_services(["prep-service", "bogus"])


# --- 명령 만들기 ---------------------------------------------------------------


def test_서비스_명령은_로컬_주소_포트_접근로그끔():
    spec = run_local.SERVICES[1]
    command = run_local.service_command(UV, spec, 8000)
    assert command[:4] == ["uv", "run", "--package", "mealprep-recipe"]
    assert command[4:6] == ["uvicorn", "mealprep.recipe.main:app"]
    assert command[command.index("--host") + 1] == "127.0.0.1"
    assert command[command.index("--port") + 1] == "8000"
    assert command[-1] == "--no-access-log"


def test_작업_명령():
    command = run_local.worker_command(UV, run_local.WORKER, "morning")
    assert command == ["uv", "run", "--package", "mealprep-prep", "python", "-m", "mealprep.prep.worker", "morning"]


def test_모르는_작업이면_실패():
    with pytest.raises(run_local.RunLocalError, match="evening"):
        run_local.worker_command(UV, run_local.WORKER, "evening")


def test_DB_바꾸기_명령():
    command = run_local.migration_command(UV, run_local.MIGRATION)
    assert command == ["uv", "run", "--package", "mealprep-prep", "alembic", "upgrade", "head"]


def test_모듈_찾기는_파일과_패키지_둘_다(tmp_path):
    (tmp_path / "pkg" / "job").mkdir(parents=True)
    (tmp_path / "pkg" / "single.py").write_text("", encoding="utf-8")
    (tmp_path / "pkg" / "job" / "__main__.py").write_text("", encoding="utf-8")
    (tmp_path / "pkg" / "empty").mkdir()
    assert run_local.module_exists(tmp_path, "pkg.single")
    assert run_local.module_exists(tmp_path, "pkg.job")
    assert not run_local.module_exists(tmp_path, "pkg.empty")
    assert not run_local.module_exists(tmp_path, "pkg.none")


# --- 인자 해석 -----------------------------------------------------------------


def test_start_인자가_없으면_빈_목록과_기본_시간():
    args = run_local.build_parser().parse_args(["start"])
    assert args.command == "start"
    assert args.services == []
    assert args.timeout == run_local.DEFAULT_HEALTH_TIMEOUT_SECONDS


def test_start_서비스와_시간():
    args = run_local.build_parser().parse_args(["start", "prep-service", "--timeout", "5"])
    assert args.services == ["prep-service"]
    assert args.timeout == 5


def test_stop_여러_서비스():
    args = run_local.build_parser().parse_args(["stop", "prep-service", "recipe-service"])
    assert args.services == ["prep-service", "recipe-service"]


@pytest.mark.parametrize("command", ["status", "list", "migrate"])
def test_인자_없는_하위_명령(command):
    assert run_local.build_parser().parse_args([command]).command == command


def test_worker_morning():
    args = run_local.build_parser().parse_args(["worker", "morning"])
    assert args.job == "morning"


@pytest.mark.parametrize("argv", [[], ["worker"], ["worker", "evening"], ["restart"]])
def test_잘못된_인자는_종료_코드_2(argv, capsys):
    with pytest.raises(SystemExit) as caught:
        run_local.build_parser().parse_args(argv)
    assert caught.value.code == 2
    capsys.readouterr()


def test_모르는_서비스로_start하면_띄우지_않고_2(capsys):
    assert run_local.main(["start", "bogus"]) == 2
    assert "bogus" in capsys.readouterr().err


# --- PID 기록 ------------------------------------------------------------------


def test_기록이_없으면_끌_것이_없음(tmp_path):
    spec = run_local.SERVICES[0]
    assert "기록 없음" in run_local.stop_service(spec, tmp_path)


def test_죽은_PID_기록은_지움(tmp_path):
    spec = run_local.SERVICES[0]
    path = run_local.pid_file(spec.name, tmp_path)
    path.write_text('{"pid": 0}', encoding="utf-8")
    assert "이미 꺼짐" in run_local.stop_service(spec, tmp_path)
    assert not path.exists()


def test_깨진_PID_파일은_None(tmp_path):
    path = run_local.pid_file("prep-service", tmp_path)
    path.write_text("not json", encoding="utf-8")
    assert run_local.read_pid("prep-service", tmp_path) is None


def test_없는_PID는_살아있지_않음():
    assert not run_local.is_process_alive(0)
    assert not run_local.is_process_alive(-1)
