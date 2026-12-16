"""project/components/LandingPage/preview.html 로 랜딩페이지 파일 두 벌을 만듦.

1. index.html · service.html · brand.html       저장소 안에서 바로 여는 파일
2. dist/index.html · service.html · brand.html  공개 주소에 올리는 파일 (스타일을 안에 넣음, 그림은 dist/images,
   브랜드 파일은 dist/brand, 글꼴은 jsDelivr)

2026-12-15 한 쪽짜리를 홈 · 서비스 · 브랜드 세 쪽으로 나눔 (사용자 결정).
preview.html(디자인 시스템과 같은 본문)을 섹션 단위로 잘라 쪽마다 고르고, pages/ 의 조각을 더함.

디자인 시스템 미리보기와 같은 본문을 쓰고, 그림·버튼 주소만 바꿈.
쓰는 법: python docs/plan/design/landing/build.py
"""
import hashlib
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "project" / "components" / "LandingPage" / "preview.html"
OUT = HERE / "index.html"
DIST = HERE / "dist"

# 그림 주소 (디자인 시스템 업로드 id → 저장소 파일)
IMAGES = {
    # 미리 써 보기 카드 (프로토타입 캡처를 잘라 만듦: 09 오늘 · 03 통 수 · 23 판 결과)
    "images/try-today.webp": "images/try-today.webp",
    "images/try-plan.webp": "images/try-plan.webp",
    "images/try-result.webp": "images/try-result.webp",
    # 평면 단색 그림 (2026-12-14, AI 3D 그림 대신. prototype/flat_art.py가 만듦)
    "images/flat/hero-boxes.svg": "images/flat/hero-boxes.svg",
    "images/flat/hero-stack.svg": "images/flat/hero-stack.svg",
    "images/flat/together.svg": "images/flat/together.svg",
    "images/flat/final-week.svg": "images/flat/final-week.svg",
    # 첫 화면 도시락 통 (2026-12-15, prototype/flat_art.py 메뉴 그림)
    "images/flat/m-jeyuk.svg": "images/flat/m-jeyuk.svg",
    "images/flat/m-teriyaki.svg": "images/flat/m-teriyaki.svg",
    "images/flat/m-dubu.svg": "images/flat/m-dubu.svg",
    "images/flat/m-gamja.svg": "images/flat/m-gamja.svg",
    "images/flat/m-broccoli.svg": "images/flat/m-broccoli.svg",
}
# 써 보는 버튼(미리 써 보기 · 체험해 보기 · 첫 판 둘러보기)은 실제 앱으로 (2026-12-15 사용자 결정, 전에는 프로토타입). 시연 보기만 프로토타입
APP_URL = "https://mealprep.15.164.250.108.nip.io/"
LINKS = {
    'href="#start" data-cta': f'href="{APP_URL}" data-cta',
    'href="#privacy" data-privacy': 'href="../uiux/prototype/05-개인정보처리방침.html" data-privacy',
    'href="#proto-app" data-preview': f'href="{APP_URL}" data-preview',
    'href="#proto-flow" data-preview': 'href="../uiux/prototype/flow-script.html" data-preview',
}
# from=landing: 프로토타입 맨 위에 '소개 페이지로' 띠를 보이게 함 (prototype/back-to-landing.js)
DIST_LINKS = {
    # 첫 판 둘러보기 → 실제 앱 첫 화면
    'href="#start" data-cta': f'href="{APP_URL}" data-cta',
    # 처리방침: 앱의 처리방침 화면 (이용 기록 안내가 거기 있음. 2026-12-15 전에는 맨 위로만 감)
    'href="#privacy" data-privacy': f'href="{APP_URL}privacy" data-privacy',
    # 미리 써 보기: 체험(실제 앱) · 시연(프로토타입 흐름 발표 화면)
    'href="#proto-app" data-preview': f'href="{APP_URL}" data-preview',
    'href="#proto-flow" data-preview': 'href="https://prototype.15.164.250.108.nip.io/flow-script.html?from=landing" data-preview',
}

TITLE = "MealRoutine - 이번 주는 끝까지 다 먹어요"
PAGES_DIR = HERE / "pages"
BRAND_DIR = HERE.parent / "brand" / "mealroutine"
# 쪽마다: (파일, 위 줄 이름, 제목, 고를 섹션). 섹션 이름은 id 또는 aria-labelledby 앞부분
PAGES = {
    "index": ("index.html", "홈", None, ["open", "intro", "pain", "try", "marquee", "start"]),
    "service": ("service.html", "서비스", "서비스 | MealRoutine",
                ["service-head", "service-week", "service-class", "service-qa", "start"]),
    "brand": ("brand.html", "브랜드", "브랜드 리소스 | MealRoutine", ["brand", "start"]),
}
OUT_ICON = ('<svg class="sp-out" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" fill="none" '
            'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>')
