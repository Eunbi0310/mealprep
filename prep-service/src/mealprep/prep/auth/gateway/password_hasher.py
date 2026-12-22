"""비밀번호 해시 구현: argon2id (`argon2-cffi`, D-52). 값은 설정(`PASSWORD_HASH_*`)."""

import threading

from argon2 import PasswordHasher as Argon2
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from mealprep.prep.auth.usecase.interfaces import PasswordHasher

# 없는 아이디도 해시 계산 한 번을 하게 하는 미리 만든 모양 (실제 비밀번호 아님)
_BURN_SECRET = "burn-time-not-a-real-password-0"  # noqa: S105


class Argon2PasswordHasher(PasswordHasher):
    """argon2id 해시.

    Args:
        time_cost: 반복 횟수
        memory_kib: 메모리 KiB
        parallelism: 병렬도
        max_concurrent: 동시에 계산할 수 (넘으면 차례를 기다림. 메모리 = 이 값 x memory_kib)
    """

    def __init__(self, time_cost: int, memory_kib: int, parallelism: int, max_concurrent: int = 40) -> None:
        self._argon2 = Argon2(time_cost=time_cost, memory_cost=memory_kib, parallelism=parallelism)
        self._slots = threading.BoundedSemaphore(max_concurrent)
        self._burn_hash = self._argon2.hash(_BURN_SECRET)

    def hash(self, password: str) -> str:
        """argon2id 해시 문자열 (소금·값이 들어 있음)."""
        with self._slots:
            return self._argon2.hash(password)

    def verify(self, password_hash: str, password: str) -> bool:
        """맞으면 True. 틀림·깨진 해시는 False."""
        try:
            with self._slots:
                return self._argon2.verify(password_hash, password)
        except VerifyMismatchError, VerificationError, InvalidHashError:
            return False

    def burn_time(self, password: str) -> None:
        """해시 확인 한 번의 시간을 씀 (아이디가 없는지 시간으로 알아내지 못하게)."""
        self.verify(self._burn_hash, password)
