"""챌린지 칸 저장소·바깥 약속과 읽기 모델 (구현은 gateway).

- `ChallengeMemberDirectory`: sub → 회원 번호·계정 종류·닉네임 (회원 표를 읽기만, 계정 규칙은 인증 칸 몫)
- `ChallengeRepository`·`ParticipationRepository`: 챌린지·참가 저장소
- `ChallengeReadRepository`: 반 화면·사진 목록·달력 읽기 (한 문장 집계)
- `PhotoRepository`·`PhotoStorage`·`PhotoChecker`·`PhotoFolderEraser`: 사진 줄·파일·검사·폴더 지우기
- `ChallengeRulesSource`: 규칙 설정 값
"""

from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime

from mealprep.prep.challenge.domain.challenge import (
    Challenge,
    ChallengeParticipation,
    ChallengeTerms,
    PlanStatusView,
)
from mealprep.prep.profile.domain.profile_image import ProfileImage


@dataclass(frozen=True)
class ChallengeMember:
    """챌린지 칸이 보는 회원.

    Attributes:
        member_id: 회원 번호
        is_member: 회원 계정(MEMBER)인지 (체험판 TRIAL이면 False)
        nickname: 닉네임 (체험판 None)
    """

    member_id: int
    is_member: bool
    nickname: str | None


class ChallengeMemberDirectory(ABC):
    """회원 표를 읽는 약속 (챌린지 칸 전용 좁은 창)."""

    @abstractmethod
    def find_by_sub(self, sub: str) -> ChallengeMember | None:
        """sub로 회원을 찾음.

        Args:
            sub: 사용자 번호

        Returns:
            회원, 없으면 None
        """

    @abstractmethod
    def lock(self, member_id: int) -> None:
        """회원 줄을 잠금 (같은 사람의 참여·판 시작이 겹칠 때 차례로 처리).

        Args:
            member_id: 회원 번호
        """


@dataclass(frozen=True)
class ChallengeSummary:
    """챌린지 안내 (API `ChallengeSummary`).

    Attributes:
        challenge: 챌린지
        host_nickname: 만든 사람 닉네임 (탈퇴했으면 None)
        participant_count: 참여 중(JOINED) 수
        joined: 요청한 사람이 JOINED인지
    """

    challenge: Challenge
    host_nickname: str | None
    participant_count: int
    joined: bool


class ChallengeRepository(ABC):
    """챌린지 저장소 약속."""

    @abstractmethod
    def insert_if_code_free(self, challenge: Challenge, now: datetime) -> Challenge | None:
        """챌린지를 넣음. 초대 번호가 이미 있으면 넣지 않음.

        Args:
            challenge: 저장 전 챌린지
            now: 만든 때

        Returns:
            번호를 채운 챌린지, 초대 번호가 겹쳐 넣지 않았으면 None
        """

    @abstractmethod
    def find_by_id(self, challenge_id: int) -> Challenge | None:
        """번호로 찾음."""

    @abstractmethod
    def find_by_invite_code(self, invite_code: str) -> Challenge | None:
        """초대 번호(정리한 모양)로 찾음."""

    @abstractmethod
    def summarize(self, challenge: Challenge, member_id: int) -> ChallengeSummary:
        """안내 값을 채움 (만든 사람 닉네임·참여 수·내가 참여 중인지).

        Args:
            challenge: 저장된 챌린지
            member_id: 요청한 회원 번호
        """

    @abstractmethod
    def list_joined(self, member_id: int, visible_until_not_before: date) -> list[ChallengeSummary]:
        """참여 중(JOINED)인 챌린지 중 끝날 ≥ 기준일인 것 (시작일 늦은 차례).

        Args:
            member_id: 회원 번호
            visible_until_not_before: 끝날이 이 날 이후인 것만 (오늘 − 남기는 일수)
        """


class ParticipationRepository(ABC):
    """참가 저장소 약속."""

    @abstractmethod
    def find(self, challenge_id: int, member_id: int) -> ChallengeParticipation | None:
        """이 챌린지의 이 사람 참가 (JOINED·QUIT 모두)."""

    @abstractmethod
    def find_other_active_challenge_id(
        self, member_id: int, today: date, except_challenge_id: int | None
    ) -> int | None:
        """끝나지 않은(끝날 ≥ 오늘) 다른 챌린지에 JOINED인지.

        Args:
            member_id: 회원 번호
            today: 오늘 (한국 날짜)
            except_challenge_id: 이 챌린지는 빼고 봄 (없으면 None)

        Returns:
            참여 중인 챌린지 번호, 없으면 None
        """

    @abstractmethod
    def has_active_plan(self, member_id: int) -> bool:
        """통 기록 전·진행 중 판이 있는지 (묶지 못한 진행 중 판이 있으면 "다음 판부터 센다"고 안내하는 데 씀)."""

    @abstractmethod
    def link_active_plan(self, participation: ChallengeParticipation, challenge: Challenge) -> bool:
        """진행 중 판이 챌린지 기간과 하루라도 겹치면 이 참가에 묶음 (H-1, 부른 쪽 트랜잭션 안).

        - 진행 중 = 통 기록 전·진행 중. 여럿이면 가장 늦게 시작한 판
        - 판이 그만둔(QUIT) 다른 참가에 묶여 있으면 그 줄의 묶음을 풀고 옮김 (판은 한 참가에만 묶임)
        - 참여 중(JOINED) 다른 참가에 묶인 판, 이 참가가 이미 다른 판에 묶여 있으면 묶지 않음

        Args:
            participation: 저장된 참가 (참가 번호 있음)
            challenge: 챌린지

        Returns:
            이 참가에 묶여 있으면 True (이미 묶인 판 포함), 겹치는 판이 없거나 못 묶었으면 False
        """

    @abstractmethod
    def add(self, participation: ChallengeParticipation) -> ChallengeParticipation:
        """참가를 넣음 (번호를 채워 돌려줌)."""

    @abstractmethod
    def save(self, participation: ChallengeParticipation) -> None:
        """참가의 상태·그만둔 때를 맞춤 (참가 번호 있는 것)."""


