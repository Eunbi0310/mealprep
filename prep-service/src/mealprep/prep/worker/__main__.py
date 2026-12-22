"""prep-worker 입구: `python -m mealprep.prep.worker morning` (tools/run-local.py `worker morning`이 부름).

아침 작업 단계 차례 (고정): 판 끝 판정(END_DUE_PLANS) → 챌린지 기간 끝남(END_CHALLENGE_PERIOD, v1.1) →
알림 보내기(SEND_NOTIFICATIONS) →
탈퇴 뒷정리 다시 하기(RETRY_WITHDRAWAL_CLEANUP) → 멱등 키 정리(PURGE_IDEMPOTENCY).
판 끝을 먼저 해야 "예정일"·"새 판 없음" 판정이 오늘 기준으로 맞고 챌린지 기간 끝남 기록도 판 상태를 바로 봄.
탈퇴 뒷정리 단계는 사진 폴더도 다시 지움 (v1.1). 한 단계가 실패해도 다음 단계는 계속함 (JobRunner).
종료 코드: 0 성공·겹친 실행 건너뜀, 1 일부 단계 실패, 2 잘못된 사용.
"""

import argparse
import sys
from collections.abc import Sequence
from datetime import timedelta

from mealprep.common.config import build_config_provider
from mealprep.common.time import Clock, SystemClock
from mealprep.common.web import CurrentUserDependency
from mealprep.common.web.logging_setup import logging_setup
from mealprep.prep.challenge.wiring import build_photo_storage
from mealprep.prep.member.usecase.interfaces import CognitoGateway
from mealprep.prep.plan.usecase.interfaces import FcmGateway
from mealprep.prep.settings import PrepSettings, RuleConfigReader
from mealprep.prep.shared.db import SUB_MAX_LENGTH, DatabaseSessionFactory, build_engine
from mealprep.prep.wiring import PrepWiring, build_cognito_gateway, build_fcm_gateway
from mealprep.prep.worker.job_record_repository import SqlAlchemyJobRecordRepository
from mealprep.prep.worker.job_runner import JobName, JobRunner, JobStep

MORNING = "morning"
END_DUE_PLANS = "END_DUE_PLANS"
END_CHALLENGE_PERIOD = "END_CHALLENGE_PERIOD"
SEND_NOTIFICATIONS = "SEND_NOTIFICATIONS"
RETRY_WITHDRAWAL_CLEANUP = "RETRY_WITHDRAWAL_CLEANUP"
PURGE_IDEMPOTENCY = "PURGE_IDEMPOTENCY"


def build_morning_runner(
    settings: PrepSettings,
    session_factory: DatabaseSessionFactory,
    clock: Clock,
    *,
    rule_reader: RuleConfigReader | None = None,
    cognito: CognitoGateway | None = None,
    fcm: FcmGateway | None = None,
) -> JobRunner:
    """아침 작업 실행 틀을 조립함.

    Args:
        settings: 설정 (잠금 임대 분, 바깥 감싸기 고르기)
        session_factory: 세션 공장
        clock: 시계 (시험은 고정 시계)
        rule_reader: 규칙 설정 값 읽기. None이면 설정으로 만듦 (시험은 공급처를 바꿔 끼움)
        cognito: Cognito 계정 지우기. None이면 설정으로 만듦
        fcm: FCM 알림 보내기. None이면 설정으로 만듦

    Returns:
        아침 작업 실행 틀
    """
    reader = rule_reader or RuleConfigReader(build_config_provider(settings))
    wiring = PrepWiring(
        session_factory,
        reader,
        clock,
        CurrentUserDependency(settings.auth_sub_header, settings.auth_groups_header, max_sub_length=SUB_MAX_LENGTH),
        cognito=cognito or build_cognito_gateway(settings),
        fcm=fcm or build_fcm_gateway(settings, reader),
        challenge_keep_days=settings.challenge_board_keep_days,
        photo_eraser=build_photo_storage(settings, session_factory),
    )
    steps = [
        JobStep(END_DUE_PLANS, wiring.end_due_plans().execute),
        JobStep(END_CHALLENGE_PERIOD, wiring.end_challenge_period().execute),
        JobStep(SEND_NOTIFICATIONS, wiring.send_notifications().execute),
        JobStep(RETRY_WITHDRAWAL_CLEANUP, wiring.retry_withdrawal_cleanup().execute),
        JobStep(PURGE_IDEMPOTENCY, wiring.purge_idempotency().execute),
    ]
    return JobRunner(
        JobName.MORNING,
        steps,
        SqlAlchemyJobRecordRepository(session_factory),
        clock,
        timedelta(minutes=settings.morning_job_lease_minutes),
    )


def main(argv: Sequence[str] | None = None) -> int:
    """작업을 한 번 돌림.

    Args:
        argv: 인자 (None이면 `sys.argv[1:]`)

    Returns:
        종료 코드
    """
    parser = argparse.ArgumentParser(prog="python -m mealprep.prep.worker", description="prep-worker 작업")
    parser.add_argument("job", choices=[MORNING], help="작업 이름")
    parser.parse_args(argv)
    settings = PrepSettings()
    logging_setup(settings.service_name, settings.log_level)
    session_factory = DatabaseSessionFactory(build_engine(settings))
    try:
        return build_morning_runner(settings, session_factory, SystemClock()).run().exit_code
    finally:
        session_factory.dispose()


if __name__ == "__main__":
    sys.exit(main())
