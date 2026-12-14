/// <reference lib="webworker" />
/**
 * 서비스 워커 1개 (ADR-021, vite-plugin-pwa injectManifest)
 * - 앱 껍데기·그림·글꼴(core) 미리 받기 + 옛 캐시 지우기. 글꼴 나머지 한글(ext)은 처음 나올 때 받아 기기에 둠
 * - 새 서비스 워커는 보낼 목록이 빈 때만 바꿈 → skipWaiting을 저절로 부르지 않고, 화면(serviceWorker.ts)이
 *   보낼 목록이 빈 것을 확인한 뒤 SKIP_WAITING 알림을 보낼 때만 바꿈 (HL 운영 규칙)
 * - 보낼 목록 재전송은 화면이 함 (앱 열 때 · online · 다시 보일 때, HL 6.6). Background Sync는 아이폰이 지원하지 않아 쓰지 않음
 * - runtime-env.js는 배포 때 바꿔 끼우는 파일이라 미리 받지 않음 (vite.config.ts globIgnores)
 * - 알림 받기(Firebase 웹 알림): 아래 push · notificationclick (화면 차례 7에서 더함)
 */
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

declare const self: ServiceWorkerGlobalScope

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

/**
 * 글꼴 나머지 한글 묶음(pretendard-*-ext-*.woff2): 미리 받지 않고, 처음 나올 때 받은 뒤 기기에 둠 (캐시 먼저)
 * - 이름에 내용 해시가 붙어 있어 같은 주소는 늘 같은 파일. 새 빌드의 새 이름은 새로 받음
 */
const FONT_CACHE = 'mealprep-fonts-v1'
const EXT_FONT = /\/pretendard-[^/]*-ext-[^/]*\.woff2$/

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('mealprep-fonts-') && k !== FONT_CACHE).map((k) => caches.delete(k)))),
  )
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !EXT_FONT.test(url.pathname)) return
  event.respondWith(
    caches.open(FONT_CACHE).then(async (cache) => {
      const hit = await cache.match(event.request)
      if (hit) return hit
      const res = await fetch(event.request)
      if (res.ok) await cache.put(event.request, res.clone())
      return res
    }),
  )
})

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})

/**
 * 휴대폰 알림 받기 (Firebase 웹 알림, HL 6.1.3 1번: 같은 서비스 워커 하나에서)
 * - 화면이 getToken에 이 등록을 넘겨 기기 토큰을 받음 (services/device/push.ts)
 * - 받은 알림의 제목 · 글을 그대로 보임. 누르면 앱을 열거나 열린 창으로 감 (기본 10 오늘)
 */
interface PushPayload {
  notification?: { title?: string; body?: string }
  data?: Record<string, string>
  fcmOptions?: { link?: string }
}

const PUSH_OPEN_PATH = '/today'

self.addEventListener('push', (event) => {
  let payload: PushPayload = {}
  try {
    payload = (event.data?.json() as PushPayload | undefined) ?? {}
  } catch {
    payload = { notification: { body: event.data?.text() } }
  }
  const title = payload.notification?.title ?? payload.data?.title
  const body = payload.notification?.body ?? payload.data?.body
  if (!title && !body) return
  const link = payload.fcmOptions?.link ?? payload.data?.link ?? PUSH_OPEN_PATH
  event.waitUntil(self.registration.showNotification(title ?? '', { body, data: { link } }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = (event.notification.data as { link?: string } | null)?.link ?? PUSH_OPEN_PATH
  const target = new URL(link, self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.location.origin))
      if (open) return open.focus().then((c) => c.navigate(target))
      return self.clients.openWindow(target)
    }),
  )
})
