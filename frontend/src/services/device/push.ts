/**
 * 휴대폰 알림 받기 (19 알림 동의 · 21 알림 스위치, HL 6.1.3 1 · 2번, 결정 D-25)
 * - 알림 가능 판별 = 홈 화면 실행(display-mode: standalone) + Firebase 설정 값 + Firebase isSupported()
 * - 안 되는 기기면 허락 창 대신 "홈 화면에 추가" 안내 갈래 (P15를 부르지 않음)
 * - 기기 토큰은 서비스 워커 1개(ADR-021)의 등록을 getToken에 넘겨 받음. Firebase SDK는 이때만 불러옴 (HL 6.1.3 7번)
 * - Firebase 값(FIREBASE_*)이 비어 있으면 늘 "안 되는 기기"로 봄 (로컬 · Prism 단계)
 */
import { getRuntimeConfig } from '@/config/runtime'

export type PushTokenResult =
  | { kind: 'token'; token: string }
  /** 이 기기 · 이 실행 방식에서는 웹 알림을 못 받음 (홈 화면 추가 안내) */
  | { kind: 'unsupported' }
  /** 휴대폰 알림 허락을 거절함 */
  | { kind: 'denied' }
  /** 토큰을 받지 못함 (연결 · 설정 문제) */
  | { kind: 'failed' }

interface FirebaseWebConfig {
  apiKey: string
  projectId: string
  appId: string
  messagingSenderId: string
  vapidKey: string
}

function firebaseConfig(): FirebaseWebConfig | null {
  const c = getRuntimeConfig()
  const config = {
    apiKey: c.FIREBASE_API_KEY?.trim() ?? '',
    projectId: c.FIREBASE_PROJECT_ID?.trim() ?? '',
    appId: c.FIREBASE_APP_ID?.trim() ?? '',
    messagingSenderId: c.FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '',
    vapidKey: c.FIREBASE_VAPID_KEY?.trim() ?? '',
  }
  return Object.values(config).every((v) => v !== '') ? config : null
}

/** 홈 화면에 추가한 앱으로 열었는지 (아이폰은 이때만 웹 알림, iOS 16.4 이상) */
export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true
}

/** 휴대폰 설정에서 이 앱 알림을 막았는지 (21 "휴대폰 설정에서 알림이 꺼져 있어요") */
export function isDeviceNotificationDenied(): boolean {
  return typeof Notification !== 'undefined' && Notification.permission === 'denied'
}

export async function canReceivePush(): Promise<boolean> {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return false
  if (!isStandalone() || !firebaseConfig()) return false
  try {
    const { isSupported } = await import('firebase/messaging')
    return await isSupported()
  } catch {
    return false
  }
}

/** 알림 허락을 묻고 기기 토큰을 받음. 사용자가 단추를 누른 뒤에만 부름 */
export async function requestPushToken(): Promise<PushTokenResult> {
  const config = firebaseConfig()
  if (!config || !(await canReceivePush())) return { kind: 'unsupported' }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') return { kind: 'denied' }
  try {
    const [{ getApps, initializeApp }, { getMessaging, getToken }] = await Promise.all([import('firebase/app'), import('firebase/messaging')])
    const app =
      getApps()[0] ??
      initializeApp({ apiKey: config.apiKey, projectId: config.projectId, appId: config.appId, messagingSenderId: config.messagingSenderId })
    const registration = await navigator.serviceWorker.ready
    const token = await getToken(getMessaging(app), { vapidKey: config.vapidKey, serviceWorkerRegistration: registration })
    return token ? { kind: 'token', token } : { kind: 'failed' }
  } catch {
    return { kind: 'failed' }
  }
}

/** 안 되는 기기 안내 (19 갈래 · 21 알림 띠 같은 문구) */
export const PUSH_UNSUPPORTED_TEXT = '이 휴대폰에서는 지금 알림을 받을 수 없어요. 홈 화면에 추가한 앱에서 켜 주세요.'
export const PUSH_FAILED_TEXT = '알림을 켜지 못했어요. 잠시 뒤 다시 해 주세요.'
