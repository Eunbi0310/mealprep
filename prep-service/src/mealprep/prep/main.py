"""prep-service FastAPI 입구.

- 시작: `uvicorn mealprep.prep.main:app --port $PREP_SERVICE_PORT --no-access-log` (dev-plan 10-5)
- `app`은 처음 꺼낼 때 만듦 → 이 모듈을 import 해도 환경 변수를 읽지 않음 (시험은 `create_app(settings)`)
- 상태 확인: `/health`(프로세스), `/health/ready`(DB `SELECT 1` + 규칙 설정 값 읽기)
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import cache
from importlib.metadata import version

from fastapi import FastAPI

from mealprep.common.config import ConfigUnavailableError, build_config_provider
from mealprep.common.time import Clock, SystemClock
from mealprep.common.web import AppFactory, CurrentUserDependency, ErrorPolicy, HealthCheck
from mealprep.prep.auth.controller.router import build_auth_router
from mealprep.prep.auth.wiring import AuthWiring
from mealprep.prep.challenge.controller.router import build_challenge_router
from mealprep.prep.challenge.wiring import ChallengeWiring, build_photo_storage
from mealprep.prep.member.controller.router import build_member_router
from mealprep.prep.member.usecase.interfaces import CognitoGateway
from mealprep.prep.plan.controller.calendar_router import build_calendar_router
from mealprep.prep.plan.controller.container_router import build_container_router
from mealprep.prep.plan.controller.next_schedule_router import build_next_schedule_router
from mealprep.prep.plan.controller.notification_router import build_notification_router
from mealprep.prep.plan.controller.plan_end_router import build_plan_end_router
from mealprep.prep.plan.controller.plan_router import build_plan_router
from mealprep.prep.plan.controller.today_router import build_today_router
from mealprep.prep.profile.controller.router import build_profile_router
from mealprep.prep.profile.wiring import ProfileWiring
from mealprep.prep.settings import PrepSettings, RuleConfigReader
from mealprep.prep.shared.db import SUB_MAX_LENGTH, DatabaseSessionFactory, build_engine
from mealprep.prep.wiring import PrepWiring, build_cognito_gateway

DISTRIBUTION_NAME = "mealprep-prep"
APP_TITLE = "prep-service"


class DatabaseHealthCheck(HealthCheck):
    """DB에 닿는지 확인 (`database`).

    Args:
        session_factory: 세션 공장
    """

    def __init__(self, session_factory: DatabaseSessionFactory) -> None:
        self._session_factory = session_factory

    @property
    def name(self) -> str:
        """`database`."""
        return "database"

    def check(self) -> bool:
        """`SELECT 1`이 되면 True."""
        return self._session_factory.ping()


class RuleConfigHealthCheck(HealthCheck):
    """규칙 설정 값을 읽고 모양 검사를 통과하는지 확인 (`ruleConfig`, 마지막으로 맞은 값이 있으면 UP).

    Args:
        reader: 규칙 설정 값 읽기
    """

    def __init__(self, reader: RuleConfigReader) -> None:
        self._reader = reader

    @property
    def name(self) -> str:
        """`ruleConfig`."""
        return "ruleConfig"

    def check(self) -> bool:
        """`rule-config`를 읽어 검사를 통과하면 True."""
        try:
            self._reader.current()
        except ConfigUnavailableError:
            return False
        return True


def create_app(
    settings: PrepSettings | None = None,
    clock: Clock | None = None,
    cognito: CognitoGateway | None = None,
) -> FastAPI:
    """prep-service 앱을 조립함.

    Args:
        settings: 설정. None이면 환경 변수·뿌리 `.env`에서 읽음
        clock: 시계. None이면 컴퓨터 시각 (시험은 고정 시계)
        cognito: Cognito 계정 지우기. None이면 설정(`COGNITO_BACKEND`)으로 만듦 (시험은 바꿔 끼움)

    Returns:
        FastAPI 앱 (칸별 controller 라우터를 붙임)
    """
    resolved = settings or PrepSettings()
    session_factory = DatabaseSessionFactory(build_engine(resolved))
    config_provider = build_config_provider(resolved)
    rule_reader = RuleConfigReader(config_provider)
    resolved_clock = clock or SystemClock()
    current_user = CurrentUserDependency(
        resolved.auth_sub_header, resolved.auth_groups_header, max_sub_length=SUB_MAX_LENGTH
    )
    photo_storage = build_photo_storage(resolved, session_factory)
    wiring = PrepWiring(
        session_factory,
        rule_reader,
        resolved_clock,
        current_user,
        cognito=cognito or build_cognito_gateway(resolved),
        challenge_keep_days=resolved.challenge_board_keep_days,
        photo_eraser=photo_storage,
    )
    challenge_wiring = ChallengeWiring(
        session_factory,
        rule_reader,
        resolved_clock,
        current_user,
        resolved,
        wiring.change_container_status_on,
        storage=photo_storage,
    )
    profile_wiring = ProfileWiring(session_factory, resolved_clock, current_user, resolved, photo_storage)
    auth_wiring = AuthWiring(resolved, session_factory, resolved_clock, current_user)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        session_factory.dispose()

    factory = AppFactory(
        resolved,
        ErrorPolicy(),
        title=APP_TITLE,
        version=version(DISTRIBUTION_NAME),
        sub_header=resolved.auth_sub_header,
    )
    app = factory.create(
        routers=[
            build_challenge_router(challenge_wiring),
            build_today_router(wiring),
            build_plan_router(wiring),
            build_calendar_router(wiring),
            build_container_router(wiring),
            build_plan_end_router(wiring),
            build_next_schedule_router(wiring),
            build_notification_router(wiring),
            build_member_router(wiring),
            build_profile_router(profile_wiring),
            build_auth_router(auth_wiring),
        ],
        health_checks=[DatabaseHealthCheck(session_factory), RuleConfigHealthCheck(rule_reader)],
        lifespan=lifespan,
    )
    app.state.session_factory = session_factory
    app.state.config_provider = config_provider
    app.state.wiring = wiring
    app.state.auth_wiring = auth_wiring
    return app


@cache
def _default_app() -> FastAPI:
    return create_app()


def __getattr__(name: str) -> FastAPI:
    # uvicorn이 `mealprep.prep.main:app`을 꺼낼 때 처음 한 번 만듦 (PEP 562)
    if name == "app":
        return _default_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
