"""GTM에 한 번에 넣을 설정 파일(컨테이너 가져오기용 JSON)을 만듦.

쓰는 법 (저장소 맨 위에서):
    python tools/build-gtm-container.py
    python tools/build-gtm-container.py --amplitude {API 키} --clarity {프로젝트 ID}

만드는 것: docs/develop/gtm/mealroutine-gtm-import.json
넣는 법: docs/develop/분석-설정안내.md

- 앱·랜딩은 dataLayer에 {event, event_params}만 넣음. GA4·Amplitude·Clarity로 나눠 보내는 일은 여기서 만든 태그가 함
- 세 값(GA4 측정 ID·Amplitude API 키·Clarity 프로젝트 ID)은 브라우저에 그대로 보이는 공개 값. 비밀 키(Amplitude Secret Key 등)는 넣지 않음
- Amplitude·Clarity 값이 "나중에"면 그 태그는 실행되지 않음 → GA4만 먼저 게시해도 됨
- 이벤트를 더하거나 빼면 아래 EVENTS와 docs/develop/분석-이벤트목록.md를 함께 고침
"""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/develop/gtm/mealroutine-gtm-import.json"
ACCOUNT, CONTAINER, PUBLIC_ID = "6436659220", "327040525", "GTM-KJ9C27CZ"
GA4_ID = "G-912C278941"
LATER = "나중에"
LANDING_HOST = "mealroutine.15.164.250.108.nip.io"
# 랜딩과 앱이 같은 방문자로 이어지는 범위. nip.io 전체로 넓어지지 않게 고정함. 도메인을 새로 사면 이 값도 바꿈
# 주의: 구글 태그에 넣은 cookie_domain·page_location은 GA4 첫 기록(page_view)에 안 먹힘 (2026-12-15 확인)
#       → 사이트가 GTM보다 먼저 gtag('set')으로 정함: frontend/src/services/analytics/gtm.ts, 랜딩·프로토타입 build.py
COOKIE_DOMAIN = "15.164.250.108.nip.io"
AMPLITUDE_SDK = "https://cdn.amplitude.com/libs/analytics-browser-2.55.1-min.js.gz"

# 이벤트 → 파라미터 (site는 모든 이벤트에 있음)
EVENTS = {
    # 랜딩
    "landing_cta_click": ["cta", "place"],
    "landing_section_view": ["section"],
    "landing_faq_open": ["question_no"],
    "brand_download": ["file_name"],
    "prelaunch_signup": ["place"],
    # 앱
    "app_screen_view": ["screen_name"],
    "trial_start": [],
    "sign_up": ["method"],
    "login": ["method"],
    "logout": [],
    "plan_start": ["meal_count", "container_count", "suggested_count", "followed_guide"],
    "containers_record": ["container_count"],
    "meal_check": ["status", "check_method", "with_photo", "place", "seconds_to_check"],
    "meal_check_undo": ["place"],
    "review_complete": [],
    "plan_result_view": ["made_count", "eaten_count", "completion_rate", "opened_from"],
    "next_plan_set": ["days"],
    "challenge_create": ["days"],
    "challenge_join": [],
    "challenge_quit": [],
    "invite_share": ["share_method"],
    "notification_consent": ["accepted"],
    "account_withdraw": [],
}
PARAMS = sorted({p for ps in EVENTS.values() for p in ps} | {"site"})

V_GA4, V_AMP, V_CLARITY = "GA4 측정 ID", "Amplitude API 키", "Clarity 프로젝트 ID"
V_PARAMS = "이벤트 값 전체"
V_URL, V_REF = "번호를 지운 주소", "번호를 지운 이전 주소"
INIT_ALL_PAGES = "2147479573"  # GTM에 처음부터 있는 트리거 Initialization - All Pages

# 앱 주소에는 판·챌린지 번호(?planId=12, /challenge/7)나 초대 번호가 붙을 수 있음 → 숫자는 0으로 바꾸고,
# 물음표 뒤는 유입 경로 표시(utm_ 등)만 남겨서 GA4에 보냄
CLEAN_URL = """function () {
  var raw = %s;
  if (!raw) return undefined;
  var m = /^(https?:\\/\\/[^\\/?#]+)([^?#]*)(?:\\?([^#]*))?/.exec(raw);
  if (!m) return undefined;
  var keep = (m[3] || '').split('&').filter(function (x) { return /^(utm_[a-z_]+|gclid|dclid|srsltid)=/.test(x); });
  return m[1] + m[2].replace(/\\/[0-9]+(?=\\/|$)/g, '/0') + (keep.length ? '?' + keep.join('&') : '');
}"""

