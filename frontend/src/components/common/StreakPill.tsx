/**
 * 이어 간 날 수 알약 (프로토타입 <mp-streak-pill>) [v1.1 미리 보기]
 * - "도시락 싼 날 모두 n일 · n판째" + "다음 버전". 0일·null이면 숨김
 * - v1.0 화면은 이 부품을 놓지 않음 (D-21: lunchboxDays는 v1.1, 늘 null). v1.1에서 10 · 10 상태 C에 놓음
 */
import { Icon } from './Icon'

export function StreakPill({ days, ordinal }: { days: number | null | undefined; ordinal?: number | null }) {
  if (!days) return null
  const plan = ordinal ? ` · ${ordinal}판째` : ''
  return (
    <mp-streak-pill>
      <p className="streak">
        <span className="streak-pill" aria-hidden="true">
          <Icon name="calendarCheck" />
          <span>
            도시락 싼 날 모두 <span className="streak__num">{days}</span>일{plan}
          </span>
        </span>
        <span className="next-ver-tag" aria-hidden="true">
          다음 버전
        </span>
        <span className="sr-only">
          도시락 싼 날 모두 {days}일{ordinal ? `, ${ordinal}판째` : ''}, 다음 버전 미리 보기
        </span>
      </p>
    </mp-streak-pill>
  )
}