@dataclass(frozen=True)
class BoardRow:
    """반 화면 한 줄의 원자료 (참여 중 참가마다).

    Attributes:
        participation_id: 참가 번호 (들어온 차례)
        nickname: 닉네임
        member_id: 회원 번호
        plan_status: 판 상태 (판 없음·통 기록 전은 NOT_STARTED)
        made_count: 만든 통 수
        eaten_count: 먹은 통 수 (지금 상태)
        blank_count: 안 정한 통 수
        photo_count: 보이는 사진 수 (지금 EATEN인 통의 사진)
        profile: 프로필 그림 (D-75)
    """

    participation_id: int
    nickname: str
    member_id: int
    plan_status: PlanStatusView
    made_count: int
    eaten_count: int
    blank_count: int
    photo_count: int
    profile: ProfileImage


@dataclass(frozen=True)
class PhotoListItem:
    """반 사진 목록 한 장.

    Attributes:
        photo_id: 사진 번호
        member_id: 올린 회원 번호
        participation_id: 올린 사람의 참가 번호 (사람 구별 열쇠, D-76)
        nickname: 닉네임
        profile: 올린 사람의 프로필 그림
        meal_day_order: 먹을 날 순서
        menu_name: 메뉴 이름 (없으면 None)
        menu_image_key: 메뉴 그림 열쇠 (없으면 None)
        uploaded_at: 올린 때
    """

    photo_id: int
    member_id: int
    participation_id: int
    nickname: str
    profile: ProfileImage
    meal_day_order: int
    menu_name: str | None
    menu_image_key: str | None
    uploaded_at: datetime


@dataclass(frozen=True)
class CalendarParticipant:
    """달력의 참여자 한 명 (JOINED, 먹은 통이 없어도).

    Attributes:
        participation_id: 참가 번호
        member_id: 회원 번호 (내 줄 표시용, 응답에는 나가지 않음)
        nickname: 닉네임
        profile: 프로필 그림
    """

    participation_id: int
    member_id: int
    nickname: str
    profile: ProfileImage


@dataclass(frozen=True)
class CalendarMeal:
    """달력에 담을 먹은 통 하나 (지금 상태가 EATEN인 통, D-79).

    Attributes:
        participation_id: 참가 번호
        container_id: 통 번호
        eaten_on: 먹은 날 (한국 날짜, D-77·D-78)
        menu_name: 통에 복사된 메뉴 이름 (없으면 None)
        menu_image_key: 메뉴 그림 열쇠 (없으면 None)
        photo_id: 먹음 사진 번호 (없으면 None)
    """

    participation_id: int
    container_id: int
    eaten_on: date
    menu_name: str | None
    menu_image_key: str | None
    photo_id: int | None


class ChallengeReadRepository(ABC):
    """반 화면·사진 읽기 약속 (캐시 없음, 읽을 때 계산)."""

    @abstractmethod
    def board_rows(self, challenge_id: int) -> list[BoardRow]:
        """참여 중(JOINED) 참여자 모두의 숫자 (참가 번호 차례)."""

    @abstractmethod
    def plan_numbers(self, plan_id: int) -> tuple[int, int]:
        """판의 (만든 통, 먹은 통) 지금 값."""

    @abstractmethod
    def list_photos(
        self, challenge_id: int, nickname: str | None, cursor: int | None, limit: int
    ) -> list[PhotoListItem]:
        """보이는 사진 (올린 시각 늦은 차례). 다음 장 확인을 위해 `limit`개를 그대로 돌려줌.

        Args:
            challenge_id: 챌린지 번호
            nickname: 한 사람만 볼 때 닉네임 (없으면 전체)
            cursor: 앞 응답의 마지막 사진 번호 (없으면 처음부터)
            limit: 가져올 수
        """

    @abstractmethod
    def find_visible_photo_key(self, challenge_id: int, photo_id: int) -> str | None:
        """이 챌린지에서 보이는 사진의 저장 위치 (아니면 None)."""

    @abstractmethod
    def calendar_participants(self, challenge_id: int) -> list[CalendarParticipant]:
        """JOINED 참여자 모두 (참가 번호 오름차순, 먹은 통이 없어도)."""

    @abstractmethod
    def calendar_meals(self, challenge_id: int) -> list[CalendarMeal]:
        """JOINED 참가에 묶인 판에서 지금 EATEN인 통 (먹은 날·참가 번호·통 번호 차례).

        참가의 `plan_id`에서만 시작함 → 챌린지에 묶이지 않은 판은 읽히지 않음 (D-81).
        """