AMP_INIT = """<script>
(function () {
  // 앱·랜딩 공통. 화면 글자를 긁어 가는 자동 수집은 끄고 방문(세션)·유입 경로만 켬
  var q = window.__mrAmp = window.__mrAmp || [];
  var s = document.createElement('script');
  s.async = true;
  s.src = '%s';
  s.onload = function () {
    window.amplitude.init({{%s}}, {
      autocapture: { attribution: true, sessions: true, pageViews: false, formInteractions: false, fileDownloads: false,
        elementInteractions: false, frustrationInteractions: false, networkTracking: false, webVitals: false, pageUrlEnrichment: false },
      fetchRemoteConfig: false,
      remoteConfig: { fetchRemoteConfig: false },
      transport: 'beacon',
      cookieOptions: { domain: '.%s' }
    });
    while (q.length) { var x = q.shift(); window.amplitude.track(x[0], x[1]); }
    q.push = function (x) { window.amplitude.track(x[0], x[1]); return 0; };
  };
  document.head.appendChild(s);
})();
</script>""" % (AMPLITUDE_SDK, V_AMP, COOKIE_DOMAIN)

AMP_EVENT = """<script>
(window.__mrAmp = window.__mrAmp || []).push([{{Event}}, {{%s}}]);
</script>""" % V_PARAMS

CLARITY = """<script>
(function (c, l, a, r, i, t, y) {
  c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
  t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
  y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
})(window, document, 'clarity', 'script', {{%s}});
</script>""" % V_CLARITY


def tpl(key: str, value: str) -> dict:
    return {"type": "TEMPLATE", "key": key, "value": value}


def boolean(key: str, value: bool) -> dict:
    return {"type": "BOOLEAN", "key": key, "value": str(value).lower()}


def table(key: str, rows: list[tuple[str, str]]) -> dict:
    return {"type": "LIST", "key": key, "list": [
        {"type": "MAP", "map": [tpl("parameter", a), tpl("parameterValue", b)]} for a, b in rows]}


def cond(kind: str, left: str, right: str, negate: bool = False) -> dict:
    out = {"type": kind, "parameter": [tpl("arg0", left), tpl("arg1", right)]}
    if negate:
        out["parameter"].append(boolean("negate", True))
    return out


