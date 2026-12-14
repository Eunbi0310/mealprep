"""API 시험 본편 (컴퓨터 시계 그대로, `tools/run-local.py start`로 띄운 서비스 + 진입점 8080).

실행 (뿌리에서, seed.sql 먼저 넣은 뒤):
    python -m uv run --package mealprep-prep python prep-service/tests/data/scenario_main.py {결과 폴더}
"""

# ruff: noqa: S608  # 시험 전용 DB 확인 조회. 끼워 넣는 값은 실행기가 만든 정수 번호와 qa- 시험 sub뿐

import json
import sys
from datetime import timedelta
from pathlib import Path
from typing import Any

from api_runner import Recorder, Response, concurrent, curl, fixture, iso_now, kst, sql, sql_value, today_kst

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
R = Recorder(OUT)
RAW = (OUT / "main-raw.jsonl").open("w", encoding="utf-8")
T = today_kst()
D = lambda n: (T + timedelta(days=n)).isoformat()  # noqa: E731
STATE: dict[str, Any] = {}
_key_no = 0


def k(tag: str = "k") -> str:
    """새 멱등 키 (8 ~ 64자, 영문·숫자·-)."""
    global _key_no
    _key_no += 1
    return f"qa-{tag}-{_key_no:04d}-0000"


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
) -> bool:
    """기대 상태·코드·스키마·추가 조건을 보고 한 줄 남김."""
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
    actual = f"{resp.status}" + (f" {resp.code}" if resp.code else "")
    expect = f"{status}" + (f" {code}" if code else "")
    R.add(api, case, req, expect, actual, ok, " / ".join(notes))
    RAW.write(
        json.dumps({"api": api, "case": case, "status": resp.status, "body": resp.text[:4000]}, ensure_ascii=False)
    )
    RAW.write("\n")
    return ok


def start_body(dates: list[str], count: int = 3, consent: bool = True, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "mealDates": dates,
        "confirmedContainerCount": count,
        "suggestedContainerCount": count,
        "guideRuleNo": 1,
    }
    if consent:
        body["consent"] = {"over14Confirmed": True, "privacyPolicyVersion": "2026-12-01"}
    body.update(extra)
    return body


def press(
    sub: str,
    plan: int,
    cid: int,
    status: str,
    *,
    method: str = "AT_THE_TIME",
    at: str | None = None,
    key: str | None = None,
    **extra: Any,
) -> Response:
    body = {"newStatus": status, "method": method, "pressedAt": at or iso_now(), **extra}
    return curl(
        "POST", f"/api/prep/plans/{plan}/containers/{cid}/status-changes", sub=sub, body=body, key=key or k("p")
    )


def history_count(plan: int, cid: int) -> int:
    return int(
        sql_value(f"select count(*) from prep.container_status_histories where plan_id={plan} and container_id={cid}")
    )


def member_count(sub: str) -> int:
    return int(sql_value(f"select count(*) from prep.members where sub='{sub}'"))


