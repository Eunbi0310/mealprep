"""홍보 사이트 2개(랜딩·프로토타입)를 빌드해서 AWS VM에 올림. 크레딧·요금 없음 (Netlify 대신, 2026-12-14부터).

쓰는 법 (저장소 맨 위에서):
    python tools/deploy-sites.py              # 둘 다
    python tools/deploy-sites.py landing      # 랜딩만
    python tools/deploy-sites.py prototype    # 프로토타입만

하는 일: build.py 실행 → dist/를 tar로 묶음 → ssh 별칭 aws로 복사 → VM에서 새 폴더로 푼 뒤 한 번에 바꿔 끼움.
nginx는 다시 시작하지 않아도 새 파일을 바로 내보냄. 표준 라이브러리 + ssh·scp만 씀.
"""
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SSH = "aws"
REMOTE = "~/workspace/mealprep/deployment/compose/sites"
SITES = {
    "landing": (ROOT / "docs/plan/design/landing", "https://mealroutine.15.164.250.108.nip.io"),
    "prototype": (ROOT / "docs/plan/design/uiux/prototype", "https://prototype.15.164.250.108.nip.io"),
}


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd))
    subprocess.run(cmd, check=True)


def deploy(name: str) -> None:
    folder, url = SITES[name]
    run([sys.executable, str(folder / "build.py")])
    dist = folder / "dist"
    if not (dist / "index.html").exists():
        raise SystemExit(f"{dist}/index.html 없음 → 빌드 확인")
    with tempfile.TemporaryDirectory() as tmp:
        pack = Path(tmp) / f"{name}.tgz"
        with tarfile.open(pack, "w:gz") as tar:
            tar.add(dist, arcname=".")
        run(["scp", "-q", str(pack), f"{SSH}:/tmp/{name}.tgz"])
    swap = (
        f"set -e; mkdir -p {REMOTE}; cd {REMOTE}; rm -rf {name}.new {name}.old; mkdir {name}.new; "
        f"tar -xzf /tmp/{name}.tgz -C {name}.new; rm /tmp/{name}.tgz; chmod -R a+rX {name}.new; "
        f"if [ -d {name} ]; then mv {name} {name}.old; fi; mv {name}.new {name}; rm -rf {name}.old"
    )
    run(["ssh", SSH, swap])
    print(f"올림: {name} → {url}")


if __name__ == "__main__":
    names = sys.argv[1:] or list(SITES)
    for n in names:
        if n not in SITES:
            raise SystemExit(f"모르는 이름: {n} (landing, prototype 중 고름)")
        deploy(n)
