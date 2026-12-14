"""MealRoutine 프로토타입 — 올리는 폴더(dist/) 만들기

- 화면 24개 + 흐름 발표 화면 + 공통 파일 + 글꼴 · 그림 · 캡처만 dist/에 복사
- 개발 기록(_*.md) · 테스트결과.md · README.md · 공통 부품 확인 화면(00)은 뺌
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
FILES = ["common.css", "common.js", "flow-script.html", "favicon.svg", "mealroutine-mark.svg", "back-to-landing.js"]
ICON_OLD = '<link rel="icon" href="data:,">'
ICON_NEW = ('<link rel="icon" href="favicon.svg" type="image/svg+xml">\n'
            '  <script src="back-to-landing.js"></script>')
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
