"""공통 오류 모양 시험: {code, message, details, context} 네 칸과 갈래별 HTTP 상태."""

import pytest

from mealprep.common.errors import (
    ApiError,
    BadRequestError,
    ConflictError,
    FieldError,
    InternalServerError,
    NotFoundError,
    ServiceUnavailableError,
    UnauthorizedError,
)

PLAN_ENDED = "PLAN_ENDED"


def test_오류_본문은_네_칸을_늘_가짐():
    # Given
    error = ConflictError(PLAN_ENDED, "이미 끝난 판이에요")

    # When
    body = error.to_response().model_dump(mode="json")

    # Then
    assert body == {"code": PLAN_ENDED, "message": "이미 끝난 판이에요", "details": [], "context": None}


def test_context와_details를_그대로_싣는다():
    error = BadRequestError(
        details=[FieldError(field="containerCount", reason="1 ~ 28 사이여야 함")],
        context={"inProgressPlanId": 1042},
    )

    body = error.to_response().model_dump(mode="json")

    assert body["code"] == "VALIDATION_ERROR"
    assert body["details"] == [{"field": "containerCount", "reason": "1 ~ 28 사이여야 함"}]
    assert body["context"] == {"inProgressPlanId": 1042}


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (BadRequestError(), 400, "VALIDATION_ERROR"),
        (UnauthorizedError(), 401, "UNAUTHORIZED"),
        (UnauthorizedError("MEMBER_NOT_FOUND"), 401, "MEMBER_NOT_FOUND"),
        (NotFoundError("PLAN_NOT_FOUND"), 404, "PLAN_NOT_FOUND"),
        (ConflictError("PLAN_IN_PROGRESS_EXISTS"), 409, "PLAN_IN_PROGRESS_EXISTS"),
        (InternalServerError(), 500, "INTERNAL_ERROR"),
        (ServiceUnavailableError("CONTENT_UNAVAILABLE"), 503, "CONTENT_UNAVAILABLE"),
    ],
)
def test_갈래마다_HTTP_상태와_기본_이름이_정해져_있음(error: ApiError, status: int, code: str):
    assert error.status_code == status
    assert error.code == code
    assert error.message


def test_context를_넘긴_뒤_원본을_바꿔도_예외_값은_그대로():
    # Given
    context = {"checkedCount": 3}
    error = ConflictError("BELOW_CHECKED_COUNT", context=context)

    # When
    context["checkedCount"] = 99

    # Then
    assert error.context == {"checkedCount": 3}
