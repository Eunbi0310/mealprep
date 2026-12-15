"""
MealRoutine 앱 장면 그림(평면 단색) 생성기. 실행: python gen_scenes.py  → frontend/src/assets/images/scene/*.svg
- 얼굴 4종(머리 모양·피부색만 다름, 성별·나이를 정하지 않음), 그라데이션·광택·그림자 없음
- 색: 숲 초록 #1F4D3A, 라임 #B4E33F(작은 면만), 연한 바탕 #E6EEE6 / #DCE8DF, 포인트 #F2C94C #E8833A #7FB8E6
"""
import os, math
OUT = os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', '..', 'frontend', 'src', 'assets', 'images', 'scene')
G, L, BG, BG2, W = '#1F4D3A', '#B4E33F', '#E6EEE6', '#DCE8DF', '#FFFDF6'
Y, O, B, R = '#F2C94C', '#E8833A', '#7FB8E6', '#B5452B'
SKIN = {'a': '#F2C9A5', 'b': '#D9A67E', 'c': '#B98A66'}
HAIR = {'a': '#3B2A20', 'b': '#7A4A2A', 'c': '#5A3A28', 'd': '#2B2B2B'}

def f(n): return ('%.1f' % n).rstrip('0').rstrip('.')

def hair(style, col):
    if style == 'short':
        return f'<path d="M-15 -1 A15 15 0 0 1 15 -1 L15 -5 Q0 -9 -15 -5Z" fill="{col}"/><path d="M-15 -2 A15 15 0 0 1 15 -2 Q0 -12 -15 -2Z" fill="{col}"/>'
    if style == 'bun':
        return f'<circle cx="0" cy="-17" r="7" fill="{col}"/><path d="M-15 -1 A15 15 0 0 1 15 -1 Q0 -11 -15 -1Z" fill="{col}"/>'
    if style == 'long':
        return f'<rect x="-17" y="-15" width="34" height="30" rx="14" fill="{col}"/>'  # 머리 뒤. 앞머리는 head 뒤에 그림
    if style == 'cap':
        return f'<path d="M-15 -2 A15 15 0 0 1 15 -2Z" fill="{G}"/><rect x="-4" y="-5" width="24" height="5" rx="2.5" fill="{G}"/>'
    return ''

def box_item(dx=0, dy=0, filled=True):
    s = f'<g transform="translate({dx} {dy})"><rect x="-19" y="28" width="38" height="22" rx="5.5" fill="{G}"/><rect x="-16" y="31" width="32" height="16" rx="4" fill="{BG}"/><rect x="-14.5" y="32.5" width="12.2" height="13" rx="2.6" fill="{W}"/>'
    if filled:
        s += f'<ellipse cx="2.4" cy="36.8" rx="3.5" ry="2.2" fill="{R}" transform="rotate(-20 2.4 36.8)"/><ellipse cx="6.2" cy="39.5" rx="3.5" ry="2.2" fill="#8E3320" transform="rotate(-3 6.2 39.5)"/><ellipse cx="2.8" cy="42.1" rx="3.5" ry="2.2" fill="#8E3320" transform="rotate(14 2.8 42.1)"/><ellipse cx="6.6" cy="36.2" rx="3.5" ry="2.2" fill="{R}" transform="rotate(31 6.6 36.2)"/>'
    return s + '</g>'

