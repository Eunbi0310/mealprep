"""내용 파일 준비 상태 확인 (`/health/ready`의 `content` 칸)."""

from mealprep.common.web import HealthCheck
from mealprep.recipe.domain.errors import ContentUnavailableError
from mealprep.recipe.repository.content_repository import ContentRepository

CONTENT_CHECK_NAME = "content"


class ContentHealthCheck(HealthCheck):
    """쓸 수 있는 내용 파일 사본이 있는지 확인함.

    - 사본이 TTL 안이면 다시 읽지 않음, 만료면 저장소 규칙대로 다시 읽음
    - 다시 읽기가 실패해도 지난 사본이 있으면 UP (그 사본으로 200을 돌려주므로)
    - 사본이 없고 읽을 수도 없으면 DOWN → 503 (데이터 설계 9장 "사본 없으면 503 + /health DOWN")

    Args:
        repository: 내용 파일 저장소
    """

    def __init__(self, repository: ContentRepository) -> None:
        self._repository = repository

    @property
    def name(self) -> str:
        """확인 이름 `content`."""
        return CONTENT_CHECK_NAME

    def check(self) -> bool:
        """내용 파일 사본을 꺼내 봄.

        Returns:
            사본이 있으면 True, 없으면 False
        """
        try:
            self._repository.get()
        except ContentUnavailableError:
            return False
        return True
