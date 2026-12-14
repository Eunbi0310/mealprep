# 2차 로고 후보 SVG 생성기 (viewBox 120, 타일 둥글기 27 = iOS 비율)
LIME, LIME_D, LIME_L, INK, INK_D = "#B4E33F", "#8FC21F", "#DDF39A", "#2A2A2A", "#1C1C1C"
def tile(kind):
    if kind == "light":
        g = '<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EEF0EA"/></linearGradient>'
    elif kind == "lime":
        g = f'<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C6EE55"/><stop offset="1" stop-color="{LIME_D}"/></linearGradient>'
    else:
        g = f'<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A3A3A"/><stop offset="1" stop-color="{INK_D}"/></linearGradient>'
    gloss = '<linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>'
    return g + gloss, '<rect width="120" height="120" rx="27" fill="url(#t)"/>', '<rect width="120" height="120" rx="27" fill="url(#gl)"/>'
def svg(name, kind, defs, body, gloss=True):
    td, t, gl = tile(kind)
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs>{td}{defs}</defs>{t}{body}{gl if gloss else ""}</svg>\n'
    open(name + ".svg", "w", encoding="utf-8").write(s)
def lg(i, a, b, x2="0", y2="1"):
    return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'

# R1 쌓인 통 + 체크 (마지막 통까지)
def stack(name, kind, back, mid, front, check):
    body = (f'<rect x="26" y="22" width="68" height="40" rx="16" fill="{back}"/>'
            f'<rect x="21" y="34" width="78" height="44" rx="18" fill="{mid}"/>'
            f'<rect x="16" y="48" width="88" height="52" rx="21" fill="url(#f)"/>'
            f'<path d="M45 74 l10 10 l20 -21" fill="none" stroke="{check}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>')
    svg(name, kind, lg("f", *front), body)
stack("R1-stack", "light", LIME_L, LIME, ("#3A3A3A", INK_D), "#FFFFFF")
stack("R1-stack-dark", "dark", "#5E7424", LIME_D, ("#CDEF6A", LIME), INK)

# R2 반투명 두 면이 겹친 기울어진 P (Qbuck 결)
def overlap(name, kind, a, b, blend):
    body = (f'<g style="isolation:isolate" transform="translate(14 0) skewX(-12)">'
            f'<rect x="30" y="26" width="26" height="70" rx="9" fill="url(#a)"/>'
            f'<path d="M38 26 H74 A22 22 0 0 1 74 70 H38 Z" fill="url(#b)" style="mix-blend-mode:{blend}" opacity=".9"/></g>')
    svg(name, kind, lg("a", *a) + lg("b", *b, x2="1", y2="1"), body)
overlap("R2-overlap-p", "light", (LIME, LIME_D), ("#D3F07A", "#A6D832"), "multiply")
overlap("R2-overlap-p-dark", "dark", (LIME, LIME_D), ("#E6F8B0", "#B4E33F"), "screen")

# R3 속이 통인 P (모노그램)
def counter(name, kind, pfill, hole):
    body = (f'<rect x="28" y="22" width="68" height="58" rx="22" fill="{pfill}"/>'
            f'<rect x="28" y="22" width="26" height="78" rx="13" fill="{pfill}"/>'
            f'<rect x="45" y="36" width="35" height="30" rx="10" fill="{hole}"/>'
            '')
    svg(name, kind, "", body)
counter("R3-counter-p", "lime", INK, "url(#t)")
counter("R3-counter-p-dark", "dark", LIME, "url(#t)")

# R4 두 잎이 겹친 새싹 = 체크 (B 발전)
def leaves(name, kind, l, r, blend):
    body = (f'<g style="isolation:isolate">'
            f'<path d="M58 98 C34 90 22 64 30 34 C50 44 64 70 58 98 Z" fill="url(#l)"/>'
            f'<path d="M56 98 C60 64 76 38 100 26 C108 60 90 90 56 98 Z" fill="url(#r)" style="mix-blend-mode:{blend}" opacity=".92"/></g>')
    svg(name, kind, lg("l", *l) + lg("r", *r, x2="1", y2="0"), body)
leaves("R4-leaves", "light", (LIME, LIME_D), ("#D3F07A", "#A6D832"), "multiply")
leaves("R4-leaves-dark", "dark", (LIME, LIME_D), ("#E6F8B0", LIME), "screen")

# R5 칸 도시락 (A 발전): 진회색 타일, 세 칸 라임, 마지막 칸 반투명
def grid(name, kind, cell, last, op):
    c = lambda x, y, f, o=1: f'<rect x="{x}" y="{y}" width="38" height="38" rx="12" fill="{f}" opacity="{o}"/>'
    body = c(19, 19, cell) + c(63, 19, cell) + c(19, 63, cell) + c(63, 63, last, op)
    svg(name, kind, lg("c", "#CDEF6A", LIME_D), body)
grid("R5-grid", "lime", INK, INK, .22)
grid("R5-grid-dark", "dark", "url(#c)", "url(#c)", .28)

# R6 잎 한 장 + 안쪽에 겹친 잎 (B 발전, 정제된 상추 잎)
def leaf2(name, kind, outer, inner, blend):
    body = (f'<g style="isolation:isolate">'
            f'<path d="M22 98 C20 56 46 26 100 22 C102 72 74 100 22 98 Z" fill="url(#o)"/>'
            f'<path d="M22 98 C30 76 50 62 78 58 C70 84 50 98 22 98 Z" fill="url(#i)" style="mix-blend-mode:{blend}" opacity=".85"/></g>')
    svg(name, kind, lg("o", *outer, x2="1", y2="1") + lg("i", *inner, x2="1", y2="0"), body)
leaf2("R6-leaf", "light", ("#C6EE55", LIME), (LIME_D, "#7AAE12"), "multiply")
leaf2("R6-leaf-dark", "dark", ("#C6EE55", LIME), ("#6E9A12", LIME_D), "normal")

# R7 포크가 체크로 이어짐 (먹었다 = 체크)
def forkcheck(name, kind, ink):
    st = f'fill="none" stroke="{ink}" stroke-linecap="round" stroke-linejoin="round"'
    body = (f'<path d="M30 24 V42 M42 24 V42 M54 24 V42" {st} stroke-width="7"/>'
            f'<path d="M30 40 Q30 56 42 56 Q54 56 54 40" {st} stroke-width="7"/>'
            f'<path d="M42 56 V76 Q42 92 56 88 L94 50" {st} stroke-width="11"/>')
    svg(name, kind, "", body)
forkcheck("R7-fork-check", "lime", INK)
forkcheck("R7-fork-check-dark", "dark", LIME)
