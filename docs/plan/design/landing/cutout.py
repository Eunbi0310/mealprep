"""프로토타입 그림(흰 바탕 JPG)의 바탕을 빼서 투명 PNG로 만듦.

가장자리에서 이어진 흰색만 지우므로 그림 속 흰 밥·흰 통은 남음.
쓰는 법: python docs/plan/design/landing/cutout.py
결과: docs/plan/design/landing/images/*.webp (g2·g5는 바탕 그림자·가운데 흰 면이 남아 랜딩에서 쓰지 않음)
"""
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "uiux" / "prototype" / "images"
OUT = HERE / "images"
NAMES = ["g1-first", "g2-rest", "g3-empty", "g4-result", "g5-class"]
LIMIT = 236  # 세 값 모두 이보다 밝으면 바탕 후보


def cut(name: str) -> None:
    im = Image.open(SRC / f"{name}.jpg").convert("RGB")
    w, h = im.size
    px = im.load()
    bg = bytearray(w * h)  # 1 = 바탕
    q = deque()
    for x in range(w):
        q.extend([(x, 0), (x, h - 1)])
    for y in range(h):
        q.extend([(0, y), (w - 1, y)])
    while q:
        x, y = q.popleft()
        i = y * w + x
        if bg[i]:
            continue
        r, g, b = px[x, y]
        if min(r, g, b) < LIMIT:
            continue
        bg[i] = 1
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    alpha = Image.frombytes("L", (w, h), bytes(0 if v else 255 for v in bg))
    # 가장자리를 1px 줄이고 부드럽게 (흰 테두리 남지 않게)
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox:
        out = out.crop(bbox)
    OUT.mkdir(exist_ok=True)
    out.save(OUT / f"{name}.webp", "WEBP", quality=86, method=6)
    print(name, out.size)


if __name__ == "__main__":
    for n in NAMES:
        cut(n)
