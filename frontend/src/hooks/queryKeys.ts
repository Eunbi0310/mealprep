/** TanStack Query 열쇠 (화면끼리 같은 열쇠를 써서 값을 나눠 씀) */
export const queryKeys = {
  today: (sub: string | null) => ['today', sub] as const,
  planCopy: (sub: string | null) => ['planCopy', sub] as const,
  planGuide: (sub: string | null) => ['planGuide', sub] as const,
  calendar: (sub: string | null, from: string, to: string) => ['calendar', sub, from, to] as const,
  calendarDay: (sub: string | null, date: string) => ['calendarDay', sub, date] as const,
  /** P17 판 돌아보기 (15 · 16) */
  planReview: (sub: string | null, planId: number | null) => ['planReview', sub, planId] as const,
  /** P20 판 결과 (17 · 20) */
  planResult: (sub: string | null, planId: number | null) => ['planResult', sub, planId] as const,
}