# =====================================================================================================
# 0. 진입점·인증 (A)
# =====================================================================================================
def block_auth() -> None:
    r = curl("GET", "/api/prep/today")
    check(
        "인증",
        "토큰 없음",
        "GET /today, Authorization 없음",
        r,
        401,
        extra=[(r.json == {"message": "Unauthorized"}, "진입점 본문")],
        note="진입점 본문 {message}만 (명세 모양 아님, 알려진 점)",
    )
    r = curl("GET", "/api/prep/today", auth="Bearer abc.def.ghi")
    check("인증", "dev- 아닌 토큰", "Bearer abc.def.ghi", r, 401)
    r = curl("GET", "/api/prep/today", auth="Bearer dev-")
    check("인증", "sub 빈 dev 토큰", "Bearer dev-", r, 401)
    r = curl("GET", "/api/prep/today", auth="Bearer dev-" + "q" * 129)
    check("인증", "sub 129자", "Bearer dev-(129자)", r, 401)
    r = curl("GET", "/api/prep/today", auth="Bearer dev-qa bad")
    check("인증", "sub에 빈칸", "Bearer dev-qa bad", r, 401)
    r = curl("GET", "/api/prep/today", auth="Basic qa-a")
    check("인증", "Basic 방식", "Basic qa-a", r, 401)
    r = curl("GET", "/api/prep/today", sub="qa-nobody")
    check("P01", "회원 없음", "GET /today, sub qa-nobody", r, 401, "MEMBER_NOT_FOUND", "getToday")
    r = curl("GET", "/api/prep/today", base="http://127.0.0.1:8001")
    check("인증", "서비스 직접(보조) 머리글 없음", "GET 8001/today", r, 401, "UNAUTHORIZED", "getToday")
    r = curl(
        "OPTIONS",
        "/api/prep/today",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    check(
        "인증",
        "CORS 사전 요청",
        "OPTIONS, Origin localhost:3000",
        r,
        204,
        extra=[("access-control-allow-origin: http://localhost:3000" in r.headers.lower(), "허용 출처 머리글")],
    )
    r = curl("GET", "/api/prep/plans")
    check("v1.1 경로", "listEndedPlans 토큰 없음", "GET /plans", r, 401)
    r = curl("GET", "/api/prep/plans", sub="qa-a")
    check("v1.1 경로", "listEndedPlans 안 만듦", "GET /plans", r, 405, note="v1.0 범위 밖(D-03), 서비스가 405로 막음")
    r = curl("PUT", "/api/prep/plans/1/recipes", sub="qa-a", body={})
    check("v1.1 경로", "confirmPlanRecipes 안 만듦", "PUT /plans/1/recipes", r, 404)
    r = curl("GET", "/api/prep/challenges/1/progress", sub="qa-a")
    check("v1.1 경로", "getChallengeProgress 안 만듦", "GET /challenges/1/progress", r, 404)


# =====================================================================================================
# R04 공통 보관 안내
# =====================================================================================================
def block_recipe() -> None:
    r = curl("GET", "/api/recipes/storage-guides/common")
    body = r.json or {}
    lines = body.get("lines") or body.get("guides") or []
    check(
        "R04",
        "로그인 없이",
        "GET /api/recipes/storage-guides/common",
        r,
        200,
        op="getCommonStorageGuide",
        extra=[
            (
                isinstance(lines, list) and len(lines) == 3,
                f"3줄 (실제 {len(lines) if isinstance(lines, list) else '?'})",
            )
        ],
    )
    STATE["r04"] = body
    r2 = curl("GET", "/api/recipes/storage-guides/common", sub="qa-a", headers={"X-Mealprep-User-Sub": "qa-b"})
    check(
        "R04",
        "토큰·위조 머리글 붙여도 같음",
        "Bearer + X-Mealprep-User-Sub",
        r2,
        200,
        op="getCommonStorageGuide",
        extra=[(r2.json == body, "본문 같음")],
    )
    r = curl("POST", "/api/recipes/storage-guides/common", body={})
    check("R04", "POST", "POST 같은 경로", r, 405, note="진입점이 GET·HEAD만 받음")
    r = curl("GET", "/api/recipes/storage-guides/common?refs=abc&x=1")
    check("R04", "모르는 질의 붙임", "?refs=abc&x=1", r, 200, op="getCommonStorageGuide")
    r = curl("GET", "/api/recipes")
    check("v1.1 경로", "listRecipes 안 만듦", "GET /api/recipes", r, 404)
    r = curl("GET", "/api/recipes/rcp-001")
    check("v1.1 경로", "getRecipe 안 만듦", "GET /api/recipes/rcp-001", r, 404)
    r = curl("GET", "/api/recipes/storage-guides/common", base="http://127.0.0.1:8000")
    check("R04", "서비스 직접(보조)", "GET 8000", r, 200, op="getCommonStorageGuide")


# =====================================================================================================
# P06 판 시작 (+ 회원 만들기) 입력 검사
# =====================================================================================================
def block_start_plan() -> None:
    sub = "qa-a"
    path = "/api/prep/plans"
    base = start_body([D(0), D(1), D(2)])
    cases: list[tuple[str, Any, str | None, str | None]] = [
        ("멱등 키 없음", base, None, "VALIDATION_ERROR"),
        ("멱등 키 7자", base, "abcdefg", "VALIDATION_ERROR"),
        ("멱등 키 65자", base, "a" * 65, "VALIDATION_ERROR"),
        ("멱등 키 밑줄·느낌표", base, "abc_def!xyz", "VALIDATION_ERROR"),
        ("첫 가입 동의 없음", start_body([D(0)], consent=False), "new", "CONSENT_REQUIRED"),
        (
            "14세 확인 false",
            {**base, "consent": {"over14Confirmed": False, "privacyPolicyVersion": "2026-12-01"}},
            "new",
            None,
        ),
        (
            "처리방침 판 빈 글",
            {**base, "consent": {"over14Confirmed": True, "privacyPolicyVersion": ""}},
            "new",
            "VALIDATION_ERROR",
        ),
        (
            "처리방침 판 21자",
            {**base, "consent": {"over14Confirmed": True, "privacyPolicyVersion": "x" * 21}},
            "new",
            "VALIDATION_ERROR",
        ),
        ("먹을 날 0개", start_body([]), "new", None),
        ("먹을 날 15개", start_body([D(i) for i in range(15)]), "new", "OUT_OF_RANGE"),
        ("먹을 날 겹침", start_body([D(0), D(0)]), "new", "VALIDATION_ERROR"),
        ("없는 날짜 13월", start_body(["2026-13-01"]), "new", "VALIDATION_ERROR"),
        ("없는 날짜 2/30", start_body(["2027-02-30"]), "new", "VALIDATION_ERROR"),
        ("날짜를 숫자로", start_body([20261214]), "new", "VALIDATION_ERROR"),
        ("날짜 모양 2026/12/14", start_body([D(0).replace("-", "/")]), "new", "VALIDATION_ERROR"),
        ("확정 통 수 0", start_body([D(0)], count=0), "new", "OUT_OF_RANGE"),
        ("확정 통 수 29", start_body([D(0)], count=29), "new", "OUT_OF_RANGE"),
        ("확정 통 수 -1", start_body([D(0)], count=-1), "new", "OUT_OF_RANGE"),
        ("확정 통 수 2.5", {**base, "confirmedContainerCount": 2.5}, "new", "VALIDATION_ERROR"),
        ("확정 통 수 3.0", {**base, "confirmedContainerCount": 3.0}, "new", "VALIDATION_ERROR"),
        ('확정 통 수 글자 "3"', {**base, "confirmedContainerCount": "3"}, "new", "VALIDATION_ERROR"),
        ("확정 통 수 null", {**base, "confirmedContainerCount": None}, "new", "VALIDATION_ERROR"),
        (
            "확정 통 수 빠짐",
            {k_: v for k_, v in base.items() if k_ != "confirmedContainerCount"},
            "new",
            "VALIDATION_ERROR",
        ),
        ("제안 통 수 29", {**base, "suggestedContainerCount": 29}, "new", "OUT_OF_RANGE"),
        ("안내 규칙 0", {**base, "guideRuleNo": 0}, "new", "OUT_OF_RANGE"),
        ("안내 규칙 6", {**base, "guideRuleNo": 6}, "new", "OUT_OF_RANGE"),
        ("1통 지름길 true (v1.1)", {**base, "oneContainerShortcut": True}, "new", "VALIDATION_ERROR"),
        ("모르는 칸 memo", {**base, "memo": "x"}, "new", "VALIDATION_ERROR"),
    ]
    for case, body, key, code in cases:
        r = curl("POST", path, sub=sub, body=body, key=(k("s") if key == "new" else key))
        check(
            "P06",
            case,
            "POST /plans",
            r,
            400,
            code,
            "startPlan",
            note="" if code else f"code {r.code} (형식·범위 어느 쪽이든 400)",
        )
    r = curl("POST", path, sub=sub, raw='{"mealDates": [', key=k("s"))
    check("P06", "JSON 깨짐", "본문 '{\"mealDates\": ['", r, 400, "VALIDATION_ERROR", "startPlan")
    r = curl("POST", path, sub=sub, raw="", key=k("s"))
    check("P06", "본문 없음", "빈 본문", r, 400, "VALIDATION_ERROR", "startPlan")
    r = curl("POST", path, sub=sub, raw="[]", key=k("s"))
    check("P06", "본문이 목록", "[]", r, 400, "VALIDATION_ERROR", "startPlan")
    check(
        "P06",
        "400 뒤 회원 안 생김",
        "DB members qa-a",
        Response(200 if member_count(sub) == 0 else 500, ""),
        200,
        note=f"회원 {member_count(sub)}명",
    )

    # 정상
    key = k("start-a")
    body = fixture("start-plan")
    r = curl("POST", path, sub=sub, body=body, key=key)
    j = r.json or {}
    check(
        "P06",
        "정상 첫 판(오늘 ~ 모레, 3통)",
        "fixture start-plan.json",
        r,
        201,
        op="startPlan",
        extra=[
            (j.get("memberCreated") is True, "memberCreated true"),
            (j.get("startDate") == D(0), "startDate 오늘"),
            (j.get("alreadyApplied") is False, "alreadyApplied false"),
            (j.get("previousPlanId") is None, "previousPlanId null"),
        ],
    )
    STATE["planA"] = j.get("planId")
    r = curl("POST", path, sub=sub, body=body, key=key)
    j2 = r.json or {}
    check(
        "P06",
        "같은 키 다시",
        "같은 키·같은 본문",
        r,
        200,
        op="startPlan",
        extra=[
            (j2.get("planId") == STATE["planA"], "같은 planId"),
            (j2.get("alreadyApplied") is True, "alreadyApplied"),
        ],
    )
    r = curl("POST", path, sub=sub, body=start_body([D(0)], count=1), key=key)
    j3 = r.json or {}
    check(
        "P06",
        "같은 키·다른 본문",
        "같은 키, 먹을 날 1개",
        r,
        200,
        op="startPlan",
        extra=[(j3.get("planId") == STATE["planA"], "첫 결과 그대로")],
        note="처음 결과를 돌려줌(새 판 안 만듦)",
    )
    r = curl("POST", path, sub=sub, body=body, key=k("s"))
    check(
        "P06",
        "진행 중 판 있는데 다른 키",
        "다른 키",
        r,
        409,
        "PLAN_IN_PROGRESS_EXISTS",
        "startPlan",
        extra=[
            (
                ((r.json or {}).get("context") or {}).get("inProgressPlanId") == STATE["planA"],
                "context.inProgressPlanId",
            )
        ],
    )
    r = curl("POST", path, sub="qa-i", body=start_body([D(0)], count=1), key=key)
    j4 = r.json or {}
    check(
        "P06",
        "남이 쓴 멱등 키를 다른 회원이 씀",
        "qa-i, qa-a 첫 판 키",
        r,
        201,
        op="startPlan",
        extra=[(j4.get("planId") not in (None, STATE["planA"]), f"qa-a 판이 아닌 새 판 (실제 {j4.get('planId')})")],
    )
    plans = int(sql_value("select count(*) from prep.plans p join prep.members m using(member_id) where m.sub='qa-a'"))
    check("P06", "qa-a 판 수", "DB", Response(200 if plans == 1 else 500, ""), 200, note=f"판 {plans}개")

    # 다른 회원들
    r = curl("POST", path, sub="qa-b", body=start_body([D(3), D(1)], count=1), key=k("s"))
    j = r.json or {}
    check(
        "P06",
        "먹을 날 차례 뒤섞임·띄엄띄엄(내일·사흘 뒤)",
        "qa-b [D+3, D+1], 1통",
        r,
        201,
        op="startPlan",
        extra=[(j.get("startDate") == D(1), f"startDate 가장 이른 날 {D(1)} (실제 {j.get('startDate')})")],
    )
    STATE["planB"] = j.get("planId")
    r = curl("POST", path, sub="qa-e", body=start_body([D(i) for i in range(14)], count=28), key=k("s"))
    check("P06", "경계 최대: 14일·28통", "qa-e", r, 201, op="startPlan")
    STATE["planE"] = (r.json or {}).get("planId")
    r = curl("POST", path, sub="qa-g", body=start_body([D(0)], count=1), key=k("s"))
    check("P06", "경계 최소: 1일·1통", "qa-g", r, 201, op="startPlan")
    STATE["planG"] = (r.json or {}).get("planId")
    long_sub = "qa-" + "x" * 62
    r = curl("POST", path, sub=long_sub, body=start_body([D(0)]), key=k("s"))
    check(
        "P06",
        "sub 65자(진입점은 128자까지 통과)",
        "Bearer dev-(65자)",
        r,
        401,
        "UNAUTHORIZED",
        note=f"2차: B-2 고침 기대 401 UNAUTHORIZED (yaml Unauthorized·dev-plan 10-3·ADR-010). 실제 {r.status} {r.code}",
    )
    STATE["long_sub_status"] = r.status

    # 동시 요청
    sub_f = "qa-f"
    rs = concurrent([lambda: curl("POST", path, sub=sub_f, body=start_body([D(0)]), key=k("cf")) for _ in range(2)])
    statuses = sorted(x.status for x in rs)
    n_members = member_count(sub_f)
    n_plans = int(
        sql_value(f"select count(*) from prep.plans p join prep.members m using(member_id) where m.sub='{sub_f}'")
    )
    check(
        "P06",
        "새 회원 동시 2번(다른 키)",
        "qa-f 동시",
        Response(statuses[0], ""),
        statuses[0],
        extra=[
            (statuses == [201, 409], f"201·409 (실제 {statuses})"),
            (n_members == 1, f"회원 1 (실제 {n_members})"),
            (n_plans == 1, f"판 1 (실제 {n_plans})"),
        ],
        note="코드 " + ",".join(str(x.code) for x in rs),
    )
    sub_h = "qa-h"
    same = k("ch")
    rs = concurrent([lambda: curl("POST", path, sub=sub_h, body=start_body([D(0)]), key=same) for _ in range(2)])
    statuses = sorted(x.status for x in rs)
    ids = {(x.json or {}).get("planId") for x in rs}
    n_plans = int(
        sql_value(f"select count(*) from prep.plans p join prep.members m using(member_id) where m.sub='{sub_h}'")
    )
    check(
        "P06",
        "새 회원 동시 2번(같은 키)",
        "qa-h 동시",
        Response(statuses[0], ""),
        statuses[0],
        extra=[
            (statuses == [200, 201], f"201·200 (실제 {statuses})"),
            (len(ids) == 1, f"같은 planId (실제 {ids})"),
            (n_plans == 1, f"판 1 (실제 {n_plans})"),
        ],
        note="코드 " + ",".join(str(x.code) for x in rs),
    )


# =====================================================================================================
# 위조 머리글
# =====================================================================================================
def block_forgery() -> None:
    plan_b = STATE["planB"]
    for name in ("X-Mealprep-User-Sub", "x-mealprep-user-sub", "X_Mealprep_User_Sub"):
        r = curl("GET", "/api/prep/today", sub="qa-b", headers={name: "qa-a"})
        pid = (r.json or {}).get("planId")
        check(
            "위조 머리글",
            f"{name}: qa-a + 토큰 qa-b",
            "GET /today",
            r,
            200,
            op="getToday",
            extra=[(pid == plan_b, f"qa-b 판({plan_b})만 보임 (실제 {pid})")],
        )
    r = curl("GET", "/api/prep/today", headers={"X-Mealprep-User-Sub": "qa-a"})
    check("위조 머리글", "토큰 없이 머리글만", "X-Mealprep-User-Sub: qa-a", r, 401)
    r = curl("GET", "/api/prep/today", sub="qa-b", headers={"X-Mealprep-User-Groups": "admin"})
    check("위조 머리글", "그룹 머리글 위조", "X-Mealprep-User-Groups: admin", r, 200, op="getToday")


# =====================================================================================================
# P03 판 짜기 안내
# =====================================================================================================
def block_plan_guide() -> None:
    r = curl("GET", "/api/prep/plan-guide", sub="qa-nobody")
    j0 = r.json or {}
    check(
        "P03",
        "회원 없음(가입 전)",
        "GET /plan-guide",
        r,
        200,
        op="getPlanGuide",
        extra=[
            (j0.get("guideRuleNo") == 1, f"규칙 1 (실제 {j0.get('guideRuleNo')})"),
            (
                j0.get("baseContainerCount") is None and j0.get("inProgressPlanId") is None,
                "기준 통 수·진행 중 판 null",
            ),
            (member_count("qa-nobody") == 0, "회원 만들지 않음"),
        ],
        note="2차: D-42 회원 없음 → 200 규칙 1 (1차 기대 401)",
    )
    r = curl("GET", "/api/prep/plan-guide", sub="qa-a")
    j = r.json or {}
    ranges = j.get("ranges") or {}
    check(
        "P03",
        "첫 판 진행 중",
        "qa-a",
        r,
        200,
        op="getPlanGuide",
        extra=[
            (j.get("guideRuleNo") == 1, "규칙 1"),
            (j.get("inProgressPlanId") == STATE["planA"], "진행 중 판 번호"),
            (ranges.get("mealDays") == {"min": 1, "max": 14}, "먹을 날 1 ~ 14"),
            (ranges.get("containerCount") == {"min": 1, "max": 28}, "통 1 ~ 28"),
        ],
    )


# =====================================================================================================
# P07 내 메뉴
# =====================================================================================================
def block_my_menu() -> None:
    plan = STATE["planA"]
    path = f"/api/prep/plans/{plan}/my-menus"
    for case, body, code in [
        ("이름 빈 글", {"name": ""}, "OUT_OF_RANGE"),
        ("이름 빈칸만", {"name": "   "}, "OUT_OF_RANGE"),
        ("이름 21자", {"name": "가" * 21}, "OUT_OF_RANGE"),
        ("이름 숫자", {"name": 123}, "VALIDATION_ERROR"),
        ("이름 null", {"name": None}, "VALIDATION_ERROR"),
        ("이름 빠짐", {}, "VALIDATION_ERROR"),
        ("건강 정보 칸 붙임", {"name": "볶음밥", "calories": 500}, "VALIDATION_ERROR"),
    ]:
        r = curl("POST", path, sub="qa-a", body=body, key=k("m"))
        check(
            "P07",
            case,
            f"POST /plans/{{A}}/my-menus {json.dumps(body, ensure_ascii=False)[:30]}",
            r,
            400,
            code,
            "addMyMenu",
            note="" if r.code == code else f"code {r.code}",
        )
    key = k("m")
    r = curl("POST", path, sub="qa-a", body={"name": "가" * 20}, key=key)
    check(
        "P07",
        "이름 20자(경계)",
        "20자",
        r,
        201,
        op="addMyMenu",
        extra=[((r.json or {}).get("storageInfo") == "UNVERIFIED", "보관 확인 안 됨")],
    )
    STATE["menu1"] = (r.json or {}).get("myMenuId")
    r = curl("POST", path, sub="qa-a", body={"name": "가" * 20}, key=key)
    check(
        "P07",
        "같은 키 다시",
        "같은 키",
        r,
        200,
        op="addMyMenu",
        extra=[
            ((r.json or {}).get("myMenuId") == STATE["menu1"], "같은 번호"),
            ((r.json or {}).get("alreadyApplied") is True, "alreadyApplied"),
        ],
    )
    body = fixture("add-my-menu")
    r = curl("POST", path, sub="qa-a", body=body, key=k("m"))
    check(
        "P07",
        "앞뒤 빈칸 다듬기",
        "fixture add-my-menu.json '  김치볶음밥  '",
        r,
        201,
        op="addMyMenu",
        extra=[((r.json or {}).get("name") == "김치볶음밥", f"이름 다듬음 (실제 {(r.json or {}).get('name')!r})")],
    )
    STATE["menu2"] = (r.json or {}).get("myMenuId")
    r = curl("POST", path, sub="qa-a", body={"name": " " + "나" * 20 + " "}, key=k("m"))
    check("P07", "빈칸 빼면 20자(앞뒤 빈칸 포함 22자)", "' 나x20 '", r, 201, op="addMyMenu")
    r = curl("POST", path, sub="qa-a", body={"name": "🍱도시락"}, key=k("m"))
    check("P07", "그림 글자 포함", "'🍱도시락'", r, 201, op="addMyMenu")
    r = curl("POST", path, sub="qa-a", body={"name": "x"})
    check("P07", "멱등 키 없음", "키 없음", r, 400, "VALIDATION_ERROR", "addMyMenu")
    r = curl("POST", f"/api/prep/plans/{STATE['planB']}/my-menus", sub="qa-a", body={"name": "남의판"}, key=k("m"))
    check("P07", "남의 판", "qa-a → qa-b 판", r, 404, "PLAN_NOT_FOUND", "addMyMenu")
    r = curl("POST", "/api/prep/plans/999999999/my-menus", sub="qa-a", body={"name": "x"}, key=k("m"))
    check("P07", "없는 판", "planId 999999999", r, 404, "PLAN_NOT_FOUND", "addMyMenu")
    r = curl("POST", "/api/prep/plans/0/my-menus", sub="qa-a", body={"name": "x"}, key=k("m"))
    check("P07", "판 번호 0", "planId 0", r, 400, "VALIDATION_ERROR", "addMyMenu")
    r = curl("POST", "/api/prep/plans/abc/my-menus", sub="qa-a", body={"name": "x"}, key=k("m"))
    check("P07", "판 번호 글자", "planId abc", r, 400, "VALIDATION_ERROR", "addMyMenu")
    r = curl("POST", "/api/prep/plans/99999999999999999999/my-menus", sub="qa-a", body={"name": "x"}, key=k("m"))
    check(
        "P07",
        "판 번호 int64 넘음",
        "planId 20자리",
        r,
        400,
        "VALIDATION_ERROR",
        note=f"2차: B-3 고침 기대 400 VALIDATION_ERROR. 실제 {r.status} {r.code}",
    )
    r = curl("POST", f"/api/prep/plans/{STATE['planB']}/my-menus", sub="qa-b", body={"name": "qa-b 메뉴"}, key=k("m"))
    check("P07", "qa-b 자기 판", "qa-b", r, 201, op="addMyMenu")
    STATE["menuB"] = (r.json or {}).get("myMenuId")


# =====================================================================================================
# P09 만든 통 기록
# =====================================================================================================
def block_record_containers() -> None:
    plan = STATE["planA"]
    path = f"/api/prep/plans/{plan}/containers"

    def cont(n: int, order: int | None = None) -> list[dict[str, Any]]:
        return [{"containerId": i, "mealDayOrder": order or min(i, 3)} for i in range(1, n + 1)]

    cases: list[tuple[str, Any, str | None]] = [
        ("통 수 0·빈 목록", {"containerCount": 0, "containers": []}, "OUT_OF_RANGE"),
        ("통 수 29", {"containerCount": 29, "containers": cont(29, 1)}, "OUT_OF_RANGE"),
        ("통 수와 목록 수 다름(3 vs 2)", {"containerCount": 3, "containers": cont(2)}, None),
        (
            "통 번호 겹침 1,1,2",
            {
                "containerCount": 3,
                "containers": [
                    {"containerId": 1, "mealDayOrder": 1},
                    {"containerId": 1, "mealDayOrder": 1},
                    {"containerId": 2, "mealDayOrder": 2},
                ],
            },
            None,
        ),
        (
            "통 번호 빠짐 1,2,4",
            {
                "containerCount": 3,
                "containers": [
                    {"containerId": 1, "mealDayOrder": 1},
                    {"containerId": 2, "mealDayOrder": 2},
                    {"containerId": 4, "mealDayOrder": 3},
                ],
            },
            None,
        ),
        ("통 번호 0", {"containerCount": 1, "containers": [{"containerId": 0, "mealDayOrder": 1}]}, None),
        (
            "먹을 날 순서 4(판은 3일)",
            {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 4}]},
            None,
        ),
        ("먹을 날 순서 0", {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 0}]}, None),
        (
            "남의 판 내 메뉴 번호",
            {
                "containerCount": 1,
                "containers": [{"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": STATE["menuB"]}}],
            },
            "OUT_OF_RANGE",
        ),
        (
            "없는 내 메뉴 번호",
            {
                "containerCount": 1,
                "containers": [{"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": 999999999}}],
            },
            "OUT_OF_RANGE",
        ),
        (
            "레시피 메뉴(v1.1)",
            {
                "containerCount": 1,
                "containers": [
                    {
                        "containerId": 1,
                        "mealDayOrder": 1,
                        "menu": {"recipeId": "rcp-001", "recipeVersion": 1, "recipeName": "카레"},
                    }
                ],
            },
            "VALIDATION_ERROR",
        ),
        ('통 수 글자 "3"', {"containerCount": "3", "containers": cont(3)}, "VALIDATION_ERROR"),
        ("통 수 2.5", {"containerCount": 2.5, "containers": cont(2)}, "VALIDATION_ERROR"),
        ("통 수 빠짐", {"containers": cont(3)}, "VALIDATION_ERROR"),
    ]
    for case, body, code in cases:
        r = curl("POST", path, sub="qa-a", body=body, key=k("c"))
        check(
            "P09",
            case,
            "POST /plans/{A}/containers",
            r,
            400,
            code,
            "recordContainers",
            note="" if code else f"code {r.code}",
        )
    rows = sql_value(f"select count(*) from prep.containers where plan_id={plan}")
    check("P09", "400 뒤 통 0개", "DB", Response(200 if rows == "0" else 500, ""), 200, note=f"통 {rows}")

    body = fixture("record-containers", MENU1=STATE["menu1"], MENU2=STATE["menu2"])
    key = k("c")
    r = curl("POST", path, sub="qa-a", body=body, key=key)
    j = r.json or {}
    prog = j.get("progress") or {}
    check(
        "P09",
        "정상 3통(내 메뉴 2개)",
        "fixture record-containers.json",
        r,
        201,
        op="recordContainers",
        extra=[(prog == {"madeCount": 3, "eatenCount": 0, "remainingCount": 3}, f"진행 3/0/3 (실제 {prog})")],
    )
    r = curl("POST", path, sub="qa-a", body=body, key=key)
    check(
        "P09",
        "같은 키 다시",
        "같은 키",
        r,
        200,
        op="recordContainers",
        extra=[((r.json or {}).get("alreadyApplied") is True, "alreadyApplied")],
    )
    r = curl("POST", path, sub="qa-a", body=body, key=k("c"))
    ctx = (r.json or {}).get("context") or {}
    check(
        "P09",
        "다른 키 다시(다른 기기)",
        "다른 키",
        r,
        409,
        "CONTAINERS_ALREADY_RECORDED",
        "recordContainers",
        extra=[(len(ctx.get("containers") or []) == 3, "context 통 3개")],
    )
    r = curl("POST", path, sub="qa-b", body=body, key=k("c"))
    check("P09", "남의 판", "qa-b → A", r, 404, "PLAN_NOT_FOUND", "recordContainers")
    r = curl(
        "POST",
        f"/api/prep/plans/{STATE['planB']}/containers",
        sub="qa-b",
        body={
            "containerCount": 1,
            "containers": [{"containerId": 1, "mealDayOrder": 2, "menu": {"myMenuId": STATE["menuB"]}}],
        },
        key=k("c"),
    )
    check("P09", "경계 최소 1통(먹을 날 2일 판)", "qa-b", r, 201, op="recordContainers")
    r = curl(
        "POST",
        f"/api/prep/plans/{STATE['planE']}/containers",
        sub="qa-e",
        body={
            "containerCount": 28,
            "containers": [{"containerId": i, "mealDayOrder": (i - 1) // 2 + 1} for i in range(1, 29)],
        },
        key=k("c"),
    )
    check(
        "P09",
        "경계 최대 28통(14일)",
        "qa-e",
        r,
        201,
        op="recordContainers",
        extra=[(((r.json or {}).get("progress") or {}).get("madeCount") == 28, "만든 통 28")],
    )


# =====================================================================================================
# P10 통 수 고치기
# =====================================================================================================
def block_adjust() -> None:
    plan = STATE["planA"]
    path = f"/api/prep/plans/{plan}/containers"
    r = curl(
        "PATCH", f"/api/prep/plans/{STATE['planG']}/containers", sub="qa-g", body={"containerCount": 2}, key=k("a")
    )
    check("P10", "통 기록 전 판", "qa-g", r, 409, "CONTAINERS_NOT_RECORDED", "adjustContainerCount")
    for case, body, code in [
        ("0통", {"containerCount": 0}, "OUT_OF_RANGE"),
        ("29통", {"containerCount": 29}, "OUT_OF_RANGE"),
        ('글자 "4"', {"containerCount": "4"}, "VALIDATION_ERROR"),
        ("빈 본문", {}, "VALIDATION_ERROR"),
    ]:
        r = curl("PATCH", path, sub="qa-a", body=body, key=k("a"))
        check("P10", case, "PATCH /plans/{A}/containers", r, 400, code, "adjustContainerCount")
    r = curl("PATCH", path, sub="qa-a", body={"containerCount": 4})
    check("P10", "멱등 키 없음", "키 없음", r, 400, "VALIDATION_ERROR", "adjustContainerCount")
    r = curl("PATCH", path, sub="qa-a", body={"containerCount": 3}, key=k("a"))
    ids = [c["containerId"] for c in (r.json or {}).get("containers", [])]
    check("P10", "같은 통 수", "3 → 3", r, 200, op="adjustContainerCount", extra=[(ids == [1, 2, 3], f"통 {ids}")])
    key = k("a")
    body = fixture("adjust-container-count")
    r = curl("PATCH", path, sub="qa-a", body=body, key=key)
    j = r.json or {}
    conts = j.get("containers", [])
    ids = [c["containerId"] for c in conts]
    check(
        "P10",
        "늘림 3 → 5",
        "fixture adjust-container-count.json",
        r,
        200,
        op="adjustContainerCount",
        extra=[
            (ids == [1, 2, 3, 4, 5], f"통 {ids}"),
            (all(c["mealDayOrder"] == 3 for c in conts if c["containerId"] > 3), "새 통은 마지막 먹을 날"),
        ],
    )
    r = curl("PATCH", path, sub="qa-a", body=body, key=key)
    check(
        "P10",
        "같은 키 다시",
        "같은 키",
        r,
        200,
        op="adjustContainerCount",
        extra=[((r.json or {}).get("alreadyApplied") is True, "alreadyApplied")],
    )
    r = curl("PATCH", path, sub="qa-a", body={"containerCount": 4}, key=k("a"))
    ids = [c["containerId"] for c in (r.json or {}).get("containers", [])]
    check(
        "P10",
        "줄임 5 → 4",
        "큰 번호부터 지움",
        r,
        200,
        op="adjustContainerCount",
        extra=[(ids == [1, 2, 3, 4], f"통 {ids}")],
    )
    r = curl("PATCH", path, sub="qa-a", body={"containerCount": 5}, key=k("a"))
    ids = [c["containerId"] for c in (r.json or {}).get("containers", [])]
    check(
        "P10",
        "다시 늘림 4 → 5",
        "지운 5번 재사용 안 함",
        r,
        200,
        op="adjustContainerCount",
        extra=[(ids == [1, 2, 3, 4, 6], f"통 {ids}")],
    )
    r = curl(
        "PATCH", f"/api/prep/plans/{STATE['planE']}/containers", sub="qa-e", body={"containerCount": 29}, key=k("a")
    )
    check("P10", "28통 판에서 29", "qa-e", r, 400, "OUT_OF_RANGE", "adjustContainerCount")
    r = curl("PATCH", path, sub="qa-b", body={"containerCount": 2}, key=k("a"))
    check("P10", "남의 판", "qa-b → A", r, 404, "PLAN_NOT_FOUND", "adjustContainerCount")


# =====================================================================================================
# P11 통 상태 바꾸기 (A 판: 1,2,3,4,6)
# =====================================================================================================
def block_status() -> None:
    plan = STATE["planA"]
    t_first = iso_now()
    key = k("p")
    r = press("qa-a", plan, 1, "EATEN", at=t_first, key=key)
    j = r.json or {}
    check(
        "P11",
        "1번 먹음(제때)",
        "fixture change-container-status.json 모양",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("progress") == {"madeCount": 5, "eatenCount": 1, "remainingCount": 4}, f"진행 {j.get('progress')}"),
            (j.get("lateCheck") is False, "lateCheck false"),
            (j.get("alreadyApplied") is False, "처음 반영"),
        ],
    )
    r = press("qa-a", plan, 1, "EATEN", at=t_first, key=key)
    check(
        "P11",
        "같은 키 다시",
        "같은 키",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            ((r.json or {}).get("alreadyApplied") is True, "alreadyApplied"),
            (history_count(plan, 1) == 1, "이력 1줄"),
        ],
    )
    r = press("qa-a", plan, 1, "EATEN")
    check(
        "P11",
        "다른 키 같은 상태(두 번 누름)",
        "다른 키",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            ((r.json or {}).get("alreadyApplied") is True, "alreadyApplied"),
            (history_count(plan, 1) == 1, "이력 1줄"),
        ],
    )
    older = sql_value(
        f"select to_char((started_at + interval '1 second') at time zone 'Asia/Seoul', "
        f"'YYYY-MM-DD\"T\"HH24:MI:SS+09:00') from prep.plans where plan_id={plan}"
    )
    r = press("qa-a", plan, 1, "NOT_EATEN", at=older)
    check(
        "P11",
        "더 이른 누른 시각(뒤늦게 도착한 옛 체크)",
        f"1번 NOT_EATEN, 판 시작 1초 뒤 {older}",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            ((r.json or {}).get("alreadyApplied") is True, "바뀜 없음"),
            (((r.json or {}).get("container") or {}).get("status") == "EATEN", "먹음 유지"),
        ],
    )
    r = press("qa-a", plan, 2, "NOT_EATEN")
    check("P11", "2번 못 먹음", "", r, 200, op="changeContainerStatus")
    r = press("qa-a", plan, 3, "DISCARDED_SPOILED")
    j = r.json or {}
    check(
        "P11",
        "3번 상해서 버림",
        "",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (
                j.get("progress") == {"madeCount": 5, "eatenCount": 1, "remainingCount": 2},
                f"진행 {j.get('progress')} (버림은 분자 아님)",
            )
        ],
    )
    r = press("qa-a", plan, 2, "UNDECIDED", method="CORRECTION")
    check(
        "P11",
        "2번 되돌리기",
        "UNDECIDED·CORRECTION",
        r,
        200,
        op="changeContainerStatus",
        extra=[(((r.json or {}).get("progress") or {}).get("remainingCount") == 3, "남은 3")],
    )
    future = kst(T + timedelta(days=1), 12, 0)
    r = press("qa-a", plan, 4, "EATEN", at=future)
    pressed = sql_value(
        f"select pressed_at > now() from prep.container_status_histories where plan_id={plan} and container_id=4"
    )
    check(
        "P11",
        "미래 누른 시각(내일 12:00)",
        "4번",
        r,
        200,
        op="changeContainerStatus",
        extra=[(pressed == "f", "받은 시각으로 남김")],
    )
    bad = [
        ("새 상태 ATE", {"newStatus": "ATE"}),
        ("새 상태 소문자 eaten", {"newStatus": "eaten"}),
        ("방법 LATER", {"method": "LATER"}),
        ("방법 PLAN_END_FILL(서버 전용)", {"method": "PLAN_END_FILL"}),
        ("누른 시각 시간대 없음", {"pressedAt": kst(T, 12, 0)[:19]}),
        ("누른 시각 숫자", {"pressedAt": 1765681200}),
        ("누른 시각 날짜만", {"pressedAt": D(0)}),
        ("바꿔 먹음 true(v1.1)", {"swapped": True}),
        ("연 안내 번호(v1.1)", {"openedGuideId": "g-1"}),
        ("모르는 칸", {"memo": "x"}),
    ]
    for case, patch in bad:
        body = {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso_now(), **patch}
        r = curl("POST", f"/api/prep/plans/{plan}/containers/6/status-changes", sub="qa-a", body=body, key=k("p"))
        check("P11", case, "6번", r, 400, "VALIDATION_ERROR", "changeContainerStatus")
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/containers/6/status-changes",
        sub="qa-a",
        body={"method": "AT_THE_TIME", "pressedAt": iso_now()},
        key=k("p"),
    )
    check("P11", "새 상태 빠짐", "6번", r, 400, "VALIDATION_ERROR", "changeContainerStatus")
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/containers/6/status-changes",
        sub="qa-a",
        body={"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso_now()},
    )
    check("P11", "멱등 키 없음", "6번", r, 400, "VALIDATION_ERROR", "changeContainerStatus")
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/containers/2147483648/status-changes",
        sub="qa-a",
        body={"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso_now()},
        key=k("p"),
    )
    check(
        "P11",
        "통 번호 int32 넘음",
        "containerId 2147483648",
        r,
        400,
        "VALIDATION_ERROR",
        "changeContainerStatus",
        note="2차: B-3 명세 ContainerId int32 → 400 (1차 기대 404)",
    )
    r = press("qa-a", plan, 999, "EATEN")
    check("P11", "없는 통 999", "", r, 404, "CONTAINER_NOT_FOUND", "changeContainerStatus")
    r = press("qa-a", plan, 5, "EATEN")
    check("P11", "지운 통 5", "", r, 404, "CONTAINER_NOT_FOUND", "changeContainerStatus")
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/containers/0/status-changes",
        sub="qa-a",
        body={"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso_now()},
        key=k("p"),
    )
    check("P11", "통 번호 0", "", r, 400, "VALIDATION_ERROR", "changeContainerStatus")
    r = press("qa-b", plan, 1, "EATEN")
    check("P11", "남의 판", "qa-b → A", r, 404, "PLAN_NOT_FOUND", "changeContainerStatus")
    r = press("qa-g", STATE["planG"], 1, "EATEN")
    check("P11", "통 기록 전 판", "qa-g", r, 404, "CONTAINER_NOT_FOUND", "changeContainerStatus")

    # 동시 체크
    rs = concurrent([lambda: press("qa-a", plan, 6, "EATEN") for _ in range(3)])
    applied = sorted(bool((x.json or {}).get("alreadyApplied")) for x in rs)
    check(
        "P11",
        "같은 통 동시 3번(다른 키)",
        "6번 먹음 × 3",
        Response(rs[0].status, ""),
        200,
        extra=[
            (all(x.status == 200 for x in rs), f"모두 200 (실제 {[x.status for x in rs]})"),
            (applied == [False, True, True], f"반영 1·이미 반영 2 (실제 {applied})"),
            (history_count(plan, 6) == 1, f"이력 1줄 (실제 {history_count(plan, 6)})"),
        ],
    )
    same = k("pp")
    at = iso_now()
    rs = concurrent([lambda: press("qa-b", STATE["planB"], 1, "EATEN", at=at, key=same) for _ in range(3)])
    check(
        "P11",
        "같은 키 동시 3번",
        "qa-b 1번",
        Response(rs[0].status, ""),
        200,
        extra=[
            (all(x.status == 200 for x in rs), f"모두 200 (실제 {[x.status for x in rs]} {[x.code for x in rs]})"),
            (history_count(STATE["planB"], 1) == 1, f"이력 1줄 (실제 {history_count(STATE['planB'], 1)})"),
        ],
    )

    # 줄이기 막힘
    r = curl("PATCH", f"/api/prep/plans/{plan}/containers", sub="qa-a", body={"containerCount": 2}, key=k("a"))
    ctx = (r.json or {}).get("context") or {}
    check(
        "P10",
        "체크한 통보다 적게(체크 4 → 2통)",
        "1E·3D·4E·6E 체크됨",
        r,
        409,
        "BELOW_CHECKED_COUNT",
        "adjustContainerCount",
        extra=[(ctx.get("checkedCount") == 4, f"checkedCount 4 (실제 {ctx.get('checkedCount')})")],
    )
    # qa-e 28통: 28번만 체크하고 27통으로 줄이면 안 정함 통 중 가장 큰 27번을 지움 (체크한 28번은 남음)
    plan_e = STATE["planE"]
    press("qa-e", plan_e, 28, "EATEN")
    r = curl("PATCH", f"/api/prep/plans/{plan_e}/containers", sub="qa-e", body={"containerCount": 27}, key=k("a"))
    ids = [c["containerId"] for c in (r.json or {}).get("containers", [])]
    check(
        "P10",
        "줄일 때 체크한 통은 남김",
        "qa-e 28번 체크 뒤 28 → 27",
        r,
        200,
        op="adjustContainerCount",
        extra=[(27 not in ids and 28 in ids and len(ids) == 27, f"27번 지움·28번 남음 (실제 끝 {ids[-3:]})")],
    )


