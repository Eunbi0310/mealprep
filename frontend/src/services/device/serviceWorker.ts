/**
 * 서비스 워커 등록 (ADR-021: 1개, vite-plugin-pwa injectManifest)
 * - 개발 서버에서는 등록하지 않음 (devOptions.enabled=false)
 * - 새 서비스 워커는 보낼 목록이 빈 때만 바꿈 (HL 운영 규칙): 새 판이 기다리면 화면이 가려질 때
 *   보낼 목록이 비어 있는지 보고 바꿈 (바꾸면 앱이 다시 열림)
 */
import { registerSW } from 'virtual:pwa-register'
import { getOutboxSnapshot } from '@/services/outbox/outboxStore'

export function registerServiceWorker(): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
  let waiting = false
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      waiting = true
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (waiting && document.visibilityState === 'hidden' && getOutboxSnapshot().length === 0) {
      waiting = false
      void updateSW(true)
    }
  })
}
