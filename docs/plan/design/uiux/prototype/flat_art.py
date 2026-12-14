"""평면 단색 그림을 SVG로 만듦 (2026-12-14, AI 3D 그림 대신).

규칙 (로고 기준 docs/plan/design/brand/mealroutine/README.md 3장 따름)
- 그림자 · 광택 · 그라데이션 · 반투명 겹침 없음. 도형 하나는 색 하나
- 통 · 칸은 로고 색(숲 초록 · 라임 · 연초록)만, 음식만 실제 음식 색을 평면으로 씀
- 바탕은 비움(투명). 메뉴 그림만 칸을 꽉 채움

쓰는 법: python docs/plan/design/uiux/prototype/flat_art.py
만드는 곳: prototype/images/flat/ (화면 그림 · 메뉴 그림), landing/images/flat/ (랜딩 그림)
"""
import random
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROTO_OUT = HERE / "images" / "flat"
LANDING_OUT = HERE.parent.parent / "landing" / "images" / "flat"

FOREST = "#1F4D3A"
LIME = "#B4E33F"
SOFT = "#DCE8DF"
INNER = "#E6EEE6"
WHITE = "#FFFFFF"
RICE = "#FFFDF6"
RICE_DOT = "#E4DCC8"

FOOD = {  # 바탕색, 짙은색, 곁들임색
    "jeyuk": ("#B5452B", "#8E3320", "#F3E3C8"),     # 제육볶음: 붉은 고기 + 양파
    "dubu": ("#E39A4F", "#C9762F", "#5FA845"),      # 두부조림: 네모 두부 + 파
    "teriyaki": ("#8A4B22", "#6B3716", "#F7EBD0"),  # 데리야끼 닭다리살: 짙은 갈색 + 깨
    "broccoli": ("#4E8F3A", "#3A7029", "#EBD3AE"),  # 닭가슴살 브로콜리볶음: 브로콜리 + 닭
    "gamja": ("#E3B14E", "#C7902E", "#A86F1F"),     # 감자조림: 노란 깍두기 감자
    "cabbage": ("#C9DE9B", "#A9C774", "#F2C94C"),   # 양배추 달걀볶음: 연두 줄 + 노른 달걀
}


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def svg(w, h, body, bg=None):
    back = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
            f'{back}{body}</svg>\n')


def rect(x, y, w, h, rx, fill, extra=""):
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(rx)}" fill="{fill}"{extra}/>'


def rot(deg, cx, cy, inner):
    return f'<g transform="rotate({deg} {f(cx)} {f(cy)})">{inner}</g>' if deg else inner


# ---------------------------------------------------------------- 음식
def rice(x, y, w, h, seed):
    r = random.Random(seed)
    out = [rect(x, y, w, h, min(w, h) * 0.26, RICE)]
    for _ in range(int(w * h / 80)):
        cx, cy = x + r.uniform(4, w - 4), y + r.uniform(4, h - 4)
        out.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(max(1.4, w / 40))}" ry="{f(max(0.8, w / 70))}" '
                   f'fill="{RICE_DOT}" transform="rotate({r.randint(0, 180)} {f(cx)} {f(cy)})"/>')
    return "".join(out)


