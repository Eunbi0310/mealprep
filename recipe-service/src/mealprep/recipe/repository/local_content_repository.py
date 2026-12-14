"""로컬 내용 파일 저장소 (S3 대신, ENVIRONMENT=local 전용, dev-plan D-10).

- 파일: `CONTENT_FILE_PATH` (상대 경로는 작업공간 뿌리 기준, 예: `recipe-service/content/content.local.json`)
- 캐시·실패 규칙은 `ContentRepository`와 같음 → 파일만 고치면 `CONTENT_CACHE_SECONDS` 안에 반영
"""

from pathlib import Path

from mealprep.common.config import resolve_workspace_path
from mealprep.recipe.repository.content_repository import ContentCache, ContentReadError, ContentRepository


class LocalFileContentRepository(ContentRepository):
    """로컬 JSON 파일에서 내용 파일을 읽는 저장소.

    Args:
        path: 내용 파일 경로 (상대 경로면 작업공간 뿌리 기준)
        cache: 메모리 사본
    """

    def __init__(self, path: Path, cache: ContentCache) -> None:
        super().__init__(cache)
        self._path = resolve_workspace_path(path)

    @property
    def source_name(self) -> str:
        """`local-file:{파일 이름}` (전체 경로는 남기지 않음)."""
        return f"local-file:{self._path.name}"

    def _fetch(self) -> bytes:
        try:
            return self._path.read_bytes()
        except OSError as error:
            raise ContentReadError(type(error).__name__) from error
