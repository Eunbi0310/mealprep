"""계정 저장소 구현 (SQLAlchemy, 표 `members`의 계정 칸 · 표 모델은 member 칸 `MemberRow`를 같이 씀)."""

from datetime import datetime

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from mealprep.prep.auth.domain.account import Account
from mealprep.prep.auth.domain.errors import AlreadyMemberError
from mealprep.prep.auth.usecase.interfaces import AccountRepository
from mealprep.prep.member.domain.member import AccountType
from mealprep.prep.member.gateway.rows import MemberRow
from mealprep.prep.shared.db import SqlAlchemyUnitOfWork


def _to_account(row: MemberRow) -> Account:
    return Account(
        member_id=row.member_id,
        sub=row.sub,
        account_type=AccountType(row.account_type),
        login_id=row.login_id,
        nickname=row.nickname,
        password_hash=row.password_hash,
        failed_login_count=row.failed_login_count,
        locked_until=row.locked_until,
    )


class SqlAlchemyAccountRepository(AccountRepository):
    """계정 저장소.

    Args:
        uow: 같은 트랜잭션을 쓰는 UnitOfWork
    """

    def __init__(self, uow: SqlAlchemyUnitOfWork) -> None:
        self._uow = uow

    def _one(self, *conditions: object, for_update: bool = False) -> Account | None:
        statement = select(MemberRow).where(*conditions)
        if for_update:
            statement = statement.with_for_update()
        row = self._uow.session.execute(statement).scalar_one_or_none()
        return _to_account(row) if row is not None else None

    def find_by_sub(self, sub: str) -> Account | None:
        """sub로 찾음."""
        return self._one(MemberRow.sub == sub)

    def find_by_member_id(self, member_id: int) -> Account | None:
        """회원 번호로 찾음."""
        return self._one(MemberRow.member_id == member_id)

    def find_by_login_id(self, login_id: str, *, for_update: bool = False) -> Account | None:
        """소문자 아이디로 찾음 (고유 색인)."""
        return self._one(MemberRow.login_id == login_id, for_update=for_update)

    def add_member(
        self,
        *,
        sub: str,
        login_id: str,
        password_hash: str,
        nickname: str,
        privacy_policy_version: str,
        now: datetime,
    ) -> Account | None:
        """`INSERT ... ON CONFLICT (login_id) DO NOTHING RETURNING` (동시에 같은 아이디가 와도 한 줄만)."""
        statement = (
            insert(MemberRow)
            .values(
                sub=sub,
                privacy_policy_version=privacy_policy_version,
                agreed_at=now,
                account_type=AccountType.MEMBER.value,
                login_id=login_id,
                password_hash=password_hash,
                nickname=nickname,
            )
            .on_conflict_do_nothing(index_elements=[MemberRow.login_id])
            .returning(MemberRow.member_id)
        )
        member_id = self._uow.session.execute(statement).scalar_one_or_none()
        if member_id is None:
            return None
        return Account(member_id, sub, AccountType.MEMBER, login_id, nickname, password_hash)

    def add_trial(self, *, sub: str, privacy_policy_version: str, now: datetime) -> Account:
        """체험판 줄을 넣음 (아이디·해시·닉네임 NULL)."""
        member_id = self._uow.session.execute(
            insert(MemberRow)
            .values(
                sub=sub,
                privacy_policy_version=privacy_policy_version,
                agreed_at=now,
                account_type=AccountType.TRIAL.value,
            )
            .returning(MemberRow.member_id)
        ).scalar_one()
        return Account(member_id, sub, AccountType.TRIAL, None, None)

    def convert_to_member(
        self, *, member_id: int, login_id: str, password_hash: str, nickname: str, now: datetime
    ) -> bool:
        """체험판 줄을 회원으로 바꿈 (`WHERE account_type = 'TRIAL'`, 아이디 겹침은 저장 지점으로 되돌림)."""
        session = self._uow.session
        try:
            with session.begin_nested():
                result = session.execute(
                    update(MemberRow)
                    .where(MemberRow.member_id == member_id, MemberRow.account_type == AccountType.TRIAL.value)
                    .values(
                        account_type=AccountType.MEMBER.value,
                        login_id=login_id,
                        password_hash=password_hash,
                        nickname=nickname,
                        converted_at=now,
                        legacy_claimable=False,
                    )
                )
        except IntegrityError:
            return False
        if result.rowcount == 0:
            raise AlreadyMemberError()
        return True

    def record_login_failure(self, member_id: int, failed_count: int, locked_until: datetime | None) -> None:
        """실패 횟수·잠금 끝 저장."""
        self._uow.session.execute(
            update(MemberRow)
            .where(MemberRow.member_id == member_id)
            .values(failed_login_count=failed_count, locked_until=locked_until)
        )

    def record_login_success(self, member_id: int) -> None:
        """실패 횟수 0, 잠금 지움."""
        self._uow.session.execute(
            update(MemberRow).where(MemberRow.member_id == member_id).values(failed_login_count=0, locked_until=None)
        )

    def claim_legacy(self, sub: str) -> Account | None:
        """`UPDATE ... SET legacy_claimable = false WHERE sub = ? AND legacy_claimable RETURNING` (한 번만)."""
        row = self._uow.session.execute(
            update(MemberRow)
            .where(
                MemberRow.sub == sub,
                MemberRow.legacy_claimable.is_(True),
                MemberRow.account_type == AccountType.TRIAL.value,
            )
            .values(legacy_claimable=False)
            .returning(MemberRow)
        ).scalar_one_or_none()
        return _to_account(row) if row is not None else None
