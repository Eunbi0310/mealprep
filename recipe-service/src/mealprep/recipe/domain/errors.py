"""recipe 도메인 오류.

- `ContentUnavailableError`: 내용 파일을 읽을 수 없고 메모리 사본도 없음 → 503 `CONTENT_UNAVAILABLE`
- `ContentFormatError`: 읽은 내용 파일이 형식 규칙(데이터 설계 5-1 F1 ~ F7)에 맞지 않음 → 지난 사본으로 버팀
"""

from collections.abc import Sequence

from mealprep.common.errors import ServiceUnavailableError

CONTENT_UNAVAILABLE = "CONTENT_UNAVAILABLE"


class ContentUnavailableError(ServiceUnavailableError):
    """내용 파일을 읽을 수 없고 돌려줄 메모리 사본도 없음 (시작 직후 첫 읽기 실패 등).

    화면은 보관 안내 자리만 "지금은 볼 수 없어요"로 보이고 기록은 그대로 진행함 (NFR-RCP-020).

    Args:
        message: 화면 문구. None이면 갈래 기본 문구("지금은 볼 수 없어요")
    """

    def __init__(self, message: str | None = None) -> None:
        super().__init__(CONTENT_UNAVAILABLE, message)


class ContentFormatError(Exception):
    """내용 파일 형식 오류 (데이터 설계 5-1 F1 ~ F7).

    로그에는 오류 칸 경로만 남기고 문구 내용·입력 값은 남기지 않음.

    Args:
        paths: 오류 칸 경로 목록 (예: `common_storage_lines[0].line_no`)
    """

    def __init__(self, paths: Sequence[str]) -> None:
        self.paths = tuple(paths)
        super().__init__(f"내용 파일 형식 오류: {', '.join(self.paths) or '(맨 위)'}")