def person(x, y, k=1.0, skin='a', hs='short', hc='a', shirt=L, item='box', arms='hold', face='smile'):
    """item: box | none | flag | glass | plug  / arms: hold(아래 앞) | up(만세) | wave(한 팔)"""
    sk, hcol = SKIN[skin], HAIR[hc]
    s = f'<g transform="translate({f(x)} {f(y)}) scale({f(k)})">'
    # 팔 (몸 뒤)
    if arms == 'up':
        for sx in (-1, 1):
            s += f'<path d="M{sx*14} 30 L{sx*27} 8" stroke="{shirt}" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="{sx*28}" cy="5" r="4.4" fill="{sk}"/>'
    elif arms == 'wave':
        s += f'<path d="M14 30 L27 10" stroke="{shirt}" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="28" cy="6" r="4.4" fill="{sk}"/>'
    s += f'<rect x="-20" y="14" width="40" height="40" rx="15" fill="{shirt}"/>'
    if hs == 'long': s += hair('long', hcol)
    s += f'<circle cx="0" cy="0" r="15" fill="{sk}"/>'
    if hs == 'long': s += f'<path d="M-15 2 A15 15 0 0 1 15 2 Q8 -9 -2 -8 Q-10 -6 -15 2Z" fill="{hcol}"/>'
    elif hs == 'bob': s += f'<path d="M-16 6 A16 16 0 0 1 16 6 L16 -2 Q0 -14 -16 -2Z" fill="{hcol}"/>'
    else: s += hair(hs, hcol)
    # 얼굴
    if face == 'smile':
        s += f'<circle cx="-5.3" cy="2" r="1.7" fill="#2B2B2B"/><circle cx="5.3" cy="2" r="1.7" fill="#2B2B2B"/><path d="M-4.5 7.5 Q0 11.5 4.5 7.5" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
    elif face == 'happy':  # 눈 웃음 + 큰 입
        s += f'<path d="M-8 2.5 Q-5.3 -1 -2.6 2.5" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M2.6 2.5 Q5.3 -1 8 2.5" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M-5 6.5 Q0 13.5 5 6.5Z" fill="#2B2B2B"/>'
    elif face == 'calm':  # 작은 미소, 위로
        s += f'<circle cx="-5.3" cy="2" r="1.7" fill="#2B2B2B"/><circle cx="5.3" cy="2" r="1.7" fill="#2B2B2B"/><path d="M-3.2 8.5 Q0 10.2 3.2 8.5" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
    elif face == 'wonder':  # 갸웃
        s += f'<circle cx="-5.3" cy="2" r="1.9" fill="#2B2B2B"/><circle cx="5.3" cy="2" r="1.9" fill="#2B2B2B"/><ellipse cx="0" cy="9" rx="2.2" ry="1.8" fill="#2B2B2B"/>'
    elif face == 'sleep':
        s += f'<path d="M-8 2 Q-5.3 4.6 -2.6 2" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M2.6 2 Q5.3 4.6 8 2" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M-3 8.5 Q0 10.5 3 8.5" stroke="#2B2B2B" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
    s += '<circle cx="-9.5" cy="6.5" r="2.4" fill="#F0A59A"/><circle cx="9.5" cy="6.5" r="2.4" fill="#F0A59A"/>'
    if item == 'box':
        s += box_item() + f'<circle cx="-21" cy="40" r="4.2" fill="{sk}"/><circle cx="21" cy="40" r="4.2" fill="{sk}"/>'
    elif item == 'empty':
        s += box_item(filled=False) + f'<circle cx="-21" cy="40" r="4.2" fill="{sk}"/><circle cx="21" cy="40" r="4.2" fill="{sk}"/>'
    elif item == 'none':
        s += f'<circle cx="-20" cy="42" r="4.2" fill="{sk}"/><circle cx="20" cy="42" r="4.2" fill="{sk}"/>'
    elif item == 'flag':
        s += f'<rect x="20" y="-14" width="2.6" height="56" rx="1.3" fill="{G}"/><path d="M22.6 -14 L42 -8 L22.6 -1Z" fill="{O}"/><circle cx="-20" cy="42" r="4.2" fill="{sk}"/><circle cx="22" cy="38" r="4.2" fill="{sk}"/>'
    return s + '</g>'

def dots(items):
    out = ''
    for kind, x, y, c in items:
        if kind == 'c': out += f'<circle cx="{x}" cy="{y}" r="3" fill="{c}"/>'
        elif kind == 's': out += f'<rect x="{x}" y="{y}" width="6" height="6" rx="1.5" fill="{c}" transform="rotate(23 {x+3} {y+3})"/>'
        elif kind == 't': out += f'<path d="M{x} {y} l4 7 h-8Z" fill="{c}"/>'
    return out

def svg(w, h, body, bg=None, r=18):
    bgs = f'<rect width="{w}" height="{h}" rx="{r}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{bgs}{body}</svg>'

def ground(w, y, h, col=BG2, r=0):
    return f'<ellipse cx="{w/2}" cy="{y}" rx="{w*0.36}" ry="{h}" fill="{col}"/>'

