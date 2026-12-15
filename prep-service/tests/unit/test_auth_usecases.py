"""인증 유스케이스 시험 (메모리 가짜 저장소, DB 없음): 가입·로그인 잠금·체험판·갱신·옮기기·전환 (TC-101 ~ 110)."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from mealprep.common.time import FixedClock
from mealprep.prep.auth.domain.account import Account, LoginLockPolicy
from mealprep.prep.auth.domain.errors import (
    AccountInputError,
    AlreadyMemberError,
    FeatureDisabledError,
    InvalidCredentialsError,
    LoginIdTakenError,
    LoginLockedError,
    RefreshTokenInvalidError,
)
from mealprep.prep.auth.gateway.password_hasher import Argon2PasswordHasher
from mealprep.prep.auth.gateway.token_issuer import Hs256AccessTokenIssuer, RandomRefreshTokenFactory
from mealprep.prep.auth.usecase.claim_legacy_trial import ClaimLegacyTrialUseCase
from mealprep.prep.auth.usecase.convert_trial import ConvertTrialCommand, ConvertTrialUseCase
from mealprep.prep.auth.usecase.get_my_account import GetMyAccountUseCase
from mealprep.prep.auth.usecase.interfaces import AccountRepository, SessionRepository
from mealprep.prep.auth.usecase.login import LoginCommand, LoginUseCase
from mealprep.prep.auth.usecase.logout import LogoutUseCase
from mealprep.prep.auth.usecase.refresh_token import RefreshTokenUseCase
from mealprep.prep.auth.usecase.signup import SignupCommand, SignupUseCase
from mealprep.prep.auth.usecase.start_trial import StartTrialUseCase
from mealprep.prep.auth.usecase.token_session import AuthRules, TokenSessionService
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.member.domain.member import AccountType
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.profile.usecase.interfaces import ProfileReader
from mealprep.prep.shared.idempotency import IdempotencyRecord, IdempotencyRepository, IdempotentExecutor
from mealprep.prep.shared.unit_of_work import UnitOfWork

NOW = datetime(2026, 12, 15, 9, 0, tzinfo=UTC)
SECRET = "unit-test-secret-key-0123456789-abcdefghij"
LEGACY = "trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60"


class FakeUow(UnitOfWork):
    """확정 횟수만 셈 (예외로 나가면 확정 안 된 것으로 침)."""

    def __init__(self) -> None:
        self.commits = 0

    def _begin(self) -> None: ...

    def _close(self) -> None: ...

    def commit(self) -> None:
        self.commits += 1

    def rollback(self) -> None: ...


class FakeAccounts(AccountRepository):
    def __init__(self) -> None:
        self.rows: dict[int, Account] = {}
        self.legacy_claimable: set[str] = set()
        self._next = 1

    def _add(self, **values) -> Account:
        account = Account(member_id=self._next, **values)
        self.rows[self._next] = account
        self._next += 1
        return account

    def find_by_sub(self, sub):
        return next((a for a in self.rows.values() if a.sub == sub), None)

    def find_by_member_id(self, member_id):
        return self.rows.get(member_id)

    def find_by_login_id(self, login_id, *, for_update=False):
        return next((a for a in self.rows.values() if a.login_id == login_id), None)

    def add_member(self, *, sub, login_id, password_hash, nickname, privacy_policy_version, now):
        if self.find_by_login_id(login_id):
            return None
        return self._add(
            sub=sub, account_type=AccountType.MEMBER, login_id=login_id, nickname=nickname, password_hash=password_hash
        )

    def add_trial(self, *, sub, privacy_policy_version, now):
        return self._add(sub=sub, account_type=AccountType.TRIAL, login_id=None, nickname=None)

    def convert_to_member(self, *, member_id, login_id, password_hash, nickname, now):
        if self.find_by_login_id(login_id):
            return False
        old = self.rows[member_id]
        if old.is_member:
            raise AlreadyMemberError()
        self.rows[member_id] = replace(
            old, account_type=AccountType.MEMBER, login_id=login_id, password_hash=password_hash, nickname=nickname
        )
        return True

    def record_login_failure(self, member_id, failed_count, locked_until):
        self.rows[member_id] = replace(self.rows[member_id], failed_login_count=failed_count, locked_until=locked_until)

    def record_login_success(self, member_id):
        self.rows[member_id] = replace(self.rows[member_id], failed_login_count=0, locked_until=None)

    def claim_legacy(self, sub):
        if sub not in self.legacy_claimable:
            return None
        self.legacy_claimable.discard(sub)
        return self.find_by_sub(sub)


class FakeSessions(SessionRepository):
    def __init__(self) -> None:
        self.rows: dict[str, dict] = {}  # token_hash → {member_id, expires_at, seq}
        self._seq = 0

    def add(self, member_id, token_hash, now, expires_at):
        self._seq += 1
        self.rows[token_hash] = {"member_id": member_id, "expires_at": expires_at, "seq": self._seq}

    def trim_oldest(self, member_id, keep):
        mine = sorted(
            (h for h, r in self.rows.items() if r["member_id"] == member_id), key=lambda h: self.rows[h]["seq"]
        )
        for stale in mine[: max(0, len(mine) - keep)]:
            del self.rows[stale]

    def rotate(self, old_hash, new_hash, now, expires_at):
        row = self.rows.get(old_hash)
        if row is None or row["expires_at"] <= now:
            return None
        del self.rows[old_hash]
        self.rows[new_hash] = {**row, "expires_at": expires_at}
        return row["member_id"]

    def delete_by_hash(self, token_hash):
        self.rows.pop(token_hash, None)


class FakeIdempotency(IdempotencyRepository):
    def __init__(self) -> None:
        self.records: dict[tuple[str, str], IdempotencyRecord] = {}

    def insert(self, record):
        key = (record.owner_sub, record.idempotency_key)
        if key in self.records:
            return False
        self.records[key] = record
        return True

    def find(self, owner_sub, idempotency_key):
        return self.records.get((owner_sub, idempotency_key))

    def save_response(self, owner_sub, idempotency_key, response_summary):
        key = (owner_sub, idempotency_key)
        self.records[key] = replace(self.records[key], response_summary=response_summary)

    def delete_created_before(self, cutoff):
        return 0


class FakeProfileReader(ProfileReader):
    """프로필 그림은 늘 비어 있음 (이 파일은 계정 규칙만 봄)."""

    def find_profile(self, member_id):
        return ProfileImage.empty()


class Env:
    """한 시험의 가짜 환경."""

    def __init__(self, *, max_sessions: int = 5, legacy_enabled: bool = True) -> None:
        self.clock = FixedClock(NOW)
        self.uow = FakeUow()
        self.accounts = FakeAccounts()
        self.sessions = FakeSessions()
        self.idempotency = FakeIdempotency()
        self.hasher = Argon2PasswordHasher(time_cost=1, memory_kib=1024, parallelism=1)
        self.refresh_factory = RandomRefreshTokenFactory()
        self.rules = AuthRules(refresh_ttl_days=90, max_sessions=max_sessions)
        self.tokens = TokenSessionService(
            self.sessions,
            Hs256AccessTokenIssuer(SECRET, "mealroutine", "mealprep-api", 1800),
            self.refresh_factory,
            self.rules,
        )
        lock = LoginLockPolicy(max_failures=5, lock_minutes=10)
        self.signup = SignupUseCase(self.uow, self.accounts, self.hasher, self.tokens, self.clock)
        self.login = LoginUseCase(self.uow, self.accounts, self.hasher, self.tokens, lock, self.clock)
        self.trial = StartTrialUseCase(self.uow, self.accounts, self.tokens, self.clock)
        self.refresh = RefreshTokenUseCase(
            self.uow, self.accounts, self.sessions, self.refresh_factory, self.tokens, self.rules, self.clock
        )
        self.logout = LogoutUseCase(self.uow, self.sessions, self.refresh_factory)
        self.claim = ClaimLegacyTrialUseCase(self.uow, self.accounts, self.tokens, self.clock, enabled=legacy_enabled)
        executor = IdempotentExecutor(self.uow, self.idempotency, self.clock)
        self.convert = ConvertTrialUseCase(executor, self.accounts, self.hasher, self.clock)
        self.my_account = GetMyAccountUseCase(self.uow, self.accounts, FakeProfileReader())

    def sign_up(self, login_id="bab_sim01", password="dosirak2027", nickname="밥심"):  # noqa: S107
        return self.signup.execute(SignupCommand(login_id, password, nickname, "2026-12-15"))


@pytest.fixture
def env() -> Env:
    return Env()


# ---------------------------------------------------------------- 가입 (A01)


def test_가입하면_회원_줄과_세션이_만들어지고_토큰을_받음(env):
    tokens = env.sign_up("Bab_Sim01")

    assert tokens.account.account_type == "MEMBER"
    assert tokens.account.login_id == "bab_sim01"  # 소문자로 저장
    assert tokens.account.nickname == "밥심"
    assert tokens.access_token and tokens.refresh_token and tokens.expires_in == 1800
    assert tokens.refresh_max_age_seconds == 90 * 24 * 3600
    assert len(env.sessions.rows) == 1
    assert env.uow.commits == 1
    stored = env.accounts.find_by_login_id("bab_sim01")
    assert stored.password_hash.startswith("$argon2id$") and "dosirak2027" not in stored.password_hash


def test_대소문자만_다른_같은_아이디는_409(env):
    env.sign_up("Bab_Sim01")

    with pytest.raises(LoginIdTakenError):
        env.sign_up("BAB_SIM01", nickname="다른이")

    assert len(env.accounts.rows) == 1


def test_가입_값이_틀리면_회원도_세션도_만들지_않음(env):
    with pytest.raises(AccountInputError):
        env.sign_up("abc", "1", "x")

    assert env.accounts.rows == {} and env.sessions.rows == {} and env.uow.commits == 0


# ---------------------------------------------------------------- 로그인 (A02)


def test_맞는_비밀번호면_대소문자_무관하게_로그인됨(env):
    env.sign_up()

    tokens = env.login.execute(LoginCommand("BAB_SIM01", "dosirak2027"))

    assert tokens.account.login_id == "bab_sim01"
    assert len(env.sessions.rows) == 2


def test_없는_아이디와_틀린_비밀번호는_같은_401(env):
    env.sign_up()

    with pytest.raises(InvalidCredentialsError) as unknown:
        env.login.execute(LoginCommand("nobody01", "dosirak2027"))
    with pytest.raises(InvalidCredentialsError) as wrong:
        env.login.execute(LoginCommand("bab_sim01", "wrong-pass1"))

    assert (unknown.value.code, unknown.value.message) == (wrong.value.code, wrong.value.message)


def test_5번_연속_틀리면_잠기고_맞는_비밀번호도_429_남은_초를_알림(env):
    env.sign_up()
    for _ in range(5):
        with pytest.raises(InvalidCredentialsError):
            env.login.execute(LoginCommand("bab_sim01", "wrong-pass1"))

    with pytest.raises(LoginLockedError) as locked:
        env.login.execute(LoginCommand("bab_sim01", "dosirak2027"))

    assert locked.value.status_code == 429
    assert locked.value.code == "LOGIN_LOCKED"
    assert locked.value.context == {"retryAfterSeconds": 600}


def test_4번_틀린_뒤_맞으면_실패_횟수가_0으로_돌아감(env):
    env.sign_up()
    for _ in range(4):
        with pytest.raises(InvalidCredentialsError):
            env.login.execute(LoginCommand("bab_sim01", "wrong-pass1"))

    env.login.execute(LoginCommand("bab_sim01", "dosirak2027"))

    assert env.accounts.find_by_login_id("bab_sim01").failed_login_count == 0


def test_10분이_지나면_잠금이_풀려_로그인되고_실패_횟수_0(env):
    env.sign_up()
    for _ in range(5):
        with pytest.raises(InvalidCredentialsError):
            env.login.execute(LoginCommand("bab_sim01", "wrong-pass1"))
    env.clock.advance(timedelta(minutes=10, seconds=1))

    env.login.execute(LoginCommand("bab_sim01", "dosirak2027"))

    after = env.accounts.find_by_login_id("bab_sim01")
    assert (after.failed_login_count, after.locked_until) == (0, None)


def test_틀린_횟수는_오류를_던져도_확정되어_남음(env):
    env.sign_up()
    before = env.uow.commits

    with pytest.raises(InvalidCredentialsError):
        env.login.execute(LoginCommand("bab_sim01", "wrong-pass1"))

    assert env.uow.commits == before + 1
    assert env.accounts.find_by_login_id("bab_sim01").failed_login_count == 1


def test_세션은_한_사람_5개까지이고_넘으면_가장_오래된_것이_지워짐():
    env = Env(max_sessions=2)
    first = env.sign_up()
    env.login.execute(LoginCommand("bab_sim01", "dosirak2027"))
    env.login.execute(LoginCommand("bab_sim01", "dosirak2027"))

    assert len(env.sessions.rows) == 2
    with pytest.raises(RefreshTokenInvalidError):
        env.refresh.execute(first.refresh_token)


# ---------------------------------------------------------------- 체험판 (A03)


def test_체험판은_아이디_없이_TRIAL_계정과_UUID_sub를_만듦(env):
    tokens = env.trial.execute("2026-12-15")

    assert tokens.account.account_type == "TRIAL"
    assert tokens.account.login_id is None and tokens.account.nickname is None
    account = env.accounts.find_by_member_id(1)
    assert len(account.sub) == 36 and account.password_hash is None


def test_체험판을_두_번_시작하면_서로_다른_계정(env):
    env.trial.execute("2026-12-15")
    env.trial.execute("2026-12-15")

    assert len({a.sub for a in env.accounts.rows.values()}) == 2


# ---------------------------------------------------------------- 갱신·로그아웃 (A04·A05)


def test_갱신하면_새_토큰을_받고_옛_갱신_토큰은_바로_못_씀(env):
    first = env.sign_up()

    second = env.refresh.execute(first.refresh_token)
    third = env.refresh.execute(second.refresh_token)  # 첫 응답 쿠키로 두 번째도 성공

    assert second.refresh_token != first.refresh_token and third.refresh_token != second.refresh_token
    with pytest.raises(RefreshTokenInvalidError):
        env.refresh.execute(first.refresh_token)  # 옛 쿠키


@pytest.mark.parametrize("cookie", [None, "", "모르는-토큰"])
def test_쿠키가_없거나_모르는_값이면_401_REFRESH_TOKEN_INVALID(env, cookie):
    with pytest.raises(RefreshTokenInvalidError) as caught:
        env.refresh.execute(cookie)

    assert caught.value.code == "REFRESH_TOKEN_INVALID"


def test_만료된_갱신_토큰은_401(env):
    tokens = env.sign_up()
    env.clock.advance(timedelta(days=91))

    with pytest.raises(RefreshTokenInvalidError):
        env.refresh.execute(tokens.refresh_token)


def test_로그아웃하면_그_세션의_갱신이_막히고_쿠키가_없어도_오류_없음(env):
    tokens = env.sign_up()

    env.logout.execute(tokens.refresh_token)
    env.logout.execute(tokens.refresh_token)  # 이미 지웠어도 멱등
    env.logout.execute(None)

    assert env.sessions.rows == {}
    with pytest.raises(RefreshTokenInvalidError):
        env.refresh.execute(tokens.refresh_token)


def test_회원이_없어진_세션은_갱신할_수_없음(env):
    tokens = env.sign_up()
    env.accounts.rows.clear()

    with pytest.raises(RefreshTokenInvalidError):
        env.refresh.execute(tokens.refresh_token)


# ---------------------------------------------------------------- v1.0 체험 번호 옮기기 (A06)


def test_v1_0_번호는_한_번만_옮겨지고_두_번째는_401(env):
    env.accounts._add(sub=LEGACY, account_type=AccountType.TRIAL, login_id=None, nickname=None)
    env.accounts.legacy_claimable.add(LEGACY)

    tokens = env.claim.execute(LEGACY)

    assert tokens.account.account_type == "TRIAL"
    with pytest.raises(InvalidCredentialsError):
        env.claim.execute(LEGACY)


@pytest.mark.parametrize("sub", ["local-tester", "trial-xyz", "Trial-3f2c9a7e-5b1d-4c8e-9f0a-1b2c3d4e5f60", ""])
def test_번호_모양이_틀리면_옮기지_않고_401(env, sub):
    with pytest.raises(InvalidCredentialsError) as caught:
        env.claim.execute(sub)

    assert caught.value.message == "이전 체험 기록을 찾지 못했어요"


def test_없는_번호도_같은_401(env):
    with pytest.raises(InvalidCredentialsError):
        env.claim.execute(LEGACY)


def test_옮김_기간이_끝나면_404():
    env = Env(legacy_enabled=False)

    with pytest.raises(FeatureDisabledError) as caught:
        env.claim.execute(LEGACY)

    assert caught.value.status_code == 404


# ---------------------------------------------------------------- 체험판 → 회원 (P28)


def convert_command(sub: str, key: str = "key-convert-0001", login_id: str = "bab_sim01"):
    return ConvertTrialCommand(sub, key, login_id, "dosirak2027", "밥심")


def test_체험판이_회원이_되어도_회원_번호와_sub가_그대로(env):
    trial = env.accounts.add_trial(sub="trial-sub-1", privacy_policy_version="v", now=NOW)

    result = env.convert.execute(convert_command("trial-sub-1"))

    assert result.value.account_type == "MEMBER" and result.value.login_id == "bab_sim01"
    assert result.already_applied is False
    converted = env.accounts.find_by_sub("trial-sub-1")
    assert (converted.member_id, converted.sub) == (trial.member_id, trial.sub)
    assert converted.is_member


def test_같은_키로_다시_보내면_처음_결과를_알림(env):
    env.accounts.add_trial(sub="trial-sub-1", privacy_policy_version="v", now=NOW)
    env.convert.execute(convert_command("trial-sub-1"))

    again = env.convert.execute(convert_command("trial-sub-1"))

    assert again.already_applied is True and again.value.login_id == "bab_sim01"


def test_이미_회원이면_ALREADY_MEMBER(env):
    env.sign_up()
    sub = env.accounts.find_by_login_id("bab_sim01").sub

    with pytest.raises(AlreadyMemberError):
        env.convert.execute(convert_command(sub, key="key-convert-0002", login_id="other_one"))


def test_이미_있는_아이디면_LOGIN_ID_TAKEN이고_체험판은_그대로(env):
    env.sign_up()
    env.accounts.add_trial(sub="trial-sub-1", privacy_policy_version="v", now=NOW)

    with pytest.raises(LoginIdTakenError):
        env.convert.execute(convert_command("trial-sub-1"))

    assert not env.accounts.find_by_sub("trial-sub-1").is_member


def test_회원_줄이_없으면_MEMBER_NOT_FOUND(env):
    with pytest.raises(MemberNotFoundError):
        env.convert.execute(convert_command("ghost-sub"))


# ---------------------------------------------------------------- 내 계정 (P29)


def test_내_계정은_종류와_아이디_닉네임을_줌_체험판은_빈칸(env):
    env.sign_up()
    env.trial.execute("2026-12-15")
    member_sub = env.accounts.find_by_member_id(1).sub
    trial_sub = env.accounts.find_by_member_id(2).sub

    assert env.my_account.execute(member_sub).summary.login_id == "bab_sim01"
    mine = env.my_account.execute(trial_sub)
    trial = mine.summary
    assert mine.profile == ProfileImage.empty()
    assert (trial.account_type, trial.login_id, trial.nickname) == ("TRIAL", None, None)


def test_없는_회원의_내_계정은_401(env):
    with pytest.raises(MemberNotFoundError):
        env.my_account.execute("ghost-sub")
