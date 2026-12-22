"""prep-service·prep-worker 설정 (환경 변수, dev-plan 10-6).

- `DatabaseSettings`: 저장소 연결만. Alembic(배포 앞 일회 작업)은 이것만 읽음
- `PrepSettings`: 서비스·작업 전체 설정 = 공통 설정 + 저장소 + 로그인·알림 공급처
- 규칙 숫자(먹을 날·통 수 범위 등)는 환경 변수가 아니라 설정 값 공급처(`RULE_CONFIG_FILE`·Parameter Store)에서 읽음
  → `RuleConfig`(설정 이름 `rule-config`), 읽기는 `RuleConfigReader`
"""

import logging
import threading
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    PositiveFloat,
    PositiveInt,
    SecretStr,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url

from mealprep.common.config import (
    BaseServiceSettings,
    ConfigProvider,
    ConfigUnavailableError,
    ensure_local_substitute_allowed,
    find_workspace_env_file,
)

logger = logging.getLogger(__name__)

POSTGRESQL_DRIVER = "postgresql+psycopg"
_POSTGRESQL_SCHEMES = frozenset({"postgresql", "postgres", POSTGRESQL_DRIVER})

CognitoBackend = Literal["cognito", "local"]
FcmBackend = Literal["firebase", "log"]
PhotoStorageBackend = Literal["local", "database"]


