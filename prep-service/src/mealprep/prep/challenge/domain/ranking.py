"""반 화면 순위 (D-64, C-4): 완료율(먹은 통 ÷ 만든 통) → 먹은 통 수, 둘 다 같으면 같은 순위.

- 완료율 비교는 나눗셈 없이 `a.eaten × b.made`와 `b.eaten × a.made`로 함 (부동소수점 오차로 같은 완료율이
  갈리지 않게)
- 만든 통 0이면 순위 없음 (맨 아래, 들어온 차례 그대로)
- 순위는 1, 2, 2, 4처럼 앞선 사람 수 + 1
"""

from collections.abc import Sequence
from dataclasses import dataclass
from functools import cmp_to_key

COMPLETION_DISPLAY_DIGITS = 4


@dataclass(frozen=True)
class Score:
    """순위를 매길 한 사람의 숫자.

    Attributes:
        key: 부른 쪽이 줄을 찾는 값 (참가 번호 등)
        made_count: 만든 통 수
        eaten_count: 먹은 통 수
    """

    key: int
    made_count: int
    eaten_count: int

    @property
    def completion_rate(self) -> float | None:
        """표시용 완료율 (소수 넷째 자리 반올림, 만든 통 0이면 None)."""
        if self.made_count == 0:
            return None
        return round(self.eaten_count / self.made_count, COMPLETION_DISPLAY_DIGITS)


@dataclass(frozen=True)
class RankedScore:
    """순위를 붙인 숫자.

    Attributes:
        score: 원래 숫자
        rank: 순위 (만든 통 0이면 None)
    """

    score: Score
    rank: int | None


def _compare(a: Score, b: Score) -> int:
    # 완료율 큰 쪽이 앞(음수): a.eaten / a.made > b.eaten / b.made  <=>  a.eaten × b.made > b.eaten × a.made
    left = a.eaten_count * b.made_count
    right = b.eaten_count * a.made_count
    if left != right:
        return -1 if left > right else 1
    if a.eaten_count != b.eaten_count:
        return -1 if a.eaten_count > b.eaten_count else 1
    return 0


def rank_scores(scores: Sequence[Score]) -> list[RankedScore]:
    """순위 차례로 늘어놓고 순위를 붙임.

    Args:
        scores: 참여자 숫자 (들어온 차례)

    Returns:
        순위 차례 (같은 순위는 들어온 차례, 순위 없는 줄은 맨 뒤 들어온 차례)
    """
    ranked = sorted((s for s in scores if s.made_count > 0), key=cmp_to_key(_compare))
    result: list[RankedScore] = []
    for index, score in enumerate(ranked):
        if index > 0 and _compare(ranked[index - 1], score) == 0:
            rank = result[-1].rank
        else:
            rank = index + 1
        result.append(RankedScore(score, rank))
    result.extend(RankedScore(s, None) for s in scores if s.made_count == 0)
    return result
