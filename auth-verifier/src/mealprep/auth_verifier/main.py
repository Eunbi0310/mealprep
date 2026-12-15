"""auth-verifier FastAPI 입구.

- 방식 2개 (`AUTH_VERIFIER_MODE`): `local-token`(기본, 서명 키로 확인) / `cognito`(JWKS로 확인)

- 시작: `uvicorn mealprep.auth_verifier.main:app --host 0.0.0.0 --port 8002`
- `app`은 처음 꺼낼 때 만듦 → 이 모듈을 import 해도 환경 변수를 읽지 않음 (시험은 `create_app(...)`)
- GET /verify: nginx `auth_request`가 부름. 통과 200 + `X-Auth-Sub`·`X-Auth-Groups`,
  실패 401 `{"message":"Unauthorized"}`
  `X-Auth-Groups`는 prep-service가 읽는 형식(쉼표로 나눈 이름, 그룹 없으면 빈 값)
- 로그에는 거절 이유 이름과 sub 앞부분만 남김. 토큰 원문·Authorization 값은 남기지 않음
"""

import logging
from functools import cache

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from mealprep.auth_verifier.jwks import JwksCache, JwksFetcher, build_http_fetcher
from mealprep.auth_verifier.local_token import LocalTokenVerifier
from mealprep.auth_verifier.settings import VerifierSettings
from mealprep.auth_verifier.verifier import TokenRejectedError, TokenVerifier

SUB_HEADER = "X-Auth-Sub"
GROUPS_HEADER = "X-Auth-Groups"
UNAUTHORIZED_BODY = {"message": "Unauthorized"}
LOG_SUB_PREFIX_LENGTH = 6

logger = logging.getLogger("mealprep.auth_verifier")


def build_verifier(
    settings: VerifierSettings, fetcher: JwksFetcher | None = None
) -> TokenVerifier | LocalTokenVerifier:
    """설정으로 검사기를 만듦.

    Args:
        settings: 설정 (`AUTH_VERIFIER_MODE`로 방식을 고름)
        fetcher: Cognito 서명 키 목록 받기 함수. None이면 Cognito 주소에서 받음 (cognito 방식, 시험에서 바꿔 끼움)

    Returns:
        토큰 검사기
    """
    if settings.auth_verifier_mode == "local-token":
        secret = settings.auth_token_secret.get_secret_value() if settings.auth_token_secret else ""
        return LocalTokenVerifier(secret, settings.auth_token_issuer, settings.auth_token_audience)
    cache_ = JwksCache(fetcher or build_http_fetcher(settings.jwks_url), settings.jwks_cache_seconds)
    return TokenVerifier(cache_, settings.issuer, settings.cognito_app_client_id or "")


def create_app(
    settings: VerifierSettings | None = None, verifier: TokenVerifier | LocalTokenVerifier | None = None
) -> FastAPI:
    """auth-verifier 앱을 조립함.

    Args:
        settings: 설정. None이면 환경 변수에서 읽음
        verifier: 검사기. None이면 설정으로 만듦

    Returns:
        FastAPI 앱
    """
    resolved = settings or VerifierSettings()  # type: ignore[call-arg]
    logging.basicConfig(level=resolved.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    token_verifier = verifier or build_verifier(resolved)
    app = FastAPI(title="auth-verifier", docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "UP"}

    @app.get("/verify")
    def verify(request: Request) -> Response:
        try:
            user = token_verifier.verify(request.headers.get("authorization"))
        except TokenRejectedError as rejected:
            logger.info("verify rejected reason=%s", rejected.reason.value)
            return JSONResponse(UNAUTHORIZED_BODY, status_code=401)
        except Exception:  # 예상 밖 오류도 문을 열지 않고 401 (토큰은 로그에 안 남김)
            logger.error("verify failed unexpectedly", exc_info=False)
            return JSONResponse(UNAUTHORIZED_BODY, status_code=401)
        logger.debug("verify ok sub=%s...", user.sub[:LOG_SUB_PREFIX_LENGTH])
        return Response(status_code=200, headers={SUB_HEADER: user.sub, GROUPS_HEADER: ",".join(user.groups)})

    return app


@cache
def _default_app() -> FastAPI:
    return create_app()


def __getattr__(name: str) -> FastAPI:
    # uvicorn이 `mealprep.auth_verifier.main:app`을 꺼낼 때 처음 한 번 만듦 (PEP 562)
    if name == "app":
        return _default_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
