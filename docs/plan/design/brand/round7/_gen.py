# 7차: 3차 시안(M1·M2·M3)을 숲 초록 색으로 다시 칠함 (기준: 로고기준.md) — 평면 단색, 그라데이션·그림자 없음
INK, LIME, EMPTY = "#1F4D3A", "#B4E33F", "#DCE8DF"
DARK = {"ink": "#F4F4F1", "lime": LIME, "empty": "#3C6B56"}
LIGHT = {"ink": INK, "lime": LIME, "empty": EMPTY}

def rr(x, y, w, h, tl, tr, br, bl):
    """모서리마다 둥글기가 다른 사각형 path"""
    return (f"M{x+tl} {y} H{x+w-tr} A{tr} {tr} 0 0 1 {x+w} {y+tr} V{y+h-br} A{br} {br} 0 0 1 {x+w-br} {y+h} "
            f"H{x+bl} A{bl} {bl} 0 0 1 {x} {y+h-bl} V{y+tl} A{tl} {tl} 0 0 1 {x+tl} {y} Z")

def save(name, body):
    open(name + ".svg", "w", encoding="utf-8").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{body}</svg>\n')

# 칸 순서: 왼위(먹음) → 오른위(먹음) → 왼아래(방금 먹음, 라임) → 오른아래(남음)
def colors(c):
    return [c["ink"], c["ink"], c["lime"], c["empty"]]

# M1 네 칸: 따로 떨어진 말랑한 칸 네 개 (임시 로고·A2를 이어받음)
def m1(c):
    pos = [(5, 5), (53, 5), (5, 53), (53, 53)]
    return "".join(f'<rect x="{x}" y="{y}" width="42" height="42" rx="16" fill="{f}"/>' for (x, y), f in zip(pos, colors(c)))

# M2 한 통 네 칸: 바깥 모서리는 크게, 안쪽 모서리는 작게 → 위에서 본 도시락통 한 개
def m2(c):
    R, r, s, g = 30, 7, 45, 10   # 바깥 둥글기, 안쪽 둥글기, 칸 크기, 칸 사이
    q = [rr(0, 0, s, s, R, r, r, r), rr(s+g, 0, s, s, r, R, r, r),
         rr(0, s+g, s, s, r, r, r, R), rr(s+g, s+g, s, s, r, r, R, r)]
    return "".join(f'<path d="{d}" fill="{f}"/>' for d, f in zip(q, colors(c)))

# M3 테두리 통: 굵은 테두리 도시락통 안에 칸, 남은 칸은 비어 있음(테두리 속 빈자리)
def m3(c):
    body = f'<rect x="4" y="4" width="92" height="92" rx="32" fill="none" stroke="{c["ink"]}" stroke-width="8"/>'
    pos = [(17, 17), (53, 17), (17, 53), (53, 53)]
    cols = [c["ink"], c["ink"], c["lime"], "none"]
    rad = [(16, 7, 7, 7), (7, 16, 7, 7), (7, 7, 7, 16), (7, 7, 16, 7)]
    for (x, y), f, (a, b, d, e) in zip(pos, cols, rad):
        if f != "none":
            body += f'<path d="{rr(x, y, 30, 30, a, b, d, e)}" fill="{f}"/>'
    return body

for n, fn in [("M1-cells", m1), ("M2-bento", m2), ("M3-outline", m3)]:
    save(n, fn(LIGHT)); save(n + "-dark", fn(DARK))
