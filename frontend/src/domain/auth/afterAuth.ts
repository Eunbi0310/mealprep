/**
 * 로그인·회원 전환 뒤 돌아갈 곳 (H-5)
 * - 반 챌린지에서 "회원이어야 해요"로 온 사람은 하던 초대·만들기 화면으로 되돌림
 * - 화면 사이 이동 값(location.state.next)으로만 받고, 챌린지 주소가 아니면 무시함
 */
export function nextPathOf(state: unknown): string | null {
  const next = typeof state === 'object' && state !== null ? (state as { next?: unknown }).next : null
  return typeof next === 'string' && /^\/challenge\/[^/\\]/.test(next) ? next : null
}
