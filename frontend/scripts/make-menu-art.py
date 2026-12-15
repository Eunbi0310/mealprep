"""직접 적는 메뉴에 고르는 음식 그림 12개를 SVG로 만듦 (G-4, 메뉴 그림 6개와 같은 평면 단색 그림체)

규칙: 그림자·광택·그라데이션·반투명 없음. 도형 하나는 색 하나. 바탕은 지금 메뉴 그림과 같은 연초록 면(#E6EEE6) 128 x 128
쓰는 법: python frontend/scripts/make-menu-art.py  (frontend/src/assets/images/menu/ 에 f-*.svg 12개)
열쇠(= 파일 이름)는 한 번 내보내면 지우거나 뜻을 바꾸지 않음 (D-82 ~ D-83)
"""
import math
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "images" / "menu"

FOREST = "#1F4D3A"
LIME = "#B4E33F"
BG = "#E6EEE6"
WHITE = "#FFFFFF"
RICE = "#FFFDF6"
RICE_DOT = "#E4DCC8"
BROWN = "#8A4B22"
DBROWN = "#6B3716"
RED = "#B5452B"
ORANGE = "#E39A4F"
YELLOW = "#F2C94C"
GREEN = "#4E8F3A"
LGREEN = "#8DBF5A"
PALE = "#C9DE9B"
CREAM = "#F3E3C8"


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def circle(cx, cy, r, fill):
    return f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{fill}"/>'


def ell(cx, cy, rx, ry, fill, deg=0):
    t = f' transform="rotate({deg} {f(cx)} {f(cy)})"' if deg else ""
    return f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="{fill}"{t}/>'


def rect(x, y, w, h, rx, fill, deg=0):
    t = f' transform="rotate({deg} {f(x + w / 2)} {f(y + h / 2)})"' if deg else ""
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(rx)}" fill="{fill}"{t}/>'


def poly(points, fill):
    return f'<polygon points="{" ".join(f"{f(x)},{f(y)}" for x, y in points)}" fill="{fill}"/>'


def path(d, fill):
    return f'<path d="{d}" fill="{fill}"/>'


def line(x1, y1, x2, y2, w, color):
    return (f'<line x1="{f(x1)}" y1="{f(y1)}" x2="{f(x2)}" y2="{f(y2)}" stroke="{color}" '
            f'stroke-width="{f(w)}" stroke-linecap="round"/>')


def wave(x1, y, x2, amp, w, color, phase=0):
    """가로로 굽이치는 굵은 줄 (면발)"""
    n = 4
    step = (x2 - x1) / n
    d = f"M{f(x1)} {f(y)}"
    for i in range(n):
        sign = 1 if (i + phase) % 2 == 0 else -1
        d += f" q{f(step / 2)} {f(-amp * sign)} {f(step)} 0"
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{f(w)}" stroke-linecap="round"/>'


def rice_mound(cx, cy, rx, ry, seed):
    r = random.Random(seed)
    out = [ell(cx, cy, rx, ry, RICE)]
    for _ in range(14):
        a, d = r.uniform(0, 6.28), r.uniform(0.15, 0.8)
        x, y = cx + math.cos(a) * rx * d, cy + math.sin(a) * ry * d
        out.append(ell(x, y, 2.6, 1.5, RICE_DOT, r.randint(0, 170)))
    return "".join(out)


def svg(body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">'
            f'<rect width="128" height="128" fill="{BG}"/>{body}</svg>\n')


def bap():
    """밥: 공기에 소복이 담은 흰 밥"""
    b = rice_mound(64, 62, 38, 30, 1)
    b += path("M16 66 H112 Q112 112 64 112 Q16 112 16 66 Z", FOREST)
    b += rect(16, 64, 96, 9, 4.5, LIME)
    b += rect(48, 110, 32, 6, 3, FOREST)
    return b


def guk():
    """국·찌개: 뚝배기에 붉은 국물, 두부·파, 김"""
    b = path("M14 58 H114 Q114 112 64 112 Q14 112 14 58 Z", DBROWN)
    b += rect(8, 52, 112, 14, 7, BROWN)
    b += ell(64, 52, 52, 12, RED)
    b += rect(42, 46, 16, 12, 3, CREAM, -8) + rect(66, 48, 16, 12, 3, CREAM, 10)
    b += circle(90, 50, 3.2, GREEN) + circle(36, 54, 3.2, GREEN) + circle(58, 56, 2.8, GREEN)
    for x in (44, 64, 84):
        b += path(f"M{x} 36 q-6 -8 0 -14 q6 -6 0 -14", "none").replace('fill="none"', f'fill="none" stroke="{FOREST}" stroke-width="3.5" stroke-linecap="round"')
    return b


