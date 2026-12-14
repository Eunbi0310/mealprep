# 둥근 영문 글꼴로 'prepper' 뽑기 + 글자마다 높낮이·기울기를 준 '통통 튀는' 판
import math
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
F = "../../../../../.temp/fonts/"
TEXT = "prepper"
BOUNCE_Y = [0.00, -0.05, 0.02, -0.06, 0.01, -0.05, 0.00]   # em 비율, 음수 = 위로
BOUNCE_R = [-5, 4, -3, 5, -3, 4, -4]                         # 도
def load(path, axes):
    f = TTFont(path)
    if axes: f = instantiateVariableFont(f, axes)
    return f
def build(font, track, bounce):
    gs = font.getGlyphSet(); cmap = font.getBestCmap(); upm = font["head"].unitsPerEm
    pen = SVGPathPen(gs); bp = BoundsPen(gs); x = 0
    for i, ch in enumerate(TEXT):
        g = cmap[ord(ch)]; w = gs[g].width
        if bounce:
            b0 = BoundsPen(gs); gs[g].draw(b0); xmin, ymin, xmax, ymax = b0.bounds
            cx, cy = (xmin + xmax) / 2, (ymin + ymax) / 2
            a = math.radians(-BOUNCE_R[i]); ca, sa = math.cos(a), math.sin(a)
            dy = BOUNCE_Y[i] * upm
            # 글자 가운데 기준 회전 → 위아래 뒤집기 → 자리 옮기기 (TransformPen: xx, xy, yx, yy, dx, dy)
            m = (ca, -sa, -sa, -ca, x + cx - ca * cx + sa * cy, sa * cx + ca * cy - cy + dy)
        else:
            m = (1, 0, 0, -1, x, 0)
        gs[g].draw(TransformPen(pen, m)); gs[g].draw(TransformPen(bp, m))
        x += w + track * upm
    xmin, ymin, xmax, ymax = bp.bounds
    return pen.getCommands(), (xmin, ymin, xmax - xmin, ymax - ymin)
def save(name, d, vb):
    for tag, col in [("", "#1F4D3A"), ("-dark", "#FFFFFF")]:
        open(f"wordmark-options2/{name}{tag}.svg", "w", encoding="utf-8").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}"><path d="{d}" fill="{col}"/></svg>\n')
OPTS = [
    ("F1-fredoka", "Fredoka.ttf", {"wght": 700, "wdth": 100}, -0.01),
    ("F2-baloo2", "Baloo2.ttf", {"wght": 800}, -0.01),
    ("F3-sniglet", "Sniglet-ExtraBold.ttf", None, -0.01),
    ("F4-grandstander", "Grandstander.ttf", {"wght": 900}, -0.01),
    ("F5-nunito", "Nunito.ttf", {"wght": 1000}, -0.02),
]
for name, file, axes, tr in OPTS:
    font = load(F + file, axes)
    d, vb = build(font, tr, False); save(name, d, vb)
    d, vb = build(font, tr + 0.02, True); save(name + "-bounce", d, vb)
    print(name, "ok")