def block_today_calendar() -> None:
    plan = STATE["planA"]
    r = curl("GET", "/api/prep/today", sub="qa-a")
    j = r.json or {}
    snap = j.get("plan") or {}
    check(
        "P01",
        "진행 중",
        "qa-a",
        r,
        200,
        op="getToday",
        extra=[
            (j.get("status") == "IN_PROGRESS", f"status {j.get('status')}"),
            (j.get("planId") == plan, "planId"),
            (snap.get("mealDates") == [D(0), D(1), D(2)], "판 사본 먹을 날"),
            (len(snap.get("containers") or []) == len(((r.json or {}).get("plan") or {}).get("containers") or []), ""),
        ],
    )
    r = curl("GET", "/api/prep/today", sub="qa-b")
    snap = (r.json or {}).get("plan") or {}
    check(
        "P01",
        "먹을 날 뒤섞어 보낸 판",
        "qa-b",
        r,
        200,
        op="getToday",
        extra=[(snap.get("mealDates") == [D(1), D(3)], f"날짜 차례 정렬 (실제 {snap.get('mealDates')})")],
    )
    r = curl("GET", "/api/prep/today", sub="qa-g")
    check(
        "P01",
        "통 기록 전",
        "qa-g",
        r,
        200,
        op="getToday",
        extra=[((r.json or {}).get("status") == "BEFORE_RECORD", f"status {(r.json or {}).get('status')}")],
    )

    r = curl("GET", "/api/prep/calendar", sub="qa-a")
    check("P04", "기간 없이(from·to 필수)", "qa-a", r, 400, "VALIDATION_ERROR", "getCalendar")
    r = curl("GET", f"/api/prep/calendar?from={D(-7)}&to={D(7)}", sub="qa-a")
    j = r.json or {}
    check(
        "P04",
        "지난주 ~ 다음 주",
        "qa-a",
        r,
        200,
        op="getCalendar",
        extra=[
            (j.get("firstPlanStartDate") == D(0), "첫 판 시작일"),
            (j.get("recordedDates") == [D(0)], f"오늘만 {j.get('recordedDates')}"),
        ],
    )
    r = curl("GET", f"/api/prep/calendar?from={D(-181)}&to={D(0)}", sub="qa-a")
    check("P04", "26주 경계 182일", f"from {D(-181)} to {D(0)}", r, 200, op="getCalendar")
    r = curl("GET", f"/api/prep/calendar?from={D(-182)}&to={D(0)}", sub="qa-a")
    check("P04", "183일", f"from {D(-182)}", r, 400, op="getCalendar")
    r = curl("GET", f"/api/prep/calendar?from={D(1)}&to={D(0)}", sub="qa-a")
    check("P04", "from이 to보다 늦음", "", r, 400, op="getCalendar")
    r = curl("GET", "/api/prep/calendar?from=2026-13-01&to=2026-12-31", sub="qa-a")
    check("P04", "없는 날짜", "from 2026-13-01", r, 400, "VALIDATION_ERROR", "getCalendar")
    r = curl("GET", f"/api/prep/calendar?from={D(0)}", sub="qa-a")
    check("P04", "from만", "", r, 400, "VALIDATION_ERROR", "getCalendar")
    r = curl("GET", f"/api/prep/calendar?from={D(0)}&to={D(0)}", sub="qa-a")
    check(
        "P04",
        "하루",
        "from=to",
        r,
        200,
        op="getCalendar",
        extra=[((r.json or {}).get("recordedDates") == [D(0)], f"{(r.json or {}).get('recordedDates')}")],
    )
    r = curl("GET", f"/api/prep/calendar?from={D(-7)}&to={D(7)}", sub="qa-g")
    check(
        "P04",
        "기록 없는 회원",
        "qa-g",
        r,
        200,
        op="getCalendar",
        extra=[((r.json or {}).get("recordedDates") == [], "빈 목록 (남의 날 0)")],
    )
    r = curl("GET", f"/api/prep/calendar?from={D(-7)}&to={D(7)}", sub="qa-nobody")
    check("P04", "회원 없음", "", r, 401, "MEMBER_NOT_FOUND", "getCalendar")

    r = curl("GET", f"/api/prep/calendar/{D(0)}", sub="qa-a")
    conts = (r.json or {}).get("containers") or []
    statuses = sorted((c["containerId"], c["status"]) for c in conts)
    check(
        "P05",
        "오늘 기록",
        "qa-a",
        r,
        200,
        op="getCalendarDay",
        extra=[
            (statuses == [(1, "EATEN"), (3, "DISCARDED_SPOILED"), (4, "EATEN"), (6, "EATEN")], f"{statuses}"),
            (all(c["planId"] == plan for c in conts), "내 판만"),
        ],
        note="되돌린 2번은 빠짐",
    )
    STATE["p05_today"] = conts
    r = curl("GET", f"/api/prep/calendar/{D(0)}", sub="qa-g")
    check(
        "P05",
        "남의 기록 안 보임",
        "qa-g",
        r,
        200,
        op="getCalendarDay",
        extra=[((r.json or {}).get("containers") == [], "빈 목록")],
    )
    r = curl("GET", f"/api/prep/calendar/{D(-30)}", sub="qa-a")
    check(
        "P05",
        "기록 없는 날",
        "30일 전",
        r,
        200,
        op="getCalendarDay",
        extra=[((r.json or {}).get("containers") == [], "빈 목록")],
    )
    for bad in ("2027-02-30", "abc", "20261214"):
        r = curl("GET", f"/api/prep/calendar/{bad}", sub="qa-a")
        check("P05", f"날짜 모양 틀림 {bad}", "", r, 400, "VALIDATION_ERROR", "getCalendarDay")


