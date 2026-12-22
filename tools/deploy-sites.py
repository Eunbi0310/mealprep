"""홍보 사이트 2개(랜딩·프로토타입)를 빌드해서 Cloudflare Pages(무료)에 올림. 2026-12-22부터 (전에는 AWS VM).

쓰는 법 (저장소 맨 위에서):
    npx -y wrangler@4 login                   # 처음 한 번. 브라우저에서 사용자가 직접 허용
    python tools/deploy-sites.py              # 둘 다
    python tools/deploy-sites.py landing      # 랜딩만
    python tools/deploy-sites.py prototype    # 프로토타입만

프로젝트가 없으면 만들고 올림. 이름이 이미 쓰이고 있으면 주소 뒤에 글자가 붙음 → 나온 주소가 SITES와 다르면
SITES와 두 build.py의 주소를 고치고 다시 올림.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WRANGLER = [shutil.which("npx") or "npx", "-y", "wrangler@4", "pages"]
SITES = {
    "landing": (ROOT / "docs/plan/design/landing", "mealroutine"),
    "prototype": (ROOT / "docs/plan/design/uiux/prototype", "mealroutine-prototype"),
}
# 없는 주소를 첫 화면으로 보내지 않게 함 (Pages는 404.html이 없으면 첫 화면을 줌)
NOT_FOUND = ('<!doctype html><html lang="ko"><meta charset="utf-8"><title>없는 쪽 | MealRoutine</title>'
             '<p>없는 쪽이에요. <a href="/">첫 화면으로</a></p></html>\n')


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd[1:]))
    subprocess.run(cmd, check=True)


def existing() -> set[str]:
    out = subprocess.run([*WRANGLER, "project", "list", "--json"], check=True, capture_output=True, encoding="utf-8")
    return {row.get("Project Name") or row.get("name") for row in json.loads(out.stdout)}


def deploy(name: str, projects: set[str]) -> None:
    folder, project = SITES[name]
    subprocess.run([sys.executable, str(folder / "build.py")], check=True)
    dist = folder / "dist"
    if not (dist / "index.html").exists():
        raise SystemExit(f"{dist}/index.html 없음 → 빌드 확인")
    (dist / "404.html").write_text(NOT_FOUND, encoding="utf-8")
    if project not in projects:
        run([*WRANGLER, "project", "create", project, "--production-branch", "main"])
    run([*WRANGLER, "deploy", str(dist), "--project-name", project, "--branch", "main", "--commit-dirty=true"])
    print(f"올림: {name} → https://{project}.pages.dev")


if __name__ == "__main__":
    names = sys.argv[1:] or list(SITES)
    for n in names:
        if n not in SITES:
            raise SystemExit(f"모르는 이름: {n} (landing, prototype 중 고름)")
    found = existing()
    for n in names:
        deploy(n, found)
