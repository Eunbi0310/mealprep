"""P29 내 계정 보기 (계정 종류·아이디·닉네임 + 프로필 그림, D-75)."""

from dataclasses import dataclass

from mealprep.prep.auth.usecase.interfaces import AccountRepository
from mealprep.prep.auth.usecase.token_session import AccountSummary
from mealprep.prep.member.domain.errors import MemberNotFoundError
from mealprep.prep.profile.domain.profile_image import ProfileImage
from mealprep.prep.profile.usecase.interfaces import ProfileReader
from mealprep.prep.shared.unit_of_work import UnitOfWork


@dataclass(frozen=True)
class MyAccount:
    """내 계정 값.

    Attributes:
        summary: 계정 요약
        profile: 프로필 그림 (체험판은 두 칸 모두 None)
    """

    summary: AccountSummary
    profile: ProfileImage


class GetMyAccountUseCase:
    """계정 종류·아이디·닉네임과 프로필 그림을 줌.

    Args:
        uow: 트랜잭션 (읽기)
        accounts: 계정 저장소
        profiles: 프로필 그림 읽기
    """

    def __init__(self, uow: UnitOfWork, accounts: AccountRepository, profiles: ProfileReader) -> None:
        self._uow = uow
        self._accounts = accounts
        self._profiles = profiles

    def execute(self, sub: str) -> MyAccount:
        """계정을 읽음.

        Args:
            sub: 사용자 번호

        Returns:
            계정 요약과 프로필 그림

        Raises:
            MemberNotFoundError: 회원 없음 (401 `MEMBER_NOT_FOUND`)
        """
        with self._uow:
            account = self._accounts.find_by_sub(sub)
            if account is None:
                raise MemberNotFoundError()
            profile = self._profiles.find_profile(account.member_id)
        return MyAccount(summary=AccountSummary.of(account), profile=profile)
