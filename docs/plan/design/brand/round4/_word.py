# '프레퍼' 글자를 글꼴에서 선(path)으로 뽑아 SVG로 저장. 둥글기는 같은 색 둥근 테두리로 더함
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
FD = "C:/Users/user/AppData/Local/Microsoft/Windows/Fonts/"
WORDS = [  # 이름, 글꼴 파일, 자간(em 비율), 둥근 테두리(em 비율)
    ("W1-jua", FD + "BMJUA_ttf.ttf", -0.02, 0.0),
    ("W2-hanna", FD + "BMHANNAPro.ttf", -0.03, 0.0),
    ("W3-nanumneo", FD + "NanumSquareNeo-eHv.ttf", -0.04, 0.045),
]
TEXT = "프레퍼"
def build(name, path, track, round_):
    f = TTFont(path); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    hhea = f["hhea"]; asc, desc = hhea.ascent, hhea.descent
    pen = SVGPathPen(gs); x = 0
    for ch in TEXT:
        g = cmap[ord(ch)]
        gs[g].draw(TransformPen(pen, (1, 0, 0, -1, x, asc)))
        x += gs[g].width + track * upm
    x -= track * upm
    sw = round_ * upm; pad = sw
    # 글자 실제 높이 맞춤을 위해 viewBox는 ascent~descent 전체
    vb = f"{-pad:.0f} {-pad:.0f} {x + 2*pad:.0f} {asc - desc + 2*pad:.0f}"
    for tag, col in [("", "#2A2A2A"), ("-dark", "#F4F4F1")]:
        st = f' stroke="{col}" stroke-width="{sw:.0f}" stroke-linejoin="round" stroke-linecap="round"' if sw else ""
        open(f"{name}{tag}.svg", "w", encoding="utf-8").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><path d="{pen.getCommands()}" fill="{col}"{st}/></svg>\n')
    print(name, "upm", upm, "width", round(x), "asc", asc, "desc", desc)
for w in WORDS: build(*w)
