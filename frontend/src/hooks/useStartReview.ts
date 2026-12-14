import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import type { ReviewReady } from '@/domain/plan/planView'
import { PATHS } from '@/router/screens'

/**
 * "판 돌아보기" 단추 (10 상태 G · 13 · 20 · 21 띠 같은 길)
 * - 빈칸(안 정함)이 있으면 15, 없으면 16. 통 기록 없음 판은 17로 바로 (uiux 4-10 상태 G)
 */
export function useStartReview() {
  const navigate = useNavigate()
  return useCallback(
    (review: ReviewReady) => {
      const to =
        review.kind === 'no-record' ? PATHS.reviewResult : review.stats.undecided > 0 ? PATHS.reviewBlanks : PATHS.reviewReasons
      navigate(to, { state: { navDir: 'forward' } })
    },
    [navigate],
  )
}

/** 판 끝 입구 글 (제목 · 설명). 다 먹지 않은 판에 "다 먹었어요"를 쓰지 않음 (uiux 12장 23번) */
export function reviewEntryText(review: ReviewReady): { title: string; desc: string } {
  const { stats } = review
  if (review.kind === 'no-record') return { title: '만든 통 수를 적지 않은 판이에요', desc: '돌아보고 다음 판을 맞춰 볼까요?' }
  if (review.kind === 'all-eaten') return { title: '이번 판 다 먹었어요', desc: '돌아보고 다음 판을 맞춰 볼까요?' }
  return { title: '이번 판을 마쳤어요', desc: `${stats.made}통 중 ${stats.eaten}통 먹었어요` }
}