def block_in_progress_conflicts() -> None:
    plan = STATE["planA"]
    r = curl("GET", f"/api/prep/plans/{plan}/review", sub="qa-a")
    check("P17", "진행 중 판", "qa-a", r, 409, "PLAN_IN_PROGRESS", "getPlanReview")
    r = curl("POST", f"/api/prep/plans/{plan}/blank-fills", sub="qa-a", body={"allEaten": True}, key=k("f"))
    check("P18", "진행 중 판", "", r, 409, "PLAN_IN_PROGRESS", "fillBlanks")
    r = curl(
        "POST", f"/api/prep/plans/{plan}/reflection", sub="qa-a", body={"sameReasonForAll": "SCHEDULE"}, key=k("r")
    )
    check("P19", "진행 중 판", "", r, 409, "PLAN_IN_PROGRESS", "recordReflection")
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub="qa-a")
    check("P20", "진행 중 판", "", r, 409, "PLAN_IN_PROGRESS", "getPlanResult")
    r = curl("PUT", f"/api/prep/plans/{plan}/next-schedule", sub="qa-a", body={"days": 7})
    check("P22", "진행 중 판", "", r, 409, "PLAN_IN_PROGRESS", "setNextSchedule")


def block_all_checked_end() -> None:
    """A 판: 2번까지 체크 → 모든 통 체크 → 409 ALL_CONTAINERS_CHECKED → 고침 → P01이 판 마침."""
    plan = STATE["planA"]
    r = press("qa-a", plan, 2, "EATEN")
    check(
        "P11",
        "마지막 남은 통 체크",
        "2번 먹음",
        r,
        200,
        op="changeContainerStatus",
        extra=[(((r.json or {}).get("progress") or {}).get("remainingCount") == 0, "남은 0")],
    )
    r = press("qa-a", plan, 2, "NOT_EATEN")
    check(
        "P11",
        "모든 통 체크 뒤 제때 다른 상태",
        "2번 NOT_EATEN AT_THE_TIME",
        r,
        409,
        "ALL_CONTAINERS_CHECKED",
        "changeContainerStatus",
        extra=[(bool(((r.json or {}).get("context") or {}).get("progress")), "context.progress")],
    )
    r = press("qa-a", plan, 2, "NOT_EATEN", method="CORRECTION")
    check("P11", "모든 통 체크 뒤 고치기", "2번 NOT_EATEN CORRECTION", r, 200, op="changeContainerStatus")
    r = press("qa-a", plan, 2, "UNDECIDED", method="CORRECTION")
    check("P11", "마지막 통 직후 되돌리기", "2번 UNDECIDED (판 아직 안 끝남)", r, 200, op="changeContainerStatus")
    r = press("qa-a", plan, 2, "NOT_EATEN")
    check("P11", "다시 못 먹음", "", r, 200, op="changeContainerStatus")
    r = curl("GET", "/api/prep/today", sub="qa-a")
    j = r.json or {}
    summary = j.get("planEndSummary") or {}
    check(
        "P01",
        "모든 통 체크 → 판 마침",
        "qa-a",
        r,
        200,
        op="getToday",
        extra=[
            (j.get("status") == "ENDED", f"status {j.get('status')}"),
            (summary.get("madeCount") == 5, "만든 5"),
            (summary.get("blankCount") == 0, "빈칸 0"),
            (j.get("lastPlanId") == plan, "lastPlanId"),
        ],
    )
    n = sql_value(f"select count(*) from prep.plan_results where plan_id={plan}")
    r2 = concurrent([lambda: curl("GET", "/api/prep/today", sub="qa-a") for _ in range(3)])
    n2 = sql_value(f"select count(*) from prep.plan_results where plan_id={plan}")
    check(
        "P01",
        "끝난 판 P01 동시 3번",
        "",
        Response(r2[0].status, ""),
        200,
        extra=[(n == "1" and n2 == "1", f"판 결과 1개 (실제 {n}→{n2})")],
    )
    r = press("qa-a", plan, 2, "EATEN", method="CORRECTION")
    check("P11", "판 끝 뒤 고치기", "CORRECTION", r, 409, "PLAN_ENDED", "changeContainerStatus")
    r = press("qa-a", plan, 2, "EATEN")
    check(
        "P11",
        "판 끝 뒤 제때(누른 시각 = 지금, 끝 시각 뒤)",
        "AT_THE_TIME",
        r,
        409,
        "PLAN_ENDED",
        "changeContainerStatus",
    )
    r = curl("POST", f"/api/prep/plans/{plan}/my-menus", sub="qa-a", body={"name": "끝난판"}, key=k("m"))
    check("P07", "끝난 판", "", r, 409, "PLAN_ENDED", "addMyMenu")
    r = curl("PATCH", f"/api/prep/plans/{plan}/containers", sub="qa-a", body={"containerCount": 6}, key=k("a"))
    check("P10", "끝난 판", "", r, 409, "PLAN_ENDED", "adjustContainerCount")

    r = curl("GET", f"/api/prep/plans/{plan}/review", sub="qa-a")
    j = r.json or {}
    check(
        "P17",
        "빈칸 없는 끝난 판",
        "qa-a",
        r,
        200,
        op="getPlanReview",
        extra=[
            (j.get("blankContainers") == [], "빈칸 0"),
            (
                sorted(c["containerId"] for c in j.get("reasonTargets") or []) == [2],
                f"까닭 물을 통 [2] (실제 {[c['containerId'] for c in j.get('reasonTargets') or []]})",
            ),
        ],
    )
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub="qa-a")
    j = r.json or {}
    nums = j.get("numbers") or {}
    # 손계산: 1E 2NE 3D 4E 6E → 만든 5, 먹음 3, 못 먹음 1, 버림 1, 빈칸 0, 완료율 3/5 = 0.6, 사 먹었다면 3 × 9,500
    check(
        "P20",
        "완료율 손계산(5통 중 먹음 3)",
        "qa-a",
        r,
        200,
        op="getPlanResult",
        extra=[
            (nums.get("madeCount") == 5 and nums.get("eatenCount") == 3, f"{nums}"),
            (
                nums.get("notEatenCount") == 1 and nums.get("safeDiscardCount") == 1 and nums.get("blankCount") == 0,
                "1·1·0",
            ),
            (nums.get("completionRate") == 0.6, f"0.6 (실제 {nums.get('completionRate')})"),
            (j.get("eatOutCostWon") == 28500, f"28,500원 (실제 {j.get('eatOutCostWon')})"),
            (j.get("mealDates") == [D(0), D(1), D(2)], "판 기간"),
            (
                (j.get("nextSchedule") or {}).get("minDays") == 1,
                f"2차 D-45 minDays max(1, 0) = 1 (실제 {(j.get('nextSchedule') or {}).get('minDays')})",
            ),
            (
                [m["name"] for m in j.get("menus") or []] == ["가" * 20, "김치볶음밥"],
                f"메뉴 {[m['name'] for m in j.get('menus') or []]}",
            ),
        ],
    )
    STATE["resultA"] = j


