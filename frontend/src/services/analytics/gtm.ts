/**
 * GTM(구글 태그 관리자) 불러오기
 * - 런타임 설정 GTM_ID가 비었거나 모양이 아니면 불러오지 않음 (로컬 · 시험은 빈 값)
 * - 초대 번호를 주소에서 지우지 못한 방문에서도 불러오지 않음 (GTM이 주소를 읽기 때문, services/device/inviteCode)
 * - 어디로 보낼지(GA4 · Amplitude)는 GTM이 정함. 앱에는 도구별 코드를 넣지 않음
 * - 주소의 번호(?planId=12, /challenge/7)와 쿠키 범위는 GTM보다 먼저 정해 둠. GTM 태그 설정은 GA4 첫 기록(page_view)에 안 먹힘 (2026-12-15 확인)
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

/** 랜딩과 앱이 같은 방문자로 이어지는 범위 (랜딩 build.py · tools/build-gtm-container.py와 같은 값) */
const COOKIE_DOMAIN = '16.176.230.108.nip.io'
/** 유입 경로 표시만 남김 */
const KEEP_QUERY = /^(utm_[a-z_]+|gclid|dclid|srsltid)$/

let started = false

/** 주소에서 번호를 지움: 경로의 숫자는 0, 물음표 뒤는 유입 경로 표시만 */
export function cleanUrl(raw: string): string | undefined {
  if (!raw) return undefined
  const url = new URL(raw)
  for (const key of [...url.searchParams.keys()]) if (!KEEP_QUERY.test(key)) url.searchParams.delete(key)
  const query = url.searchParams.toString()
  return `${url.origin}${url.pathname.replace(/\/[0-9]+(?=\/|$)/g, '/0')}${query ? `?${query}` : ''}`
}

/** 구글 태그의 gtag(). 배열이 아니라 arguments 그대로 넣어야 알아들음 */
function gtag(..._args: unknown[]): void {
  // oxlint-disable-next-line prefer-rest-params
  window.dataLayer?.push(arguments)
}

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
    gtag('set', {
      page_location: cleanUrl(window.location.href),
      page_referrer: cleanUrl(document.referrer),
      ...(window.location.hostname.endsWith(`.${COOKIE_DOMAIN}`) ? { cookie_domain: COOKIE_DOMAIN } : {}),
    })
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
