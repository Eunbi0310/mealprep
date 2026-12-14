import { useQuery } from '@tanstack/react-query'
import { prepService } from '@/services/api/prepService'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'

const GUIDE_STALE_MS = 10 * 60_000

/** P03 판 짜기 안내 바탕 (범위 값 ranges: 먹을 날 · 통 수). 범위는 서버 설정 값이라 화면에 적어 두지 않음 */
export function usePlanGuide() {
  const sub = useSessionSub()
  return useQuery({
    queryKey: queryKeys.planGuide(sub),
    enabled: !!sub,
    staleTime: GUIDE_STALE_MS,
    queryFn: ({ signal }) => prepService.getPlanGuide(signal),
  })
}