def block_reflection_a() -> None:
    plan = STATE["planA"]
    path = f"/api/prep/plans/{plan}/reflection"
    bad = [
        (
            "두 방식 함께",
            {"containerAnswers": [{"containerId": 2, "answer": "BORED"}], "sameReasonForAll": "BORED"},
            "VALIDATION_ERROR",
        ),
        ("먹음 통에 까닭", {"containerAnswers": [{"containerId": 1, "answer": "BORED"}]}, "NOT_ASKABLE_CONTAINER"),
        ("버림 통에 까닭", {"containerAnswers": [{"containerId": 3, "answer": "BORED"}]}, None),
        ("NOT_ASKED 답", {"containerAnswers": [{"containerId": 2, "answer": "NOT_ASKED"}]}, "VALIDATION_ERROR"),
        ("없는 까닭 이름", {"containerAnswers": [{"containerId": 2, "answer": "LAZY"}]}, "VALIDATION_ERROR"),
        (
            "글 칸(기타 설명)",
            {"containerAnswers": [{"containerId": 2, "answer": "OTHER", "text": "바빠서"}]},
            "VALIDATION_ERROR",
        ),
        (
            "통 번호 겹침",
            {"containerAnswers": [{"containerId": 2, "answer": "BORED"}, {"containerId": 2, "answer": "OTHER"}]},
            "VALIDATION_ERROR",
        ),
        ("없는 통 99", {"containerAnswers": [{"containerId": 99, "answer": "BORED"}]}, "NOT_ASKABLE_CONTAINER"),
        ("다 먹지 않은 판에 양 답", {"portionAnswer": "NOT_ENOUGH"}, "NOT_ASKABLE_CONTAINER"),
        ("모두 같은 까닭에 SKIPPED", {"sameReasonForAll": "SKIPPED"}, "VALIDATION_ERROR"),
    ]
    for case, body, code in bad:
        r = curl("POST", path, sub="qa-a", body=body, key=k("r"))
        exp = 400
        check("P19", case, "", r, exp, code, "recordReflection", note="" if code else f"code {r.code}")
    key = k("r")
    r = curl("POST", path, sub="qa-a", body={"sameReasonForAll": "SCHEDULE"}, key=key)
    j = r.json or {}
    std = j.get("personalStandard") or {}
    answers = sql(f"select container_id, answer from prep.container_reflections where plan_id={plan} order by 1")
    check(
        "P19",
        "모두 같은 까닭(일정)",
        "sameReasonForAll SCHEDULE",
        r,
        201,
        op="recordReflection",
        extra=[
            (answers == [["2", "SCHEDULE"], ["3", "LOOKED_SPOILED"]], f"통별 줄 {answers} (D-37)"),
            (std.get("baseplanId", std.get("basePlanId")) == plan, "기준 판"),
        ],
        note=f"standardChange {j.get('standardChange')}, 다음 판 {std.get('nextContainerCount')}통",
    )
    STATE["stdA"] = std
    r = curl("POST", path, sub="qa-a", body={"sameReasonForAll": "SCHEDULE"}, key=key)
    check(
        "P19",
        "같은 키 다시",
        "",
        r,
        200,
        op="recordReflection",
        extra=[((r.json or {}).get("alreadyApplied") is True, "alreadyApplied")],
    )
    r = curl("POST", path, sub="qa-a", body={"sameReasonForAll": "BORED"}, key=k("r"))
    check("P19", "다른 키로 또", "", r, 409, "ALREADY_ANSWERED", "recordReflection")
    r = curl("GET", f"/api/prep/plans/{plan}/review", sub="qa-a")
    ex = (r.json or {}).get("existingAnswers") or {}
    check(
        "P17",
        "답한 뒤 다시 보기",
        "",
        r,
        200,
        op="getPlanReview",
        extra=[(len(ex.get("containerAnswers") or []) >= 1, f"이미 남긴 답 {ex}")],
    )
    r = curl("GET", "/api/prep/plan-guide", sub="qa-a")
    j = r.json or {}
    check(
        "P03",
        "끝난 뒤 나만의 기준",
        "qa-a",
        r,
        200,
        op="getPlanGuide",
        extra=[
            (j.get("guideRuleNo") == 2, f"규칙 2 (실제 {j.get('guideRuleNo')})"),
            (
                j.get("baseContainerCount") == std.get("nextContainerCount"),
                f"기준 통 수 = P19 값 {std.get('nextContainerCount')}",
            ),
            (j.get("inProgressPlanId") is None, "진행 중 없음"),
        ],
    )


