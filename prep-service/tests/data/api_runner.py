"""API 시험(Phase 3/Step 3) 공통 도구 — curl로 진입점(8080)을 부르고 명세 스키마로 응답을 검사함.

- 호출은 모두 `curl` 하위 프로세스 (요청 본문은 표준 입력으로 넘김)
- 결과 한 줄: 번호·API·경우·요청 요약·기대·실제·PASS/FAIL·메모. 응답 원문은 따로 JSON 줄로 남김
- DB 확인은 `docker exec mealprep-postgres psql`(접속 값은 컨테이너 환경 변수, 화면에 찍지 않음)
"""

import json
import subprocess
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import yaml
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = Path(__file__).resolve().parent
GATEWAY = "http://127.0.0.1:8080"
KST = ZoneInfo("Asia/Seoul")
SPECS = {
    "prep": ROOT / "docs" / "design" / "api" / "prep-service-api.yaml",
    "recipe": ROOT / "docs" / "design" / "api" / "recipe-service-api.yaml",
}


def _to_json_schema(node: object) -> object:
    """OpenAPI 3.0 조각 → JSON Schema (`nullable` → null 허용). prep-service/tests/conftest.py와 같은 규칙."""
    if isinstance(node, list):
        return [_to_json_schema(item) for item in node]
    if not isinstance(node, dict):
        return node
    converted = {key: _to_json_schema(value) for key, value in node.items() if key not in ("nullable", "example")}
    if node.get("nullable") is not True:
        return converted
    if "type" in converted:
        converted["type"] = [converted["type"], "null"]
        if "enum" in converted:
            converted["enum"] = [*converted["enum"], None]
        return converted
    return {"anyOf": [converted, {"type": "null"}]}


class SchemaBook:
    """operationId + 상태 코드 → 응답 스키마 검사."""

    def __init__(self) -> None:
        self._ops: dict[str, tuple[dict[str, Any], dict[str, Any], str]] = {}
        self._schemas: dict[str, dict[str, Any]] = {}
        for name, path in SPECS.items():
            spec = yaml.safe_load(path.read_text(encoding="utf-8"))
            self._schemas[name] = _to_json_schema(spec["components"]["schemas"])  # type: ignore[assignment]
            for ops in spec["paths"].values():
                for op in ops.values():
                    if isinstance(op, dict) and "operationId" in op:
                        self._ops[op["operationId"]] = (op, spec, name)

    def check(self, operation_id: str, status: int, body: object) -> list[str]:
        """어긋난 곳 목록 (명세에 이 상태가 없으면 그것도 어긋남)."""
        op, spec, service = self._ops[operation_id]
        response = op["responses"].get(str(status))
        if response is None:
            return [f"명세에 {status} 응답 없음"]
        if "$ref" in response:
            response = spec["components"]["responses"][response["$ref"].rsplit("/", 1)[1]]
        content = response.get("content", {}).get("application/json")
        if content is None:
            return [] if body in (None, "") else ["명세는 본문 없음"]
        schema = content["schema"]
        root = {**_to_json_schema(schema), "components": {"schemas": self._schemas[service]}}  # type: ignore[dict-item]
        validator = Draft202012Validator(root, format_checker=FormatChecker())
        errors = [f"{'/'.join(map(str, e.absolute_path))}: {e.message}" for e in validator.iter_errors(body)]
        ref = schema.get("$ref")
        if ref and isinstance(body, dict):
            known = self._known_properties(service, ref.rsplit("/", 1)[1])
            errors += [f"{key}: 명세에 없는 칸" for key in sorted(set(body) - known)]
        return errors

    def _known_properties(self, service: str, name: str) -> set[str]:
        """스키마의 맨 위 칸 이름 (allOf로 붙인 칸 포함)."""
        schema = self._schemas[service][name]
        known = set(schema.get("properties", {}))
        for part in schema.get("allOf", []):
            if "$ref" in part:
                known |= self._known_properties(service, part["$ref"].rsplit("/", 1)[1])
            known |= set(part.get("properties", {}))
        return known


@dataclass
class Response:
    """curl 응답."""

    status: int
    text: str
    headers: str = ""

    @property
    def json(self) -> Any:
        """JSON 본문 (아니면 None)."""
        try:
            return json.loads(self.text)
        except ValueError:
            return None

    @property
    def code(self) -> str | None:
        """오류 이름."""
        body = self.json
        return body.get("code") if isinstance(body, dict) else None


