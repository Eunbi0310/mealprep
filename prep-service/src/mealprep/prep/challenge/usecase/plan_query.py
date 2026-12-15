"""판 칸이 챌린지 칸을 만나는 약속 (판 칸은 이 파일의 약속으로만 챌린지를 앎, dev-plan 15-3).

- `ChallengePlanQuery.photo_rule`: 이 판이 참여 중 챌린지에 묶였는지 + 사진 있는 통 (P11·P18 사진 규칙)
- `ChallengePlanQuery.photo_ids`: 반에 올린 사진 번호 (통 번호 → 사진 번호, P01 `challengePhotoId`, H-1)
- `ChallengePlanQuery.is_bound`: 이 판이 (그만둔 챌린지 포함) 챌린지에 묶였는지 (P01 `challengeBound`, D-85)
- `ChallengePlanQuery.find_active_challenge_id`: 오늘 화면의 `challengeId` (P01)
- `ChallengeBinder.bind_if_joined`: 판 시작 때 챌린지에 묶음 (P06, D-63)
- `ChallengeCompletionRecorder.record_completion`: 판 끝 완주 판정을 참가에 남김 (D-65)
- 챌린지 칸 밖 import는 `mealprep.common`·표준 라이브러리만 (판 칸과 서로 import 하지 않게)
"""

from abc import ABC, abstractmethod
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date

from mealprep.prep.challenge.domain.errors import PhotoRequiredError


@dataclass(frozen=True)
class PhotoRule:
    """한 판의 사진 규칙.

    Attributes:
        required: 참여 중(JOINED) 챌린지에 묶인 판이라 "먹음"에 사진이 필요한지
        photo_container_ids: 사진이 있는 통 번호 (사진은 되돌려 숨어도 줄은 남음)
    """

    required: bool
    photo_container_ids: frozenset[int] = frozenset()

    @classmethod
    def none(cls) -> PhotoRule:
        """챌린지에 묶이지 않은 판 (사진 선택)."""
        return cls(required=False)

    def ensure_photos(self, container_ids: Iterable[int]) -> None:
        """ "먹음"으로 바꿀 통에 모두 사진이 있는지 봄 (챌린지 판이 아니면 통과).

        Args:
            container_ids: "먹음"으로 바꾸려는 통 번호

        Raises:
            PhotoRequiredError: 사진 없는 통이 있음 (그 통 번호를 모두 담음)
        """
        if not self.required:
            return
        missing = [cid for cid in container_ids if cid not in self.photo_container_ids]
        if missing:
            raise PhotoRequiredError(missing)


class ChallengePlanQuery(ABC):
    """판 칸이 챌린지 칸에 묻는 약속 (읽기)."""

    @abstractmethod
    def photo_rule(self, plan_id: int) -> PhotoRule:
        """이 판의 사진 규칙.

        Args:
            plan_id: 판 번호

        Returns:
            묶인 JOINED 참가가 있으면 `required` True + 사진 있는 통 번호
        """

    @abstractmethod
    def photo_ids(self, plan_id: int) -> Mapping[int, int]:
        """반에 올린 사진 번호 (참여 중 챌린지에 묶인 판만).

        Args:
            plan_id: 판 번호

        Returns:
            통 번호 → 사진 번호. 묶인 JOINED 참가가 없으면(챌린지 밖 판) 빈 값
        """

    @abstractmethod
    def is_bound(self, plan_id: int) -> bool:
        """이 판이 챌린지에 묶였는지 (참가 상태 상관없이, 그만둔 챌린지 포함).

        Args:
            plan_id: 판 번호

        Returns:
            묶인 참가 줄이 하나라도 있으면 True (다시 참여하면 이 판의 메뉴 이름이 반에 다시 보이므로)
        """

    @abstractmethod
    def find_active_challenge_id(self, member_id: int, today: date) -> int | None:
        """오늘 화면이 보일 참여 중 챌린지 번호 (끝난 뒤 설정 일수까지).

        Args:
            member_id: 회원 번호
            today: 오늘 (한국 날짜)

        Returns:
            챌린지 번호, 없으면 None
        """


class ChallengeBinder(ABC):
    """판 시작이 챌린지 칸에 맡기는 약속 (쓰기, 부른 쪽 트랜잭션 안)."""

    @abstractmethod
    def bind_if_joined(self, member_id: int, plan_id: int, first_meal_date: date) -> bool:
        """참여 중인데 판이 안 묶인 참가 중 첫 먹을 날이 챌린지 기간 안인 것에 묶음 (판 시작 길, H-1 뒤에도 그대로).

        Args:
            member_id: 회원 번호
            plan_id: 새 판 번호
            first_meal_date: 첫 먹을 날

        Returns:
            묶었으면 True
        """


class ChallengeCompletionRecorder(ABC):
    """판 끝 판정이 챌린지 칸에 맡기는 약속 (쓰기, 부른 쪽 트랜잭션 안)."""

    @abstractmethod
    def record_completion(self, plan_id: int, completed: bool) -> None:
        """이 판에 묶인 참가에 완주 여부를 남김 (묶인 참가가 없으면 아무 일 없음).

        Args:
            plan_id: 판 번호
            completed: 완주 여부
        """


class NoChallenge(ChallengePlanQuery, ChallengeBinder, ChallengeCompletionRecorder):
    """챌린지 칸이 없는 조립 (시험·작업 쪽에서 챌린지를 묻지 않을 때): 늘 챌린지 밖 판."""

    def photo_rule(self, plan_id: int) -> PhotoRule:
        """늘 사진 선택."""
        return PhotoRule.none()

    def photo_ids(self, plan_id: int) -> Mapping[int, int]:
        """늘 없음."""
        return {}

    def is_bound(self, plan_id: int) -> bool:
        """늘 묶이지 않음."""
        return False

    def find_active_challenge_id(self, member_id: int, today: date) -> int | None:
        """늘 없음."""
        return None

    def bind_if_joined(self, member_id: int, plan_id: int, first_meal_date: date) -> bool:
        """늘 묶지 않음."""
        return False

    def record_completion(self, plan_id: int, completed: bool) -> None:
        """할 일 없음."""
