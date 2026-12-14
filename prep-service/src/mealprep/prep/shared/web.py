"""prep 칸들이 함께 쓰는 FastAPI 의존성 (controller 쪽만 import).

- `IdempotencyKeyDependency`: `Idempotency-Key` 머리글 읽기·형식 검사 (API `IdempotencyKey` 매개변수)
"""

import re

from fastapi import Request

from mealprep.common.errors import BadRequestError, FieldError
from mealprep.prep.shared.idempotency import IDEMPOTENCY_KEY_FIELD

IDEMPOTENCY_KEY_PATTERN = re.compile(r"^[A-Za-z0-9-]{8,64}$")


class IdempotencyKeyDependency:
    """FastAPI 의존성: 멱등 키 머리글을 꺼냄 (빠지거나 형식이 틀리면 400 `VALIDATION_ERROR`).

    형식은 API 명세 `IdempotencyKey`(영문·숫자·`-` 8 ~ 64자)와 DB CHECK가 같음.
    """

    def __call__(self, request: Request) -> str:
        """머리글을 읽음.

        Args:
            request: 지금 요청

        Returns:
            멱등 키

        Raises:
            BadRequestError: 머리글이 없거나 형식이 틀렸을 때
        """
        value = request.headers.get(IDEMPOTENCY_KEY_FIELD)
        if not value:
            raise BadRequestError(details=[FieldError(field=IDEMPOTENCY_KEY_FIELD, reason="꼭 넣어야 하는 값이에요")])
        if not IDEMPOTENCY_KEY_PATTERN.fullmatch(value):
            raise BadRequestError(
                details=[FieldError(field=IDEMPOTENCY_KEY_FIELD, reason="영문·숫자·- 8 ~ 64자여야 해요")]
            )
        return value