class DatabaseSettings(BaseSettings):
    """저장소 연결 설정 (연결 풀·시간 제한 예산은 HL 6.5 4번, D-11).

    Attributes:
        database_url: DB 연결 주소 (`DATABASE_URL`, 비밀, 필수). `postgresql://`이면 psycopg 3 드라이버로 바꿔 씀
        db_pool_size: 연결 풀 크기 (`DB_POOL_SIZE`)
        db_max_overflow: 풀 넘침 (`DB_MAX_OVERFLOW`)
        db_pool_timeout_seconds: 풀 대기 초 (`DB_POOL_TIMEOUT_SECONDS`)
        db_statement_timeout_ms: 문장 시간 제한 ms (`DB_STATEMENT_TIMEOUT_MS`)
        db_lock_timeout_ms: 잠금 대기 ms (`DB_LOCK_TIMEOUT_MS`)
    """

    model_config = SettingsConfigDict(
        env_file=find_workspace_env_file(),
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    database_url: SecretStr
    db_pool_size: PositiveInt = 5
    db_max_overflow: int = Field(default=5, ge=0)
    db_pool_timeout_seconds: PositiveFloat = 3
    db_statement_timeout_ms: PositiveInt = 5000
    db_lock_timeout_ms: PositiveInt = 3000

    def sqlalchemy_url(self) -> URL:
        """SQLAlchemy 연결 주소 (psycopg 3 드라이버).

        Returns:
            `postgresql+psycopg://...` 주소 (암호는 문자열로 찍으면 가려짐)

        Raises:
            ValueError: PostgreSQL 주소가 아닐 때
        """
        url = make_url(self.database_url.get_secret_value())
        if url.drivername not in _POSTGRESQL_SCHEMES:
            raise ValueError("DATABASE_URL은 PostgreSQL 주소여야 함")
        return url.set(drivername=POSTGRESQL_DRIVER)

    @model_validator(mode="after")
    def _check_database_url(self) -> Self:
        self.sqlalchemy_url()
        return self


class PrepSettings(BaseServiceSettings, DatabaseSettings):
    """prep-service·prep-worker 전체 설정.

    Attributes:
        service_name: 기본 `prep-service` (작업은 `SERVICE_NAME=prep-worker`로 바꿈)
        auth_sub_header: 사용자 sub 머리글 이름 (`AUTH_SUB_HEADER`)
        auth_groups_header: 그룹 머리글 이름 (`AUTH_GROUPS_HEADER`)
        auth_token_secret: 접근 토큰 서명 키 (`AUTH_TOKEN_SECRET`, 비밀, 32바이트 이상, auth-verifier와 같은 값.
            API(prep-service)는 필수, 작업(prep-worker)은 안 씀)
        auth_token_issuer: 토큰 iss (`AUTH_TOKEN_ISSUER`)
        auth_token_audience: 토큰 aud (`AUTH_TOKEN_AUDIENCE`)
        auth_access_token_ttl_seconds: 접근 토큰 유효 초 (`AUTH_ACCESS_TOKEN_TTL_SECONDS`, 기본 1800)
        auth_refresh_token_ttl_days: 갱신 토큰 유효 일 (`AUTH_REFRESH_TOKEN_TTL_DAYS`, 기본 90)
        auth_refresh_cookie_name: 갱신 토큰 쿠키 이름 (`AUTH_REFRESH_COOKIE_NAME`)
        auth_cookie_secure: 쿠키 Secure (`AUTH_COOKIE_SECURE`, 기본 참. 로컬 http는 거짓)
        auth_max_sessions_per_member: 한 사람 로그인 세션 수 (`AUTH_MAX_SESSIONS_PER_MEMBER`)
        auth_login_max_failures: 잠금까지 연속 실패 횟수 (`AUTH_LOGIN_MAX_FAILURES`)
        auth_login_lock_minutes: 잠금 분 (`AUTH_LOGIN_LOCK_MINUTES`)
        password_hash_time_cost: argon2id time (`PASSWORD_HASH_TIME_COST`)
        password_hash_memory_kib: argon2id memory KiB (`PASSWORD_HASH_MEMORY_KIB`)
        password_hash_parallelism: argon2id parallelism (`PASSWORD_HASH_PARALLELISM`)
        password_hash_max_concurrent: 동시에 계산할 해시 수 (`PASSWORD_HASH_MAX_CONCURRENT`, 메모리 상한 지키기)
        legacy_trial_claim_enabled: A06 켬 (`LEGACY_TRIAL_CLAIM_ENABLED`, 옮김 기간 뒤 거짓)
        cognito_backend: 탈퇴 때 계정 지우기 `cognito`·`local` (`COGNITO_BACKEND`, 필수)
        cognito_user_pool_id: 사용자 풀 (`COGNITO_USER_POOL_ID`, cognito일 때 필수)
        fcm_backend: 알림 보내기 `firebase`·`log` (`FCM_BACKEND`, 필수)
        fcm_credentials_parameter: 서비스 계정 키가 든 Parameter 이름 (`FCM_CREDENTIALS_PARAMETER`, firebase일 때 필수)
        morning_job_lease_minutes: 아침 작업 잠금 임대 분 (`MORNING_JOB_LEASE_MINUTES`, 이보다 오래된 잠금은
            죽은 실행으로 보고 다시 잡음, HL 5.2 가정 120분)
        cognito_timeout_seconds: Cognito 호출 한 번의 연결·읽기 시간 제한 초 (`COGNITO_TIMEOUT_SECONDS`, 가정 5초)
        fcm_timeout_seconds: FCM 보내기 한 번의 시간 제한 초 (`FCM_TIMEOUT_SECONDS`, 가정 5초)
        photo_storage_backend: 사진 두는 곳 `local`(폴더)·`database`(DB 표) (`PHOTO_STORAGE_BACKEND`)
        photo_storage_dir: 챌린지 사진 폴더 (`PHOTO_STORAGE_DIR`, v1.1, 배포는 볼륨 `/data/photos`)
        photo_max_bytes: 사진 한 장 상한 바이트 (`PHOTO_MAX_BYTES`, 1MB)
        photo_max_edge_px: 사진 긴 쪽 상한 픽셀 (`PHOTO_MAX_EDGE_PX`, 1080)
        photo_jpeg_quality: 서버가 다시 저장할 JPEG 품질 (`PHOTO_JPEG_QUALITY`)
        profile_photo_max_bytes: 프로필 사진 상한 바이트 (`PROFILE_PHOTO_MAX_BYTES`, 512KB, v1.1 G-2)
        profile_photo_max_edge_px: 프로필 사진 긴 쪽 상한 픽셀 (`PROFILE_PHOTO_MAX_EDGE_PX`, 512)
        challenge_board_keep_days: 끝난 챌린지를 첫 화면·내 목록에 남기는 일수 (`CHALLENGE_BOARD_KEEP_DAYS`)
    """

    service_name: str = "prep-service"
    auth_sub_header: str = "X-Mealprep-User-Sub"
    auth_groups_header: str = "X-Mealprep-User-Groups"
    auth_token_secret: SecretStr | None = None
    auth_token_issuer: str = "mealroutine"  # noqa: S105
    auth_token_audience: str = "mealprep-api"  # noqa: S105
    auth_access_token_ttl_seconds: PositiveInt = 1800
    auth_refresh_token_ttl_days: PositiveInt = 90
    auth_refresh_cookie_name: str = "mr_refresh"
    auth_cookie_secure: bool = True
    auth_max_sessions_per_member: PositiveInt = 5
    auth_login_max_failures: PositiveInt = 5
    auth_login_lock_minutes: PositiveInt = 10
    password_hash_time_cost: PositiveInt = 3
    password_hash_memory_kib: PositiveInt = 65536
    password_hash_parallelism: PositiveInt = 1
    password_hash_max_concurrent: PositiveInt = 40
    legacy_trial_claim_enabled: bool = True
    cognito_backend: CognitoBackend
    cognito_user_pool_id: str | None = None
    fcm_backend: FcmBackend
    fcm_credentials_parameter: str | None = None
    morning_job_lease_minutes: PositiveInt = 120
    cognito_timeout_seconds: PositiveFloat = 5
    fcm_timeout_seconds: PositiveFloat = 5
    photo_storage_backend: PhotoStorageBackend = "local"
    photo_storage_dir: Path = Path("./.data/photos")
    photo_max_bytes: PositiveInt = 1048576
    photo_max_edge_px: PositiveInt = 1080
    photo_jpeg_quality: int = Field(default=85, ge=1, le=100)
    profile_photo_max_bytes: PositiveInt = 524288
    profile_photo_max_edge_px: PositiveInt = 512
    challenge_board_keep_days: int = Field(default=7, ge=0)

    @field_validator("auth_token_secret", mode="before")
    @classmethod
    def _blank_secret_is_none(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @model_validator(mode="after")
    def _check_token_secret(self) -> Self:
        # 비어 있는 값은 "안 씀"(작업). 있으면 짧은 키를 막음 (HS256 권장 32바이트 이상)
        if self.auth_token_secret is not None and len(self.auth_token_secret.get_secret_value().encode()) < 32:
            raise ValueError("AUTH_TOKEN_SECRET은 32바이트 이상이어야 함")
        return self

    @model_validator(mode="after")
    def _check_backends(self) -> Self:
        if self.cognito_backend == "local":
            ensure_local_substitute_allowed(self.environment, "COGNITO_BACKEND", self.cognito_backend)
        elif not self.cognito_user_pool_id or not self.aws_region:
            raise ValueError("COGNITO_BACKEND=cognito이면 COGNITO_USER_POOL_ID·AWS_REGION이 필요함")
        if self.fcm_backend == "log":
            ensure_local_substitute_allowed(self.environment, "FCM_BACKEND", self.fcm_backend)
        elif not self.fcm_credentials_parameter or not self.aws_region:
            raise ValueError("FCM_BACKEND=firebase이면 FCM_CREDENTIALS_PARAMETER·AWS_REGION이 필요함")
        return self


RULE_CONFIG_NAME = "rule-config"


class RuleRange(BaseModel):
    """설정 값의 정수 범위 (양 끝 포함).

    Attributes:
        min: 가장 작은 값
        max: 가장 큰 값
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    min: int
    max: int

    @model_validator(mode="after")
    def _check_order(self) -> Self:
        if self.min > self.max:
            raise ValueError("min이 max보다 큼")
        return self


class RuleConfig(BaseModel):
    """규칙 설정 값 (Parameter Store `{PARAMETER_PATH}rule-config` / 로컬 `RULE_CONFIG_FILE`의 `rule-config`).

    값은 코드에 두지 않고 이 묶음에서만 읽음. 판 시작 때 `release_no`·`rule_version`을 판에 남겨
    판 도중 값이 바뀌어도 그 판의 규칙은 그대로 둠 (NFR-C11). JSON 이름은 camelCase.

    Attributes:
        rule_version: 규칙 버전 (판에 남김, P03 응답)
        release_no: 제품 출시 번호 (판에 남김)
        meal_days: 먹을 날 수 범위 (UFR-PREP-060)
        container_count: 통 수 범위 (UFR-PREP-100·150·160)
        guide_rule_no: 판 시작 때 받는 안내 규칙 번호 범위 (4 = 화면이 고른 불러오기 실패)
        my_menu_name_length: 내 메뉴 이름 길이 범위 (앞뒤 빈칸 뺀 길이, UFR-PREP-130)
        calendar_max_weeks: 달력 한 번에 볼 수 있는 가장 긴 기간(주, P04)
        next_schedule_default_days: 다음 판 일정이 없을 때 이어 하기 판정에 쓰는 기본 일수 (NFR-C8)
        idempotency_retention_days: 멱등 키 기록 보관 일수 (아침 작업 정리)
        lunch_price_won: 점심값 (사 먹었다면 든 돈 셈, PRD 8.6 9,500원, UFR-PREP-330)
        standard_increase_step: 나만의 기준 "모자랐음" 늘림 폭 (UFR-PREP-310·340)
        standard_decrease_step: 나만의 기준 "양이 많아 남음" 통 하나당 줄임 폭 (UFR-PREP-340)
        next_schedule_days: 다음 판까지 일수 범위 (P22, UFR-PREP-400, API 1 ~ 60)
        next_plan_reminder_days_before: 예정일 알림을 예정일 며칠 전에 보낼지 (UFR-PREP-425 "하루 전")
        notification_max_retries: FCM 분명한 실패 때 다시 보내는 최대 횟수 (HL 12.3.1, 3번)
        notification_retry_wait_seconds: 다시 보내기 첫 대기 초 (지수로 늘어남, 가정)
        notification_retry_max_wait_seconds: 다시 보내기 대기 상한 초 (가정)
        withdrawal_cleanup_stale_days: 탈퇴 뒷정리 대기가 이 일수보다 오래 남으면 경고 로그 (가정 7일)
        challenge_days: 챌린지 일수 범위 (v1.1, 1 ~ 14)
        challenge_default_days: 챌린지 일수를 안 골랐을 때 (7)
        challenge_start_window_days: 챌린지 시작일을 오늘부터 며칠 뒤까지 고를 수 있는지 (30)
        challenge_invite_code_length: 초대 번호 글자 수 (6)
        challenge_invite_code_retries: 초대 번호가 겹칠 때 다시 뽑는 횟수 (5)
        challenge_photo_list_limit: 반 사진 목록 한 번에 장수 (30)
        withdrawal_marker_hold_minutes: Cognito 계정을 지운 뒤에도 뒷정리 대기 줄을 탈퇴 표시로 남겨 둘 분
            (접근 토큰 유효 시간, 가정 60분, D-43)
    """

    model_config = ConfigDict(frozen=True, extra="ignore", alias_generator=to_camel, validate_by_name=True)

    rule_version: str = Field(min_length=1, max_length=20)
    release_no: str = Field(min_length=1, max_length=20)
    meal_days: RuleRange
    container_count: RuleRange
    guide_rule_no: RuleRange
    my_menu_name_length: RuleRange
    calendar_max_weeks: PositiveInt
    next_schedule_default_days: PositiveInt
    idempotency_retention_days: PositiveInt
    lunch_price_won: PositiveInt
    standard_increase_step: PositiveInt
    standard_decrease_step: PositiveInt
    next_schedule_days: RuleRange
    next_plan_reminder_days_before: PositiveInt
    notification_max_retries: int = Field(ge=0)
    notification_retry_wait_seconds: PositiveFloat
    notification_retry_max_wait_seconds: PositiveFloat
    withdrawal_cleanup_stale_days: PositiveInt
    withdrawal_marker_hold_minutes: PositiveInt
    challenge_days: RuleRange = RuleRange(min=1, max=14)
    challenge_default_days: PositiveInt = 7
    challenge_start_window_days: PositiveInt = 30
    challenge_invite_code_length: int = Field(default=6, ge=6, le=10)
    challenge_invite_code_retries: PositiveInt = 5
    challenge_photo_list_limit: PositiveInt = 30

    @model_validator(mode="after")
    def _check_retry_wait(self) -> Self:
        if self.notification_retry_max_wait_seconds < self.notification_retry_wait_seconds:
            raise ValueError("notificationRetryMaxWaitSeconds가 notificationRetryWaitSeconds보다 작음")
        return self

    @classmethod
    def from_values(cls, values: Mapping[str, Any]) -> RuleConfig:
        """설정 값 묶음에서 `rule-config`를 꺼내 검사함.

        Args:
            values: 설정 값 공급처가 준 설정 이름 → 값

        Returns:
            검사를 통과한 규칙 설정 값

        Raises:
            ConfigUnavailableError: `rule-config`가 없거나 모양이 틀렸을 때 (값은 알림에 넣지 않음)
        """
        raw = values.get(RULE_CONFIG_NAME)
        if not isinstance(raw, Mapping):
            raise ConfigUnavailableError(f"설정 값에 {RULE_CONFIG_NAME} 객체가 없음")
        try:
            return cls.model_validate(raw)
        except ValidationError as error:
            fields = sorted({".".join(str(part) for part in item["loc"]) for item in error.errors()})
            raise ConfigUnavailableError(f"{RULE_CONFIG_NAME} 모양이 틀림: {', '.join(fields)}") from error


class RuleConfigReader:
    """지금 규칙 설정 값을 돌려줌 (공급처 캐시 5분 + 마지막으로 맞았던 값 유지, 캐시 T7).

    공급처가 새로 읽은 값의 모양이 틀리면 마지막으로 검사를 통과한 값으로 계속함.
    한 번도 맞는 값을 읽지 못했으면 `ConfigUnavailableError` (요청은 500, `/health/ready`는 DOWN).

    Args:
        provider: 설정 값 공급처 (Parameter Store·로컬 파일)
    """

    def __init__(self, provider: ConfigProvider) -> None:
        self._provider = provider
        self._lock = threading.Lock()
        self._source: Mapping[str, Any] | None = None
        self._current: RuleConfig | None = None

    def current(self) -> RuleConfig:
        """지금 규칙 설정 값.

        Returns:
            검사를 통과한 규칙 설정 값

        Raises:
            ConfigUnavailableError: 맞는 값을 한 번도 읽지 못했을 때
        """
        values = self._provider.get()
        with self._lock:
            if values is self._source and self._current is not None:
                return self._current
            try:
                parsed = RuleConfig.from_values(values)
            except ConfigUnavailableError as error:
                if self._current is None:
                    raise
                logger.warning(
                    "규칙 설정 값 모양이 틀려 마지막 값으로 계속함: %s",
                    error,
                    extra={"fields": {"event": "config_reload_failed", "source": RULE_CONFIG_NAME, "reason": "shape"}},
                )
                self._source = values
                return self._current
            self._source = values
            self._current = parsed
            return parsed
