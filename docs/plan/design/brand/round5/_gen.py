# 5차: 1차 B1·A2를 그대로 두고 조금씩 고친 판. 평면 단색
INK, LIME, GRAY, PAPER = "#2A2A2A", "#B4E33F", "#B9B9B9", "#F4F4F1"
def save(n, body):
    open(n + ".svg", "w", encoding="utf-8").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">{body}</svg>\n')

# A2 공통 칸 모양 (정돈: 칸 34, 사이 6, P 둥근 쪽 왼 모서리도 둥글림, 점은 칸 가운데)
def p_cells(tl, bowl, bl, dot, r=12):
    return (f'<rect x="24" y="22" width="34" height="34" rx="{r}" fill="{tl}"/>'
            f'<path d="M{64+r} 22 H77 A22 22 0 0 1 77 66 H{64+r} A{r} {r} 0 0 1 64 {66-r} V{22+r} A{r} {r} 0 0 1 {64+r} 22 Z" fill="{bowl}"/>'
            f'<rect x="24" y="62" width="34" height="34" rx="{r}" fill="{bl}"/>'
            f'<circle cx="81" cy="80" r="8" fill="{dot}"/>')
TILE = f'<rect width="120" height="120" rx="32" fill="{INK}"/>'
# A2-a 그대로 + 더 말랑하고 정돈됨
save("A2-a", TILE + p_cells(LIME, LIME, LIME, GRAY))
save("A2-a-dark", p_cells(LIME, LIME, LIME, GRAY))
# A2-b 진회색 칸 + 방금 먹은 한 칸만 라임 (타일 없이 흰 바탕에 바로)
save("A2-b", p_cells(INK, INK, LIME, GRAY))
save("A2-b-dark", p_cells(PAPER, PAPER, LIME, "#6A6A6A"))

# B1 공통 상추 (1차 최종판 모양)
CROWN = ('<circle cx="60" cy="28" r="19"/><circle cx="37" cy="36" r="18"/><circle cx="83" cy="36" r="18"/>'
         '<circle cx="25" cy="57" r="16"/><circle cx="95" cy="57" r="16"/><circle cx="60" cy="54" r="28"/>'
         '<circle cx="38" cy="72" r="14"/><circle cx="82" cy="72" r="14"/>')
STEM = '<path d="M43 76 C46 90 41 100 45 106 C48 111 54 113 60 113 C66 113 72 111 75 106 C79 100 74 90 77 76 Z"/>'
INNER = "M50 84 C52 94 48 100 51 104 C53 107 56 108 60 108 C64 108 67 107 69 104 C72 100 68 94 70 84 Z"
def tile_dark(): return f'<rect width="120" height="120" rx="30" fill="{INK}"/>'
# B1-a 잎맥을 세 줄로 줄여 작은 크기에서 더 또렷하게
def b1a(neg, tile):
    return ((tile_dark() if tile else "") + f'<g fill="{LIME}">{CROWN}{STEM}</g><path d="{INNER}" fill="{neg}"/>'
            f'<g fill="none" stroke="{neg}" stroke-width="5.5" stroke-linecap="round">'
            '<path d="M60 92 V36"/><path d="M57 88 C51 74 42 66 31 61"/><path d="M63 88 C69 74 78 66 89 61"/></g>')
save("B1-a", b1a("#FFFFFF", False)); save("B1-a-dark", b1a(INK, True))
# B1-b 잎은 라임, 줄기는 진회색 (글자 색과 이어짐)
def b1b(stem, neg, tile):
    return ((tile_dark() if tile else "") + f'<g fill="{LIME}">{CROWN}</g>'
            f'<g fill="{stem}">{STEM}</g>'
            f'<g fill="none" stroke="{neg}" stroke-width="5" stroke-linecap="round">'
            '<path d="M60 70 V36"/><path d="M58 66 C52 58 44 52 34 49"/><path d="M62 66 C68 58 76 52 86 49"/></g>'
            f'<g fill="none" stroke="{stem}" stroke-width="5" stroke-linecap="round"><path d="M60 70 V78"/></g>')
save("B1-b", b1b(INK, "#FFFFFF", False)); save("B1-b-dark", b1b(PAPER, INK, True))
