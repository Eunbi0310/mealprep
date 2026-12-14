"""로컬 Cognito 대체 (D-10, `COGNITO_BACKEND=local`, `ENVIRONMENT=local` 전용).

로컬에는 Cognito 사용자 풀이 없으므로 지우기 요청을 구조화 로그로 남기고 "지움"을 돌려줌.
sub는 해시 앞 12자만 남김 (HL 6.5 6번). 운영 구현은 `Boto3CognitoGateway`.
"""

import logging

from mealprep.common.config import ensure_local_substitute_allowed
from mealprep.common.web.request_logging import hash_sub
from mealprep.prep.member.domain.pending_cleanup import CognitoDeleteResult
from mealprep.prep.member.usecase.interfaces import CognitoGateway

logger = logging.getLogger(__name__)


class LocalCognitoGateway(CognitoGateway):
    """지우기 요청을 로그에 남기는 로컬 대체.

    Args:
        environment: `ENVIRONMENT` 값 (local이 아니면 만들 때 실패)

    Raises:
        LocalSubstituteNotAllowedError: 로컬 환경이 아닐 때
    """

    def __init__(self, environment: str) -> None:
        ensure_local_substitute_allowed(environment, "COGNITO_BACKEND", "local")

    def delete_user(self, sub: str) -> CognitoDeleteResult:
        """로그만 남기고 지움으로 돌려줌."""
        logger.info(  # ALLOW: 로컬 대체(D-10) - 로컬에 Cognito 풀이 없어 지우기 요청을 로그로 남김
            "Cognito 계정 delete 요청 (로컬 대체)",
            extra={"fields": {"event": "cognito_delete_local", "subHash": hash_sub(sub)}},
        )
        return CognitoDeleteResult.DELETED
