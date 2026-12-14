"""운영 내용 파일 저장소: S3 `recipes/content.json` 한 개 (boto3는 이 파일에만).

- 읽기 권한은 `GetObject` 하나 (데이터 설계 2장). 쓰기 0건
- 시간 제한 `S3_TIMEOUT_SECONDS`(연결·읽기 각각), 다시 보내기 없음 → 실패하면 지난 사본으로 바로 넘어감
"""

from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from mealprep.recipe.repository.content_repository import ContentCache, ContentReadError, ContentRepository
from mealprep.recipe.settings import RecipeSettings

S3_TOTAL_MAX_ATTEMPTS = 1


def build_s3_client(settings: RecipeSettings) -> Any:
    """설정 값으로 S3 클라이언트를 만듦.

    Args:
        settings: recipe 설정 (`aws_region`, `s3_timeout_seconds`)

    Returns:
        boto3 `s3` 클라이언트 (자격 증명은 실행 역할·환경에서 boto3가 찾음)
    """
    config = Config(
        connect_timeout=settings.s3_timeout_seconds,
        read_timeout=settings.s3_timeout_seconds,
        retries={"total_max_attempts": S3_TOTAL_MAX_ATTEMPTS, "mode": "standard"},
    )
    return boto3.client("s3", region_name=settings.aws_region, config=config)


class S3ContentRepository(ContentRepository):
    """S3 객체 하나에서 내용 파일을 읽는 저장소.

    Args:
        s3_client: boto3 `s3` 클라이언트 (조립하는 곳이 만들어 넘김, 시험은 Stubber)
        bucket: 버킷 이름 (`CONTENT_BUCKET`)
        key: 객체 키 (`CONTENT_KEY`)
        cache: 메모리 사본
    """

    def __init__(self, s3_client: Any, bucket: str, key: str, cache: ContentCache) -> None:
        super().__init__(cache)
        self._client = s3_client
        self._bucket = bucket
        self._key = key

    @property
    def source_name(self) -> str:
        """`s3:{키}` (버킷 이름은 남기지 않음)."""
        return f"s3:{self._key}"

    def _fetch(self) -> bytes:
        try:
            response = self._client.get_object(Bucket=self._bucket, Key=self._key)
            return response["Body"].read()
        except ClientError as error:
            code = error.response.get("Error", {}).get("Code", "Unknown")
            raise ContentReadError(f"ClientError {code}") from error
        except BotoCoreError as error:
            raise ContentReadError(type(error).__name__) from error
