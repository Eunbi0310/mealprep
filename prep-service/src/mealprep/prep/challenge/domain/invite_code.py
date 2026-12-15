"""반 초대 번호 (D-61): 헷갈리는 글자(0·O·1·I·L)를 뺀 대문자·숫자 31자에서 설정 길이만큼 뽑음.

- 뽑는 쪽(`secrets`)은 바깥에서 받음 → 이 파일은 글자 규칙만 알고 시험은 고정 값으로 함
- 찾을 때는 앞뒤 빈칸·하이픈을 빼고 대문자로 바꿈 (화면도 같은 처리)
"""

import re
from collections.abc import Callable

# 0·O·1·I·L 5자를 뺀 31자 (설계 D-61). 사람이 읽고 옮겨 적을 때 헷갈리지 않게 함
INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
# 저장 칸 검사(`ck_challenges_invite_code`)와 API 명세 `InviteCode`가 같은 모양
STORED_PATTERN = re.compile(r"^[A-Z0-9]{6,10}$")
_IGNORED_CHARS = re.compile(r"[\s\-]")

# (글자 목록) → 글자 하나. 운영은 `secrets.choice`
Chooser = Callable[[str], str]


def normalize(raw: str) -> str:
    """사용자가 넣은 초대 번호를 찾는 모양으로 바꿈 (빈칸·하이픈 제거, 대문자).

    Args:
        raw: 넣은 글자

    Returns:
        정리한 글자
    """
    return _IGNORED_CHARS.sub("", raw).upper()


def is_well_formed(code: str) -> bool:
    """정리한 번호가 저장 모양(대문자·숫자 6 ~ 10자)인지.

    Args:
        code: `normalize`를 거친 글자

    Returns:
        모양이 맞으면 True
    """
    return STORED_PATTERN.fullmatch(code) is not None


def generate(length: int, choose: Chooser) -> str:
    """초대 번호를 뽑음.

    Args:
        length: 글자 수 (설정 값 6 ~ 10)
        choose: 글자 목록에서 하나 고르는 함수 (`secrets.choice`)

    Returns:
        초대 번호

    Raises:
        ValueError: 길이가 저장 모양(6 ~ 10)을 벗어날 때
    """
    if not 6 <= length <= 10:
        raise ValueError("초대 번호 길이는 6 ~ 10이어야 함")
    return "".join(choose(INVITE_ALPHABET) for _ in range(length))
