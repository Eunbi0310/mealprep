"""recipe API 응답 DTO (camelCase, recipe-service-api.yaml components/schemas).

v1.0은 R04 응답 모양 4개만 둠 (R01·R02·R03·R05·R06은 v1.0 범위 밖, dev-plan D-03).
"""

from datetime import date

from mealprep.common.schema import CamelModel
from mealprep.recipe.domain.model.enums import VerificationStatus
from mealprep.recipe.domain.model.values import VerifiedText
from mealprep.recipe.service.results import CommonStorageGuideResult


class SourceInfoResponse(CamelModel):
    """`SourceInfo`: 공식 자료 출처.

    Attributes:
        name: 출처 이름
        url: 출처 주소 (없으면 null)
        published_on: 자료 발행일 (`publishedOn`)
        checked_on: 확인한 날짜 (`checkedOn`)
    """

    name: str
    url: str | None
    published_on: date
    checked_on: date


class VerifiedTextResponse(CamelModel):
    """`VerifiedText`: 확인 표시를 거친 문구 한 칸 (UNVERIFIED면 text·source가 null).

    Attributes:
        status: VERIFIED·UNVERIFIED
        text: 확인된 문구 그대로
        source: 출처
    """

    status: VerificationStatus
    text: str | None
    source: SourceInfoResponse | None

    @classmethod
    def of(cls, value: VerifiedText) -> VerifiedTextResponse:
        """도메인 값을 응답으로 바꿈.

        Args:
            value: 확인 표시를 붙인 문구

        Returns:
            응답 칸
        """
        source = value.source
        if value.status is VerificationStatus.UNVERIFIED or source is None:
            return cls(status=VerificationStatus.UNVERIFIED, text=None, source=None)
        return cls(
            status=value.status,
            text=value.text,
            source=SourceInfoResponse(
                name=source.name,
                url=source.url,
                published_on=source.published_on,
                checked_on=source.checked_on,
            ),
        )


class CommonStorageLineResponse(CamelModel):
    """`CommonStorageLine`: 공통 보관 안내 한 줄.

    Attributes:
        line_no: 줄 번호 1 ~ 3 (`lineNo`)
        guide: 문구
    """

    line_no: int
    guide: VerifiedTextResponse


class CommonStorageGuideResponse(CamelModel):
    """`CommonStorageGuideResponse`: R04 응답.

    Attributes:
        lines: 공통 보관 안내 3줄
        content_version: 내용 파일 버전 (`contentVersion`)
    """

    lines: list[CommonStorageLineResponse]
    content_version: str

    @classmethod
    def of(cls, result: CommonStorageGuideResult) -> CommonStorageGuideResponse:
        """서비스 결과를 응답으로 바꿈.

        Args:
            result: 공통 보관 안내 결과

        Returns:
            R04 응답 본문
        """
        return cls(
            lines=[
                CommonStorageLineResponse(line_no=line.line_no, guide=VerifiedTextResponse.of(line.guide))
                for line in result.lines
            ],
            content_version=result.content_version,
        )
