# 4차 아이콘: 물건(밀프렙·도시락 통)이 먼저 보임. 꽉 찬 실루엣 + 구멍 + 라임 한 군데. 평면 단색
LIME = "#B4E33F"
def save(name, ink, body, holes, lime=""):
    m = f'<mask id="h"><rect width="100" height="100" fill="#fff"/>{holes}</mask>'
    open(name + ".svg", "w", encoding="utf-8").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>{m}</defs>'
        f'<g fill="{ink}" mask="url(#h)">{body}</g>{lime}</svg>\n')
def both(name, fn):
    fn(name, "#2A2A2A"); fn(name + "-dark", "#F4F4F1")

# O1 옆에서 본 밀프렙 통: 라임 손잡이(당근 잎 자리) + 몸통에 둥근 창
def o1(n, ink):
    body = '<rect x="9" y="24" width="82" height="17" rx="8.5"/><rect x="14" y="45" width="72" height="45" rx="19"/>'
    holes = '<rect x="31" y="56" width="38" height="23" rx="11.5" fill="#000"/>'
    lime = f'<rect x="37" y="11" width="26" height="15" rx="7.5" fill="{LIME}"/>'
    save(n, ink, body, holes, lime)
# O2 같은 통, 몸통에 두 칸 창: 한 칸은 라임(방금 먹은 칸), 한 칸은 빈 구멍
def o2(n, ink):
    body = '<rect x="9" y="17" width="82" height="17" rx="8.5"/><rect x="14" y="38" width="72" height="50" rx="20"/>'
    holes = '<rect x="25" y="50" width="22" height="26" rx="10" fill="#000"/><rect x="53" y="50" width="22" height="26" rx="10" fill="#000"/>'
    lime = f'<rect x="25" y="50" width="22" height="26" rx="10" fill="{LIME}"/>'
    save(n, ink, body, holes, lime)
# O3 위에서 본 도시락: 큰 칸(빈 구멍) + 작은 칸 둘, 그중 하나만 라임
def o3(n, ink):
    body = '<rect x="8" y="14" width="84" height="72" rx="26"/>'
    holes = ('<rect x="20" y="26" width="30" height="48" rx="12" fill="#000"/>'
             '<rect x="56" y="26" width="24" height="21" rx="9" fill="#000"/><rect x="56" y="53" width="24" height="21" rx="9" fill="#000"/>')
    lime = f'<rect x="56" y="53" width="24" height="21" rx="9" fill="{LIME}"/>'
    save(n, ink, body, holes, lime)
for n, fn in [("O1-jar-knob", o1), ("O2-jar-cells", o2), ("O3-bento-top", o3)]:
    both(n, fn)
