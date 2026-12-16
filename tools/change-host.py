"""서버 IP가 바뀌었을 때 사이트 주소({이름}.{IP}.nip.io)를 저장소 전체에서 한 번에 바꿈.

쓰는 법 (저장소 맨 위에서):
    python tools/change-host.py 16.176.230.108 15.164.250.108           # 바꿀 파일만 보여 줌
    python tools/change-host.py 16.176.230.108 15.164.250.108 --write   # 실제로 바꿈

바꾸는 곳: git이 관리하는 글 파일 + git에 없는 runtime-env.js.
안 바꾸는 곳: 지난 일을 적은 기록(SKIP). 그때의 주소가 맞는 기록이기 때문임.
바꾼 뒤 할 일: ~/.ssh/config의 HostName, 서버의 .env PUBLIC_URL·runtime-env.js, 새 인증서 2장(앱·sites),
앱 화면 이미지 다시 만들기(gtm.ts에 주소가 들어감), python tools/deploy-sites.py, GTM 다시 가져오기.
"""
import ipaddress
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKIP = ("docs/진행기록.md", "docs/결정기록/", "docs/deploy-compose/compose-result.md", "tools/change-host.py")
UNTRACKED = ("deployment/compose/runtime/runtime-env.js",)


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--write"]
    if len(args) != 2:
        raise SystemExit(__doc__)
    old, new = (str(ipaddress.IPv4Address(a)) for a in args)
    listed = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True).stdout
    names = [n for n in listed.decode("utf-8").split("\0") if n and not n.startswith(SKIP)] + list(UNTRACKED)
    total = 0
    for name in names:
        path = ROOT / name
        if not path.is_file():
            continue
        data = path.read_bytes()  # 줄 끝 모양을 그대로 두려고 바이트로 다룸
        count = data.count(old.encode())
        if not count or b"\0" in data:
            continue
        total += count
        print(f"{count:3}  {name}")
        if "--write" in sys.argv:
            path.write_bytes(data.replace(old.encode(), new.encode()))
    print(f"{'바꿈' if '--write' in sys.argv else '바꿀 곳'}: {total}곳")


if __name__ == "__main__":
    main()