DESC = "먹을 날을 고르면 몇 통 만들지 알려 드려요. 끼니마다 한 번, 먹은 통만 누르며 끝까지 이어 가는 도시락 완주 챌린지."
SEARCH = ("도시락을 싸는 자취생·교육생을 위한 도시락 완주 챌린지 MealRoutine(밀루틴)의 홍보 랜딩페이지. "
          "흰 바탕에 라임 강조색, 떠다니는 도시락 그림과 저절로 움직이는 앱 화면 예시로 사용법을 보여 줌. "
          "서비스 소개 페이지, 원페이지 웹사이트.")
SITE_URL = "https://mealroutine.15.164.250.108.nip.io/"
# 링크 공유 미리보기 (카카오톡·SNS). 그림은 og/og.html → og/render.cjs로 만듦, 주소는 꼭 전체 주소
OG = f"""  <meta property="og:type" content="website">
  <meta property="og:site_name" content="MealRoutine">
  <meta property="og:url" content="{SITE_URL}">
  <meta property="og:title" content="{TITLE}">
  <meta property="og:description" content="{DESC}">
  <meta property="og:image" content="{SITE_URL}og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="MealRoutine 로고와 '이번 주는 끝까지 다 먹어요' 문구, 도시락 네 통 그림">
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


def head(extra: str, title: str = TITLE, url: str = SITE_URL) -> str:
    og = OG.replace(f'content="{SITE_URL}"', f'content="{url}"', 1).replace(f'content="{TITLE}"', f'content="{title}"', 1)
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <!-- 방문 구분 쿠키를 우리 주소 안에만 둠. GTM에서 정하면 첫 기록에 안 먹혀서 GTM보다 먼저 정함 -->
  <script>window.dataLayer=window.dataLayer||[];(function(){{if(location.hostname.endsWith('.15.164.250.108.nip.io'))
  dataLayer.push(arguments)}})('set',{{cookie_domain:'15.164.250.108.nip.io'}});</script>
  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){{w[l]=w[l]||[];w[l].push({{'gtm.start':
  new Date().getTime(),event:'gtm.js'}});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  }})(window,document,'script','dataLayer','GTM-KJ9C27CZ');</script>
  <!-- End Google Tag Manager -->
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="claude:search" content="{SEARCH}">
  <meta name="description" content="{DESC}">
  <meta name="color-scheme" content="light">
{og}  <link rel="icon" href="favicon.svg" type="image/svg+xml">
{extra}</head>
<body>
  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-KJ9C27CZ"
  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) -->
"""


def analytics() -> str:
    """행동 태그 (공유용만). 누른 단추 · 본 섹션을 GTM에 넣음"""
    js = (HERE / "analytics.js").read_text(encoding="utf-8").replace("__APP_URL__", APP_URL)
    return f"<script>\n{js}</script>\n"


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


def split_main(html: str):
    """본문을 main 앞 · 섹션들 · main 뒤로 자름. 섹션 바로 앞 주석은 같은 덩어리에 붙임"""
    pre, rest = html.split('  <main id="top">\n', 1)
    mid, post = rest.split('  </main>\n', 1)
    parts = re.split(r'\n(?=    (?:<!--|<section|<div class="lp-marquee"))', mid)
    chunks, buf = [], ""
    for part in parts:
        buf += ("\n" if buf else "") + part
        if "<section" in part or "lp-marquee" in part:
            chunks.append(buf)
            buf = ""
    if buf:
        chunks[-1] += "\n" + buf
    named = {}
    for c in chunks:
        if "lp-marquee" in c and "<section" not in c:
            named["marquee"] = c
            continue
        m = re.search(r'<section[^>]*?(?:id="([\w-]+)"|aria-labelledby="([\w-]+)-title")', c)
        named[m.group(1) or m.group(2)] = c
    return pre, named, post


def nav_links(cur: str, proto: str) -> str:
    out = []
    for key, (file, label, _, _) in PAGES.items():
        cur_attr = ' aria-current="page"' if key == cur else ""
        out.append(f'<a href="{file}"{cur_attr}>{label}</a>')
    out.append(f'<a href="{proto}" target="_blank" rel="noopener" aria-label="미리 써 보기 (새 탭에서 열림)">'
               f'미리 써 보기 {OUT_ICON}</a>')
    return "".join(out)


