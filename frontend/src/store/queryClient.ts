/**
 * 서버 상태 (TanStack Query) 공급자에 넣을 QueryClient
 * - 4xx(오류 모양이 정해진 실패)는 다시 부르지 않음. 끊김·429·5xx만 QUERY_RETRY_COUNT번
 */
import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/services/api/errors'
import { QUERY_RETRY_COUNT, QUERY_STALE_TIME_MS } from '@/services/api/config'

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: QUERY_STALE_TIME_MS,
        retry: (failureCount, error) =>
          error instanceof ApiError && error.isRetryable && failureCount < QUERY_RETRY_COUNT,
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  })
}
