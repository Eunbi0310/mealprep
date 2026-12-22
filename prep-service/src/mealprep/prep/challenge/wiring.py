"""챌린지 칸 의존 조립 (요청마다 UnitOfWork 하나 = 트랜잭션 하나).

판 칸과는 `PrepWiring`이 `plan_gateway()`로 약속 구현을 받아 가서 만남 (`plan_query.py`의 약속).
사진 검사·저장은 앱이 뜰 때 한 번 만들어 모든 요청이 나눠 씀.
"""

from collections.abc import Callable

from mealprep.common.time import Clock
from mealprep.common.web import CurrentUserDependency
from mealprep.prep.challenge.gateway.challenge_repository import (
    SqlAlchemyChallengeMemberDirectory,
    SqlAlchemyChallengePlanGateway,
    SqlAlchemyChallengeReadRepository,
    SqlAlchemyChallengeRepository,
    SqlAlchemyParticipationRepository,
    SqlAlchemyPeriodEndRepository,
    SqlAlchemyPhotoRepository,
)
from mealprep.prep.challenge.gateway.image_check import PillowPhotoChecker
from mealprep.prep.challenge.gateway.photo_storage import DatabasePhotoStorage, LocalPhotoStorage, StoredPhotos
from mealprep.prep.challenge.gateway.rule_config import RuleConfigChallengeRulesSource
from mealprep.prep.challenge.usecase.check_eaten_with_photo import CheckEatenWithPhotoUseCase
from mealprep.prep.challenge.usecase.create_challenge import CreateChallengeUseCase
from mealprep.prep.challenge.usecase.end_challenge_period import EndChallengePeriodUseCase
from mealprep.prep.challenge.usecase.find_by_invite import FindChallengeByInviteUseCase
from mealprep.prep.challenge.usecase.get_board import GetBoardUseCase
from mealprep.prep.challenge.usecase.get_challenge_calendar import GetChallengeCalendarUseCase
from mealprep.prep.challenge.usecase.get_photo import GetChallengePhotoUseCase
from mealprep.prep.challenge.usecase.join_challenge import JoinChallengeUseCase
from mealprep.prep.challenge.usecase.list_my_challenges import ListMyChallengesUseCase
from mealprep.prep.challenge.usecase.list_photos import ListChallengePhotosUseCase
from mealprep.prep.challenge.usecase.quit_challenge import QuitChallengeUseCase
from mealprep.prep.plan.gateway.plan_repository import SqlAlchemyPlanRepository
from mealprep.prep.plan.usecase.change_container_status import ChangeContainerStatusUseCase
from mealprep.prep.settings import PrepSettings, RuleConfigReader
from mealprep.prep.shared.db import DatabaseSessionFactory, SqlAlchemyIdempotencyRepository, SqlAlchemyUnitOfWork
from mealprep.prep.shared.idempotency import IdempotentExecutor
from mealprep.prep.shared.web import IdempotencyKeyDependency


def build_photo_storage(settings: PrepSettings, session_factory: DatabaseSessionFactory) -> StoredPhotos:
    """설정(`PHOTO_STORAGE_BACKEND`)대로 사진 저장을 만듦."""
    if settings.photo_storage_backend == "database":
        return DatabasePhotoStorage(session_factory)
    return LocalPhotoStorage(settings.photo_storage_dir)