def block_all_eaten_b() -> None:
    """B 판(1통): 먹음 → P01 마침 → 양 '모자랐음' → 기준 = 만든 통 + 1 = 2 → P03 규칙 3·기준 2 (D-36)."""
    plan = STATE["planB"]
    r = curl("GET", "/api/prep/today", sub="qa-b")
    check(
        "P01",
        "1통 다 먹음 → 판 마침(먹을 날 남았어도)",
        "qa-b",
        r,
        200,
        op="getToday",
        extra=[((r.json or {}).get("status") == "ENDED", f"status {(r.json or {}).get('status')}")],
    )
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/reflection",
        sub="qa-b",
        body={"containerAnswers": [], "portionAnswer": "NOT_ENOUGH"},
        key=k("r"),
    )
    std = (r.json or {}).get("personalStandard") or {}
    check(
        "P19",
        "다 먹은 판 양 모자랐음",
        "qa-b",
        r,
        201,
        op="recordReflection",
        extra=[(std.get("nextContainerCount") == 2, f"다음 판 2통 (실제 {std.get('nextContainerCount')})")],
    )
    r = curl("GET", "/api/prep/plan-guide", sub="qa-b")
    j = r.json or {}
    check(
        "P03",
        "모자랐음 뒤 안내",
        "qa-b",
        r,
        200,
        op="getPlanGuide",
        extra=[
            (j.get("guideRuleNo") == 3, f"규칙 3 (실제 {j.get('guideRuleNo')})"),
            (j.get("baseContainerCount") == 2, f"기준 2, +1 두 번 안 함 (실제 {j.get('baseContainerCount')})"),
        ],
    )
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub="qa-b")
    j = r.json or {}
    nums = j.get("numbers") or {}
    check(
        "P20",
        "1통 다 먹음",
        "qa-b",
        r,
        200,
        op="getPlanResult",
        extra=[
            (nums.get("completionRate") == 1.0, f"완료율 1.0 (실제 {nums.get('completionRate')})"),
            (j.get("cheerMessageType") == "ALL_EATEN", f"응원 {j.get('cheerMessageType')}"),
            (j.get("eatOutCostWon") == 9500, "9,500원"),
        ],
    )


