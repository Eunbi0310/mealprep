"""MealRoutine 프로토타입 — 올리는 폴더(dist/) 만들기

- 화면 24개 + 흐름 발표 화면 + 공통 파일 + 글꼴 · 그림 · 캡처만 dist/에 복사
- 개발기록.md · README.md · 공통 부품 확인 화면(00)은 뺌
- 주소 맨 앞(/)을 열면 01 첫 화면으로 넘어가는 index.html을 만듦
- dist/ 안 화면에만 두 가지를 넣음 (저장소 안 화면 파일은 고치지 않음)
  1) 탭 아이콘 favicon.svg (랜딩 위 메뉴의 임시 로고와 같은 그림)
  2) back-to-landing.js: 랜딩에서 들어온 사람(from=landing)에게 맨 위 '소개 페이지로' 띠

쓰는 법: python docs/plan/design/uiux/prototype/build.py
"""
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DIST = HERE / "dist"
START = "01-첫화면.html"
FILES = ["common.css", "common.js", "flow-script.html", "favicon.svg", "mealroutine-mark.svg", "back-to-landing.js",
         "og-image.png"]
SITE_URL = "https://prototype.16.176.230.108.nip.io/"
# 링크 공유 미리보기 (카카오톡·SNS). 그림은 landing/og/og.html → landing/og/render.cjs로 만듦
OG = f"""<meta property="og:type" content="website">
  <meta property="og:site_name" content="MealRoutine">
  <meta property="og:title" content="MealRoutine 체험판 - 미리 써 보는 도시락 챌린지">
  <meta property="og:description" content="먹을 날 고르기부터 판 결과까지, 가입 없이 화면을 직접 눌러 보세요.">
  <meta property="og:image" content="{SITE_URL}og-image.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="MealRoutine 로고와 '미리 써 보는 도시락 챌린지' 문구, 오늘 화면 휴대폰 그림">
  <meta name="twitter:card" content="summary_large_image">"""
ICON_OLD = '<link rel="icon" href="data:,">'
ICON_NEW = ('<link rel="icon" href="favicon.svg" type="image/svg+xml">\n'
            '  <script src="back-to-landing.js"></script>\n  ' + OG)
GTM_OLD = "  <!-- Google Tag Manager -->\n"
GTM_NEW = """  <!-- 방문 구분 쿠키를 우리 주소 안에만 둠. GTM에서 정하면 첫 기록에 안 먹혀서 GTM보다 먼저 정함 -->
  <script>window.dataLayer=window.dataLayer||[];(function(){if(location.hostname.endsWith('.16.176.230.108.nip.io'))
  dataLayer.push(arguments)})('set',{cookie_domain:'16.176.230.108.nip.io'});</script>
""" + GTM_OLD
FOLDERS = ["fonts", "images", "screenshots"]

INDEX = f"""<!doctype html>
<html lang="ko">
<head>
  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){{w[l]=w[l]||[];w[l].push({{'gtm.start':
  new Date().getTime(),event:'gtm.js'}});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  }})(window,document,'script','dataLayer','GTM-KJ9C27CZ');</script>
  <!-- End Google Tag Manager -->
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MealRoutine 프로토타입</title>
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <meta property="og:url" content="{SITE_URL}">
  {OG}
  <meta http-equiv="refresh" content="0; url={START}">
  <script>location.replace(encodeURI("{START}") + location.search + location.hash);</script>
</head>
<body>
  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-KJ9C27CZ"
  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) -->
  <p><a href="{START}">MealRoutine 프로토타입 열기</a> · <a href="flow-script.html">흐름 발표 화면</a></p>
</body>
</html>
"""


def main() -> None:
    screens = sorted(p for p in HERE.glob("*.html") if re.match(r"(0[1-9]|1\d|2[0-4])-", p.name))
    if len(screens) != 24:
        sys.exit(f"화면 파일이 24개가 아님: {len(screens)}개")
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    for p in screens:
        shutil.copy2(p, DIST / p.name)
    for name in FILES:
        shutil.copy2(HERE / name, DIST / name)
    for name in FOLDERS:
        shutil.copytree(HERE / name, DIST / name)
    (DIST / "index.html").write_text(INDEX, encoding="utf-8")

    # 화면 · 발표 화면에 탭 아이콘과 '소개 페이지로' 띠 코드를 넣음
    for page in [DIST / p.name for p in screens] + [DIST / "flow-script.html"]:
        text = page.read_text(encoding="utf-8")
        if text.count(ICON_OLD) != 1:
            sys.exit(f"탭 아이콘 자리를 못 찾음: {page.name}")
        page.write_text(text.replace(ICON_OLD, ICON_NEW), encoding="utf-8")

    # 모든 쪽에 쿠키 범위 코드를 GTM 바로 앞에 넣음
    for page in DIST.glob("*.html"):
        text = page.read_text(encoding="utf-8")
        if text.count(GTM_OLD) != 1:
            sys.exit(f"GTM 자리를 못 찾음: {page.name}")
        page.write_text(text.replace(GTM_OLD, GTM_NEW), encoding="utf-8")

    # 화면 · 발표 화면이 부르는 파일이 dist/에 다 있는지 확인
    missing = set()
    for page in DIST.glob("*.html"):
        text = page.read_text(encoding="utf-8")
        for ref in re.findall(r'(?:src|href)="((?:images|fonts|screenshots)/[^"?#]+)"', text):
            if not (DIST / ref).exists():
                missing.add(f"{page.name} → {ref}")
    if missing:
        sys.exit("빠진 파일:\n" + "\n".join(sorted(missing)))
    size = sum(f.stat().st_size for f in DIST.rglob("*") if f.is_file()) / 1024 / 1024
    count = sum(1 for f in DIST.rglob("*") if f.is_file())
    print(f"만듦: {DIST} (화면 24개 + 발표 화면, 파일 {count}개, {size:.1f}MB)")


if __name__ == "__main__":
    main()
