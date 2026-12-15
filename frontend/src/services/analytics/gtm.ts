/**
 * GTM(구글 태그 관리자) 불러오기
 * - 런타임 설정 GTM_ID가 비었거나 모양이 아니면 불러오지 않음 (로컬 · 시험은 빈 값)
 * - 초대 번호를 주소에서 지우지 못한 방문에서도 불러오지 않음 (GTM이 주소를 읽기 때문, services/device/inviteCode)
 * - 어디로 보낼지(GA4 · Amplitude)는 GTM이 정함. 앱에는 도구별 코드를 넣지 않음
 * - 실패해도 앱 동작을 막지 않음 (예외를 밖으로 던지지 않음)
 */
import { getRuntimeConfig } from '@/config/runtime'
import { isInviteCodeExposed } from '@/services/device/inviteCode'

declare global {
  interface Window {
    dataLayer?: unknown[]
  }
}

const GTM_ID_SHAPE = /^GTM-[A-Z0-9]+$/

let started = false

/** 지금 쓸 GTM 번호. 꺼져 있으면 null */
export function activeGtmId(): string | null {
  const id = getRuntimeConfig().GTM_ID ?? ''
  return GTM_ID_SHAPE.test(id) && !isInviteCodeExposed() ? id : null
}

/** 공식 설치 조각과 같은 일을 한 번만 함. 스크립트는 첫 그림 뒤에 붙임 */
export function startGtm(): void {
  try {
    const id = activeGtmId()
    if (!id || started) return
    started = true
    window.dataLayer ??= []
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const script = document.createElement('script')
        script.async = true
        script.src = `https://www.googletagmanager.com/gtm.js?id=${id}`
        document.head.appendChild(script)
      }, 0)
    })
  } catch {
    // 분석이 안 돼도 앱은 그대로
  }
}
