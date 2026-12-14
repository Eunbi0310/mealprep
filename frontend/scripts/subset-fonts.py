"""
글꼴 Pretendard TTF → woff2 + 한글 부분 집합 (HL 6.1.3 6번)

쓰임 (frontend 폴더에서):  python scripts/subset-fonts.py
- 원본: 프로토타입 글꼴 3개 (docs/plan/design/uiux/prototype/fonts/*.ttf, 읽기만 함)
- 결과: src/assets/fonts/pretendard-{굵기}-{core|ext}.woff2 6개 + src/styles/fonts.css
- 굵기 이름표는 파일 속 실제 굵기를 따름 (Regular 이름 파일 속은 Bold 700, 프로토타입과 같게 붙임)

나누는 법 (같은 글꼴 이름에 unicode-range 두 갈래, 브라우저는 화면에 나온 글자의 갈래만 받음)
- core: 화면 코드(src)에 적힌 글자 전부 + 영문·숫자·기호. 서비스 워커가 미리 받음 (앱을 처음 열 때부터 같은 모양)
- ext : KS X 1001 한글 2,350자 + 한글 낱자 중 core에 없는 글자. 사용자가 적은 메뉴 이름 · 서버 문구에 나올 때만 받음
  (서비스 워커가 처음 받은 뒤 기기에 둠, sw.ts 글꼴 갈래). 그 밖의 드문 글자는 시스템 글꼴로 보임
- woff2 압축: brotli 모듈이 없으면 Node 내장 zlib brotli(같은 구글 brotli)로 함 (node 22 이상)
"""
from __future__ import annotations

import json
import subprocess
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # frontend/
SRC = ROOT / "src"
PROTO_FONTS = ROOT.parent / "docs" / "plan" / "design" / "uiux" / "prototype" / "fonts"
OUT_FONTS = SRC / "assets" / "fonts"
OUT_CSS = SRC / "styles" / "fonts.css"

# (원본 파일, 파일 이름표, CSS font-weight 범위)
FACES = [
    ("Pretendard-Medium.ttf", "500", "100 500"),
    ("Pretendard-Regular.ttf", "700", "600 700"),   # 파일 속은 Pretendard Bold 700
    ("Pretendard-Black.ttf", "900", "800 900"),
]

# 화면에 늘 쓰는 영문·숫자·기호 (코드에 안 적혀도 서버 문구·사용자 입력에 나옴)
BASE_RANGES = [(0x20, 0x7E), (0xA0, 0xFF), (0x2010, 0x2027), (0x2030, 0x203A), (0x2190, 0x2199), (0x2022, 0x2022),
               (0x00B7, 0x00B7), (0x2026, 0x2026), (0x223C, 0x223C), (0x3000, 0x3003), (0x3008, 0x3011)]


def install_node_brotli() -> None:
    """brotli 파이썬 모듈이 없을 때 Node 내장 brotli로 바꿔 끼움 (fontTools woff2가 compress만 부름)"""
    try:
        import brotli  # noqa: F401
        return
    except ImportError:
        pass
    js = (
        "const z=require('zlib');let b=[];process.stdin.on('data',d=>b.push(d));process.stdin.on('end',()=>{"
        "const buf=Buffer.concat(b);const mode=process.argv[1];"
        "const out=mode==='d'?z.brotliDecompressSync(buf):z.brotliCompressSync(buf,{params:{"
        "[z.constants.BROTLI_PARAM_MODE]:z.constants.BROTLI_MODE_FONT,[z.constants.BROTLI_PARAM_QUALITY]:11,"
        "[z.constants.BROTLI_PARAM_SIZE_HINT]:buf.length}});process.stdout.write(out);});"
    )

    def run(data: bytes, mode: str) -> bytes:
        return subprocess.run(["node", "-e", js, mode], input=data, capture_output=True, check=True).stdout

    shim = types.ModuleType("brotli")
    shim.MODE_GENERIC, shim.MODE_TEXT, shim.MODE_FONT = 0, 1, 2
    shim.compress = lambda data, mode=2, quality=11, lgwin=22, lgblock=0: run(bytes(data), "c")
    shim.decompress = lambda data: run(bytes(data), "d")
    sys.modules["brotli"] = shim