@dataclass(frozen=True)
class SavedPhoto:
    """사진 줄 저장 결과.

    Attributes:
        photo_id: 사진 번호
        replaced_key: 바꾼 옛 파일 저장 위치 (처음이면 None)
    """

    photo_id: int
    replaced_key: str | None


class PhotoRepository(ABC):
    """사진 줄 저장소 약속 (파일의 유일한 목록)."""

    @abstractmethod
    def upsert(
        self,
        *,
        member_id: int,
        plan_id: int,
        container_id: int,
        storage_key: str,
        byte_size: int,
        width: int,
        height: int,
        now: datetime,
    ) -> SavedPhoto:
        """통 하나에 사진 1장: 없으면 넣고 있으면 위치·크기·올린 때를 바꿈."""


@dataclass(frozen=True)
class CheckedPhoto:
    """검사를 통과해 다시 저장한 사진.

    Attributes:
        data: 다시 저장한 JPEG 바이트 (찍은 곳·기기 정보 없음)
        width: 가로 픽셀
        height: 세로 픽셀
    """

    data: bytes
    width: int
    height: int


class PhotoChecker(ABC):
    """사진 검사·다시 저장 약속."""

    @abstractmethod
    def check(self, data: bytes, content_type: str | None) -> CheckedPhoto:
        """크기·형식·픽셀을 검사하고 JPEG로 다시 저장함 (EXIF 뗌).

        Args:
            data: 올라온 바이트
            content_type: 올라온 파일 형식 표시

        Returns:
            다시 저장한 사진

        Raises:
            PhotoTooLargeError: 설정 크기보다 큼
            PhotoTypeNotAllowedError: JPEG가 아니거나 못 읽음
            PhotoDimensionsError: 긴 쪽이 설정 픽셀보다 큼
        """


class PhotoStorage(ABC):
    """사진 파일 저장 약속 (디스크 폴더 또는 DB 표, `PHOTO_STORAGE_BACKEND`)."""

    @abstractmethod
    def new_key(self, sub: str) -> str:
        """새 저장 위치 `{sub 해시 32자}/{UUID}.jpg`를 만듦 (파일은 아직 없음)."""

    @abstractmethod
    def save(self, key: str, data: bytes) -> None:
        """파일을 씀 (임시 이름으로 쓴 뒤 바꿈)."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """파일을 지움 (없으면 조용히 넘어감, 실패는 로그만)."""

    @abstractmethod
    def read(self, key: str) -> bytes | None:
        """사진 바이트 (없으면 None)."""


class PhotoFolderEraser(ABC):
    """탈퇴 때 한 사람의 사진 폴더를 지우는 약속 (커밋 뒤 부름)."""

    @abstractmethod
    def erase_folder(self, sub: str) -> bool:
        """그 사람 폴더를 지움 (없으면 성공).

        Args:
            sub: 사용자 번호

        Returns:
            지웠거나 원래 없으면 True, 지우기에 실패했으면 False (아침 작업이 다시 함)
        """


@dataclass(frozen=True)
class ChallengeRules:
    """챌린지 칸 규칙 설정 값.

    Attributes:
        terms: 만들기 설정 값
        photo_list_limit: 반 사진 목록 한 번에 장 수
        keep_days: 끝난 뒤 첫 화면·목록에 남기는 일수
    """

    terms: ChallengeTerms
    photo_list_limit: int
    keep_days: int


class ChallengeRulesSource(ABC):
    """지금 챌린지 규칙 설정 값을 주는 약속."""

    @abstractmethod
    def current(self) -> ChallengeRules:
        """지금 설정 값 (공급처 실패 때는 마지막으로 읽은 값)."""


@dataclass(frozen=True)
class PeriodEndTarget:
    """챌린지 기간이 끝난 참가 하나 (아침 작업).

    Attributes:
        participation_id: 참가 번호
        plan_id: 묶인 판 번호
        plan_ended: 묶인 판이 끝났는지
        challenge_end_date: 끝날
    """

    participation_id: int
    plan_id: int | None
    plan_ended: bool
    challenge_end_date: date


class PeriodEndRepository(ABC):
    """챌린지 기간 끝남 기록 약속 (아침 작업)."""

    @abstractmethod
    def list_unrecorded(self, today: date) -> Sequence[PeriodEndTarget]:
        """기간이 끝났는데(끝날 < 오늘) 끝남 기록이 없는 JOINED 참가 (참가 번호 차례)."""

    @abstractmethod
    def record(self, participation_id: int, outcome: str, ended_on: date) -> bool:
        """끝남 기록을 넣음 (같은 참가에 이미 있으면 넣지 않음).

        Returns:
            넣었으면 True
        """
