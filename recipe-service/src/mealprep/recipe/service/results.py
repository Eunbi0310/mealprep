"""서비스 결과 (controller DTO로 바뀌기 전, 도메인 값 그대로)."""

from dataclasses import dataclass

from mealprep.recipe.domain.model.values import VerifiedText


@dataclass(frozen=True)
class CommonLineDisplay:
    """공통 보관 안내 한 줄 결과.

    Attributes:
        line_no: 줄 번호 1 ~ 3
        guide: 확인 표시를 붙인 문구
    """

    line_no: int
    guide: VerifiedText


@dataclass(frozen=True)
class CommonStorageGuideResult:
    """공통 보관 안내 결과 (R04).

    Attributes:
        lines: 늘 3줄 (빠진 줄은 UNVERIFIED)
        content_version: 내용 파일 버전
    """

    lines: tuple[CommonLineDisplay, ...]
    content_version: str
