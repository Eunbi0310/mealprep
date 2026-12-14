"""운영 Cognito 계정 지우기 (boto3 `cognito-idp`, HL 11.2.1).

- 바깥 로그인(카카오·구글) 사용자는 `AdminDeleteUser`에 sub가 아닌 Cognito 사용자 이름을 넣어야 함 →
  `ListUsers`(`sub = "..."` 거르기)로 사용자 이름을 찾은 뒤 지움. 찾기 0건이면 이미 지워짐 (멱등)
- 바깥 오류·시간 초과는 예외 대신 `FAILED`로 돌려줌 (부른 쪽이 뒷정리 대기를 남김). 로그에 sub를 남기지 않음
"""

import logging
from typing import Any

from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult
from mealprep.prep.member.usecase.interfaces import CognitoGateway

logger = logging.getLogger(__name__)

USER_NOT_FOUND = "UserNotFoundException"
# 시간 제한 안에서 boto3 자체 다시 하기는 한 번만 (작업이 다음 날 다시 함)
CLIENT_MAX_ATTEMPTS = 2


def _filter_value(sub: str) -> str:
    # ListUsers 거르기 문자열 안의 \ 와 " 는 \ 로 막음
    return sub.replace("\\", "\\\\").replace('"', '\\"')


class Boto3CognitoGateway(CognitoGateway):
    """Cognito 사용자 풀에서 계정을 지움.

    Args:
        client: boto3 `cognito-idp` 클라이언트
        user_pool_id: 사용자 풀 번호 (`COGNITO_USER_POOL_ID`)
    """

    def __init__(self, client: Any, user_pool_id: str) -> None:
        if not user_pool_id:
            raise ValueError("user_pool_id가 비어 있음")
        self._client = client
        self._user_pool_id = user_pool_id

    @classmethod
    def create(cls, region: str, user_pool_id: str, timeout_seconds: float) -> Boto3CognitoGateway:
        """시간 제한을 건 boto3 클라이언트로 만듦.

        Args:
            region: AWS 지역
            user_pool_id: 사용자 풀 번호
            timeout_seconds: 연결·읽기 시간 제한 초

        Returns:
            Cognito 감싸기
        """
        import boto3

        config = Config(
            connect_timeout=timeout_seconds,
            read_timeout=timeout_seconds,
            retries={"max_attempts": CLIENT_MAX_ATTEMPTS, "mode": "standard"},
        )
        return cls(boto3.client("cognito-idp", region_name=region, config=config), user_pool_id)

    def delete_user(self, sub: str) -> CognitoDeleteResult:
        """`ListUsers`로 사용자 이름을 찾고 `AdminDeleteUser`로 지움."""
        try:
            response = self._client.list_users(
                UserPoolId=self._user_pool_id,
                Filter=f'sub = "{_filter_value(sub)}"',
                Limit=1,
            )
        except (BotoCoreError, ClientError) as error:
            return self._failed("list_users", error)
        users = response.get("Users", [])
        if not users:
            return CognitoDeleteResult.NOT_FOUND
        try:
            self._client.admin_delete_user(UserPoolId=self._user_pool_id, Username=users[0]["Username"])
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") == USER_NOT_FOUND:
                return CognitoDeleteResult.NOT_FOUND
            return self._failed("admin_delete_user", error)
        except BotoCoreError as error:
            return self._failed("admin_delete_user", error)
        return CognitoDeleteResult.DELETED

    @staticmethod
    def _failed(call: str, error: Exception) -> CognitoDeleteResult:
        code = error.response.get("Error", {}).get("Code") if isinstance(error, ClientError) else type(error).__name__
        logger.warning(
            "Cognito 계정 지우기 실패",
            extra={"fields": {"event": "cognito_delete_failed", "call": call, "reason": code}},
        )
        return CognitoDeleteResult.FAILED