def block_seed_blank() -> None:
    """시드 qa-seed-blank: D-4 ~ D-2 판, 1E 2NE 3·4 빈칸 → P01 시간 조건 마침 → 늦은 체크 → 빈칸 메우기 → 완료율."""
    sub = "qa-seed-blank"
    plan = int(
        sql_value("select plan_id from prep.plans p join prep.members m using(member_id) where m.sub='qa-seed-blank'")
    )
    STATE["planS"] = plan
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub=sub)
    check(
        "P20",
        "끝 조건 넘었지만 아직 진행 중 표시인 판",
        "qa-seed-blank",
        r,
        200,
        op="getPlanResult",
        note=f"실제 {r.status} {r.code}. P17처럼 판 끝 판정을 먼저 하는지 확인",
    )
    STATE["seed_p20_first"] = r.status
    r = curl("GET", "/api/prep/today", sub=sub)
    j = r.json or {}
    summary = j.get("planEndSummary") or {}
    check(
        "P01",
        "마지막 날 다음 날 0시 지남 → 판 마침",
        "qa-seed-blank",
        r,
        200,
        op="getToday",
        extra=[
            (j.get("status") == "ENDED", f"status {j.get('status')}"),
            (summary.get("endedDate") == D(-2), f"마친 날 {summary.get('endedDate')}"),
            (summary.get("blankCount") == 2, f"빈칸 2 (실제 {summary.get('blankCount')})"),
        ],
    )
    ended_at = sql_value(
        f"select to_char(ended_at at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI') from prep.plans where plan_id={plan}"
    )
    check(
        "P01",
        "끝 시각 = 마지막 날 다음 날 00:00",
        "DB",
        Response(200 if ended_at == f"{D(-1)} 00:00" else 500, ""),
        200,
        note=f"ended_at {ended_at} KST",
    )
    # 늦은 체크: 마지막 날 23:59에 누르고 지금 도착 (확정 마감 D-1 08:00 지남 → 최신 값에만)
    snap0 = sql(
        f"select confirmed_numbers->>'eaten_count', confirmed_numbers->>'blank_count', "
        f"latest_numbers->>'eaten_count', latest_numbers->>'blank_count' from prep.plan_results where plan_id={plan}"
    )
    r = press(sub, plan, 3, "EATEN", at=kst(T - timedelta(days=2), 23, 59))
    j = r.json or {}
    snap1 = sql(
        f"select confirmed_numbers->>'eaten_count', confirmed_numbers->>'blank_count', "
        f"latest_numbers->>'eaten_count', latest_numbers->>'blank_count' from prep.plan_results where plan_id={plan}"
    )
    check(
        "P11",
        "마지막 날 23:59 누름, 확정 마감 뒤 도착",
        "3번 먹음",
        r,
        200,
        op="changeContainerStatus",
        extra=[
            (j.get("lateCheck") is True, f"lateCheck true (실제 {j.get('lateCheck')})"),
            (snap0 == [["1", "2", "1", "2"]], f"판 끝 확정·최신 먹음1·빈칸2 (실제 {snap0})"),
            (snap1 == [["1", "2", "2", "1"]], f"늦은 체크 뒤 확정 그대로·최신만 먹음2 (실제 {snap1})"),
        ],
    )
    r = press(sub, plan, 4, "EATEN", at=kst(T - timedelta(days=1), 0, 0, 1))
    check("P11", "판 끝 뒤 누름(00:00:01)", "4번", r, 409, "PLAN_ENDED", "changeContainerStatus")
    r = press(sub, plan, 2, "EATEN", method="CORRECTION", at=kst(T - timedelta(days=2), 20, 0))
    check("P11", "끝난 판 지난 날 고치기", "2번 CORRECTION", r, 409, "PLAN_ENDED", "changeContainerStatus")
    r = curl("GET", f"/api/prep/plans/{plan}/review", sub=sub)
    j = r.json or {}
    check(
        "P17",
        "빈칸 1통 남음",
        "",
        r,
        200,
        op="getPlanReview",
        extra=[
            (
                [c["containerId"] for c in j.get("blankContainers") or []] == [4],
                f"빈칸 {[c['containerId'] for c in j.get('blankContainers') or []]}",
            )
        ],
    )
    path = f"/api/prep/plans/{plan}/blank-fills"
    bad = [
        ("목록과 모두 먹음 둘 다", {"fills": [{"containerId": 4, "newStatus": "EATEN"}], "allEaten": True}, 400),
        ("둘 다 없음", {}, 400),
        ("빈 목록", {"fills": []}, 400),
        ("29개", {"fills": [{"containerId": i, "newStatus": "EATEN"} for i in range(1, 30)]}, 400),
        (
            "통 번호 겹침",
            {"fills": [{"containerId": 4, "newStatus": "EATEN"}, {"containerId": 4, "newStatus": "NOT_EATEN"}]},
            400,
        ),
        ("안 정함으로 메우기", {"fills": [{"containerId": 4, "newStatus": "UNDECIDED"}]}, 400),
        ("allEaten false", {"allEaten": False}, 400),
        ("통 번호 0", {"fills": [{"containerId": 0, "newStatus": "EATEN"}]}, 400),
        ("없는 통", {"fills": [{"containerId": 99, "newStatus": "EATEN"}]}, 404),
    ]
    for case, body, status in bad:
        r = curl("POST", path, sub=sub, body=body, key=k("f"))
        check("P18", case, "", r, status, "VALIDATION_ERROR" if status == 400 else "CONTAINER_NOT_FOUND", "fillBlanks")
    r = curl("POST", path, sub=sub, body={"fills": [{"containerId": 4, "newStatus": "EATEN"}]})
    check("P18", "멱등 키 없음", "", r, 400, "VALIDATION_ERROR", "fillBlanks")
    key = k("f")
    body = {"fills": [{"containerId": 1, "newStatus": "NOT_EATEN"}, *fixture("fill-blanks")["fills"]]}
    r = curl("POST", path, sub=sub, body=body, key=key)
    j = r.json or {}
    res = {x["containerId"]: x["result"] for x in j.get("results") or []}
    check(
        "P18",
        "빈칸 4번 먹음 + 이미 정한 1번",
        "fixture fill-blanks.json + 1번",
        r,
        200,
        op="fillBlanks",
        extra=[
            (res == {1: "SKIPPED_ALREADY_DECIDED", 4: "FILLED"}, f"{res}"),
            (j.get("remainingBlankCount") == 0, "남은 0"),
        ],
    )
    r = curl("POST", path, sub=sub, body=body, key=key)
    check(
        "P18",
        "같은 키 다시",
        "",
        r,
        200,
        op="fillBlanks",
        extra=[((r.json or {}).get("alreadyApplied") is True, "alreadyApplied")],
    )
    r = curl("POST", path, sub=sub, body={"allEaten": True}, key=k("f"))
    check(
        "P18",
        "빈칸 없는데 모두 먹음",
        "",
        r,
        200,
        op="fillBlanks",
        extra=[
            ((r.json or {}).get("remainingBlankCount") == 0, "남은 0"),
            ((r.json or {}).get("results") == [], "바뀐 통 0"),
        ],
    )
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub=sub)
    j = r.json or {}
    nums = j.get("numbers") or {}
    # 손계산 (최신 값): 1E 2NE 3E(늦은 체크) 4E(메우기) → 만든 4, 먹음 3, 못 먹음 1, 버림 0, 빈칸 0
    # 완료율 3/4 = 0.75, 사 먹었다면 3 × 9,500 = 28,500원
    check(
        "P20",
        "완료율 손계산(늦은 체크·빈칸 메우기 뒤)",
        "qa-seed-blank",
        r,
        200,
        op="getPlanResult",
        extra=[
            (nums.get("madeCount") == 4 and nums.get("eatenCount") == 3, f"{nums}"),
            (nums.get("completionRate") == 0.75, f"0.75 (실제 {nums.get('completionRate')})"),
            (j.get("eatOutCostWon") == 28500, f"{j.get('eatOutCostWon')}"),
            ([m["name"] for m in j.get("menus") or []] == ["닭가슴살 볶음밥"], "메뉴"),
            (j.get("mealDates") == [D(-4), D(-3), D(-2)], "판 기간"),
            (
                (j.get("nextSchedule") or {}).get("minDays") == 2,
                f"2차 D-45 minDays = 오늘 - 마친 날 D-2 = 2 (실제 {(j.get('nextSchedule') or {}).get('minDays')})",
            ),
        ],
    )
    conf = sql(
        f"select confirmed_numbers->>'eaten_count', confirmed_numbers->>'blank_count', latest_numbers->>'eaten_count', "
        f"includes_fill from prep.plan_results where plan_id={plan}"
    )
    # 확정 값: 판 끝(1E 2NE 3·4 빈칸) + 메우기(4E). 3번은 마감 뒤라 확정에 안 듦 → 먹음 2, 빈칸 1
    check(
        "P20",
        "확정 값(회사 지표) 손계산",
        "DB plan_results",
        Response(200, ""),
        200,
        extra=[(conf == [["2", "1", "3", "t"]], f"확정 먹음 2·빈칸 1, 최신 먹음 3, 메우기 t (실제 {conf})")],
        note="2차: B-1 고침 확인 줄 (1차 FAIL 실제 [3,0,3,t])",
    )
    vw = sql(
        "select made_sum, eaten_sum, blank_sum, round(completion_rate, 4) from prep.company_metrics_monthly "
        f"where ended_month = date_trunc('month', '{D(-2)}'::date)::date and release_no = "
        f"(select release_no from prep.plans where plan_id={plan})"
    )
    mine = sql(
        "select sum((confirmed_numbers->>'made_count')::int), sum((confirmed_numbers->>'eaten_count')::int), "
        "sum((confirmed_numbers->>'blank_count')::int) from prep.plan_results r join prep.plans p using(plan_id) "
        f"where date_trunc('month', r.ended_date)::date = date_trunc('month', '{D(-2)}'::date)::date "
        f"and p.release_no = (select release_no from prep.plans where plan_id={plan})"
    )
    one = sql(
        "select confirmed_numbers->>'made_count', confirmed_numbers->>'eaten_count', confirmed_numbers->>'blank_count' "
        f"from prep.plan_results where plan_id={plan}"
    )
    STATE["view_after_b1"] = {"view": vw, "sum": mine, "seed_blank": one}
    check(
        "P20",
        "회사 집계 VIEW = 확정 값 합",
        "DB company_metrics_monthly",
        Response(200, ""),
        200,
        extra=[
            (one == [["4", "2", "1"]], f"이 판 확정 만든 4·먹음 2·빈칸 1 (실제 {one})"),
            (bool(vw) and vw[0][:3] == mine[0], f"VIEW 합 = plan_results 확정 합 (VIEW {vw}, 합 {mine})"),
        ],
        note="2차: B-1 손계산 VIEW 대조. 같은 달·같은 판 번호 다른 판도 합에 듦",
    )
    r = curl("POST", f"/api/prep/plans/{plan}/reflection", sub=sub, body=fixture("record-reflection"), key=k("r"))
    std = (r.json or {}).get("personalStandard") or {}
    check(
        "P19",
        "못 먹음 2번 너무 많았음",
        "fixture record-reflection.json",
        r,
        201,
        op="recordReflection",
        extra=[(std.get("nextContainerCount") == 3, f"다음 판 3통 = 4 - 1 (실제 {std.get('nextContainerCount')})")],
    )
    # P22 다음 판 일정
    path = f"/api/prep/plans/{plan}/next-schedule"
    for case, body, code in [
        ("0일", {"days": 0}, "OUT_OF_RANGE"),
        ("61일", {"days": 61}, "OUT_OF_RANGE"),
        ("-1일", {"days": -1}, "OUT_OF_RANGE"),
        ('글자 "7"', {"days": "7"}, "VALIDATION_ERROR"),
        ("1.5일", {"days": 1.5}, "VALIDATION_ERROR"),
        ("null", {"days": None}, "VALIDATION_ERROR"),
        ("빈 본문", {}, "VALIDATION_ERROR"),
    ]:
        r = curl("PUT", path, sub=sub, body=body)
        check("P22", case, "", r, 400, code, "setNextSchedule")
    r = curl("PUT", path, sub=sub, body={"days": 1})
    j = r.json or {}
    saved = sql_value(
        f"select coalesce((select first_days::text from prep.next_schedules where plan_id={plan}), 'NULL')"
    )
    check(
        "P22",
        "1일(범위 안이나 예정일 지난 날)",
        "",
        r,
        400,
        "OUT_OF_RANGE",
        "setNextSchedule",
        extra=[
            ((j.get("context") or {}).get("minDays") == 2, f"context.minDays 2 (실제 {j.get('context')})"),
            (saved == "NULL", f"저장 안 함 (처음 일수 {saved})"),
        ],
        note=f"2차: D-45 마친 날 {D(-2)} + 1 = {D(-1)} < 오늘 → 400 (1차 기대 200)",
    )
    r = curl("PUT", path, sub=sub, body={"days": 2})
    j = r.json or {}
    check(
        "P22",
        "2일(minDays, 예정일 = 오늘)",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[
            (j.get("scheduledDate") == D(0), f"{D(-2)} + 2 = 오늘 {D(0)} (실제 {j.get('scheduledDate')})"),
            (j.get("firstDays") == 2, f"처음 2일 고정 (실제 {j.get('firstDays')})"),
        ],
        note="2차: D-45 오늘은 고를 수 있음",
    )
    r = curl("PUT", path, sub=sub, body={"days": 60})
    j = r.json or {}
    check(
        "P22",
        "60일(경계)",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[
            (j.get("firstDays") == 2 and j.get("currentDays") == 60, "처음 2 그대로(D-44)·지금 60"),
            (j.get("postponeCount") == 0, "미룬 횟수 0"),
        ],
    )
    r = curl("PUT", path, sub=sub, body=fixture("set-next-schedule"))
    j = r.json or {}
    check(
        "P22",
        "7일(기본)",
        "fixture set-next-schedule.json",
        r,
        200,
        op="setNextSchedule",
        extra=[(j.get("scheduledDate") == D(5), f"{D(-2)} + 7 = {D(5)} (실제 {j.get('scheduledDate')})")],
    )
    r = curl("PUT", path, sub=sub, body={"days": 7})
    check(
        "P22",
        "같은 값 다시",
        "",
        r,
        200,
        op="setNextSchedule",
        extra=[((r.json or {}).get("scheduledDate") == D(5), "같음")],
    )
    r = curl("PUT", path, sub="qa-a", body={"days": 7})
    check("P22", "남의 판", "qa-a → S", r, 404, "PLAN_NOT_FOUND", "setNextSchedule")
    # P15 알림 동의
    path = "/api/prep/members/me/notification-consent"
    for case, body in [
        ("받음인데 토큰 없음", {"accepted": True}),
        ("받음 + 빈 토큰", {"accepted": True, "deviceToken": ""}),
        ("받음 + 빈칸 토큰", {"accepted": True, "deviceToken": "   "}),
        ("토큰 4097자", {"accepted": True, "deviceToken": "t" * 4097}),
        ("accepted 글자", {"accepted": "true", "deviceToken": "x"}),
        ("accepted 빠짐", {"deviceToken": "x"}),
    ]:
        r = curl("PUT", path, sub=sub, body=body)
        check("P15", case, "", r, 400, "VALIDATION_ERROR", "setNotificationConsent")
    r = curl("PUT", path, sub=sub, body=fixture("set-notification-consent"))
    j = r.json or {}
    res = sql(
        "select kind, send_date, status from prep.reminder_reservations r join prep.members m using(member_id) "
        f"where m.sub='{sub}'"
    )
    check(
        "P15",
        "받음 + 토큰(예정일 있음)",
        "fixture set-notification-consent.json",
        r,
        200,
        op="setNotificationConsent",
        extra=[(j.get("consentStatus") == "ACCEPTED", "ACCEPTED"), (j.get("remindersScheduled") is True, "예약 넣음")],
        note=f"예약 {res}",
    )
    r = curl("PUT", path, sub=sub, body={"accepted": True, "deviceToken": "t" * 4096})
    check(
        "P15",
        "토큰 4096자(경계)",
        "",
        r,
        200,
        op="setNotificationConsent",
        extra=[((r.json or {}).get("remindersScheduled") is False, "이미 예약 → false")],
    )
    r = curl("PUT", path, sub=sub, body={"accepted": False, "deviceToken": "ignored"})
    tok = sql_value(f"select coalesce(device_token,'NULL') from prep.members where sub='{sub}'")
    res = sql(
        f"select status from prep.reminder_reservations r join prep.members m using(member_id) where m.sub='{sub}'"
    )
    check(
        "P15",
        "안 받음(토큰 무시)",
        "",
        r,
        200,
        op="setNotificationConsent",
        extra=[
            ((r.json or {}).get("consentStatus") == "DECLINED", "DECLINED"),
            (tok == "NULL", "토큰 지움"),
            (all(x[0] == "CANCELLED" for x in res), f"예약 취소 {res}"),
        ],
    )
    r = curl("PUT", path, sub="qa-nobody", body={"accepted": False})
    check("P15", "회원 없음", "", r, 401, "MEMBER_NOT_FOUND", "setNotificationConsent")
    # 다음 판 시작 → 옛 판 고치기 막힘
    r = curl("POST", "/api/prep/plans", sub=sub, body=start_body([D(0), D(1)], count=3), key=k("s"))
    j = r.json or {}
    check(
        "P06",
        "끝난 판 뒤 다음 판",
        "qa-seed-blank",
        r,
        201,
        op="startPlan",
        extra=[
            (j.get("memberCreated") is False, "회원 새로 안 만듦"),
            (j.get("previousPlanId") == plan, "previousPlanId"),
        ],
    )
    cont = sql_value(f"select continuation from prep.plans where plan_id={j.get('planId') or 0}")
    # 손계산 (2차): 처음 정한 일수 2일 고정(D-44, P22 첫 저장 값) → 마친 날 D-2 + 2 = 오늘 ≥ 오늘 → 이어 함
    check(
        "P06",
        "이어 하기 판정(처음 정한 2일 안)",
        "DB plans.continuation",
        Response(200, ""),
        200,
        extra=[(cont == "CONTINUED", f"CONTINUED (실제 {cont})")],
        note="2차: D-45로 1일 저장이 막혀 처음 일수가 2일이 됨. 쉬고 돌아옴은 시계 시험 C 줄에서 봄",
    )
    r = curl("POST", f"/api/prep/plans/{plan}/blank-fills", sub=sub, body={"allEaten": True}, key=k("f"))
    check("P18", "다음 판 시작 뒤 옛 판", "", r, 409, "NEXT_PLAN_STARTED", "fillBlanks")
    r = curl("PUT", f"/api/prep/plans/{plan}/next-schedule", sub=sub, body={"days": 3})
    check("P22", "다음 판 시작 뒤 옛 판", "", r, 409, "NEXT_PLAN_STARTED", "setNextSchedule")
    r = curl("GET", "/api/prep/today", sub=sub)
    j = r.json or {}
    check(
        "P01",
        "새 판 통 기록 전 + 지난 판",
        "",
        r,
        200,
        op="getToday",
        extra=[
            (j.get("status") == "BEFORE_RECORD", f"{j.get('status')}"),
            (j.get("lastPlanId") == plan, "lastPlanId 옛 판"),
        ],
    )
    r = curl("GET", f"/api/prep/calendar?from={D(-7)}&to={D(7)}", sub=sub)
    j = r.json or {}
    check(
        "P04",
        "지난 판 기록 날",
        "qa-seed-blank",
        r,
        200,
        op="getCalendar",
        extra=[
            (j.get("firstPlanStartDate") == D(-4), f"첫 판 시작 {j.get('firstPlanStartDate')}"),
            (set(j.get("recordedDates") or []) >= {D(-4), D(-3)}, f"{j.get('recordedDates')}"),
            (D(-2) in (j.get("recordedDates") or []), f"늦은 체크(AT_THE_TIME) 누른 날 {D(-2)} 남음"),
            (D(0) not in (j.get("recordedDates") or []), f"메우기 날 {D(0)} 빠짐"),
        ],
        note="2차: D-46 달력은 AT_THE_TIME·CORRECTION만. 메우기(FILL)·돌아보기·결과 고치기 날 빠짐",
    )
    r = curl("GET", f"/api/prep/calendar/{D(0)}", sub=sub)
    j = r.json or {}
    check(
        "P05",
        "메우기 한 날(오늘) 하루 보기",
        "qa-seed-blank",
        r,
        200,
        op="getCalendarDay",
        extra=[(j.get("containers") == [], f"통 0개 (실제 {j.get('containers')})")],
        note="2차: D-46",
    )
    r = curl("GET", f"/api/prep/calendar/{D(-2)}", sub=sub)
    j = r.json or {}
    ids = sorted(c.get("containerId") for c in j.get("containers") or [])
    check(
        "P05",
        "늦은 체크 누른 날 하루 보기",
        "qa-seed-blank",
        r,
        200,
        op="getCalendarDay",
        extra=[(3 in ids, f"늦은 체크 3번 들어 있음 (실제 {ids})")],
        note="2차: D-46",
    )


