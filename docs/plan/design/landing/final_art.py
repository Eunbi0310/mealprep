"""마지막 구역 그림: /codex-image(gpt-image-2)로 만든 바탕 투명 그림(source/final-week.png)을
여백만 잘라 webp로 줄임. 원본이 처음부터 투명이라 바탕 빼기(누끼)를 따로 하지 않음.
쓰는 법: python docs/plan/design/landing/final_art.py → images/final-week.webp"""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
im = Image.open(HERE / "source" / "final-week.png").convert("RGBA")
alpha = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
im = im.crop(alpha.getbbox())
im = im.resize((960, round(im.height * 960 / im.width)), Image.LANCZOS)
dst = HERE / "images" / "final-week.webp"
im.save(dst, quality=88, method=6)
print(dst.name, im.size, dst.stat().st_size, "bytes")
