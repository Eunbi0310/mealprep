"""포인트 글꼴(G마켓 산스)을 랜딩 큰 제목에 쓰인 글자만 남겨 작게 만듦.
제목 문구를 고치면 이 파일을 다시 실행한 뒤 build.py를 실행함.
2026-12-15 에이투지체 → G마켓 산스로 바꿈 (사용자 결정). 첫 줄 Bold 700, 연한 둘째 줄 Light 300.
G마켓 산스: G마켓이 무료로 공개한 글꼴. 상업적 사용 가능, 글꼴 파일 자체 판매만 금지"""
import hashlib
import re
from pathlib import Path
from fontTools import subset
HERE = Path(__file__).resolve().parent
SRC = HERE / "project" / "components" / "LandingPage" / "preview.html"
FONTS = Path("C:/Users/user/AppData/Local/Microsoft/Windows/Fonts")
WEIGHTS = {300: "GmarketSansTTFLight.ttf", 700: "GmarketSansTTFBold.ttf"}
html = SRC.read_text(encoding="utf-8")
html += "".join(f.read_text(encoding="utf-8") for f in sorted((HERE / "pages").glob("*.html")))  # 서비스 · 브랜드 쪽 중제목
heads = re.findall(r"<h[1-3][^>]*>(.*?)</h[1-3]>", html, flags=re.S)
text = re.sub(r"<[^>]+>", "", " ".join(heads))
text += "0123456789.,!?'\"·-–()%~ "   # 문장 부호·숫자는 미리 넣어 둠
chars = sorted(set(text))
for w, name in WEIGHTS.items():
    opt = subset.Options(); opt.flavor = "woff"; opt.layout_features = ["*"]; opt.name_IDs = ["*"]
    font = subset.load_font(str(FONTS / name), opt)
    s = subset.Subsetter(opt); s.populate(text="".join(chars)); s.subset(font)
    out = HERE / "fonts" / f"gmarket-{w}.woff"
    subset.save_font(font, str(out), opt)
    print(out.name, out.stat().st_size, "bytes")
# 글꼴 주소 뒤에 내용 표시(?v=)를 붙임. 안 붙이면 전에 온 사람의 브라우저가 옛 파일을 써서 새 글자만 다른 굵기로 보임
CSS = HERE / "project" / "components" / "bundle.css"
css = CSS.read_text(encoding="utf-8")
for w in WEIGHTS:
    tag = hashlib.md5((HERE / "fonts" / f"gmarket-{w}.woff").read_bytes()).hexdigest()[:8]
    css, n = re.subn(rf'gmarket-{w}\.woff(\?v=\w+)?"', f'gmarket-{w}.woff?v={tag}"', css)
    assert n == 1, w
CSS.write_text(css, encoding="utf-8")
print(len(chars), "글자")