def dish(kind, x, y, w, h, seed):
    """음식 한 가지로 (x, y, w, h)를 빈틈 적게 채움. 작은 칸에서도 알아보게 큰 조각 위주"""
    r = random.Random(seed)
    a, b, c = FOOD[kind]
    out = []

    def grid(cols, cell_h):
        rows = max(1, round(h / cell_h))
        cw, ch = w / cols, h / rows
        return [(x + (i % cols) * cw, y + (i // cols) * ch, cw, ch, i) for i in range(cols * rows)]

    def dots(n, rad, color):
        for _ in range(n):
            out.append(f'<circle cx="{f(x + r.uniform(rad, w - rad))}" cy="{f(y + r.uniform(rad, h - rad))}" '
                       f'r="{f(rad)}" fill="{color}"/>')

    if kind == "jeyuk":  # 겹쳐 쌓인 붉은 고기 조각 + 양파 줄
        for cx, cy, cw, ch, i in grid(2, w * .4):
            mx, my = cx + cw / 2 + r.uniform(-cw * .1, cw * .1), cy + ch / 2 + r.uniform(-ch * .1, ch * .1)
            out.append(f'<ellipse cx="{f(mx)}" cy="{f(my)}" rx="{f(cw * .62)}" ry="{f(ch * .42)}" '
                       f'fill="{a if (i + i // 2) % 2 else b}" transform="rotate({r.randint(-35, 35)} {f(mx)} {f(my)})"/>')
        for cx, cy, cw, ch, i in grid(1, w * .55):
            sx, sy = cx + cw * .12, cy + ch * r.uniform(.3, .7)
            out.append(rot(r.randint(-30, 30), sx + cw * .35, sy, rect(sx, sy, cw * .7, w * .07, w * .035, c)))
    elif kind == "dubu":  # 네모 두부 + 파 동그라미
        for cx, cy, cw, ch, i in grid(2, w * .5):
            out.append(rect(cx + w * .03, cy + w * .03, cw - w * .06, ch - w * .06, w * .06, a if (i + i // 2) % 2 else b))
        dots(int(h / w * 6) + 3, w * .05, c)
    elif kind == "teriyaki":  # 비스듬히 썬 짙은 갈색 고기 + 깨
        for cx, cy, cw, ch, i in grid(1, w * .3):
            out.append(rot(-14, cx + cw / 2, cy + ch / 2, rect(cx + cw * .04, cy + ch * .1, cw * .92, ch * .8, ch * .3, a if i % 2 else b)))
        dots(int(h / w * 10) + 4, w * .028, c)
    elif kind == "broccoli":  # 브로콜리 송이 + 사이사이 닭가슴살
        for cx, cy, cw, ch, i in grid(1, w * .7):
            if i % 2:
                out.append(rect(cx + cw * .04, cy + ch * .12, cw * .92, ch * .76, ch * .22, c))
                continue
            mx, my, rr = cx + cw / 2, cy + ch / 2, min(cw, ch) * .38
            out.append(rect(mx - rr * .25, my, rr * .5, rr * 1.2, rr * .2, b))
            out.append(f'<circle cx="{f(mx)}" cy="{f(my - rr * .1)}" r="{f(rr)}" fill="{a}"/>')
            out.append(f'<circle cx="{f(mx - rr * .75)}" cy="{f(my + rr * .1)}" r="{f(rr * .65)}" fill="{b}"/>')
            out.append(f'<circle cx="{f(mx + rr * .75)}" cy="{f(my + rr * .05)}" r="{f(rr * .7)}" fill="{a}"/>')
    elif kind == "gamja":  # 둥근 깍두기 감자
        for cx, cy, cw, ch, i in grid(2, w * .48):
            out.append(rect(cx + w * .035, cy + w * .035, cw - w * .07, ch - w * .07, w * .1, a if (i + i // 2) % 3 else b))
        dots(int(h / w * 4) + 2, w * .03, c)
    elif kind == "cabbage":  # 연두 양배추 줄 + 노른 달걀
        for cx, cy, cw, ch, i in grid(1, w * .17):
            out.append(rect(cx + r.uniform(0, cw * .12), cy + ch * .15, cw * r.uniform(.76, .88), ch * .7, ch * .3,
                            a if i % 2 else b))
        for cx, cy, cw, ch, i in grid(1, w * .7):
            mx, my = cx + cw * r.uniform(.35, .65), cy + ch / 2
            out.append(f'<ellipse cx="{f(mx)}" cy="{f(my)}" rx="{f(cw * .32)}" ry="{f(cw * .22)}" fill="{c}" '
                       f'transform="rotate({r.randint(-25, 25)} {f(mx)} {f(my)})"/>')
    return "".join(out)


# ---------------------------------------------------------------- 통 · 칸
def topbox(x, y, w, h, kind=None, rim=FOREST, seed=0, state="full", deg=0):
    """위에서 본 열린 통. state: full(밥+반찬) | empty(빈 통) | left(조금 남음)"""
    t = max(4, min(w, h) * .065)
    rx = min(w, h) * .2
    out = [rect(x, y, w, h, rx, rim), rect(x + t, y + t, w - 2 * t, h - 2 * t, rx - t * .6, INNER if state == "full" else SOFT)]
    ix, iy, iw, ih = x + t * 1.8, y + t * 1.8, w - t * 3.6, h - t * 3.6
    if state == "full":
        out.append(rice(ix, iy, iw * .44, ih, seed))
        out.append(dish(kind, ix + iw * .5, iy, iw * .5, ih, seed + 1))
    elif state == "left":
        out.append(dish(kind, ix + iw * .45, iy + ih * .45, iw * .5, ih * .5, seed))
    return rot(deg, x + w / 2, y + h / 2, "".join(out))


def sidebox(x, y, w, h, lid=LIME, body=FOREST, latch=SOFT, deg=0):
    """옆에서 본 닫힌 통 (뚜껑 + 몸통 + 잠금)"""
    lh = h * .32
    out = [rect(x + w * .03, y + lh * .6, w * .94, h - lh * .6, h * .26, body),
           rect(x, y, w, lh, lh * .5, lid),
           rect(x + w * .42, y + lh * .45, w * .16, lh * .9, lh * .22, latch)]
    return rot(deg, x + w / 2, y + h / 2, "".join(out))


def cells(x, y, fills, cw, ch, gap, rx=None):
    rx = ch * .36 if rx is None else rx
    return "".join(rect(x + i * (cw + gap), y, cw, ch, rx, c) for i, c in enumerate(fills))


def centered(total_w, n, w, gap):
    return (total_w - (n * w + (n - 1) * gap)) / 2


# ---------------------------------------------------------------- 메뉴 그림 (칸을 꽉 채움)
def menu_thumb(kind):
    seed = sum(map(ord, kind))
    body = rect(0, 0, 128, 128, 0, INNER)
    body += rice(8, 10, 42, 108, seed)
    body += dish(kind, 56, 10, 64, 108, seed + 1)
    return svg(128, 128, body)


# ---------------------------------------------------------------- 화면 그림
def g1_first():
    """01 첫 화면 350 × 200: 한 판 다섯 통 + 먹을 날 칸"""
    kinds = ["jeyuk", "dubu", "teriyaki", "broccoli", "gamja"]
    bw, gap = 62, 7
    x0 = centered(350, 5, bw, gap)
    body = "".join(topbox(x0 + i * (bw + gap), 46, bw, 80, k, seed=i * 7) for i, k in enumerate(kinds))
    body += cells(centered(350, 5, 34, 8), 148, [FOREST, FOREST, FOREST, LIME, SOFT], 34, 22, 8)
    return svg(350, 200, body)


def g2_rest():
    """10 쉬는 중 · 13 판 없음 200 × 160: 닫힌 통 + 한 주 달력"""
    body = sidebox(16, 70, 104, 60)
    body += rect(126, 38, 60, 92, 12, SOFT) + rect(126, 38, 60, 22, 11, FOREST)
    for i in range(6):
        body += rect(133 + (i % 2) * 24, 68 + (i // 2) * 20, 20, 14, 5, FOREST if i < 4 else WHITE)
    return svg(200, 160, body)


def g3_empty():
    """20 돌아보기 빈 화면 200 × 160: 아직 빈 통 + 빈 칸"""
    body = topbox(54, 22, 92, 76, state="empty", deg=-6)
    body += cells(centered(200, 5, 26, 7), 118, [SOFT] * 5, 26, 18, 7)
    return svg(200, 160, body)


def g4_result():
    """17 판 결과 350 × 120: 넷은 빈 통, 하나는 조금 남음 + 판 칸"""
    bw, gap = 56, 9
    x0 = centered(350, 5, bw, gap)
    body = "".join(topbox(x0 + i * (bw + gap), 18, bw, 72, state="empty") for i in range(4))
    body += topbox(x0 + 4 * (bw + gap), 18, bw, 72, "jeyuk", state="left", seed=3)
    for i, c in enumerate([FOREST, FOREST, FOREST, LIME, "#C9C9C9"]):
        body += rect(x0 + i * (bw + gap) + 14, 100, bw - 28, 8, 4, c)
    return svg(350, 120, body)


def g5_class():
    """24 반 챌린지 350 × 160: 네 사람의 통과 칸 (저마다 다른 만큼 채움)"""
    people = [("jeyuk", 4), ("broccoli", 3), ("dubu", 5), ("cabbage", 2)]
    bw, gap = 66, 18
    x0 = centered(350, 4, bw, gap)
    body = ""
    for i, (k, n) in enumerate(people):
        x = x0 + i * (bw + gap)
        body += topbox(x, 18, bw, 80, k, seed=i * 11, deg=(-4, 3, -2, 4)[i])
        fills = [FOREST] * (n - 1) + [LIME] + [SOFT] * (5 - n)
        body += cells(x + 1, 118, fills, 10.4, 16, 3, rx=4)
    return svg(350, 160, body)


# ---------------------------------------------------------------- 랜딩 그림
def landing_hero_boxes():
    """첫 화면 오른쪽 위 800 × 529: 네 통을 모아 둠"""
    spec = [(70, 30, "jeyuk", -7), (420, 10, "broccoli", 5), (110, 280, "dubu", 4), (440, 270, "gamja", -5)]
    body = "".join(topbox(x, y, 280, 230, k, seed=i * 5, deg=d) for i, (x, y, k, d) in enumerate(spec))
    return svg(800, 529, body)


def landing_hero_stack():
    """첫 화면 오른쪽 아래 · 판 결과 구역 636 × 527: 다 먹고 쌓아 둔 통 셋"""
    body = sidebox(78, 330, 480, 150, lid=SOFT)
    body += sidebox(98, 190, 440, 140, lid=SOFT, deg=-2)
    body += sidebox(118, 52, 400, 140, lid=LIME, deg=3)
    return svg(636, 527, body)


def landing_together():
    """함께 구역 1536 × 1024: 서로 다른 도시락 여섯 개"""
    kinds = ["jeyuk", "dubu", "teriyaki", "broccoli", "gamja", "cabbage"]
    degs = [-4, 3, -2, 2, -3, 4]
    bw, bh, gx, gy = 400, 340, 70, 90
    x0 = centered(1536, 3, bw, gx)
    y0 = (1024 - (2 * bh + gy)) / 2
    body = "".join(topbox(x0 + (i % 3) * (bw + gx), y0 + (i // 3) * (bh + gy), bw, bh, k, seed=i * 13, deg=degs[i])
                   for i, k in enumerate(kinds))
    return svg(1536, 1024, body)


def landing_final_week():
    """마지막 구역 960 × 642 (라임 바탕 위): 다섯 통 + 한 칸씩 채운 판"""
    kinds = ["jeyuk", "dubu", "teriyaki", "broccoli", "gamja"]
    bw, gap = 164, 20
    x0 = centered(960, 5, bw, gap)
    body = "".join(topbox(x0 + i * (bw + gap), 150 + (i % 2) * 24, bw, 210, k, seed=i * 3, deg=(-3, 2, -2, 3, -1)[i])
                   for i, k in enumerate(kinds))
    body += cells(centered(960, 5, 120, 18), 440, [FOREST] * 4 + [WHITE], 120, 52, 18, rx=18)
    return svg(960, 642, body)


def main():
    PROTO_OUT.mkdir(parents=True, exist_ok=True)
    LANDING_OUT.mkdir(parents=True, exist_ok=True)
    files = {
        PROTO_OUT / "g1-first.svg": g1_first(),
        PROTO_OUT / "g2-rest.svg": g2_rest(),
        PROTO_OUT / "g3-empty.svg": g3_empty(),
        PROTO_OUT / "g4-result.svg": g4_result(),
        PROTO_OUT / "g5-class.svg": g5_class(),
        LANDING_OUT / "hero-boxes.svg": landing_hero_boxes(),
        LANDING_OUT / "hero-stack.svg": landing_hero_stack(),
        LANDING_OUT / "together.svg": landing_together(),
        LANDING_OUT / "final-week.svg": landing_final_week(),
    }
    for k in FOOD:
        files[PROTO_OUT / f"m-{k}.svg"] = menu_thumb(k)
    for path, text in files.items():
        path.write_text(text, encoding="utf-8")
    print(f"만듦 {len(files)}개: {PROTO_OUT}, {LANDING_OUT}")


if __name__ == "__main__":
    main()
