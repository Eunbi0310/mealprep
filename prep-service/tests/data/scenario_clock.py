"""API 시험 경계편 — 시험 시계(clock_harness.py)로 띄운 prep-service + 진입점 8080.

마지막 날 23:59·다음 날 00:00·확정 마감 08:00 앞뒤, 아침 작업 날짜(KST) 경계, 앱·작업 동시 판 끝 판정을 봄.
시각은 `QA_CLOCK_FILE`에 적어 서버·워커가 같은 시각을 읽게 함. 날짜는 시험용 가짜 날(2026-12-20 ~ 23).

실행 (뿌리에서, prep-service 자리 8001에 `clock_harness.py serve 8001`을 띄운 뒤):
    QA_CLOCK_FILE={파일} python -m uv run --package mealprep-prep python \
        prep-service/tests/data/scenario_clock.py {결과 폴더}
"""

# ruff: noqa: S608  # 시험 전용 DB 확인 조회. 끼워 넣는 값은 실행기가 만든 정수 번호와 qa- 시험 sub뿐

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

from api_runner import ROOT, Recorder, Response, concurrent, curl, sql, sql_value

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
R = Recorder(OUT)
CLOCK = Path(os.environ["QA_CLOCK_FILE"])
_key_no = 0


def k() -> str:
    global _key_no
    _key_no += 1
    return f"qa-clock-{_key_no:04d}-0000"


def at(text: str) -> None:
    """서버·워커 시각을 옮김 (한국 시각 글)."""
    CLOCK.write_text(f"{text}+09:00", encoding="utf-8")


def check(
    api: str,
    case: str,
    req: str,
    resp: Response,
    status: int,
    code: str | None = None,
    op: str | None = None,
    extra: list[tuple[bool, str]] | None = None,
    note: str = "",
) -> None:
    notes = [note] if note else []
    ok = resp.status == status and (code is None or resp.code == code)
    if op and resp.status == status and resp.text.strip():
        errors = R.book.check(op, resp.status, resp.json)
        if errors:
            ok = False
            notes.append("스키마 어긋남: " + "; ".join(errors[:3]))
    for cond, desc in extra or []:
        if not cond:
            ok = False
            notes.append("조건 어긋남: " + desc)
    R.add(
        api,
        case,
        req,
        f"{status}" + (f" {code}" if code else ""),
        f"{resp.status}" + (f" {resp.code}" if resp.code else ""),
        ok,
        " / ".join(notes),
    )


def fact(api: str, case: str, conds: list[tuple[bool, str]], note: str = "") -> None:
    """DB·작업 결과처럼 HTTP 응답이 아닌 확인."""
    check(api, case, "DB·작업", Response(200, ""), 200, extra=conds, note=note)


def press(sub: str, plan: int, cid: int, pressed: str, status: str = "EATEN") -> Response:
    body = {"newStatus": status, "method": "AT_THE_TIME", "pressedAt": f"{pressed}+09:00"}
    return curl("POST", f"/api/prep/plans/{plan}/containers/{cid}/status-changes", sub=sub, body=body, key=k())


def numbers(plan: int) -> list[list[str]]:
    return sql(
        f"select confirmed_numbers->>'eaten_count', confirmed_numbers->>'blank_count', "
        f"latest_numbers->>'eaten_count', latest_numbers->>'blank_count' from prep.plan_results where plan_id={plan}"
    )


def plan_state(plan: int) -> list[list[str]]:
    return sql(
        f"select status, coalesce(to_char(ended_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI:SS'),'-') "
        f"from prep.plans where plan_id={plan}"
    )


def worker() -> int:
    env = {**os.environ, "SERVICE_NAME": "prep-worker", "PYTHONUTF8": "1"}
    # 이 실행기는 `uv run --package mealprep-prep` 안에서 돌므로 같은 파이썬으로 부름
    cmd = [sys.executable, str(ROOT / "prep-service" / "tests" / "data" / "clock_harness.py"), "morning"]
    done = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, check=False)  # noqa: S603
    (OUT / "worker.log").open("ab").write(done.stdout + done.stderr)
    return done.returncode


def counts() -> dict[str, Any]:
    raw = sql_value("select last_counts::text from prep.job_records where job_name='MORNING'")
    return json.loads(raw) if raw else {}


def marker(sub: str) -> str:
    return sql_value(f"select count(*) from prep.pending_cleanups where sub='{sub}'")


