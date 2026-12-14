"""경로 번호 칸 (API 명세 parameters `PlanId` int64·`ContainerId` int32, 1 이상).

형식 범위를 넘는 번호는 DB 조회 전에 400 `VALIDATION_ERROR` (API 시험 B-3).
"""

from typing import Annotated

from fastapi import Path

from mealprep.common.schema import INT32_MAX, INT64_MAX

PlanIdPath = Annotated[int, Path(alias="planId", ge=1, le=INT64_MAX)]
ContainerIdPath = Annotated[int, Path(alias="containerId", ge=1, le=INT32_MAX)]
