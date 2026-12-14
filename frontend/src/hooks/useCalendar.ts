import { useQuery } from '@tanstack/react-query'
import { prepService } from '@/services/api/prepService'
import { queryKeys } from './queryKeys'
import { useSessionSub } from './useSession'

/** P04 먹을 날 달력 (첫 판 시작 날, 기록 있는 날). 02 먹을 날 고르기가 씀 */
export function useCalendar(from: string, to: string, enabled = true) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: queryKeys.calendar(sub, from, to),
    enabled: !!sub && enabled,
    queryFn: ({ signal }) => prepService.getCalendar({ from, to }, signal),
  })
}

/** P05 그날 기록 (보기만). 02에서 지난 판의 기록 있는 날을 누를 때 씀 (13은 판 사본으로 그림) */
export function useCalendarDay(date: string | null) {
  const sub = useSessionSub()
  return useQuery({
    queryKey: queryKeys.calendarDay(sub, date ?? ''),
    enabled: !!sub && !!date,
    queryFn: ({ signal }) => prepService.getCalendarDay(date ?? '', signal),
  })
}