def chars_in_source() -> set[int]:
    """src 안 화면 코드에 적힌 글자 (생성된 API 형 · 시험 파일 포함: 시험 문구도 화면 문구와 같음)"""
    out: set[int] = set()
    for p in SRC.rglob("*"):
        if p.suffix not in {".ts", ".tsx", ".css", ".html"} or not p.is_file():
            continue
        for ch in p.read_text(encoding="utf-8"):
            cp = ord(ch)
            if cp >= 0x80:
                out.add(cp)
    for ch in (ROOT / "index.html").read_text(encoding="utf-8"):
        if ord(ch) >= 0x80:
            out.add(ord(ch))
    return out


def ks_x_1001_hangul() -> set[int]:
    out = set()
    for cp in range(0xAC00, 0xD7A4):
        try:
            # 완성형 2,350자는 2바이트. 나머지는 파이썬이 낱자 8바이트 묶음으로 바꿔 주므로 뺌
            if len(chr(cp).encode("euc-kr")) == 2:
                out.add(cp)
        except UnicodeEncodeError:
            pass
    return out


def to_ranges(cps: set[int]) -> list[tuple[int, int]]:
    s = sorted(cps)
    out: list[tuple[int, int]] = []
    for c in s:
        if out and c == out[-1][1] + 1:
            out[-1] = (out[-1][0], c)
        else:
            out.append((c, c))
    return out


def css_range(cps: set[int]) -> str:
    parts = []
    for a, b in to_ranges(cps):
        parts.append(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}")
    return ", ".join(parts)


def subset(src: Path, cps: set[int], out: Path) -> set[int]:
    from fontTools import subset as fts
    from fontTools.ttLib import TTFont

    font = TTFont(src)
    have = set(font.getBestCmap().keys())
    keep = cps & have
    opts = fts.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.hinting = False          # 휴대폰 화면은 힌트를 거의 쓰지 않음 → 크기 줄임
    opts.desubroutinize = True
    s = fts.Subsetter(options=opts)
    s.populate(unicodes=sorted(keep))
    s.subset(font)
    font.flavor = "woff2"
    font.save(out)
    return keep


def main() -> None:
    install_node_brotli()
    base = set()
    for a, b in BASE_RANGES:
        base.update(range(a, b + 1))
    core_wanted = base | chars_in_source()
    ext_wanted = (ks_x_1001_hangul() | set(range(0x3131, 0x318F))) - core_wanted

    OUT_FONTS.mkdir(parents=True, exist_ok=True)
    report = []
    faces_css = []
    for file, label, weight in FACES:
        src = PROTO_FONTS / file
        core_out = OUT_FONTS / f"pretendard-{label}-core.woff2"
        ext_out = OUT_FONTS / f"pretendard-{label}-ext.woff2"
        core = subset(src, core_wanted, core_out)
        ext = subset(src, ext_wanted, ext_out)
        report.append({"face": file, "weight": weight, "core_glyph_chars": len(core), "core_bytes": core_out.stat().st_size,
                       "ext_chars": len(ext), "ext_bytes": ext_out.stat().st_size})
        for kind, cps, out in (("core", core, core_out), ("ext", ext, ext_out)):
            faces_css.append(
                "@font-face {\n"
                f'  font-family: "Pretendard"; font-style: normal; font-weight: {weight}; font-display: swap;\n'
                f'  src: url("../assets/fonts/{out.name}") format("woff2");\n'
                f"  unicode-range: {css_range(cps)};\n"
                "}\n"
            )

    header = (
        "/* 글꼴 Pretendard - scripts/subset-fonts.py가 만든 파일. 손으로 고치지 않음 (다시 만들면 덮어씀)\n"
        "   - woff2 + 한글 부분 집합 (HL 6.1.3 6번). 굵기 3개: 100 ~ 500 = Medium(500), 600 ~ 700 = Regular 이름 파일(속은 Bold 700),\n"
        "     800 ~ 900 = Black. 프로토타입 common.css 0장과 같은 굵기 짝\n"
        "   - core: 화면 코드에 적힌 글자 + 영문·숫자·기호 (서비스 워커가 미리 받음)\n"
        "   - ext : KS X 1001 한글 2,350자 + 한글 낱자 중 core에 없는 글자 (나올 때만 받음, 받은 뒤 기기에 둠)\n"
        "   - 화면 문구를 새로 쓰면 `python scripts/subset-fonts.py`를 다시 돌림 (안 돌려도 ext가 받쳐 줌) */\n"
    )
    OUT_CSS.write_text(header + "".join(faces_css), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=1))
    total_core = sum(r["core_bytes"] for r in report)
    total_ext = sum(r["ext_bytes"] for r in report)
    print(f"core 합계 {total_core:,} bytes / ext 합계 {total_ext:,} bytes")


if __name__ == "__main__":
    main()