def body_start(dates: list[str]) -> dict[str, Any]:
    return {
        "mealDates": dates,
        "confirmedContainerCount": 2,
        "suggestedContainerCount": 2,
        "guideRuleNo": 1,
        "consent": {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"},
    }


def job() -> list[list[str]]:
    return sql(
        "select coalesce(last_success_date::text,'-'), last_counts->'END_DUE_PLANS'->>'ended' "
        "from prep.job_records where job_name='MORNING'"
    )


def main() -> None:
    plans: dict[str, int] = {}
    at("2026-12-20T09:00:00")
    for name, dates in [
        ("t1", ["2026-12-20", "2026-12-21"]),
        ("t2", ["2026-12-20", "2026-12-21"]),
        ("t3", ["2026-12-20", "2026-12-21"]),
        ("t4", ["2026-12-20", "2026-12-21"]),
        ("t5", ["2026-12-20", "2026-12-21"]),
        ("t6", ["2026-12-20", "2026-12-21"]),
        ("t7", ["2026-12-20", "2026-12-21", "2026-12-22"]),
    ]:
        sub = f"qa-{name}"
        r = curl(
            "POST",
            "/api/prep/plans",
            sub=sub,
            key=k(),
            body={
                "mealDates": dates,
                "confirmedContainerCount": 2,
                "suggestedContainerCount": 2,
                "guideRuleNo": 1,
                "consent": {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"},
            },
        )
        plans[name] = (r.json or {}).get("planId")
        r2 = curl(
            "POST",
            f"/api/prep/plans/{plans[name]}/containers",
            sub=sub,
            key=k(),
            body={
                "containerCount": 2,
                "containers": [{"containerId": 1, "mealDayOrder": 1}, {"containerId": 2, "mealDayOrder": len(dates)}],
            },
        )
        check(
            "준비",
            f"{name} 판 시작·통 2개 (시계 12-20 09:00)",
            f"먹을 날 {dates}",
            r2,
            201,
            op="recordContainers",
            extra=[(r.status == 201, f"P06 {r.status}")],
        )

    at("2026-12-21T12:00:00")
    r = press("qa-t2", plans["t2"], 1, "2026-12-21T12:00:00")
    check("P11", "t2 1번 먹음 (12-21 12:00)", "", r, 200, op="changeContainerStatus")

    # 아침 작업: 마지막 날 23:59 → 판 안 끝남
    at("2026-12-21T23:59:00")
    code = worker()
    fact(
        "작업",
        "마지막 날 23:59 아침 작업",
        [
            (code == 0, f"종료 0 (실제 {code})"),
            (plan_state(plans["t6"])[0][0] == "IN_PROGRESS", f"t6 진행 중 {plan_state(plans['t6'])}"),
            (job()[0][0] == "2026-12-21", f"마지막 성공 날 12-21 {job()}"),
        ],
    )

    at("2026-12-21T23:59:30")
    r = press("qa-t1", plans["t1"], 1, "2026-12-21T23:59:00")
    j = r.json or {}
    check(
        "P11",
        "t1 마지막 날 23:59 누름·23:59:30 도착",
        "",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is False, "lateCheck false"),
            (plan_state(plans["t1"])[0][0] == "IN_PROGRESS", "판 진행 중"),
        ],
    )

    at("2026-12-21T23:59:59")
    r = curl("GET", "/api/prep/today", sub="qa-t5")
    check(
        "P01",
        "t5 마지막 날 23:59:59",
        "",
        r,
        200,
        op="getToday",
        extra=[((r.json or {}).get("status") == "IN_PROGRESS", f"진행 중 (실제 {(r.json or {}).get('status')})")],
    )

    at("2026-12-22T00:00:00")
    r = press("qa-t5", plans["t5"], 1, "2026-12-21T23:59:59")
    j = r.json or {}
    st = plan_state(plans["t5"])
    check(
        "P11",
        "t5 23:59:59 누름·다음 날 00:00:00 도착",
        "",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is False, f"lateCheck false (실제 {j.get('lateCheck')})"),
            (st == [["ENDED", "2026-12-22 00:00:00"]], f"판 끝 00:00 {st}"),
            (numbers(plans["t5"]) == [["1", "1", "1", "1"]], f"확정·최신 모두 먹음 1 {numbers(plans['t5'])}"),
        ],
    )
    r = curl("GET", "/api/prep/today", sub="qa-t5")
    check(
        "P01",
        "t5 다음 날 00:00",
        "",
        r,
        200,
        op="getToday",
        extra=[((r.json or {}).get("status") == "ENDED", f"{(r.json or {}).get('status')}")],
    )

    at("2026-12-22T07:00:00")
    r = press("qa-t4", plans["t4"], 1, "2026-12-22T00:00:01")
    check("P11", "t4 판 끝 뒤(00:00:01) 누름", "", r, 409, "PLAN_ENDED", "changeContainerStatus")

    at("2026-12-22T07:59:00")
    r = press("qa-t1", plans["t1"], 2, "2026-12-21T23:59:30")
    j = r.json or {}
    check(
        "P11",
        "t1 23:59:30 누름(비행기 모드)·07:59 도착",
        "확정 마감 전",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is False, f"lateCheck false (실제 {j.get('lateCheck')})"),
            (numbers(plans["t1"]) == [["2", "0", "2", "0"]], f"확정·최신 먹음 2 {numbers(plans['t1'])}"),
        ],
    )
    r = curl("GET", f"/api/prep/plans/{plans['t1']}/result", sub="qa-t1")
    nums = (r.json or {}).get("numbers") or {}
    check(
        "P20",
        "t1 완료율 2/2",
        "",
        r,
        200,
        op="getPlanResult",
        extra=[
            (nums.get("completionRate") == 1.0, f"{nums.get('completionRate')}"),
            ((r.json or {}).get("cheerMessageType") == "ALL_EATEN", f"{(r.json or {}).get('cheerMessageType')}"),
        ],
    )

    # 아침 작업: UTC로는 12-21 22:59 → KST 날짜 12-22로 다시 돌아야 함
    code = worker()
    st = plan_state(plans["t6"])
    fact(
        "작업",
        "12-22 07:59 KST(=UTC 12-21 22:59) 아침 작업",
        [
            (code == 0, f"종료 0 (실제 {code})"),
            (job()[0][0] == "2026-12-22", f"KST 날짜로 다시 돎 {job()}"),
            (st == [["ENDED", "2026-12-22 00:00:00"]], f"t6 판 끝 00:00 {st}"),
            (numbers(plans["t6"]) == [["0", "2", "0", "2"]], f"t6 빈칸 2 {numbers(plans['t6'])}"),
        ],
    )

    at("2026-12-22T08:00:00")
    before = job()
    code = worker()
    after = job()
    steps = counts()
    nonzero = {f"{st}.{key}": v for st, d in steps.items() for key, v in d.items() if v}
    fact(
        "작업",
        "같은 날 08:00 두 번째 아침 작업",
        [
            (code == 0, f"종료 0 (실제 {code})"),
            (after[0][0] == "2026-12-22", "같은 날"),
            (after[0][1] == "0", f"판 끝 0건, 두 번 처리 없음 (앞 실행 {before[0][1]}건 → {after[0][1]}건)"),
            (bool(steps) and not nonzero, f"단계마다 0건 (단계 {len(steps)}개, 0 아닌 칸 {nonzero})"),
        ],
        note="2차: D-47 TC-034 '같은 날 두 번째 실행은 단계마다 0건'. 잠금은 겹친 실행만 건너뜀",
    )
    r = press("qa-t2", plans["t2"], 2, "2026-12-21T23:59:59")
    j = r.json or {}
    check(
        "P11",
        "t2 23:59:59 누름·08:00:00 정각 도착",
        "마감 시각 그 자체",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is True, f"lateCheck true (실제 {j.get('lateCheck')})"),
            (numbers(plans["t2"]) == [["1", "1", "2", "0"]], f"확정 먹음1·빈칸1, 최신 먹음2 {numbers(plans['t2'])}"),
        ],
        note="08:00 정각은 '마감 전'이 아님으로 봄",
    )

    at("2026-12-22T08:01:00")
    r = press("qa-t3", plans["t3"], 1, "2026-12-21T22:00:00")
    j = r.json or {}
    check(
        "P11",
        "t3 22:00 누름·08:01 도착",
        "확정 마감 뒤",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is True, f"lateCheck true (실제 {j.get('lateCheck')})"),
            (numbers(plans["t3"]) == [["0", "2", "1", "1"]], f"확정 먹음0·빈칸2, 최신 먹음1 {numbers(plans['t3'])}"),
        ],
    )
    r = curl("GET", f"/api/prep/plans/{plans['t3']}/result", sub="qa-t3")
    nums = (r.json or {}).get("numbers") or {}
    check(
        "P20",
        "t3 화면 완료율은 최신 값 1/2",
        "",
        r,
        200,
        op="getPlanResult",
        extra=[(nums.get("completionRate") == 0.5 and nums.get("blankCount") == 1, f"{nums}")],
    )
    r = curl(
        "POST",
        f"/api/prep/plans/{plans['t3']}/blank-fills",
        sub="qa-t3",
        key=k(),
        body={"fills": [{"containerId": 2, "newStatus": "NOT_EATEN"}]},
    )
    check(
        "P18",
        "t3 마감 뒤 늦은 체크가 있는 판 빈칸 메우기",
        "2번 못 먹음",
        r,
        200,
        op="fillBlanks",
        extra=[
            (
                numbers(plans["t3"]) == [["0", "1", "1", "0"]],
                f"확정 = 판 끝 값 + 메우기 → 먹음0·빈칸1 (실제 {numbers(plans['t3'])})",
            )
        ],
        note="본편 qa-seed-blank와 같은 갈래 재현",
    )

    at("2026-12-22T09:00:00")
    r = curl("GET", "/api/prep/today", sub="qa-t6")
    check(
        "P01",
        "t6 작업이 마친 판",
        "",
        r,
        200,
        op="getToday",
        extra=[
            ((r.json or {}).get("status") == "ENDED", f"{(r.json or {}).get('status')}"),
            (sql_value(f"select count(*) from prep.plan_results where plan_id={plans['t6']}") == "1", "판 결과 1개"),
        ],
    )
    r = curl("POST", f"/api/prep/plans/{plans['t6']}/blank-fills", sub="qa-t6", key=k(), body={"allEaten": True})
    check(
        "P18",
        "t6 마감 뒤 모두 먹음",
        "",
        r,
        200,
        op="fillBlanks",
        extra=[(numbers(plans["t6"]) == [["2", "0", "2", "0"]], f"확정까지 바뀜(예외) {numbers(plans['t6'])}")],
    )

    # 2차: D-45 P20 minDays·P22 (t5 마친 날 12-21, 오늘 12-22)
    r = curl("GET", f"/api/prep/plans/{plans['t5']}/result", sub="qa-t5")
    ns = (r.json or {}).get("nextSchedule") or {}
    check(
        "P20",
        "t5 마친 다음 날 minDays",
        "오늘 12-22 - 마친 날 12-21",
        r,
        200,
        op="getPlanResult",
        extra=[(ns.get("minDays") == 1, f"minDays max(1, 1) = 1 (실제 {ns.get('minDays')})")],
        note="2차: D-45",
    )
    r = curl("PUT", f"/api/prep/plans/{plans['t5']}/next-schedule", sub="qa-t5", body={"days": 1})
    j = r.json or {}
    check(
        "P22",
        "t5 1일 → 예정일 오늘 12-22",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[(j.get("scheduledDate") == "2026-12-22" and j.get("firstDays") == 1, f"{j}")],
        note="2차: D-45 오늘은 고를 수 있음",
    )

    # 2차: D-43 탈퇴 표시 줄 (t6, 12-22 09:00 탈퇴)
    r = curl("DELETE", "/api/prep/members/me", sub="qa-t6")
    check(
        "P16",
        "t6 탈퇴 12-22 09:00",
        "",
        r,
        204,
        op="withdrawMember",
        extra=[(marker("qa-t6") == "1", f"탈퇴 표시 줄 1개 (실제 {marker('qa-t6')})")],
        note="2차: D-43",
    )
    r = curl("POST", "/api/prep/plans", sub="qa-t6", key=k(), body=body_start(["2026-12-22"]))
    check(
        "P06",
        "t6 탈퇴 직후 다시 판 시작",
        "",
        r,
        401,
        "MEMBER_NOT_FOUND",
        "startPlan",
        note="2차: D-43",
    )
    at("2026-12-22T09:59:00")
    code = worker()
    fact(
        "작업",
        "탈퇴 59분 뒤 아침 작업 (같은 날 세 번째)",
        [
            (code == 0, f"종료 0 (실제 {code})"),
            (marker("qa-t6") == "1", f"60분 안이라 줄 남김 (실제 {marker('qa-t6')})"),
        ],
        note=f"2차: D-43 withdrawalMarkerHoldMinutes 60. 4단계 {counts().get('RETRY_WITHDRAWAL_CLEANUP')}",
    )

    # 앱 P01·P17과 아침 작업이 같은 판을 동시에 마침
    at("2026-12-23T07:30:00")
    calls: list[Any] = [lambda: curl("GET", "/api/prep/today", sub="qa-t7") for _ in range(3)]
    calls += [lambda: curl("GET", f"/api/prep/plans/{plans['t7']}/review", sub="qa-t7") for _ in range(2)]
    calls += [lambda: Response(worker(), "")]
    rs = concurrent(calls)
    n = sql_value(f"select count(*) from prep.plan_results where plan_id={plans['t7']}")
    fact(
        "P01·P17·작업",
        "t7 같은 판 동시 판 끝 판정 (앱 5 + 작업 1)",
        [
            (all(x.status == 200 for x in rs[:5]), f"앱 모두 200 {[x.status for x in rs[:5]]}"),
            (rs[5].status == 0, f"작업 종료 0 (실제 {rs[5].status})"),
            (n == "1", f"판 결과 1개 (실제 {n})"),
            (plan_state(plans["t7"]) == [["ENDED", "2026-12-23 00:00:00"]], f"{plan_state(plans['t7'])}"),
        ],
    )
    fact(
        "작업",
        "탈퇴 22시간 30분 뒤 아침 작업 (12-23 07:30)",
        [(marker("qa-t6") == "0", f"60분 지나 줄 지움 (실제 {marker('qa-t6')})")],
        note=f"2차: D-43. 4단계 {counts().get('RETRY_WITHDRAWAL_CLEANUP')}",
    )

    # 2차: D-44·D-45 t5 다음 날 (오늘 12-23, 마친 날 12-21, 처음 정한 1일)
    at("2026-12-23T07:40:00")
    path = f"/api/prep/plans/{plans['t5']}/next-schedule"
    r = curl("GET", f"/api/prep/plans/{plans['t5']}/result", sub="qa-t5")
    ns = (r.json or {}).get("nextSchedule") or {}
    check(
        "P20",
        "t5 마친 이틀 뒤 minDays",
        "",
        r,
        200,
        op="getPlanResult",
        extra=[(ns.get("minDays") == 2, f"minDays 2 (실제 {ns.get('minDays')})")],
        note="2차: D-45",
    )
    r = curl("PUT", path, sub="qa-t5", body={"days": 1})
    check(
        "P22",
        "t5 같은 값 1일 다시(예정일 지난 날)",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[
            ((r.json or {}).get("scheduledDate") == "2026-12-22", f"바뀜 없음 {(r.json or {}).get('scheduledDate')}")
        ],
        note="2차: D-45 차례 범위 → 같은 값(200) → 지난 날",
    )
    r = curl("PUT", path, sub="qa-t5", body={"days": 2})
    j = r.json or {}
    check(
        "P22",
        "t5 2일로 바꿈(예정일 오늘)",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[
            (j.get("scheduledDate") == "2026-12-23", f"{j.get('scheduledDate')}"),
            (j.get("firstDays") == 1 and j.get("currentDays") == 2, f"처음 1 그대로(D-44)·지금 2 {j}"),
        ],
    )
    r = curl("PUT", path, sub="qa-t5", body={"days": 1})
    j = r.json or {}
    check(
        "P22",
        "t5 다시 1일(같은 값 아님, 지난 날)",
        "",
        r,
        400,
        "OUT_OF_RANGE",
        "setNextSchedule",
        extra=[((j.get("context") or {}).get("minDays") == 2, f"context {j.get('context')}")],
        note="2차: D-45",
    )
    r = curl("POST", "/api/prep/plans", sub="qa-t5", key=k(), body=body_start(["2026-12-23"]))
    pid = (r.json or {}).get("planId") or 0
    cont = sql_value(f"select coalesce(continuation,'NULL') from prep.plans where plan_id={pid}")
    check(
        "P06",
        "t5 다음 판 시작 12-23 (처음 정한 1일 넘김)",
        "마친 날 12-21 + 1 = 12-22 < 12-23",
        r,
        201,
        op="startPlan",
        extra=[(cont == "RETURNED_AFTER_REST", f"RETURNED_AFTER_REST (실제 {cont})")],
        note="2차: 본편에서 옮겨 온 쉬고 돌아옴 손계산 (D-44 처음 일수 고정)",
    )

    R.save("clock")
    (OUT / "clock-plans.json").write_text(json.dumps(plans), encoding="utf-8")
    passed = sum(1 for row in R.rows if row["result"] == "PASS")
    print(f"합계 {len(R.rows)}, PASS {passed}, FAIL {len(R.rows) - passed}")


if __name__ == "__main__":
    main()
