"""recipe 값 객체."""

from dataclasses import dataclass

from mealprep.recipe.domain.content import SourceInfo
from mealprep.recipe.domain.model.enums import VerificationStatus


@dataclass(frozen=True)
class VerifiedText:
    """확인 표시 규칙(`StorageTextRule`)을 거친 문구 한 칸.

    Attributes:
        status: VERIFIED·UNVERIFIED
        text: 확인된 문구 그대로. UNVERIFIED면 None
        source: 출처. UNVERIFIED면 None
    """

    status: VerificationStatus
    text: str | None
    source: SourceInfo | None

    @classmethod
    def verified(cls, text: str, source: SourceInfo) -> VerifiedText:
        """확인된 문구 한 칸을 만듦.

        Args:
            text: 내용 파일 문구 (바꾸지 않음)
            source: 출처 (이름·자료 발행일·확인한 날짜가 모두 있는 것)

        Returns:
            VERIFIED 칸
        """
        return cls(VerificationStatus.VERIFIED, text, source)

    @classmethod
    def unverified(cls) -> VerifiedText:
        """확인 안 됨(UNVERIFIED) 칸을 만듦 (문구·출처 없음).

        Returns:
            UNVERIFIED 칸
        """
        return cls(VerificationStatus.UNVERIFIED, None, None)
