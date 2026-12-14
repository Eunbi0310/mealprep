# 이름 후보 3개(싹싹·kkini·mealdo)를 글자 선으로 뽑기. 반듯한 판 + 글자마다 높낮이·기울기를 준 통통 튀는 판
import math
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
UF = "C:/Users/user/AppData/Local/Microsoft/Windows/Fonts/"
GF = "../../../../../.temp/fonts/"
PF = "../../uiux/prototype/fonts/"
Y = {2: [0.00, -0.07], 3: [0.00, -0.06, 0.01], 5: [0.00, -0.06, 0.02, -0.05, 0.00], 6: [0.00, -0.05, 0.02, -0.06, 0.01, -0.04]}
R = {2: [-7, 6], 3: [-6, 5, -4], 5: [-5, 5, -3, 6, -4], 6: [-5, 4, -3, 5, -4, 4]}
for _n in (11,):  # 긴 이름은 같은 무늬를 되풀이
    Y[_n] = [Y[6][i % 6] for i in range(_n)]; R[_n] = [R[6][i % 6] for i in range(_n)]
def build(font, text, track, bounce):
    gs = font.getGlyphSet(); cmap = font.getBestCmap(); upm = font["head"].unitsPerEm
    pen = SVGPathPen(gs); bp = BoundsPen(gs); x = 0; n = len(text)
    for i, ch in enumerate(text):
        g = cmap[ord(ch)]; w = gs[g].width
        if bounce:
            b0 = BoundsPen(gs); gs[g].draw(b0); x0, y0, x1, y1 = b0.bounds
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            a = math.radians(-R[n][i]); ca, sa = math.cos(a), math.sin(a); dy = Y[n][i] * upm
            m = (ca, -sa, -sa, -ca, x + cx - ca * cx + sa * cy, sa * cx + ca * cy - cy + dy)
        else:
            m = (1, 0, 0, -1, x, 0)
        gs[g].draw(TransformPen(pen, m)); gs[g].draw(TransformPen(bp, m))
        x += w + track * upm
    x0, y0, x1, y1 = bp.bounds
    return pen.getCommands(), (x0, y0, x1 - x0, y1 - y0)
def save(name, d, vb):
    for tag, col in [("", "#1F4D3A"), ("-dark", "#FFFFFF")]:
        open(f"svg/{name}{tag}.svg", "w", encoding="utf-8").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb[0]:.1f} {vb[1]:.1f} {vb[2]:.1f} {vb[3]:.1f}">'
            f'<path d="{d}" fill="{col}"/></svg>\n')
OPTS = [
    ("ssak-jua", UF + "BMJUA_ttf.ttf", "싹싹", 0.02),
    ("ssak-hanna", UF + "BMHANNAPro.ttf", "싹싹", 0.02),
    ("kkini-sniglet", GF + "Sniglet-ExtraBold.ttf", "kkini", -0.01),
    ("mealdo-sniglet", GF + "Sniglet-ExtraBold.ttf", "mealdo", -0.01),
    ("milroutine-jua", UF + "BMJUA_ttf.ttf", "밀루틴", 0.02),
    ("milroutine-hanna", UF + "BMHANNAPro.ttf", "밀루틴", 0.02),
    ("mealroutine-sniglet", GF + "Sniglet-ExtraBold.ttf", "MealRoutine", -0.01),
    # 정갈한 판: Pretendard Bold 700 (파일 이름은 Regular지만 속은 Bold), 기울임 없이 반듯하게
    ("milroutine-pre", PF + "Pretendard-Regular.ttf", "밀루틴", -0.02),
    ("mealroutine-pre", PF + "Pretendard-Regular.ttf", "MealRoutine", -0.025),
]
for name, file, text, tr in OPTS:
    f = TTFont(file); c = f.getBestCmap()
    miss = [ch for ch in text if ord(ch) not in c]
    if miss: print(name, "MISSING", miss); continue
    save(name, *build(f, text, tr, False)); save(name + "-bounce", *build(f, text, tr + 0.03, True))
    print(name, "ok")
