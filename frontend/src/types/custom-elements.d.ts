/**
 * 프로토타입 부품 태그 이름을 React에서 껍데기(host) 요소로 씀
 * - components.css가 `mp-summary-card > .card-dark`처럼 태그 이름 선택자를 써서, 같은 태그로 감싸야 모양이 같음
 * - 정의되지 않은 사용자 정의 요소라 동작은 없고 담는 그릇만 함 (동작은 React 부품이 함)
 */
import type { DetailedHTMLProps, HTMLAttributes } from 'react'

type Host = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'app-header': Host
      'app-tabbar': Host
      'mp-summary-card': Host
      'mp-box-strip': Host
      'mp-stepper': Host
      'mp-icon': Host
      'mp-menu-thumb': Host
      'mp-menu-stack': Host
      'mp-progress-ring': Host
      'mp-streak-pill': Host
      'mp-next-box': Host
      'mp-box-icons': Host
      'mp-status-chip': Host
      'mp-storage-chip': Host
      'mp-review-entry': Host
    }
  }
}
