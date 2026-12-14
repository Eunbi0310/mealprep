"""공통 오류 모양과 API 예외 갈래.

모든 4xx·5xx 응답 본문은 `{code, message, details, context}` 한 모양 (두 서비스 API 명세 `ErrorResponse`).

- code: 기계가 읽는 오류 이름 (대문자 스네이크, 서비스 명세 enum 값)
- message: 화면에 그대로 보여도 되는 한국어 문구
- details: 400일 때 칸별 까닭 목록, 그 밖에는 빈 목록
- context: 화면이 다음 동작에 쓰는 값, 없으면 null
"""

from collections.abc import Mapping, Sequence
from typing import Any, ClassVar

from mealprep.common.schema import CamelModel

VALIDATION_ERROR = "VALIDATION_ERROR"
UNAUTHORIZED = "UNAUTHORIZED"
INTERNAL_ERROR = "INTERNAL_ERROR"


class FieldError(CamelModel):
    """400 응답의 칸 하나에 대한 까닭.

    Attributes:
        field: 틀린 칸 이름 (camelCase, 목록은 `name[0].child`)
        reason: 틀린 까닭 (한국어, 입력 값은 넣지 않음)
    """

    field: str
    reason: str


class ErrorResponse(CamelModel):
    """모든 4xx·5xx 공통 오류 본문.

    Attributes:
        code: 오류 이름 (서비스 명세 enum 값)
        message: 화면에 보여도 되는 한국어 문구
        details: 칸별 까닭 (400 밖에서는 빈 목록)
        context: 화면이 다음 동작에 쓰는 값 (없으면 None → JSON null)
    """

    code: str
    message: str
    details: list[FieldError]
    context: dict[str, Any] | None


class ApiError(Exception):
    """오류 응답으로 바뀌는 예외의 바탕 클래스.

    UseCase·Router가 이 갈래 예외를 던지면 `ExceptionHandlers`가 HTTP 상태와 `ErrorResponse`로 바꿈.
    갈래마다 HTTP 상태(`status_code`)가 정해져 있고, 오류 이름·문구는 던질 때 정함.

    Args:
        code: 오류 이름. None이면 갈래의 기본 이름
        message: 한국어 문구. None이면 갈래의 기본 문구
        details: 칸별 까닭 목록
        context: 화면이 다음 동작에 쓰는 값
    """

    status_code: ClassVar[int] = 500
    default_code: ClassVar[str] = INTERNAL_ERROR
    default_message: ClassVar[str] = "잠시 뒤 다시 해 주세요"

    def __init__(
        self,
        code: str | None = None,
        message: str | None = None,
        *,
        details: Sequence[FieldError] = (),
        context: Mapping[str, Any] | None = None,
    ) -> None:
        self.code = code or self.default_code
        self.message = message or self.default_message
        self.details = list(details)
        self.context = dict(context) if context is not None else None
        super().__init__(f"{self.code}: {self.message}")

    def to_response(self) -> ErrorResponse:
        """예외 값을 오류 응답 본문으로 바꿈.

        Returns:
            같은 code·message·details·context를 담은 `ErrorResponse`
        """
        return ErrorResponse(code=self.code, message=self.message, details=self.details, context=self.context)


class BadRequestError(ApiError):
    """400: 요청 값이 규칙에 맞지 않음 (기본 이름 `VALIDATION_ERROR`)."""

    status_code = 400
    default_code = VALIDATION_ERROR
    default_message = "입력한 값을 다시 확인해 주세요"


class UnauthorizedError(ApiError):
    """401: 사용자를 알 수 없음 (기본 이름 `UNAUTHORIZED`, 회원 없음은 서비스가 `MEMBER_NOT_FOUND`로 던짐)."""

    status_code = 401
    default_code = UNAUTHORIZED
    default_message = "다시 로그인해 주세요"


class NotFoundError(ApiError):
    """404: 대상이 없음. 남의 것과 없는 것을 같게 다룸 (NFR-PREP-030). 오류 이름은 던질 때 정함."""

    status_code = 404
    default_message = "찾을 수 없어요"

    def __init__(
        self,
        code: str,
        message: str | None = None,
        *,
        details: Sequence[FieldError] = (),
        context: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(code, message, details=details, context=context)


class ConflictError(ApiError):
    """409: 지금 상태에서는 할 수 없음. 오류 이름은 던질 때 정함 (예: `PLAN_ENDED`)."""

    status_code = 409
    default_message = "지금은 할 수 없어요"

    def __init__(
        self,
        code: str,
        message: str | None = None,
        *,
        details: Sequence[FieldError] = (),
        context: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(code, message, details=details, context=context)


class InternalServerError(ApiError):
    """500: 서버 안 오류 (기본 이름 `INTERNAL_ERROR`)."""

    status_code = 500
    default_code = INTERNAL_ERROR
    default_message = "잠시 뒤 다시 해 주세요"


class ServiceUnavailableError(ApiError):
    """503: 바깥 저장소·내용 파일을 지금 읽을 수 없음. 오류 이름은 던질 때 정함 (예: `CONTENT_UNAVAILABLE`)."""

    status_code = 503
    default_message = "지금은 볼 수 없어요"

    def __init__(
        self,
        code: str,
        message: str | None = None,
        *,
        details: Sequence[FieldError] = (),
        context: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(code, message, details=details, context=context)