def curry():
    """카레: 접시에 밥 + 노란 갈색 카레, 당근·감자"""
    b = circle(64, 64, 54, WHITE) + circle(64, 64, 42, "#EDEFE8")
    b += rice_mound(46, 64, 22, 30, 5)
    b += path("M62 30 Q112 34 108 66 Q104 100 66 98 Q80 64 62 30 Z", "#C98A1F")
    b += rect(80, 52, 12, 12, 3, ORANGE, 15) + rect(88, 72, 12, 12, 3, ORANGE, -10)
    b += rect(72, 76, 12, 11, 4, "#F0D58A", 20) + circle(98, 56, 3, GREEN)
    return b


def bokkeum():
    """볶음밥: 둥근 팬 위 노릇한 밥알, 파·당근·달걀 조각"""
    b = rect(104, 58, 24, 12, 6, FOREST)
    b += circle(58, 64, 52, FOREST) + circle(58, 64, 44, "#E8C35A")
    r = random.Random(7)
    for _ in range(26):
        a, d = r.uniform(0, 6.28), r.uniform(0.1, 0.9)
        b += ell(58 + math.cos(a) * 40 * d, 64 + math.sin(a) * 40 * d, 3.2, 1.8, "#F7E3A0", r.randint(0, 170))
    for color in (GREEN, ORANGE, RED, YELLOW, GREEN, ORANGE, GREEN, RED, YELLOW, GREEN):
        a, d = r.uniform(0, 6.28), r.uniform(0.15, 0.85)
        b += rect(58 + math.cos(a) * 38 * d - 4, 64 + math.sin(a) * 38 * d - 4, 8, 8, 2.5, color, r.randint(0, 80))
    return b


def pasta():
    """파스타: 흰 접시에 둥지 모양 면, 붉은 소스와 바질 잎"""
    b = circle(64, 64, 56, WHITE)
    b += circle(64, 66, 38, "#E7C766")
    for i, rad in enumerate((32, 24, 16)):
        b += f'<circle cx="64" cy="66" r="{rad}" fill="none" stroke="{"#F3DE95" if i % 2 == 0 else "#D6B04C"}" stroke-width="6"/>'
    b += circle(66, 62, 13, RED)
    b += ell(50, 50, 9, 5, GREEN, -40) + ell(78, 48, 9, 5, GREEN, 30)
    b += circle(60, 62, 2.2, "#8E3320") + circle(72, 66, 2.2, "#8E3320")
    return b


def salad():
    """샐러드: 초록 잎, 토마토, 옥수수를 담은 그릇"""
    b = path("M10 62 H118 Q118 114 64 114 Q10 114 10 62 Z", FOREST)
    b += rect(6, 56, 116, 12, 6, LIME)
    for cx, cy, rx, ry, c, d in [
        (34, 46, 20, 11, GREEN, -25), (64, 40, 22, 12, LGREEN, 5), (94, 46, 20, 11, GREEN, 25),
        (50, 54, 18, 9, LGREEN, -10), (80, 54, 18, 9, GREEN, 12),
    ]:
        b += ell(cx, cy, rx, ry, c, d)
    b += circle(46, 38, 9, RED) + circle(80, 34, 9, RED) + circle(64, 52, 8, RED)
    for x, y in ((58, 30), (96, 48), (30, 50), (70, 44)):
        b += circle(x, y, 3, YELLOW)
    return b


def fish():
    """생선: 접시 위 구운 생선 (몸통·꼬리·눈·줄무늬)"""
    b = ell(64, 70, 58, 38, WHITE)
    b += poly([(98, 70), (122, 46), (116, 70), (122, 94)], ORANGE)
    b += ell(60, 70, 40, 22, ORANGE)
    for x in (44, 58, 72, 86):
        b += rect(x - 3, 54, 6, 33, 3, "#C9762F", 12)
    b += circle(30, 64, 5, WHITE) + circle(30, 64, 2.4, FOREST)
    b += poly([(54, 50), (66, 38), (78, 52)], "#C9762F")
    b += ell(104, 100, 12, 7, YELLOW, -10) + ell(108, 106, 6, 4, "#E8B93A", 20)
    return b


