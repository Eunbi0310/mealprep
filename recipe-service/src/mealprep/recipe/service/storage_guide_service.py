"""보관 안내 서비스 (R04 공통 보관 안내, UFR-PREP-155).

Layered: `RecipeRouter` → `StorageGuideService` → `StorageTextRule` → `ContentRepository`(메모리 캐시) → S3·로컬 파일.
쓰기 0건, 공개 GET. 안내 열람 기록은 화면이 prep-service로 보냄 (이 서비스는 남기지 않음).
"""

from abc import ABC, abstractmethod

from mealprep.recipe.domain.content import COMMON_STORAGE_LINE_COUNT
from mealprep.recipe.domain.rule import StorageTextRule
from mealprep.recipe.repository.content_repository import ContentRepository
from mealprep.recipe.service.results import CommonLineDisplay, CommonStorageGuideResult


class StorageGuideService(ABC):
    """보관 안내 서비스 약속."""

    @abstractmethod
    def get_common_storage_guide(self) -> CommonStorageGuideResult:
        """공통 보관 안내 3줄을 돌려줌.

        Returns:
            3줄(빠진 칸이 있는 줄은 UNVERIFIED)과 내용 버전

        Raises:
            ContentUnavailableError: 내용 파일을 읽을 수 없고 사본도 없을 때
        """


class StorageGuideServiceImpl(StorageGuideService):
    """보관 안내 서비스 구현.

    처리: 내용 파일(캐시) 꺼냄 → 줄 번호 1 ~ 3 자리마다 그 줄을 찾음 → 확인 표시 규칙 적용.
    내용 파일에 없는 줄 자리도 UNVERIFIED로 채워 늘 3줄 (자리 수 유지, API minItems·maxItems 3).

    Args:
        repository: 내용 파일 저장소
        rule: 확인 표시 규칙
    """

    def __init__(self, repository: ContentRepository, rule: StorageTextRule) -> None:
        self._repository = repository
        self._rule = rule

    def get_common_storage_guide(self) -> CommonStorageGuideResult:
        """공통 보관 안내 3줄을 돌려줌.

        Returns:
            3줄과 내용 버전

        Raises:
            ContentUnavailableError: 내용 파일을 읽을 수 없고 사본도 없을 때
        """
        content = self._repository.get()
        lines = []
        for line_no in range(1, COMMON_STORAGE_LINE_COUNT + 1):
            line = content.common_line(line_no)
            guide = self._rule.to_verified_text(line.guide if line is not None else None)
            lines.append(CommonLineDisplay(line_no=line_no, guide=guide))
        return CommonStorageGuideResult(lines=tuple(lines), content_version=content.content_version)
