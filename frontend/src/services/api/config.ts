/**
 * API 공통 설정
 * - 서비스 주소는 여기 두지 않음: runtime-env.js → src/config/runtime.ts getServiceHost()
 * - 시간 제한은 체크 1초 반영(NFR) 뒤 보낼 목록으로 넘기는 기준. 값은 가정 (HL 6.6 재전송 규칙과 Phase 2에서 맞춤)
 */
export const API_TIMEOUT_MS = 10_000

/** TanStack Query 기본값 (가정): 서버 값이 기준이라 짧게 두고, 끊김일 때만 한 번 다시 */
export const QUERY_STALE_TIME_MS = 30_000
export const QUERY_RETRY_COUNT = 1