def lunchbox(x, y, w=44, h=30, items=('r', 'a'), lid=False):
    """반찬 칸 있는 도시락 통 (위에서 본 모습). items: r 밥, a 고기, b 브로콜리, c 당근, e 달걀"""
    s = f'<g transform="translate({x} {y})"><rect width="{w}" height="{h}" rx="8" fill="{G}"/><rect x="3" y="3" width="{w-6}" height="{h-6}" rx="6" fill="{BG}"/>'
    s += f'<rect x="4.5" y="4.5" width="{w*0.4:.0f}" height="{h-9}" rx="4" fill="{W}"/>'
    px = 4.5 + w * 0.4 + 3
    if 'a' in items: s += f'<ellipse cx="{px+7}" cy="{h*0.35:.0f}" rx="6" ry="3.6" fill="{R}" transform="rotate(-14 {px+7} {h*0.35:.0f})"/><ellipse cx="{px+8}" cy="{h*0.66:.0f}" rx="6" ry="3.6" fill="#8E3320" transform="rotate(10 {px+8} {h*0.66:.0f})"/>'
    if 'b' in items: s += f'<circle cx="{px+6}" cy="{h*0.35:.0f}" r="4.4" fill="#4C9A3F"/><rect x="{px+4.8}" y="{h*0.35+3:.0f}" width="2.4" height="4" rx="1" fill="#4C9A3F"/>'
    if 'c' in items: s += f'<rect x="{px+1}" y="{h*0.55:.0f}" width="12" height="9" rx="2.5" fill="{O}"/>'
    if 'e' in items: s += f'<ellipse cx="{px+7}" cy="{h*0.5:.0f}" rx="7" ry="5.4" fill="{W}"/><circle cx="{px+7}" cy="{h*0.5:.0f}" r="2.8" fill="{Y}"/>'
    return s + '</g>'

def calendar(x, y, w=64, h=70, on=3, cols=4, rows=3):
    s = f'<g transform="translate({x} {y})"><rect width="{w}" height="{h}" rx="10" fill="{G}"/><rect x="4" y="14" width="{w-8}" height="{h-18}" rx="7" fill="{W}"/><rect x="{w*0.26:.0f}" y="-5" width="5" height="14" rx="2.5" fill="{L}"/><rect x="{w*0.68:.0f}" y="-5" width="5" height="14" rx="2.5" fill="{L}"/>'
    gx, gy = (w - 8) / cols, (h - 18) / (rows + 0.3)
    n = 0
    for r_ in range(rows):
        for c_ in range(cols):
            n += 1
            s += f'<circle cx="{4+gx*(c_+0.5):.1f}" cy="{14+gy*(r_+0.7):.1f}" r="3.4" fill="{L if n<=on else BG2}"/>'
    return s + '</g>'

def check_badge(x, y, r=10):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{L}"/><path d="M{x-r*0.45:.1f} {y+0.5:.1f} L{x-r*0.1:.1f} {y+r*0.4:.1f} L{x+r*0.5:.1f} {y-r*0.4:.1f}" stroke="{G}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'