def egg():
    """달걀: 프라이팬 위 반숙 달걀프라이"""
    b = rect(100, 58, 28, 12, 6, DBROWN)
    b += circle(56, 64, 50, FOREST)
    b += path("M24 62 Q22 36 46 30 Q64 20 80 32 Q100 36 94 62 Q100 86 76 94 Q56 104 40 92 Q18 84 24 62 Z", WHITE)
    b += circle(58, 62, 19, YELLOW)
    return b


def meat():
    """고기구이: 구운 자국 있는 고기, 쌈 채소, 고추"""
    b = ell(60, 74, 52, 36, GREEN, -8) + ell(48, 62, 40, 24, LGREEN, -8)
    b += path("M16 74 Q14 40 56 36 Q108 34 108 70 Q104 108 56 106 Q18 106 16 74 Z", BROWN)
    b += path("M24 72 Q24 48 56 46 Q96 46 98 70 Q94 96 56 96 Q26 96 24 72 Z", DBROWN)
    for x in (34, 50, 66, 82):
        b += line(x + 4, 52, x - 10, 94, 5, "#A5642F")
    b += rect(86, 22, 30, 9, 4.5, RED, 30) + circle(115, 44, 3, GREEN)
    return b


def namul():
    """나물: 그릇에 담긴 푸른 나물 무침, 깨"""
    b = circle(64, 64, 54, FOREST) + circle(64, 64, 46, "#DCE8DF")
    r = random.Random(11)
    for i in range(20):
        a = r.uniform(0, 6.28)
        d = r.uniform(0, 28)
        b += rect(64 + math.cos(a) * d - 16, 64 + math.sin(a) * d - 3, 32, 6.5, 3.2, GREEN if i % 2 else LGREEN, r.randint(0, 170))
    for _ in range(14):
        a, d = r.uniform(0, 6.28), r.uniform(0, 34)
        b += circle(64 + math.cos(a) * d, 64 + math.sin(a) * d, 1.8, RICE)
    return b


def sandwich():
    """샌드위치: 식빵 두 쪽 사이에 상추·토마토·치즈·햄"""
    b = path("M14 54 Q14 24 64 24 Q114 24 114 54 Z", "#D9A55A")
    b += rect(14, 50, 100, 8, 4, "#C58B3F")
    b += rect(10, 58, 108, 9, 4.5, LGREEN) + rect(14, 67, 100, 10, 3, RED) + rect(10, 77, 108, 8, 2, YELLOW)
    b += rect(14, 85, 100, 9, 4, "#E9A0A0")
    b += path("M14 94 H114 V102 Q114 110 106 110 H22 Q14 110 14 102 Z", "#D9A55A")
    b += rect(40, 34, 8, 4, 2, "#F2D9A5") + rect(62, 30, 8, 4, 2, "#F2D9A5") + rect(84, 34, 8, 4, 2, "#F2D9A5")
    return b


def noodle():
    """면: 그릇에 담긴 국수 (면발·달걀·파), 젓가락"""
    b = circle(64, 66, 54, FOREST) + circle(64, 66, 45, ORANGE)
    for i, y in enumerate((44, 56, 68, 80)):
        b += wave(32, y, 96, 5, 7, "#F7E7A6" if i % 2 == 0 else "#EBD27A", i)
    b += ell(88, 82, 13, 10, WHITE) + circle(88, 82, 5.5, YELLOW)
    b += rect(36, 84, 24, 12, 3, "#2F3B34", -10)
    for x, y in ((50, 36), (60, 34), (76, 40), (42, 50)):
        b += circle(x, y, 3, GREEN)
    b += line(66, 6, 98, 40, 4.5, CREAM) + line(76, 4, 108, 36, 4.5, CREAM)
    return b


ART = {
    "f-bap": bap, "f-guk": guk, "f-curry": curry, "f-bokkeum": bokkeum, "f-pasta": pasta, "f-salad": salad,
    "f-fish": fish, "f-egg": egg, "f-meat": meat, "f-namul": namul, "f-sandwich": sandwich, "f-noodle": noodle,
}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for key, fn in ART.items():
        (OUT / f"{key}.svg").write_text(svg(fn()), encoding="utf-8")
    print(f"{len(ART)}개 만듦 -> {OUT}")
