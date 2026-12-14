"""project/components/LandingPage/preview.html 로 랜딩페이지 파일 두 벌을 만듦.

1. index.html      저장소 안에서 바로 여는 파일 (글꼴·그림은 저장소 파일, 버튼은 프로토타입 첫 화면으로)
2. dist/index.html 공유용 아티팩트로 올리는 파일 (스타일을 안에 넣음, 그림은 dist/images, 글꼴은 jsDelivr)

디자인 시스템 미리보기와 같은 본문을 쓰고, 그림·버튼 주소만 바꿈.
쓰는 법: python docs/plan/design/landing/build.py
"""
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "project" / "components" / "LandingPage" / "preview.html"
OUT = HERE / "index.html"
DIST = HERE / "dist"
PROTO_IMG = HERE.parent / "uiux" / "prototype" / "images"

# 그림 주소 (디자인 시스템 업로드 id → 저장소 파일)
IMAGES = {
    "/_blob/0ca7aad6ba89da2a2ff05e9a9e6b159d": "../uiux/prototype/images/g1-first.jpg",
    "/_blob/c356030c5dcfcb3e713e985d95faaaa3": "../uiux/prototype/images/g2-rest.jpg",
    "/_blob/83678da1bb8f19066fad31aca6d38755": "../uiux/prototype/images/g3-empty.jpg",
    "/_blob/bca338afcdabe9c7cc5850c9ff506b1d": "../uiux/prototype/images/g4-result.jpg",
    "/_blob/3ac100d01119445fdc876c5863a52cc9": "../uiux/prototype/images/g5-class.jpg",
    # 바탕을 뺀 그림 (cutout.py로 만듦)
    "/_blob/faf2cf85dac77e99c266579fb098a555": "images/g1-first.webp",
    "/_blob/564e7534ff90396de5ee223a3e541385": "images/g3-empty.webp",
    "/_blob/48785e168e2a0679c60d978ad21fb450": "images/g4-result.webp",
    "/_blob/8cf71c640d3650ba1254b185e6df1bbf": "images/g5-class-hd.webp",
    # 미리 써 보기 카드 (프로토타입 캡처를 잘라 만듦: 09 오늘 · 03 통 수 · 23 판 결과)
    "images/try-today.webp": "images/try-today.webp",
    "images/try-plan.webp": "images/try-plan.webp",
    "images/try-result.webp": "images/try-result.webp",
    "images/final-week.webp": "images/final-week.webp",
    # 평면 단색 그림 (2026-12-14, AI 3D 그림 대신. prototype/flat_art.py가 만듦)
    "images/flat/hero-boxes.svg": "images/flat/hero-boxes.svg",
    "images/flat/hero-stack.svg": "images/flat/hero-stack.svg",
    "images/flat/together.svg": "images/flat/together.svg",
    "images/flat/final-week.svg": "images/flat/final-week.svg",
}
LINKS = {
    'href="#start" data-cta': 'href="../uiux/prototype/01-첫화면.html" data-cta',
    'href="#privacy" data-privacy': 'href="../uiux/prototype/05-개인정보처리방침.html" data-privacy',
    'href="#proto-app" data-preview': 'href="../uiux/prototype/01-첫화면.html?scenario=first" data-preview',
    'href="#proto-flow" data-preview': 'href="../uiux/prototype/flow-script.html" data-preview',
}
# 공유용: 첫 판 둘러보기 버튼은 따로 올린 프로토타입 주소로 (uiux/prototype/README.md)
# from=landing: 프로토타입 맨 위에 '소개 페이지로' 띠를 보이게 함 (prototype/back-to-landing.js)
PROTOTYPE_URL = "https://prototype.16.176.230.108.nip.io/?scenario=first&from=landing"
DIST_LINKS = {
    # 첫 판 둘러보기 → 올린 프로토타입 첫 화면 (scenario=first: 가입 전 처음 상태로 시작)
    'href="#start" data-cta': f'href="{PROTOTYPE_URL}" data-cta',
    'href="#privacy" data-privacy': 'href="#top" data-privacy',
    # 미리 써 보기: 체험(프로토타입 처음 상태) · 시연(흐름 발표 화면)을 페이지 위 창에 띄움
    'href="#proto-app" data-preview': f'href="{PROTOTYPE_URL}" data-preview',
    'href="#proto-flow" data-preview': 'href="https://prototype.16.176.230.108.nip.io/flow-script.html?from=landing" data-preview',
}

TITLE = "MealRoutine - 만든 도시락, 마지막 통까지"
DESC = "먹을 날을 고르면 몇 통 만들지 알려 드려요. 끼니마다 한 번, 먹은 통만 누르며 끝까지 이어 가는 도시락 완주 챌린지."
SEARCH = ("도시락을 싸는 자취생·교육생을 위한 도시락 완주 챌린지 MealRoutine(밀루틴)의 홍보 랜딩페이지. "
          "흰 바탕에 라임 강조색, 떠다니는 도시락 그림과 저절로 움직이는 앱 화면 예시로 사용법을 보여 줌. "
          "서비스 소개 페이지, 원페이지 웹사이트.")