def star(x, y, r, col=Y):
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.45
        pts.append(f'{x+rr*math.cos(a):.1f},{y+rr*math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{col}"/>'

SCENES = {}
def scene(name):
    def deco(fn): SCENES[name] = fn; return fn
    return deco

@scene('start')   # 01 첫 화면 350x180: 도시락 든 사람 + 통 다섯 개 선반
def _():
    b = ground(350, 164, 11)
    b += dots([('c', 24, 30, L), ('s', 300, 20, Y), ('t', 150, 14, O), ('c', 330, 96, G), ('s', 20, 110, B)])
    b += person(72, 62, 1.75, 'a', 'short', 'a', L, 'box', 'hold', 'smile')
    # 오른쪽 선반: 통 5개 (먹은 3, 오늘 1, 남은 1)
    for i, (xx, yy) in enumerate([(160, 50), (216, 50), (272, 50), (188, 100), (244, 100)]):
        b += lunchbox(xx, yy, 48, 36, [('r', 'a'), ('r', 'b', 'c'), ('r', 'e'), ('r', 'a', 'b'), ('r', 'c')][i])
    b += check_badge(205, 50, 9) + check_badge(261, 50, 9) + check_badge(317, 50, 9)
    return svg(350, 180, b)

@scene('days')   # 02 먹을 날 고르기 350x84 (작은 띠)
def _():
    b = calendar(28, 20, 58, 52, 4, 4, 2)
    b += dots([('c', 112, 24, L), ('s', 124, 56, Y), ('t', 300, 18, O), ('c', 330, 58, G)])
    b += person(250, 25, 0.95, 'b', 'long', 'b', Y, 'none', 'wave', 'smile')
    return svg(350, 84, b, BG)

@scene('count')  # 03 몇 통 만들지 350x84
def _():
    b = ''
    for i in range(4):
        b += lunchbox(24 + i * 44, 34 + (i % 2) * 4, 38, 28, [('r', 'a'), ('r', 'b'), ('r', 'c'), ('r', 'e')][i])
    b += dots([('c', 218, 22, L), ('s', 204, 60, Y), ('t', 300, 14, O)])
    b += person(270, 27, 0.92, 'c', 'bun', 'c', B, 'none', 'wave', 'smile')
    return svg(350, 84, b, BG)

def cheer(stage):
    """10 오늘 응원 장면 342x92. 0 시작 / 1 반쯤 / 2 거의 다 / 3 끝"""
    face = ['smile', 'smile', 'happy', 'happy'][stage]
    b = ''
    if stage == 0:
        b += person(64, 22, 0.95, 'a', 'short', 'a', L, 'box', 'hold', face)
        b += dots([('c', 130, 26, L), ('t', 160, 20, O), ('s', 300, 20, Y)])
        b += f'<g transform="translate(150 36)">{lunchbox(0,0,40,28)}{lunchbox(48,0,40,28,("r","b"))}{lunchbox(96,0,40,28,("r","c"))}</g>'
    elif stage == 1:
        b += person(64, 22, 0.95, 'a', 'short', 'a', L, 'box', 'hold', face)
        b += check_badge(104, 24, 9)
        b += dots([('c', 130, 40, L), ('t', 200, 18, O), ('s', 300, 20, Y), ('c', 322, 70, G)])
        b += f'<g transform="translate(150 40)">{lunchbox(0,0,40,28)}{lunchbox(48,0,40,28,("r","b"))}</g>' + check_badge(166, 40, 8) + check_badge(214, 40, 8)
    elif stage == 2:
        b += person(64, 20, 0.95, 'a', 'short', 'a', L, 'flag', 'hold', face)
        b += dots([('c', 130, 30, L), ('s', 150, 62, Y), ('t', 260, 16, O), ('c', 318, 30, B), ('s', 300, 64, L)])
        b += f'<g transform="translate(150 44)">{lunchbox(0,0,40,28)}{lunchbox(48,0,40,28,("r","b"))}<rect x="96" y="0" width="40" height="28" rx="8" fill="none" stroke="{O}" stroke-width="3" stroke-dasharray="5 4"/></g>' + check_badge(166, 44, 8) + check_badge(214, 44, 8) + star(300, 40, 8)
    else:
        b += person(64, 24, 0.95, 'a', 'short', 'a', L, 'box', 'up', face)
        b += dots([('c', 130, 22, L), ('s', 150, 60, Y), ('t', 240, 14, O), ('c', 318, 28, B), ('s', 300, 64, L), ('t', 190, 64, B)])
        b += f'<g transform="translate(138 44)">{lunchbox(0,0,36,26)}{lunchbox(42,0,36,26,("r","b"))}{lunchbox(84,0,36,26,("r","c"))}<rect x="126" y="0" width="36" height="26" rx="8" fill="none" stroke="{O}" stroke-width="3" stroke-dasharray="5 4"/></g>' + check_badge(150, 44, 7) + check_badge(192, 44, 7) + check_badge(234, 44, 7) + star(300, 26, 8) + star(190, 22, 7, L)
    return svg(342, 92, b, BG)
for i in range(4): SCENES[f'cheer-{i}'] = (lambda i=i: cheer(i))

@scene('week')   # 13 이번 판 (작은 장면 342x84): 달력과 사람
def _():
    b = calendar(24, 20, 66, 52, 5, 5, 2)
    b += dots([('c', 112, 28, L), ('s', 126, 58, Y), ('t', 300, 14, O)])
    b += person(250, 24, 0.95, 'a', 'short', 'a', L, 'box', 'hold', 'smile')
    return svg(342, 84, b, BG)

@scene('result-done')   # 17 완주 350x120
def _():
    b = ground(350, 112, 8)
    b += dots([('c', 30, 22, L), ('s', 50, 80, Y), ('t', 300, 14, O), ('c', 330, 70, B), ('s', 214, 18, L)])
    b += person(96, 30, 1.2, 'b', 'long', 'b', Y, 'box', 'up', 'happy')
    b += star(40, 40, 9) + star(310, 40, 11) + star(176, 26, 7, L)
    b += f'<g transform="translate(200 52)">{lunchbox(0,0,50,34)}{lunchbox(58,0,50,34,("r","b"))}</g>' + check_badge(204, 54, 9) + check_badge(262, 54, 9)
    return svg(350, 120, b)

@scene('result-miss')   # 17 아쉬움(다 못 먹음): 위로, 비어 있는 통 + 다음 판 새싹
def _():
    b = ground(350, 112, 8)
    b += dots([('c', 30, 24, L), ('s', 300, 20, Y), ('c', 336, 80, G)])
    b += person(96, 30, 1.2, 'a', 'bun', 'a', B, 'empty', 'hold', 'calm')
    b += f'<g transform="translate(200 52)">{lunchbox(0,0,50,34)}<rect x="58" y="0" width="50" height="34" rx="8" fill="{BG2}"/></g>'
    # 새싹 (다음 판)
    b += f'<g transform="translate(300 80)"><rect x="-1.5" y="-4" width="3" height="22" rx="1.5" fill="{G}"/><path d="M0 4 Q-16 4 -18 -10 Q-2 -12 0 4Z" fill="{L}"/><path d="M0 8 Q16 8 18 -6 Q2 -8 0 8Z" fill="#4C9A3F"/></g>'
    return svg(350, 120, b)

@scene('blanks')   # 18 빈칸 메우기 342x84
def _():
    b = ''
    for i in range(5):
        b += f'<rect x="{24+i*34}" y="36" width="26" height="26" rx="8" fill="{L if i<2 else BG2}"/>'
        if i < 2: b += f'<path d="M{24+i*34+7} 49 l4.5 4.5 l8 -9" stroke="{G}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
        else: b += f'<text x="{24+i*34+13}" y="55" text-anchor="middle" font-size="16" font-weight="700" fill="{G}">?</text>'
    b += dots([('c', 210, 22, L), ('s', 214, 62, Y), ('t', 300, 14, O)])
    b += person(262, 24, 0.95, 'c', 'short', 'c', Y, 'none', 'wave', 'wonder')
    return svg(342, 84, b, BG)

@scene('reasons')   # 19 못 먹은 이유 342x84
def _():
    b = f'<g transform="translate(22 22)"><rect width="64" height="44" rx="12" fill="{W}"/><path d="M14 44 l-4 12 l16 -12Z" fill="{W}"/><circle cx="20" cy="22" r="4" fill="{G}"/><circle cx="32" cy="22" r="4" fill="{G}"/><circle cx="44" cy="22" r="4" fill="{BG2}"/></g>'
    b += dots([('c', 110, 24, L), ('s', 122, 60, Y), ('t', 220, 16, O)])
    b += person(262, 27, 0.92, 'a', 'bun', 'a', B, 'none', 'wave', 'calm')
    return svg(342, 84, b, BG)

@scene('history-empty')   # 20 아직 기록 없음 240x160
def _():
    b = ground(240, 152, 9)
    b += calendar(150, 22, 66, 72, 3, 4, 3)
    b += person(76, 52, 1.3, 'b', 'bun', 'c', Y, 'box', 'hold', 'smile')
    b += dots([('c', 36, 34, L), ('s', 206, 12, Y), ('t', 24, 90, O), ('c', 226, 120, G)])
    return svg(240, 160, b)

@scene('rest')   # 쉬는 날 200x160
def _():
    b = ground(200, 150, 8)
    b += f'<rect x="124" y="92" width="38" height="32" rx="10" fill="{G}"/><path d="M162 100 q16 2 14 14 q-2 10 -14 8" stroke="{G}" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="128" y="96" width="30" height="6" rx="3" fill="{BG2}"/>'
    b += f'<path d="M136 84 q-5 -8 0 -14 M148 84 q-5 -8 0 -14" stroke="{B}" stroke-width="3" fill="none" stroke-linecap="round"/>'
    b += person(76, 52, 1.3, 'a', 'short', 'a', B, 'none', 'hold', 'sleep')
    b += f'<text x="124" y="46" font-size="16" font-weight="700" fill="{G}">z</text><text x="140" y="32" font-size="12" font-weight="700" fill="{G}">z</text>'
    b += dots([('c', 28, 32, L), ('s', 170, 30, Y), ('t', 22, 100, O)])
    return svg(200, 160, b)

@scene('login')   # 23·24 가입·로그인 342x120
def _():
    b = ground(342, 112, 7)
    b += person(96, 32, 1.15, 'a', 'short', 'a', L, 'box', 'wave', 'smile')
    b += f'<g transform="translate(206 46)">{lunchbox(0,0,52,36)}{lunchbox(60,0,52,36,("r","b"))}</g>' + check_badge(210, 48, 9)
    b += dots([('c', 28, 28, L), ('s', 170, 14, Y), ('t', 320, 24, O), ('c', 322, 96, G)])
    return svg(342, 120, b)

@scene('signup')
def _():
    b = ground(342, 112, 7)
    b += person(240, 32, 1.15, 'c', 'long', 'c', Y, 'none', 'wave', 'happy')
    b += f'<g transform="translate(70 36)"><rect x="-1.5" y="22" width="3" height="40" rx="1.5" fill="{G}"/><path d="M0 28 Q-24 28 -28 4 Q-2 2 0 28Z" fill="{L}"/><path d="M0 36 Q26 36 30 12 Q4 10 0 36Z" fill="#4C9A3F"/></g>'
    b += dots([('c', 130, 28, L), ('s', 150, 70, Y), ('t', 20, 24, O), ('c', 322, 24, B)])
    return svg(342, 120, b)

@scene('error')   # 불러오기 실패 200x120: 끊어진 줄, 갸웃
def _():
    b = ground(200, 112, 7)
    b += person(66, 30, 1.1, 'b', 'short', 'b', B, 'none', 'hold', 'wonder')
    b += f'<g transform="translate(120 70)"><rect x="0" y="-6" width="26" height="12" rx="6" fill="{G}"/><rect x="38" y="-6" width="26" height="12" rx="6" fill="{G}"/><path d="M26 0 l5 -9 M38 0 l-5 9" stroke="{O}" stroke-width="3" stroke-linecap="round"/></g>'
    b += dots([('c', 130, 24, L), ('s', 170, 34, Y), ('t', 20, 20, O)])
    return svg(200, 120, b)

@scene('offline')   # 연결 끊김 (같은 짜임, 구름)
def _():
    b = ground(200, 112, 7)
    b += person(66, 30, 1.1, 'a', 'bun', 'a', Y, 'box', 'hold', 'calm')
    b += f'<g transform="translate(112 24)"><rect x="0" y="16" width="62" height="26" rx="13" fill="{BG2}"/><circle cx="22" cy="16" r="14" fill="{BG2}"/><circle cx="40" cy="12" r="12" fill="{BG2}"/><path d="M14 50 L56 4" stroke="{G}" stroke-width="3.5" stroke-linecap="round"/></g>'
    b += dots([('c', 24, 24, L), ('s', 170, 80, Y)])
    return svg(200, 120, b)

@scene('notfound')   # 없는 화면 200x140: 빈 접시 들여다 보기
def _():
    b = ground(200, 132, 8)
    b += person(70, 36, 1.2, 'c', 'cap', 'd', L, 'none', 'hold', 'wonder')
    b += f'<g transform="translate(128 64)"><circle cx="22" cy="22" r="18" fill="{W}" stroke="{G}" stroke-width="5"/><path d="M36 36 L54 54" stroke="{G}" stroke-width="6" stroke-linecap="round"/><text x="22" y="29" text-anchor="middle" font-size="20" font-weight="700" fill="{G}">?</text></g>'
    b += dots([('c', 28, 22, L), ('s', 170, 24, Y), ('t', 24, 100, O)])
    return svg(200, 140, b)

@scene('class')   # 반 장면 342x110: 세 사람(얼굴 다름) + 반 달력
def _():
    b = f'<rect y="82" width="342" height="28" fill="{BG2}"/>'
    b += person(64, 28, 0.95, 'a', 'short', 'a', L, 'box', 'hold', 'smile')
    b += person(170, 24, 0.95, 'b', 'long', 'b', Y, 'box', 'hold', 'happy')
    b += person(276, 28, 0.95, 'c', 'cap', 'd', B, 'box', 'hold', 'smile')
    b += dots([('c', 20, 20, L), ('s', 116, 12, Y), ('t', 220, 10, O), ('c', 322, 20, G), ('t', 118, 92, L), ('s', 224, 90, B)])
    return svg(342, 110, b, BG)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in SCENES.items():
        s = fn()
        with open(os.path.join(OUT, name + '.svg'), 'w', encoding='utf-8') as fh: fh.write(s)
        print(name, len(s))
