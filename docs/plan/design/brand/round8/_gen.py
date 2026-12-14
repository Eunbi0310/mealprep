# 8차: 밀루틴(끼니 + 되풀이)에 맞춘 새 기호. 평면 단색, 그라데이션·그림자 없음
LIGHT = {"ink": "#1F4D3A", "lime": "#B4E33F", "empty": "#DCE8DF"}
DARK = {"ink": "#F4F4F1", "lime": "#B4E33F", "empty": "#3C6B56"}
def save(name, body):
    open(name + ".svg", "w", encoding="utf-8").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{body}</svg>\n')

# N1 한 주 칸: 4 × 2 칸 달력. 날마다 한 칸씩 채워짐 → 오늘 칸 라임 → 남은 한 칸
def n1(c):
    out = ""; s, g = 20, 6; x0 = (100 - (4 * s + 3 * g)) / 2; y0 = (100 - (2 * s + g)) / 2
    cols = [c["ink"]] * 6 + [c["lime"], c["empty"]]
    for i, f in enumerate(cols):
        x = x0 + (i % 4) * (s + g); y = y0 + (i // 4) * (s + g)
        out += f'<rect x="{x}" y="{y}" width="{s}" height="{s}" rx="7" fill="{f}"/>'
    return out

# N2 m 한 끼: 소문자 m(meal)을 굵고 둥근 선 두 혹으로. 앞 혹은 지난 끼니, 뒤 혹은 방금 먹은 끼니(라임)
def n2(c):
    sw = 17
    a = f'<path d="M22 80 V46 a14 14 0 0 1 28 0 V80" fill="none" stroke="{c["ink"]}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>'
    b = f'<path d="M50 46 a14 14 0 0 1 28 0 V80" fill="none" stroke="{c["lime"]}" stroke-width="{sw}" stroke-linecap="round"/>'
    return b + a   # 라임을 먼저 그려 가운데 기둥 이음매를 숲 초록이 덮음

# N3 한 바퀴 통: 둥근 도시락통 테두리를 네 토막으로 나눔. 아침·점심·저녁·다음 날처럼 돌아오는 차례, 방금 먹은 한 토막만 라임
def n3(c):
    L = 4 * (80 - 60) + 2 * 3.14159265 * 30   # 둘레
    q = L / 4; dash = q - 15; start = 10 + 7.5
    out = ""
    for k, f in enumerate([c["ink"], c["ink"], c["lime"], c["empty"]]):
        out += (f'<rect x="10" y="10" width="80" height="80" rx="30" fill="none" stroke="{f}" stroke-width="15" '
                f'stroke-linecap="round" stroke-dasharray="{dash:.2f} {L - dash:.2f}" stroke-dashoffset="{-(start + q * k):.2f}"/>')
    return out

for n, fn in [("N1-week", n1), ("N2-m", n2), ("N3-loop", n3)]:
    save(n, fn(LIGHT)); save(n + "-dark", fn(DARK))
