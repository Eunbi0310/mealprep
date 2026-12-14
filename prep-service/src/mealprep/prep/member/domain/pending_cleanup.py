"""탈퇴 뒷정리 대기 (pending_cleanups 표, 데이터 설계 3-2).

- 기록은 이미 지웠고 Cognito 계정 지우기만 남은 사람. sub만 둠 (계정 지우기를 다시 하는 데 필요한 최소 값)
- Cognito 지우기 결과 "지움"·"이미 없음"은 같게 봄 (멱등). 그때만 줄을 지움
- 줄은 탈퇴 표시를 겸함 (D-43): 탈퇴 뒤 남은 접근 토큰으로 P06 다시 가입을 막음. 그래서 Cognito를 지웠어도
  처음 남긴 때부터 접근 토큰 유효 시간(설정 값, 가정 60분)이 지나야 아침 작업이 줄을 지움
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum


class CognitoDeleteResult(StrEnum):
    """Cognito 계정 지우기 결과 (CognitoGateway가 바깥 응답을 이 셋으로 바꿈)."""

    DELETED = "DELETED"
    NOT_FOUND = "NOT_FOUND"
    FAILED = "FAILED"

    @property
    def is_gone(self) -> bool:
        """계정이 이제 없음 (지움 또는 이미 없음)."""
        return self is not CognitoDeleteResult.FAILED


@dataclass(frozen=True)
class PendingCleanup:
    """탈퇴 뒷정리 대기 한 줄.

    Attributes:
        cleanup_id: 줄 번호 (로그에는 sub 대신 이 번호만 씀)
        sub: Cognito 사용자 번호
        created_at: 처음 남긴 때 (UTC)
        attempt_count: 지우기 시도 횟수
        last_tried_at: 마지막 시도 때 (없으면 None)
    """

    cleanup_id: int
    sub: str
    created_at: datetime
    attempt_count: int
    last_tried_at: datetime | None

    def can_release(self, now: datetime, hold_minutes: int) -> bool:
        """탈퇴 표시를 거둘 때가 됐는지 (처음 남긴 때 ≤ 지금 − 남겨 둘 분).

        Args:
            now: 지금 시각
            hold_minutes: 남겨 둘 분 (설정 값, 가정 60분)

        Returns:
            지워도 되면 True
        """
        return self.created_at <= now - timedelta(minutes=hold_minutes)

    def is_stale(self, now: datetime, stale_days: int) -> bool:
        """처음 남긴 때부터 정한 일수보다 오래 남았는지 (운영 담당이 볼 경고 대상).

        Args:
            now: 지금 시각
            stale_days: 경고 기준 일수 (설정 값, 가정 7일)

        Returns:
            기준 일수를 넘었으면 True
        """
        return now - self.created_at > timedelta(days=stale_days)
