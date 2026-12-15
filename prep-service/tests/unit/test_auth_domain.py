"""인증 칸 도메인 시험: 아이디·비밀번호·닉네임 검사, 로그인 잠금 규칙 (TC-101·103·105)."""

from datetime import UTC, datetime, timedelta

import pytest

from mealprep.prep.auth.domain.account import LoginLockPolicy, SignupInput, normalize_login_id
from mealprep.prep.auth.domain.errors import AccountInputError

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=UTC)
POLICY = LoginLockPolicy(max_failures=5, lock_minutes=10)


def test_정상_값은_아이디를_소문자로_닉네임은_앞뒤_빈칸을_떼어_돌려줌():
    valid = SignupInput.validate("Bab_Sim01", "dosirak2027", "  밥심  ")

    assert valid.login_id == "bab_sim01"
    assert valid.nickname == "밥심"
    assert valid.password == "dosirak2027"


@pytest.mark.parametrize(
    ("login_id", "password", "nickname", "bad_field"),
    [
        ("abc", "dosirak2027", "밥심", "loginId"),  # 3자
        ("a" * 21, "dosirak2027", "밥심", "loginId"),  # 21자
        ("한글아이디", "dosirak2027", "밥심", "loginId"),
        ("bab-sim", "dosirak2027", "밥심", "loginId"),  # 하이픈
        ("bab_sim01", "abc1234", "밥심", "password"),  # 7자
        ("bab_sim01", "a1" * 33, "밥심", "password"),  # 66자
        ("bab_sim01", "12345678", "밥심", "password"),  # 숫자만
        ("bab_sim01", "abcdefgh", "밥심", "password"),  # 영문만
        ("bab_sim01", "Bab_Sim01", "밥심", "password"),  # 아이디와 같음(대소문자 무시)
        ("bab_sim01", "dosirak2027", "밥", "nickname"),  # 1자
        ("bab_sim01", "dosirak2027", "a" * 11, "nickname"),  # 11자
        ("bab_sim01", "dosirak2027", "밥심!", "nickname"),  # 특수문자
        ("bab_sim01", "dosirak2027", "   ", "nickname"),  # 빈칸만
    ],
)
def test_규칙에_맞지_않는_값은_틀린_칸을_알려_줌(login_id, password, nickname, bad_field):
    with pytest.raises(AccountInputError) as caught:
        SignupInput.validate(login_id, password, nickname)

    fields = {item.field for item in caught.value.details}
    assert bad_field in fields
    # 입력 값은 오류 문구에 넣지 않음
    assert all(login_id not in item.reason and password not in item.reason for item in caught.value.details)


def test_여러_칸이_틀리면_한_번에_모두_알려_줌():
    with pytest.raises(AccountInputError) as caught:
        SignupInput.validate("a", "1", "x")

    assert {item.field for item in caught.value.details} == {"loginId", "password", "nickname"}


def test_로그인_아이디는_빈칸을_떼고_소문자로_바꿈():
    assert normalize_login_id("  Bab_SIM01 ") == "bab_sim01"


def test_4번까지는_잠기지_않고_5번째_연속_실패에_10분_잠금():
    count, locked = 0, None
    for _ in range(4):
        count, locked = POLICY.after_failure(count, locked, NOW)
        assert locked is None

    count, locked = POLICY.after_failure(count, locked, NOW)

    assert count == 5
    assert locked == NOW + timedelta(minutes=10)


def test_잠금_남은_초는_올림으로_셈하고_풀리면_0():
    locked_until = NOW + timedelta(seconds=540, milliseconds=200)

    assert POLICY.remaining_lock_seconds(locked_until, NOW) == 541
    assert POLICY.remaining_lock_seconds(locked_until, NOW + timedelta(minutes=10)) == 0
    assert POLICY.remaining_lock_seconds(None, NOW) == 0


def test_잠금이_풀린_뒤_첫_실패는_1번째로_다시_셈():
    expired = NOW - timedelta(seconds=1)

    count, locked = POLICY.after_failure(5, expired, NOW)

    assert (count, locked) == (1, None)
