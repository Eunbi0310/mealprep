"""API 모델 기반 클래스.

API 바깥(요청·응답 JSON)은 camelCase, 코드 안쪽 칸 이름은 snake_case로 씀 (API 설계 공통 규칙).
"""

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

# OpenAPI 정수 형식(`format: int32`·`int64`)의 가장 큰 값. 경로·본문 번호가 이보다 크면 DB까지 가지 않고
# 400 `VALIDATION_ERROR` (DB BIGINT·INTEGER 넘침 500을 막음, API 시험 B-3)
INT32_MAX = 2**31 - 1
INT64_MAX = 2**63 - 1

# 그림 열쇠(메뉴 그림·프로필 기본 그림) 모양. 서버는 목록을 모르고 모양만 검사함 (dev-plan D-83, DB 검사식과 같음)
IMAGE_KEY_PATTERN = r"^[a-z][a-z0-9-]{0,29}$"


class CamelModel(BaseModel):
    """camelCase JSON ↔ snake_case 칸 이름을 잇는 API 모델 기반 클래스.

    - 받을 때: camelCase 이름(`containerCount`)과 snake_case 이름(`container_count`) 둘 다 받음
    - 내보낼 때: 늘 camelCase 이름으로 내보냄 (`model_dump()`·`model_dump_json()` 기본값)

    Example:
        >>> class PlanDto(CamelModel):
        ...     container_count: int
        >>> PlanDto.model_validate({"containerCount": 3}).model_dump()
        {'containerCount': 3}
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
    )
