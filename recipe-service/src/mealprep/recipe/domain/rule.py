"""보관 문구 확인 표시 규칙 (UFR-RCP-030, 데이터 설계 6장 S1 ~ S3)."""

from mealprep.recipe.domain.content import GuideText
from mealprep.recipe.domain.model.values import VerifiedText


class StorageTextRule:
    """문구 한 칸을 화면에 보여도 되는지 정함.

    - 문구가 있고 출처 이름·자료 발행일·확인한 날짜가 모두 있을 때만 VERIFIED (문구는 한 글자도 바꾸지 않음)
    - 하나라도 빠지면 UNVERIFIED("확인 안 됨"): 문구·출처를 내보내지 않음
    - 서비스가 문구를 만들거나 다듬는 일 0건 (S3)
    """

    def to_verified_text(self, guide: GuideText | None) -> VerifiedText:
        """문구 한 칸에 확인 표시를 붙임.

        Args:
            guide: 내용 파일 문구 칸. 칸이 없으면 None

        Returns:
            VERIFIED(문구·출처 그대로) 또는 UNVERIFIED(문구·출처 None)
        """
        if guide is None or guide.text is None or not guide.text.strip():
            return VerifiedText.unverified()
        source = guide.source
        if source is None or source.name is None or not source.name.strip():
            return VerifiedText.unverified()
        if source.published_on is None or source.checked_on is None:
            return VerifiedText.unverified()
        return VerifiedText.verified(guide.text, source)
