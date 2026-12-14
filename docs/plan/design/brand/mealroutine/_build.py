# MealRoutine 확정 SVG 묶음: 기호(N1 한 주 칸) + Pretendard Bold 글자
import re
FOREST, LIME, EMPTY, OFF, EMPTY_D = "#1F4D3A", "#B4E33F", "#DCE8DF", "#F4F4F1", "#3C6B56"
def cells(x0, y0, s, g, rx, ink, empty):
    cols = [ink] * 6 + [LIME, empty]
    return "".join(f'<rect x="{x0 + (i % 4) * (s + g):.2f}" y="{y0 + (i // 4) * (s + g):.2f}" width="{s}" height="{s}" '
                   f'rx="{rx}" fill="{f}"/>' for i, f in enumerate(cols))
S, G, RX = 20, 6, 7; MW, MH = 4 * S + 3 * G, 2 * S + G          # 기호 크기 98 × 46
def svg(vb, body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>\n'
def put(name, text): open(name, "w", encoding="utf-8").write(text)
# 1) 기호만 (밝은 바탕 / 숲 초록 바탕)
put("mealroutine-mark.svg", svg(f"0 0 {MW} {MH}", cells(0, 0, S, G, RX, FOREST, EMPTY)))
put("mealroutine-mark-white.svg", svg(f"0 0 {MW} {MH}", cells(0, 0, S, G, RX, OFF, EMPTY_D)))
# 2) 앱 아이콘: 숲 초록 타일, 칸을 크게
s, g = 19, 6; w = 4 * s + 3 * g; h = 2 * s + g
tile = f'<rect width="120" height="120" rx="30" fill="{FOREST}"/>'
put("mealroutine-icon.svg", svg("0 0 120 120", tile + cells((120 - w) / 2, (120 - h) / 2, s, g, 7, OFF, EMPTY_D)))
# 3) 글자 (names/_names.py가 뽑은 Pretendard Bold 선)
src = open("../names/svg/mealroutine-pre.svg", encoding="utf-8").read()
vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', src).group(1).split()]
d = re.search(r' d="([^"]+)"', src).group(1)
x0, y0, ww, hh = vb
put("mealroutine-wordmark.svg", svg(f"{x0:.1f} {y0:.1f} {ww:.1f} {hh:.1f}", f'<path d="{d}" fill="{FOREST}"/>'))
put("mealroutine-wordmark-white.svg", svg(f"{x0:.1f} {y0:.1f} {ww:.1f} {hh:.1f}", f'<path d="{d}" fill="#FFFFFF"/>'))
# 4) 가로 조합: 기호 높이 = 글자 높이 × 0.8, 사이 = 글자 높이 × 0.38, 세로 가운데 맞춤
mh = hh * 0.8; k = mh / MH; mw = MW * k; gap = hh * 0.38
def lock(ink, empty, col):
    body = (f'<g transform="translate(0 {(hh - mh) / 2:.1f}) scale({k:.5f})">{cells(0, 0, S, G, RX, ink, empty)}</g>'
            f'<g transform="translate({mw + gap - x0:.1f} {-y0:.1f})"><path d="{d}" fill="{col}"/></g>')
    return svg(f"0 0 {mw + gap + ww:.1f} {hh:.1f}", body)
put("mealroutine-lockup.svg", lock(FOREST, EMPTY, FOREST))
put("mealroutine-lockup-white.svg", lock(OFF, EMPTY_D, "#FFFFFF"))
print("ok", round(ww), round(hh))
# 5) 작은 파비콘 전용 판: 칸을 픽셀 칸에 딱 맞춤 (16px: 칸 2·사이 2, 32px: 칸 5·사이 2)
def pixel(size, s, g, x0, y0, rx, trx):
    body = f'<rect width="{size}" height="{size}" rx="{trx}" fill="{FOREST}"/>'
    cols = [OFF] * 6 + [LIME, EMPTY_D]
    for i, f in enumerate(cols):
        body += (f'<rect x="{x0 + (i % 4) * (s + g)}" y="{y0 + (i // 4) * (s + g)}" width="{s}" height="{s}" rx="{rx}" '
                 f'fill="{f}" shape-rendering="crispEdges"/>')
    return svg(f"0 0 {size} {size}", body)
put("png/favicon-16.svg", pixel(16, 2, 2, 1, 5, 0, 4))
put("png/favicon-32.svg", pixel(32, 5, 2, 3, 10, 1.5, 8))
