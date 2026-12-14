"""recipe 도메인 열거값 (API 명세 enum과 같은 값)."""

from enum import StrEnum


class VerificationStatus(StrEnum):
    """문구 한 칸의 확인 표시 (UFR-RCP-030).

    Attributes:
        VERIFIED: 내용 파일의 확인된 문구 그대로 + 출처 (출처 이름·자료 발행일·확인한 날짜가 모두 있음)
        UNVERIFIED: "확인 안 됨". 문구·출처를 내보내지 않음
    """

    VERIFIED = "VERIFIED"
    UNVERIFIED = "UNVERIFIED"


class SauceMethod(StrEnum):
    """소스 변주 방식 (내용 파일 `sauce_guides[].method`).

    Attributes:
        A: (가) 소스 따로 담기
        B: (나) 방식
    """

    A = "a"
    B = "b"