SITE_URL = "https://mealroutine.16.176.230.108.nip.io/"
# 링크 공유 미리보기 (카카오톡·SNS). 그림은 og/og.html → og/render.cjs로 만듦, 주소는 꼭 전체 주소
OG = f"""  <meta property="og:type" content="website">
  <meta property="og:site_name" content="MealRoutine">
  <meta property="og:url" content="{SITE_URL}">
  <meta property="og:title" content="{TITLE}">
  <meta property="og:description" content="{DESC}">
  <meta property="og:image" content="{SITE_URL}og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="MealRoutine 로고와 '만든 도시락, 마지막 통까지' 문구, 도시락 네 통 그림">
  <meta name="twitter:card" content="summary_large_image">
"""
FONT_CDN = "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"


def body() -> str:
    lines = SRC.read_text(encoding="utf-8").splitlines(keepends=True)
    return "".join(lines[1:])  # 1줄은 디자인 시스템 표시(@dsCard)


def swap(text: str, table: dict) -> str:
    for old, new in table.items():
        text = text.replace(old, new)
    return text


def head(extra: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){{w[l]=w[l]||[];w[l].push({{'gtm.start':
  new Date().getTime(),event:'gtm.js'}});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  }})(window,document,'script','dataLayer','GTM-KJ9C27CZ');</script>
  <!-- End Google Tag Manager -->
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{TITLE}</title>
  <meta name="claude:search" content="{SEARCH}">
  <meta name="description" content="{DESC}">
  <meta name="color-scheme" content="light">
{OG}  <link rel="icon" href="favicon.svg" type="image/svg+xml">
{extra}</head>
<body>
  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-KJ9C27CZ"
  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) -->
"""


def signup() -> str:
    """출시 알림 신청 코드 (공유용만). supabase.json이 없으면 넣지 않음.
    supabase.json의 key는 공개용(publishable) 키만 씀. 비밀(secret) 키는 절대 넣지 않음."""
    cfg_path = HERE / "supabase.json"
    if not cfg_path.exists():
        print("supabase.json 없음 → 알림 신청 코드 넣지 않음")
        return ""
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    if cfg["key"].startswith("sb_secret_"):
        raise SystemExit("supabase.json에 비밀 키가 들어 있음 → 공개용 키로 바꿈")
    js = (HERE / "signup.js").read_text(encoding="utf-8")
    js = js.replace("__SUPABASE_URL__", cfg["url"].rstrip("/")).replace("__SUPABASE_KEY__", cfg["key"])
    return f"<script>\n{js}</script>\n"


def build_local() -> None:
    html = swap(body(), {**IMAGES, **LINKS})
    if "/_blob/" in html:
        raise SystemExit("바꾸지 못한 그림 주소가 남아 있음")
    extra = ('  <link rel="stylesheet" href="tokens.local.css">\n'
             '  <link rel="stylesheet" href="project/components/bundle.css">\n')
    OUT.write_text(head(extra) + html + "</body>\n</html>\n", encoding="utf-8")
    print(f"만듦: {OUT}")


def build_dist() -> None:
    if DIST.exists():
        shutil.rmtree(DIST)
    (DIST / "images").mkdir(parents=True)
    shutil.copy2(HERE / "favicon.svg", DIST / "favicon.svg")
    shutil.copy2(HERE / "og-image.png", DIST / "og-image.png")  # 링크 공유 미리보기
    shutil.copytree(HERE / "fonts", DIST / "fonts")  # 포인트 글꼴 (point_font.py가 만듦)
    table = dict(IMAGES)
    sources = {}
    for blob, path in IMAGES.items():
        name = Path(path).name
        sources[f"images/{name}"] = (HERE / path).resolve()
        table[blob] = f"images/{name}"
    html = swap(body(), {**table, **DIST_LINKS})
    # 본문에서 실제로 쓰는 그림만 담음 (안 쓰는 옛 그림은 올리지 않음)
    for used_path in set(re.findall(r'src="(images/[^"]+)"', html)):
        src = sources.get(used_path)
        if src and src.exists():
            shutil.copy2(src, DIST / used_path)
    tokens = (HERE / "tokens.local.css").read_text(encoding="utf-8")
    tokens = re.sub(r"@font-face[^}]*}\s*", "", tokens)
    tokens = tokens.replace("--font-sans: Pretendard,", '--font-sans: "Pretendard Variable", Pretendard,')
    css = tokens + (HERE / "project" / "components" / "bundle.css").read_text(encoding="utf-8")
    css = css.replace('url("../../fonts/', 'url("fonts/')  # 공유용은 css가 index.html 안에 들어감
    extra = f'  <link rel="stylesheet" href="{FONT_CDN}">\n  <style>\n{css}\n  </style>\n'
    (DIST / "index.html").write_text(head(extra) + html + signup() + "</body>\n</html>\n", encoding="utf-8")
    used = set(re.findall(r'src="(images/[^"]+)"', html))
    missing = [u for u in used if not (DIST / u).exists()]
    if missing:
        raise SystemExit(f"공유용 그림 빠짐: {missing}")
    print(f"만듦: {DIST / 'index.html'} (그림 {len(used)}개)")


if __name__ == "__main__":
    build_local()
    build_dist()