class ChallengeWiring:
    """챌린지 칸 의존 조립.

    Args:
        session_factory: 세션 공장
        rule_reader: 규칙 설정 값 읽기
        clock: 시계
        current_user: 사용자 머리글 의존성
        settings: prep 설정 (사진 폴더·크기·남기는 일수)
        status_use_case: 통 상태 바꾸기 만드는 함수 (P32가 같은 트랜잭션에서 `apply_change`를 씀)
        storage: 사진 파일 저장 (None이면 설정으로 만듦, 시험은 임시 폴더)
    """

    def __init__(
        self,
        session_factory: DatabaseSessionFactory,
        rule_reader: RuleConfigReader,
        clock: Clock,
        current_user: CurrentUserDependency,
        settings: PrepSettings,
        status_use_case: Callable[[SqlAlchemyUnitOfWork], ChangeContainerStatusUseCase],
        storage: StoredPhotos | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._rules = RuleConfigChallengeRulesSource(rule_reader, settings.challenge_board_keep_days)
        self._clock = clock
        self._keep_days = settings.challenge_board_keep_days
        self._status_use_case = status_use_case
        self.storage = storage or build_photo_storage(settings, session_factory)
        self._checker = PillowPhotoChecker(
            settings.photo_max_bytes, settings.photo_max_edge_px, settings.photo_jpeg_quality
        )
        self.max_photo_bytes = settings.photo_max_bytes
        self.current_user = current_user
        self.idempotency_key = IdempotencyKeyDependency()

    def _uow(self) -> SqlAlchemyUnitOfWork:
        return SqlAlchemyUnitOfWork(self._session_factory)

    def _executor(self, uow: SqlAlchemyUnitOfWork) -> IdempotentExecutor:
        return IdempotentExecutor(uow, SqlAlchemyIdempotencyRepository(uow), self._clock)

    def create_challenge(self) -> CreateChallengeUseCase:
        """P30 UseCase."""
        uow = self._uow()
        return CreateChallengeUseCase(
            self._executor(uow),
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyChallengeRepository(uow),
            SqlAlchemyParticipationRepository(uow),
            self._rules,
            self._clock,
        )

    def find_by_invite(self) -> FindChallengeByInviteUseCase:
        """P24 UseCase."""
        uow = self._uow()
        return FindChallengeByInviteUseCase(
            uow, SqlAlchemyChallengeMemberDirectory(uow), SqlAlchemyChallengeRepository(uow), self._clock
        )

    def join_challenge(self) -> JoinChallengeUseCase:
        """P25 UseCase."""
        uow = self._uow()
        return JoinChallengeUseCase(
            self._executor(uow),
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyChallengeRepository(uow),
            SqlAlchemyParticipationRepository(uow),
            self._clock,
        )

    def list_my_challenges(self) -> ListMyChallengesUseCase:
        """P31 UseCase."""
        uow = self._uow()
        return ListMyChallengesUseCase(
            uow, SqlAlchemyChallengeMemberDirectory(uow), SqlAlchemyChallengeRepository(uow), self._rules, self._clock
        )

    def get_board(self) -> GetBoardUseCase:
        """P26 UseCase."""
        uow = self._uow()
        return GetBoardUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyChallengeRepository(uow),
            SqlAlchemyParticipationRepository(uow),
            SqlAlchemyChallengeReadRepository(uow),
            self._clock,
        )

    def get_challenge_calendar(self) -> GetChallengeCalendarUseCase:
        """P39 UseCase."""
        uow = self._uow()
        return GetChallengeCalendarUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyChallengeRepository(uow),
            SqlAlchemyParticipationRepository(uow),
            SqlAlchemyChallengeReadRepository(uow),
        )

    def quit_challenge(self) -> QuitChallengeUseCase:
        """P27 UseCase."""
        uow = self._uow()
        return QuitChallengeUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyParticipationRepository(uow),
            SqlAlchemyChallengeReadRepository(uow),
            self._clock,
        )

    def list_photos(self) -> ListChallengePhotosUseCase:
        """P33 UseCase."""
        uow = self._uow()
        return ListChallengePhotosUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyParticipationRepository(uow),
            SqlAlchemyChallengeReadRepository(uow),
            self._rules,
        )

    def get_photo(self) -> GetChallengePhotoUseCase:
        """P34 UseCase."""
        uow = self._uow()
        return GetChallengePhotoUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyParticipationRepository(uow),
            SqlAlchemyChallengeReadRepository(uow),
            self.storage,
        )

    def check_eaten_with_photo(self) -> CheckEatenWithPhotoUseCase:
        """P32 UseCase (상태 바꾸기 유스케이스와 같은 UnitOfWork)."""
        uow = self._uow()
        return CheckEatenWithPhotoUseCase(
            uow,
            SqlAlchemyChallengeMemberDirectory(uow),
            SqlAlchemyPlanRepository(uow),
            SqlAlchemyChallengePlanGateway(uow, self._keep_days),
            self._checker,
            self.storage,
            SqlAlchemyPhotoRepository(uow),
            self._status_use_case(uow),
            self._clock,
        )

    def end_challenge_period(self) -> EndChallengePeriodUseCase:
        """아침 작업 END_CHALLENGE_PERIOD UseCase."""
        uow = self._uow()
        return EndChallengePeriodUseCase(uow, SqlAlchemyPeriodEndRepository(uow))