@dataclass
class Recorder:
    """시험 결과 모음."""

    out_dir: Path
    rows: list[dict[str, Any]] = field(default_factory=list)
    book: SchemaBook = field(default_factory=SchemaBook)
    _counter: int = 0
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def add(self, api: str, case: str, request: str, expect: str, actual: str, ok: bool, note: str = "") -> None:
        """한 줄 남김."""
        with self._lock:
            self._counter += 1
            row = {
                "no": self._counter,
                "api": api,
                "case": case,
                "request": request,
                "expect": expect,
                "actual": actual,
                "result": "PASS" if ok else "FAIL",
                "note": note,
            }
            self.rows.append(row)
        mark = "PASS" if ok else "FAIL"
        print(f"[{mark}] {api} {case} | 기대 {expect} | 실제 {actual} {note}", flush=True)

    def save(self, name: str) -> None:
        """결과 JSON 저장."""
        path = self.out_dir / f"{name}.json"
        path.write_text(json.dumps(self.rows, ensure_ascii=False, indent=1), encoding="utf-8")


def curl(
    method: str,
    path: str,
    *,
    sub: str | None = None,
    body: object = None,
    raw: str | None = None,
    key: str | None = None,
    headers: dict[str, str] | None = None,
    auth: str | None = None,
    base: str = GATEWAY,
) -> Response:
    """curl 한 번."""
    cmd = ["curl", "-s", "-S", "-X", method, base + path, "--max-time", "30", "-D", "-", "-w", "\n%{http_code}"]
    if auth is not None:
        cmd += ["-H", f"Authorization: {auth}"]
    elif sub is not None:
        cmd += ["-H", f"Authorization: Bearer dev-{sub}"]
    if key is not None:
        cmd += ["-H", f"Idempotency-Key: {key}"]
    for name, value in (headers or {}).items():
        cmd += ["-H", f"{name}: {value}"]
    data: bytes | None = None
    if raw is not None or body is not None:
        cmd += ["-H", "Content-Type: application/json", "--data-binary", "@-"]
        data = (raw if raw is not None else json.dumps(body, ensure_ascii=False)).encode("utf-8")
    done = subprocess.run(cmd, input=data, capture_output=True, check=False)  # noqa: S603
    out = done.stdout.decode("utf-8", errors="replace")
    head_and_body, _, status = out.rpartition("\n")
    header_text, _, text = head_and_body.partition("\r\n\r\n")
    return Response(int(status) if status.strip().isdigit() else 0, text, header_text)


def concurrent(calls: list[Callable[[], Response]]) -> list[Response]:
    """여러 호출을 한꺼번에 (스레드마다 curl 하나)."""
    results: list[Response | None] = [None] * len(calls)
    barrier = threading.Barrier(len(calls))

    def run(index: int) -> None:
        barrier.wait()
        results[index] = calls[index]()

    threads = [threading.Thread(target=run, args=(i,)) for i in range(len(calls))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return [r for r in results if r is not None]


def sql(query: str) -> list[list[str]]:
    """개발 DB 조회 (`|` 구분 줄 목록)."""
    cmd = [
        "docker",
        "exec",
        "-i",
        "mealprep-postgres",
        "sh",
        "-c",
        'psql -U "$POSTGRES_USER" -d prep -At -v ON_ERROR_STOP=1',
    ]
    done = subprocess.run(cmd, input=query.encode("utf-8"), capture_output=True, check=True)  # noqa: S603
    lines = done.stdout.decode("utf-8").strip().splitlines()
    return [line.split("|") for line in lines if line]


def sql_value(query: str) -> str:
    """조회 값 하나."""
    rows = sql(query)
    return rows[0][0] if rows and rows[0] else ""


def today_kst(now: datetime | None = None) -> date:
    """한국 날짜."""
    return (now or datetime.now(UTC)).astimezone(KST).date()


def kst(day: date, hh: int, mm: int, ss: int = 0) -> str:
    """한국 날짜·시각 → ISO 8601 (+09:00)."""
    return datetime(day.year, day.month, day.day, hh, mm, ss, tzinfo=KST).isoformat()


def iso_now() -> str:
    """지금 (+09:00)."""
    return datetime.now(KST).isoformat(timespec="seconds")


def fixture(name: str, **subs: object) -> Any:
    """request/{name}.json을 읽어 `@D+n`·`@NOW`·`@이름` 자리를 바꿈."""
    data = json.loads((DATA_DIR / "request" / f"{name}.json").read_text(encoding="utf-8"))
    base: date = subs.pop("base", today_kst())  # type: ignore[assignment]

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            return {k: walk(v) for k, v in node.items()}
        if isinstance(node, list):
            return [walk(v) for v in node]
        if isinstance(node, str) and node.startswith("@D"):
            return (base + timedelta(days=int(node[2:]))).isoformat()
        if isinstance(node, str) and node == "@NOW":
            return subs.get("NOW", iso_now())
        if isinstance(node, str) and node.startswith("@"):
            return subs[node[1:]]
        return node

    return walk(data)
