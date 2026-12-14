"""작업 실행 틀 (잠금 → 단계 차례로 → 작업 기록·잠금 풀기, NFR-PREP-065).

- 잠금은 job_records 줄 임대(lease). 다른 실행이 임대 시간 안에 잡고 있으면 "겹친 실행 건너뜀" 로그만 남기고 끝
- 한 단계가 실패해도 다음 단계는 계속함. 실패 단계가 있으면 마지막 성공 날짜는 그대로 둠
- 단계 건수에 `failed`가 1 이상이면 그 단계도 실패로 셈 (판 하나 실패 등, 다음 실행 때 같은 고유 키로 다시)
- 마지막 성공 시각은 지표 로그(`metric`)로도 남김 (48시간 넘게 안 바뀌면 경보, 배포 단계에서 정함)
"""

import logging
from abc import ABC, abstractmethod
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from enum import StrEnum

from mealprep.common.time import Clock, kst_date

logger = logging.getLogger(__name__)

FAILED_COUNT_KEY = "failed"
LAST_SUCCESS_METRIC = "morning_job_last_success_at"


class JobName(StrEnum):
    """작업 이름 (job_records 줄)."""

    MORNING = "MORNING"


StepAction = Callable[[date, datetime], Mapping[str, int]]


@dataclass(frozen=True)
class JobStep:
    """작업 단계 하나.

    Attributes:
        name: 단계 이름 (예: END_DUE_PLANS)
        action: (오늘 한국 날짜, 지금 시각) → 건수
    """

    name: str
    action: StepAction


@dataclass(frozen=True)
class JobRunResult:
    """작업 한 번 실행 결과.

    Attributes:
        skipped: 겹친 실행이라 건너뜀
        steps: 단계 이름 → 건수 (실행한 차례 그대로)
        failed_steps: 실패한 단계 이름
    """

    skipped: bool
    steps: dict[str, dict[str, int]] = field(default_factory=dict)
    failed_steps: tuple[str, ...] = ()

    @property
    def exit_code(self) -> int:
        """종료 코드 (성공·건너뜀 0, 일부 실패 1)."""
        return 1 if self.failed_steps else 0


class JobRecordRepository(ABC):
    """작업 잠금·기록 약속 (job_records). 부를 때마다 자기 트랜잭션으로 바로 확정함."""

    @abstractmethod
    def try_lock(self, job: JobName, now: datetime, lease: timedelta) -> bool:
        """잠금이 비었거나 임대 시간이 지났으면 잡음.

        Args:
            job: 작업 이름
            now: 지금 시각
            lease: 임대 시간

        Returns:
            잡았으면 True
        """

    @abstractmethod
    def record_success(self, job: JobName, today: date, now: datetime, counts: Mapping[str, Mapping[str, int]]) -> None:
        """마지막 성공 날짜·시각·건수를 남기고 잠금을 풂.

        Args:
            job: 작업 이름
            today: 오늘 (한국 날짜)
            now: 지금 시각
            counts: 단계별 건수
        """

    @abstractmethod
    def record_failure(
        self, job: JobName, failed_steps: Sequence[str], counts: Mapping[str, Mapping[str, int]]
    ) -> None:
        """마지막 성공 날짜는 그대로 두고 실패 단계·건수를 남기고 잠금을 풂.

        Args:
            job: 작업 이름
            failed_steps: 실패한 단계
            counts: 단계별 건수
        """


class JobRunner:
    """작업 하나를 잠금 안에서 단계 차례대로 돌림.

    Args:
        job: 작업 이름
        steps: 단계 (차례 고정)
        records: 작업 잠금·기록 저장소
        clock: 시계
        lease: 잠금 임대 시간
    """

    def __init__(
        self,
        job: JobName,
        steps: Sequence[JobStep],
        records: JobRecordRepository,
        clock: Clock,
        lease: timedelta,
    ) -> None:
        self._job = job
        self._steps = tuple(steps)
        self._records = records
        self._clock = clock
        self._lease = lease

    def run(self) -> JobRunResult:
        """작업을 한 번 돌림.

        Returns:
            실행 결과
        """
        started = self._clock.now()
        if not self._records.try_lock(self._job, started, self._lease):
            logger.info(
                "겹친 실행 건너뜀", extra={"fields": {"event": "overlapping_run_skipped", "job": self._job.value}}
            )
            return JobRunResult(skipped=True)
        today = kst_date(started)
        counts: dict[str, dict[str, int]] = {}
        failed: list[str] = []
        try:
            for step in self._steps:
                step_counts = self._run_step(step, today, started)
                counts[step.name] = step_counts
                if step_counts.get(FAILED_COUNT_KEY, 0) > 0:
                    failed.append(step.name)
        finally:
            self._finish(today, counts, failed)
        return JobRunResult(skipped=False, steps=counts, failed_steps=tuple(failed))

    def _run_step(self, step: JobStep, today: date, now: datetime) -> dict[str, int]:
        try:
            step_counts = dict(step.action(today, now))
        except Exception:
            # 이 단계만 실패로 남기고 다음 단계는 계속함
            logger.exception("작업 단계 실패", extra={"fields": {"event": "job_step_failed", "step": step.name}})
            return {FAILED_COUNT_KEY: 1}
        logger.info(
            "작업 단계 끝", extra={"fields": {"event": "job_step_finished", "step": step.name, "counts": step_counts}}
        )
        return step_counts

    def _finish(self, today: date, counts: Mapping[str, Mapping[str, int]], failed: Sequence[str]) -> None:
        finished = self._clock.now()
        if failed:
            self._records.record_failure(self._job, failed, counts)
            logger.warning(
                "아침 작업 일부 실패",
                extra={"fields": {"event": "morning_job_partially_failed", "failedSteps": list(failed)}},
            )
            return
        self._records.record_success(self._job, today, finished, counts)
        logger.info(
            "아침 작업 성공",
            extra={
                "fields": {
                    "event": "morning_job_succeeded",
                    "metric": LAST_SUCCESS_METRIC,
                    "value": finished.isoformat(),
                    "counts": dict(counts),
                }
            },
        )
