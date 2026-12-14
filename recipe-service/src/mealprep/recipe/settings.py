"""recipe-service 설정 (환경 변수, dev-plan 10-6).

내용 파일 공급처: 운영 S3(`CONTENT_BACKEND=s3`), 로컬 JSON 파일(`local-file`, ENVIRONMENT=local 전용, D-10).
"""

from pathlib import Path
from typing import Literal, Self

from pydantic import PositiveFloat, PositiveInt, model_validator

from mealprep.common.config import BaseServiceSettings, ensure_local_substitute_allowed

ContentBackend = Literal["s3", "local-file"]


class RecipeSettings(BaseServiceSettings):
    """recipe-service 설정.

    Attributes:
        service_name: 기본 `recipe-service`
        content_backend: 내용 파일 공급처 `s3`·`local-file` (`CONTENT_BACKEND`, 필수)
        content_bucket: 내용 파일 버킷 (`CONTENT_BUCKET`, s3일 때 필수)
        content_key: 내용 파일 키 (`CONTENT_KEY`, s3일 때 필수)
        content_file_path: 로컬 내용 파일 (`CONTENT_FILE_PATH`, local-file일 때 필수)
        content_cache_seconds: 내용 메모리 캐시 초 (`CONTENT_CACHE_SECONDS`)
        s3_timeout_seconds: S3 읽기 시간 제한 초 (`S3_TIMEOUT_SECONDS`)
    """

    service_name: str = "recipe-service"
    content_backend: ContentBackend
    content_bucket: str | None = None
    content_key: str | None = None
    content_file_path: Path | None = None
    content_cache_seconds: PositiveInt = 300
    s3_timeout_seconds: PositiveFloat = 2

    @model_validator(mode="after")
    def _check_content_backend(self) -> Self:
        if self.content_backend == "local-file":
            ensure_local_substitute_allowed(self.environment, "CONTENT_BACKEND", self.content_backend)
            if self.content_file_path is None:
                raise ValueError("CONTENT_BACKEND=local-file이면 CONTENT_FILE_PATH가 필요함")
        elif not self.content_bucket or not self.content_key:
            raise ValueError("CONTENT_BACKEND=s3이면 CONTENT_BUCKET·CONTENT_KEY가 필요함")
        elif not self.aws_region:
            raise ValueError("CONTENT_BACKEND=s3이면 AWS_REGION이 필요함")
        return self