def make_pages(html: str, proto: str, brand: str) -> dict:
    """한 쪽짜리 본문 → {쪽 이름: 본문}. proto = 미리 써 보기 주소, brand = 브랜드 파일 폴더 주소"""
    pre, named, post = split_main(html)
    named["service-head"] = (PAGES_DIR / "service-head.html").read_text(encoding="utf-8")
    named["brand"] = (PAGES_DIR / "brand.html").read_text(encoding="utf-8").replace("{{BRAND}}", brand)
    # 서비스 쪽 본문 (2026-12-15): 한 주 이야기 · 반 챌린지 · 궁금할 만한 것.
    # preview.html의 이렇게 써요 · 숫자 · 판 결과 · 보관 · 함께 · 약속 섹션은 디자인 시스템에만 남고 랜딩에는 안 씀
    for k in ("service-week", "service-class", "service-qa"):
        named[k] = (PAGES_DIR / f"{k}.html").read_text(encoding="utf-8").rstrip("\n").replace("{{PROTO}}", proto)
    scripts = {k: (PAGES_DIR / f"{k}.js").read_text(encoding="utf-8") for k in ("service", "brand")}
    pages = {}
    for key, (file, _, _, picks) in PAGES.items():
        missing = [k for k in picks if k not in named]
        if missing:
            raise SystemExit(f"{file}: 섹션 없음 {missing}")
        main = "\n".join(named[k] for k in picks)
        p = re.sub(r'<nav class="lp-nav__links" aria-label="페이지 안 이동">.*?</nav>',
                   f'<nav class="lp-nav__links" aria-label="주 메뉴">{nav_links(key, proto)}</nav>', pre, count=1, flags=re.S)
        p = p.replace('href="#top" aria-label="MealRoutine 처음으로"', 'href="index.html" aria-label="MealRoutine 홈"')
        p = p.replace("  </header>", f'  <nav class="sp-subnav" aria-label="주 메뉴">{nav_links(key, proto)}</nav>\n  </header>', 1)
        foot = post.replace('<a href="#top">맨 위로</a>', '<a href="brand.html">브랜드</a>\n        <a href="#top">맨 위로</a>')
        if key in scripts:
            foot = foot.rstrip("\n") + f"\n<script>\n{scripts[key]}</script>\n"
        pages[key] = p + '  <main id="top">\n' + main + "\n  </main>\n" + foot
    # 다른 쪽에 있는 섹션으로 가는 #링크는 그 쪽 주소로
    ids = {k: set(re.findall(r'\bid="([\w-]+)"', v)) for k, v in pages.items()}
    for key in pages:
        def fix(m):
            target = m.group(1)
            if target in ids[key] or target == "top":
                return m.group(0)
            for other, found in ids.items():
                if target in found:
                    return f'href="{PAGES[other][0]}#{target}"'
            return m.group(0)
        pages[key] = re.sub(r'href="#([\w-]+)"', fix, pages[key])
    # 프로토타입으로 가는 단추는 새 탭 (랜딩은 그대로 남아 돌아오기 쉬움)
    for key in pages:
        pages[key] = pages[key].replace(f'href="{proto}" data-cta', f'href="{proto}" data-cta target="_blank" rel="noopener"')
    return pages


def build_local() -> None:
    html = swap(body(), {**IMAGES, **LINKS})
    if "/_blob/" in html:
        raise SystemExit("바꾸지 못한 그림 주소가 남아 있음")
    tag = hashlib.md5((HERE / "project" / "components" / "bundle.css").read_bytes()).hexdigest()[:8]  # 옛 스타일이 남지 않게
    extra = ('  <link rel="stylesheet" href="tokens.local.css">\n'
             f'  <link rel="stylesheet" href="project/components/bundle.css?v={tag}">\n')
    for key, page in make_pages(html, APP_URL, "../brand/mealroutine/").items():
        file, _, title, _ = PAGES[key]
        out = HERE / file
        out.write_text(head(extra, title or TITLE, SITE_URL + ("" if key == "index" else file)) + page
                       + "</body>\n</html>\n", encoding="utf-8")
        print(f"만듦: {out}")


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
    pages = {k: swap(v, table) for k, v in make_pages(html, APP_URL, "brand/").items()}
    allhtml = "\n".join(pages.values())
    # 본문에서 실제로 쓰는 그림만 담음 (안 쓰는 옛 그림은 올리지 않음)
    for used_path in set(re.findall(r'src="(images/[^"]+)"', allhtml)):
        src = sources.get(used_path)
        if src and src.exists():
            shutil.copy2(src, DIST / used_path)
    # 브랜드 쪽에서 쓰는 로고 · 아이콘 파일 (brand/mealroutine → dist/brand)
    for rel in set(re.findall(r'(?:src|href)="brand/([^"]+)"', allhtml)):
        (DIST / "brand" / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(BRAND_DIR / rel, DIST / "brand" / rel)
    tokens = (HERE / "tokens.local.css").read_text(encoding="utf-8")
    tokens = re.sub(r"@font-face[^}]*}\s*", "", tokens)
    tokens = tokens.replace("--font-sans: Pretendard,", '--font-sans: "Pretendard Variable", Pretendard,')
    css = tokens + (HERE / "project" / "components" / "bundle.css").read_text(encoding="utf-8")
    css = css.replace('url("../../fonts/', 'url("fonts/')  # 공유용은 css가 html 안에 들어감
    extra = f'  <link rel="stylesheet" href="{FONT_CDN}">\n  <style>\n{css}\n  </style>\n'
    for key, page in pages.items():
        file, _, title, _ = PAGES[key]
        (DIST / file).write_text(head(extra, title or TITLE, SITE_URL + ("" if key == "index" else file))
                                 + page + analytics() + signup() + "</body>\n</html>\n", encoding="utf-8")
    used = set(re.findall(r'(?:src|href)="((?:images|brand)/[^"]+)"', allhtml))
    missing = [u for u in used if not (DIST / u).exists()]
    if missing:
        raise SystemExit(f"공유용 그림 빠짐: {missing}")
    print(f"만듦: {DIST} 쪽 {len(pages)}개 (그림 · 브랜드 파일 {len(used)}개)")

if __name__ == "__main__":
    build_local()
    build_dist()
