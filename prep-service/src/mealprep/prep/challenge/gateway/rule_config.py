"""설정 값 `rule-config` → 챌린지 규칙 (`ChallengeRulesSource` 구현)."""

from mealprep.prep.challenge.domain.challenge import ChallengeTerms
from mealprep.prep.challenge.usecase.interfaces import ChallengeRules, ChallengeRulesSource
from mealprep.prep.settings import RuleConfigReader


class RuleConfigChallengeRulesSource(ChallengeRulesSource):
    """규칙 설정 값 읽기(캐시 5분 + 마지막 값 유지)를 챌린지 규칙으로 바꿈.

    Args:
        reader: 규칙 설정 값 읽기
        keep_days: 끝난 챌린지를 남기는 일수 (환경 변수 `CHALLENGE_BOARD_KEEP_DAYS`)
    """

    def __init__(self, reader: RuleConfigReader, keep_days: int) -> None:
        self._reader = reader
        self._keep_days = keep_days

    def current(self) -> ChallengeRules:
        """지금 챌린지 규칙."""
        config = self._reader.current()
        return ChallengeRules(
            terms=ChallengeTerms(
                min_days=config.challenge_days.min,
                max_days=config.challenge_days.max,
                default_days=config.challenge_default_days,
                start_window_days=config.challenge_start_window_days,
                invite_code_length=config.challenge_invite_code_length,
                invite_code_retries=config.challenge_invite_code_retries,
            ),
            photo_list_limit=config.challenge_photo_list_limit,
            keep_days=self._keep_days,
        )