def block_seed_norecord() -> None:
    sub = "qa-seed-norecord"
    plan = int(
        sql_value(
            "select plan_id from prep.plans p join prep.members m using(member_id) where m.sub='qa-seed-norecord'"
        )
    )
    r = curl("GET", f"/api/prep/plans/{plan}/review", sub=sub)
    j = r.json or {}
    check(
        "P17",
        "통 기록 없는 판(판 끝 판정 먼저)",
        "qa-seed-norecord",
        r,
        200,
        op="getPlanReview",
        extra=[(j.get("noContainerRecord") is True, "noContainerRecord")],
    )
    r = curl("GET", f"/api/prep/plans/{plan}/result", sub=sub)
    j = r.json or {}
    nums = j.get("numbers") or {}
    check(
        "P20",
        "만든 통 0 → 완료율 null",
        "",
        r,
        200,
        op="getPlanResult",
        extra=[
            (nums.get("madeCount") == 0 and nums.get("completionRate") is None, f"{nums}"),
            (j.get("eatOutCostWon") is None, "사 먹었다면 null"),
            (j.get("menus") == [], "메뉴 빈 목록"),
            (j.get("cheerMessageType") == "NO_CONTAINER_RECORD", f"{j.get('cheerMessageType')}"),
        ],
    )
    r = curl("POST", f"/api/prep/plans/{plan}/blank-fills", sub=sub, body={"allEaten": True}, key=k("f"))
    check("P18", "통 기록 없는 판 모두 먹음", "", r, 200, op="fillBlanks", note=f"실제 {r.status} {r.code}")
    r = curl("POST", f"/api/prep/plans/{plan}/reflection", sub=sub, body={"portionAnswer": "TOO_MUCH"}, key=k("r"))
    check(
        "P19",
        "통 기록 없는 판 양 답",
        "",
        r,
        400,
        "NOT_ASKABLE_CONTAINER",
        "recordReflection",
        note=f"실제 {r.status} {r.code}",
    )
    r = curl(
        "POST",
        f"/api/prep/plans/{plan}/containers",
        sub=sub,
        body={"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 1}]},
        key=k("c"),
    )
    check("P09", "끝난 판에 통 기록", "", r, 409, "PLAN_ENDED", "recordContainers")
    r = press(sub, plan, 1, "EATEN")
    check(
        "P11",
        "통 기록 없이 끝난 판",
        "",
        r,
        404,
        "CONTAINER_NOT_FOUND",
        "changeContainerStatus",
        note=f"실제 {r.status} {r.code}",
    )


def block_withdraw() -> None:
    sub = "qa-d"
    r = curl("POST", "/api/prep/plans", sub=sub, body=start_body([D(0), D(1)], count=2), key=k("s"))
    plan = (r.json or {}).get("planId")
    curl(
        "POST",
        f"/api/prep/plans/{plan}/containers",
        sub=sub,
        body={
            "containerCount": 2,
            "containers": [{"containerId": 1, "mealDayOrder": 1}, {"containerId": 2, "mealDayOrder": 2}],
        },
        key=k("c"),
    )
    press(sub, plan, 1, "EATEN")
    curl(
        "PUT", "/api/prep/members/me/notification-consent", sub=sub, body={"accepted": True, "deviceToken": "qa-tok-d"}
    )
    before = sql_value(f"select count(*) from prep.idempotency_records where owner_sub='{sub}'")
    r = curl("DELETE", "/api/prep/members/me", sub=sub)
    rows = sql(f"""select (select count(*) from prep.members where sub='{sub}'),
                         (select count(*) from prep.plans where plan_id={plan}),
                         (select count(*) from prep.containers where plan_id={plan}),
                         (select count(*) from prep.container_status_histories where plan_id={plan}),
                         (select count(*) from prep.idempotency_records where owner_sub='{sub}'),
                         (select count(*) from prep.pending_cleanups where sub='{sub}')""")
    check(
        "P16",
        "탈퇴",
        "qa-d (판·통·체크·알림 동의 있음)",
        r,
        204,
        op="withdrawMember",
        extra=[
            (r.text == "", "본문 없음"),
            (rows == [["0", "0", "0", "0", "0", "1"]], f"남은 줄 {rows} (멱등 키 전 {before})"),
        ],
        note="2차: D-43 뒷정리 대기 줄 1개를 탈퇴 표시로 남김 (1차 기대 0)",
    )
    r = curl("DELETE", "/api/prep/members/me", sub=sub)
    n_mark = sql_value(f"select count(*) from prep.pending_cleanups where sub='{sub}'")
    check(
        "P16",
        "다시 탈퇴",
        "",
        r,
        204,
        op="withdrawMember",
        extra=[(n_mark == "1", f"탈퇴 표시 줄 1개 그대로 (실제 {n_mark})")],
    )
    r = curl("DELETE", "/api/prep/members/me", sub="qa-nobody")
    STATE["nobody_marker"] = sql_value("select count(*) from prep.pending_cleanups where sub='qa-nobody'")
    check("P16", "회원 아닌 sub", "", r, 204, op="withdrawMember", note=f"qa-nobody 대기 줄 {STATE['nobody_marker']}")
    r = curl("DELETE", "/api/prep/members/me")
    check("P16", "토큰 없음", "", r, 401)
    calls = [
        ("P01", "GET", "/api/prep/today", None, False, "getToday"),
        ("P04", "GET", f"/api/prep/calendar?from={D(-7)}&to={D(0)}", None, False, "getCalendar"),
        ("P05", "GET", f"/api/prep/calendar/{D(0)}", None, False, "getCalendarDay"),
        ("P07", "POST", f"/api/prep/plans/{plan}/my-menus", {"name": "x"}, True, "addMyMenu"),
        (
            "P09",
            "POST",
            f"/api/prep/plans/{plan}/containers",
            {"containerCount": 1, "containers": [{"containerId": 1, "mealDayOrder": 1}]},
            True,
            "recordContainers",
        ),
        ("P10", "PATCH", f"/api/prep/plans/{plan}/containers", {"containerCount": 3}, True, "adjustContainerCount"),
        (
            "P11",
            "POST",
            f"/api/prep/plans/{plan}/containers/2/status-changes",
            {"newStatus": "EATEN", "method": "AT_THE_TIME", "pressedAt": iso_now()},
            True,
            "changeContainerStatus",
        ),
        (
            "P15",
            "PUT",
            "/api/prep/members/me/notification-consent",
            {"accepted": False},
            False,
            "setNotificationConsent",
        ),
        ("P17", "GET", f"/api/prep/plans/{plan}/review", None, False, "getPlanReview"),
        ("P18", "POST", f"/api/prep/plans/{plan}/blank-fills", {"allEaten": True}, True, "fillBlanks"),
        ("P19", "POST", f"/api/prep/plans/{plan}/reflection", {"sameReasonForAll": "BORED"}, True, "recordReflection"),
        ("P20", "GET", f"/api/prep/plans/{plan}/result", None, False, "getPlanResult"),
        ("P22", "PUT", f"/api/prep/plans/{plan}/next-schedule", {"days": 7}, False, "setNextSchedule"),
    ]
    for api, method, path, body, needs_key, op in calls:
        r = curl(method, path, sub=sub, body=body, key=k("w") if needs_key else None)
        check(api, "탈퇴 뒤", f"{method} qa-d", r, 401, "MEMBER_NOT_FOUND", op)
    r = curl("GET", "/api/prep/plan-guide", sub=sub)
    check(
        "P03",
        "탈퇴 뒤",
        "GET qa-d",
        r,
        200,
        op="getPlanGuide",
        extra=[
            ((r.json or {}).get("guideRuleNo") == 1, f"규칙 1 (실제 {(r.json or {}).get('guideRuleNo')})"),
            (member_count(sub) == 0, "회원 만들지 않음"),
        ],
        note="2차: D-42 회원 없음 → 200 규칙 1 (1차 기대 401)",
    )
    r = curl("POST", "/api/prep/plans", sub=sub, body=start_body([D(0)], consent=False), key=k("w"))
    check(
        "P06",
        "탈퇴 뒤(동의 없이)",
        "qa-d",
        r,
        401,
        "MEMBER_NOT_FOUND",
        "startPlan",
        extra=[(member_count(sub) == 0, "회원 안 만듦")],
        note="2차: D-43 탈퇴 표시 줄 있으면 동의 검사 앞에서 401 (1차 기대 400 CONSENT_REQUIRED)",
    )
    r = curl("POST", "/api/prep/plans", sub=sub, body=start_body([D(0)]), key=k("w"))
    n_plan = sql_value(f"select count(*) from prep.plans p join prep.members m using(member_id) where m.sub='{sub}'")
    check(
        "P06",
        "탈퇴 뒤(동의 붙임)",
        "qa-d",
        r,
        401,
        "MEMBER_NOT_FOUND",
        "startPlan",
        extra=[(member_count(sub) == 0 and n_plan == "0", f"회원·판 안 만듦 (판 {n_plan})")],
        note="2차: D-43 남은 토큰으로 다시 가입 막음 (1차 기대 201)",
    )


def block_b3_bounds() -> None:
    """2차: B-3 판 번호 int64·통 번호 int32 넘음은 모든 경로·본문 번호에서 400 VALIDATION_ERROR."""
    big = "9223372036854775808"
    plan = STATE["planA"]
    for api, method, path, body, needs_key in [
        ("P09", "POST", f"/api/prep/plans/{big}/containers", {"containerCount": 1}, True),
        ("P10", "PATCH", f"/api/prep/plans/{big}/containers", {"containerCount": 3}, True),
        ("P11", "POST", f"/api/prep/plans/{big}/containers/1/status-changes", {"newStatus": "EATEN"}, True),
        ("P17", "GET", f"/api/prep/plans/{big}/review", None, False),
        ("P18", "POST", f"/api/prep/plans/{big}/blank-fills", {"allEaten": True}, True),
        ("P19", "POST", f"/api/prep/plans/{big}/reflection", {"sameReasonForAll": "BORED"}, True),
        ("P20", "GET", f"/api/prep/plans/{big}/result", None, False),
        ("P22", "PUT", f"/api/prep/plans/{big}/next-schedule", {"days": 7}, False),
    ]:
        r = curl(method, path, sub="qa-a", body=body, key=k("b3") if needs_key else None)
        check(api, "판 번호 int64+1", f"planId {big}", r, 400, "VALIDATION_ERROR", note="2차: B-3")
    r = curl("GET", "/api/prep/plans/9223372036854775807/result", sub="qa-a")
    check("P20", "판 번호 int64 가장 큰 값", "형식 통과 → 없는 판", r, 404, "PLAN_NOT_FOUND", "getPlanResult")
    for api, path, body in [
        (
            "P09",
            f"/api/prep/plans/{plan}/containers",
            {"containerCount": 1, "containers": [{"containerId": 2147483648, "mealDayOrder": 1}]},
        ),
        (
            "P09",
            f"/api/prep/plans/{plan}/containers",
            {
                "containerCount": 1,
                "containers": [{"containerId": 1, "mealDayOrder": 1, "menu": {"myMenuId": int(big)}}],
            },
        ),
        ("P18", f"/api/prep/plans/{plan}/blank-fills", {"fills": [{"containerId": 2147483648, "newStatus": "EATEN"}]}),
        (
            "P19",
            f"/api/prep/plans/{plan}/reflection",
            {"containerAnswers": [{"containerId": 2147483648, "answer": "TOO_MUCH"}]},
        ),
    ]:
        r = curl("POST", path, sub="qa-a", body=body, key=k("b3"))
        check(api, "본문 번호 넘음", json.dumps(body)[:60], r, 400, "VALIDATION_ERROR", note="2차: B-3")


def main() -> None:
    blocks = [
        block_auth,
        block_recipe,
        block_start_plan,
        block_forgery,
        block_plan_guide,
        block_my_menu,
        block_b3_bounds,
        block_record_containers,
        block_adjust,
        block_status,
        block_today_calendar,
        block_in_progress_conflicts,
        block_all_checked_end,
        block_reflection_a,
        block_all_eaten_b,
        block_seed_blank,
        block_seed_norecord,
        block_withdraw,
    ]
    for block in blocks:
        try:
            block()
        except Exception as error:
            R.add("실행기", block.__name__, "", "예외 없음", f"{type(error).__name__}: {error}", False)
        R.save("main")
    (OUT / "main-state.json").write_text(json.dumps(STATE, ensure_ascii=False, default=str, indent=1), encoding="utf-8")
    RAW.close()
    passed = sum(1 for row in R.rows if row["result"] == "PASS")
    print(f"합계 {len(R.rows)}, PASS {passed}, FAIL {len(R.rows) - passed}")


if __name__ == "__main__":
    main()
