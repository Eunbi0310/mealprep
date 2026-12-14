# 영문 소문자 'prepper' 글자를 글꼴에서 선(path)으로 뽑음. 둥글기는 같은 색 둥근 테두리로 더함
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
FD = "C:/Users/user/AppData/Local/Microsoft/Windows/Fonts/"
PRE = "../uiux/prototype/fonts/Pretendard-Black.ttf"
TEXT = "prepper"
def outline(path, track, round_, text=TEXT):
    f = TTFont(path); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f["head"].unitsPerEm
    pen = SVGPathPen(gs); bp = BoundsPen(gs); x = 0
    for ch in text:
        g = cmap[ord(ch)]
        t = (1, 0, 0, -1, x, 0)
        gs[g].draw(TransformPen(pen, t)); gs[g].draw(TransformPen(bp, t))
        x += gs[g].width + track * upm
    xmin, ymin, xmax, ymax = bp.bounds
    sw = round_ * upm
    pad = sw / 2
    vb = (xmin - pad, ymin - pad, xmax - xmin + 2 * pad, ymax - ymin + 2 * pad)
    return pen.getCommands(), vb, sw, upm
def svg(d, vb, sw, col):
    st = f' stroke="{col}" stroke-width="{sw:.1f}" stroke-linejoin="round"' if sw else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}">'
            f'<path d="{d}" fill="{col}"{st}/></svg>\n')
OPTIONS = [
    ("L1-pretendard", PRE, -0.03, 0.0),
    ("L2-pretendard-round", PRE, -0.03, 0.035),
    ("L3-nanumneo-round", FD + "NanumSquareNeo-eHv.ttf", -0.03, 0.03),
    ("L4-jua", FD + "BMJUA_ttf.ttf", -0.01, 0.0),
]
if __name__ == "__main__":
    for name, path, tr, rd in OPTIONS:
        d, vb, sw, upm = outline(path, tr, rd)
        for tag, col in [("", "#1F4D3A"), ("-dark", "#FFFFFF")]:
            open(f"final/wordmark-options/{name}{tag}.svg", "w", encoding="utf-8").write(svg(d, vb, sw, col))
        print(name, [round(v) for v in vb])
