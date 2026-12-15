"""P32 챌린지 판 "먹음" + 사진 (연결됐을 때만, 결정 C-6·C-7·C-8, D-66).

한 트랜잭션 순서: 회원·판·통 확인 → 챌린지 판 아니면 409 → 사진 검사(크기·형식·픽셀) → 다시 저장한 파일 쓰기 →
사진 줄 넣기·바꾸기 → P11과 같은 상태 규칙으로 먹음 + 이력 → 확정.
- 어느 단계든 실패하면 방금 쓴 파일을 지우고 기록은 되돌림. 바꾸기였으면 확정 뒤에 옛 파일을 지움
- 이미 먹음인 통에 다시 보내면 사진만 바뀜 (`changed` False → 이미 반영됨)
- 보낼 목록에 넣지 않음: 화면이 연결됐을 때만 부름
"""

import logging
from dataclasses import dataclass
from datetime import datetime

from mealprep.common.time import Clock
from mealprep.prep.challenge.domain.errors import NotChallengePlanError
from mealprep.prep.challenge.usecase.create_challenge import require_member
from mealprep.prep.challenge.usecase.interfaces import (
    ChallengeMemberDirectory,
    PhotoChecker,
    PhotoRepository,
    PhotoStorage,
)
from mealprep.prep.challenge.usecase.plan_query import ChallengePlanQuery
from mealprep.prep.plan.domain.errors import ContainerNotFoundError
from mealprep.prep.plan.domain.values import ChangeMethod, ContainerStatus
from mealprep.prep.plan.usecase.change_container_status import (
    ChangeContainerStatusCommand,
    ChangeContainerStatusUseCase,
    StatusChangeResult,
)
from mealprep.prep.plan.usecase.interfaces import PlanRepository
from mealprep.prep.shared.unit_of_work import UnitOfWork

logger = logging.getLogger(__name__)

# P32는 멱등 키가 없음(PUT). 상태 바꾸기 유스케이스가 명령 모양 때문에 받는 자리 값
NO_IDEMPOTENCY_KEY = ""


@dataclass(frozen=True)
class CheckEatenWithPhotoCommand:
    """먹음 + 사진 요청.

    Attributes:
        sub: 사용자 번호
        plan_id: 판 번호
        container_id: 통 번호
        photo: 올라온 사진 바이트
        content_type: 올라온 파일 형식 표시
        method: 그때 체크 / 고침
        pressed_at: 누른 시각
        screen_opened_at: 화면 열린 시각
    """

    sub: str
    plan_id: int
    container_id: int
    photo: bytes
    content_type: str | None
    method: ChangeMethod
    pressed_at: datetime
    screen_opened_at: datetime | None = None


@dataclass(frozen=True)
class EatenPhotoResult:
    """먹음 + 사진 결과.

    Attributes:
        status: 상태 바꾸기 결과
        photo_id: 사진 번호
    """

    status: StatusChangeResult
    photo_id: int


class CheckEatenWithPhotoUseCase:
    """사진과 함께 먹음을 기록함.

    Args:
        uow: 트랜잭션 (상태 유스케이스의 저장소들과 같은 것)
        members: 회원 읽기
        plans: 판 저장소
        challenge: 챌린지 칸 질의 (사진 규칙)
        checker: 사진 검사
        storage: 사진 파일 저장
        photos: 사진 줄 저장소
        status: 통 상태 바꾸기 (같은 트랜잭션 안에서 `apply_change`)
        clock: 시계
    """

    def __init__(
        self,
        uow: UnitOfWork,
        members: ChallengeMemberDirectory,
        plans: PlanRepository,
        challenge: ChallengePlanQuery,
        checker: PhotoChecker,
        storage: PhotoStorage,
        photos: PhotoRepository,
        status: ChangeContainerStatusUseCase,
        clock: Clock,
    ) -> None:
        self._uow = uow
        self._members = members
        self._plans = plans
        self._challenge = challenge
        self._checker = checker
        self._storage = storage
        self._photos = photos
        self._status = status
        self._clock = clock

    def execute(self, command: CheckEatenWithPhotoCommand) -> EatenPhotoResult:
        """먹음 + 사진을 기록함.

        Args:
            command: 요청

        Returns:
            결과

        Raises:
            MemberNotFoundError: 회원 없음
            PlanNotFoundError: 판 없음 (남의 판 포함)
            ContainerNotFoundError: 이 판에 없는 통
            NotChallengePlanError: 참여 중 챌린지에 묶인 판이 아님
            PhotoTooLargeError: 사진이 큼 (413)
            PhotoTypeNotAllowedError: JPEG가 아님 (415)
            PhotoDimensionsError: 긴 쪽 픽셀이 큼 (400)
            AllContainersCheckedError: 모든 통 체크됨
            PlanEndedError: 끝난 판을 늦은 체크가 아닌 방법으로 고치려 함
        """
        with self._uow:
            member = require_member(self._members, command.sub)
            plan = self._plans.lock(command.plan_id, member.member_id)
            if plan.find_container(command.container_id) is None:
                raise ContainerNotFoundError([command.container_id])
            if not self._challenge.photo_rule(plan.id).required:
                raise NotChallengePlanError()
            checked = self._checker.check(command.photo, command.content_type)
            key = self._storage.new_key(command.sub)
            self._storage.save(key, checked.data)
            try:
                saved = self._photos.upsert(
                    member_id=member.member_id,
                    plan_id=plan.id,
                    container_id=command.container_id,
                    storage_key=key,
                    byte_size=len(checked.data),
                    width=checked.width,
                    height=checked.height,
                    now=self._clock.now(),
                )
                changed = self._status.apply_change(
                    ChangeContainerStatusCommand(
                        sub=command.sub,
                        idempotency_key=NO_IDEMPOTENCY_KEY,
                        plan_id=command.plan_id,
                        container_id=command.container_id,
                        new_status=ContainerStatus.EATEN,
                        method=command.method,
                        pressed_at=command.pressed_at,
                        screen_opened_at=command.screen_opened_at,
                    )
                )
                self._uow.commit()
            except BaseException:
                self._storage.delete(key)
                raise
        if saved.replaced_key is not None:
            self._storage.delete(saved.replaced_key)
        return EatenPhotoResult(status=changed, photo_id=saved.photo_id)