def build(ga4: str, amplitude: str, clarity: str) -> dict:
    base = {"accountId": ACCOUNT, "containerId": CONTAINER}
    ids = iter(range(101, 1000))

    def item(kind: str, **rest) -> dict:
        return {**base, kind: str(next(ids)), **rest}

    def const(name: str, value: str) -> dict:
        return item("variableId", name=name, type="c", parameter=[tpl("value", value)])

    def layer(name: str, path: str) -> dict:
        return item("variableId", name=name, type="v", parameter=[
            {"type": "INTEGER", "key": "dataLayerVersion", "value": "2"}, boolean("setDefaultValue", False), tpl("name", path)])

    variables = [const(V_GA4, ga4), const(V_AMP, amplitude), const(V_CLARITY, clarity), layer(V_PARAMS, "event_params")]
    variables += [item("variableId", name=n, type="jsm", parameter=[tpl("javascript", CLEAN_URL % src)])
                  for n, src in [(V_URL, "document.location.href"), (V_REF, "document.referrer")]]
    variables += [layer(f"이벤트 값 - {p}", f"event_params.{p}") for p in PARAMS]

    names = [cond("MATCH_REGEX", "{{_event}}", "^(" + "|".join(EVENTS) + ")$")]
    amp_ready = cond("EQUALS", "{{%s}}" % V_AMP, LATER, negate=True)
    t_event = item("triggerId", name="행동 이벤트", type="CUSTOM_EVENT", customEventFilter=names)
    t_amp_event = item("triggerId", name="행동 이벤트 (Amplitude 키가 있을 때)", type="CUSTOM_EVENT",
                       customEventFilter=names, filter=[amp_ready])
    t_amp_init = item("triggerId", name="초기화 (Amplitude 키가 있을 때)", type="INIT", filter=[amp_ready])
    t_clarity = item("triggerId", name="랜딩 페이지 열림 (Clarity ID가 있을 때)", type="PAGEVIEW", filter=[
        cond("EQUALS", "{{Page Hostname}}", LANDING_HOST), cond("EQUALS", "{{%s}}" % V_CLARITY, LATER, negate=True)])

    def tag(name: str, kind: str, params: list, trigger: str) -> dict:
        return item("tagId", name=name, type=kind, parameter=params, firingTriggerId=[trigger],
                    tagFiringOption="ONCE_PER_EVENT", monitoringMetadata={"type": "MAP"},
                    consentSettings={"consentStatus": "NOT_SET"})

    def html(name: str, code: str, trigger: dict) -> dict:
        return tag(name, "html", [tpl("html", code), boolean("supportDocumentWrite", False)], trigger["triggerId"])

    tags = [
        # 이미 만들어 둔 태그와 이름이 같음 → 가져올 때 '덮어쓰기'를 고르면 두 번 세지 않음
        tag("mealprep_1210", "googtag", [tpl("tagId", "{{%s}}" % V_GA4), table("configSettingsTable", [
            ("cookie_domain", COOKIE_DOMAIN),
            ("page_location", "{{%s}}" % V_URL),
            ("page_referrer", "{{%s}}" % V_REF),
            ("allow_google_signals", "false"),
            ("allow_ad_personalization_signals", "false")])], INIT_ALL_PAGES),
        tag("GA4 - 행동 이벤트", "gaawe", [
            boolean("sendEcommerceData", False), tpl("eventName", "{{Event}}"), tpl("measurementIdOverride", "{{%s}}" % V_GA4),
            table("eventSettingsTable", [("page_location", "{{%s}}" % V_URL)] + [(p, "{{이벤트 값 - %s}}" % p) for p in PARAMS])], t_event["triggerId"]),
        html("Amplitude - 시작", AMP_INIT, t_amp_init),
        html("Amplitude - 행동 이벤트", AMP_EVENT, t_amp_event),
        html("Clarity - 랜딩 화면 기록", CLARITY, t_clarity),
    ]
    builtin = [{**base, "type": t, "name": n} for t, n in [
        ("PAGE_URL", "Page URL"), ("PAGE_HOSTNAME", "Page Hostname"), ("PAGE_PATH", "Page Path"),
        ("REFERRER", "Referrer"), ("EVENT", "Event")]]
    path = f"accounts/{ACCOUNT}/containers/{CONTAINER}"
    return {
        "exportFormatVersion": 2,
        "exportTime": "2026-12-15 00:00:00",
        "containerVersion": {
            "path": f"{path}/versions/0", **base, "containerVersionId": "0",
            "container": {"path": path, **base, "name": "mealprep-trainer.netlify.app/", "publicId": PUBLIC_ID,
                          "usageContext": ["WEB"], "tagIds": [PUBLIC_ID]},
            "tag": tags, "trigger": [t_event, t_amp_event, t_amp_init, t_clarity], "variable": variables,
            "builtInVariable": builtin,
        },
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--ga4", default=GA4_ID)
    ap.add_argument("--amplitude", default=LATER)
    ap.add_argument("--clarity", default=LATER)
    a = ap.parse_args()
    if not re.fullmatch(r"G-[A-Z0-9]+", a.ga4):
        raise SystemExit("GA4 측정 ID 모양이 아님 (G-로 시작)")
    if a.amplitude != LATER and not re.fullmatch(r"[0-9a-f]{32}", a.amplitude):
        raise SystemExit("Amplitude API 키 모양이 아님 (숫자·a~f 32자). Secret Key를 넣지 않았는지 확인")
    if a.clarity != LATER and not re.fullmatch(r"[a-z0-9]{8,12}", a.clarity):
        raise SystemExit("Clarity 프로젝트 ID 모양이 아님 (소문자·숫자 10자 안팎)")
    data = build(a.ga4, a.amplitude, a.clarity)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    v = data["containerVersion"]
    print(f"OK: {OUT.relative_to(ROOT)} 태그 {len(v['tag'])} · 트리거 {len(v['trigger'])} · 변수 {len(v['variable'])} · 이벤트 {len(EVENTS)}")
