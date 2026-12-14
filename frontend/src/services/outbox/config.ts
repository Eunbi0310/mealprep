/**
 * 보낼 목록 설정 (HL 6.6, 값은 가정)
 * - 다시 보내기 대기: 1 · 2 · 4 ··· 최대 60초
 * - 오래 못 보냄 칩: 가장 오래된 건이 24시간 넘게 남으면 10 오늘 상태 D 칩
 */
export const OUTBOX_RETRY_BASE_MS = 1_000
export const OUTBOX_RETRY_MAX_MS = 60_000
export const OUTBOX_STALE_MS = 24 * 60 * 60 * 1000
