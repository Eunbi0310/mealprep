/**
 * 위 줄 (프로토타입 <app-header>)
 * - big: 24px 제목 (탭 화면) · back: 뒤로 단추 (경로 또는 'history') · step: "1 / 2" 단계 표시
 * - showDate: 오늘 한국 날짜 · pendingStale: 오래 못 보낸 체크 칩 (10 상태 D, HL 6.6)
 */
import { Link, useNavigate } from 'react-router'
import { formatDate, todayKst } from '@/utils/kstDate'
import { Icon } from './Icon'

interface AppHeaderProps {
  title?: string
  big?: boolean
  /** 뒤로 갈 경로. 'history'면 브라우저 뒤로 (기록이 없으면 historyFallback) */
  back?: string
  historyFallback?: string
  step?: string
  showDate?: boolean
  /** 오래 못 보낸 체크 수 (0이면 칩 없음) */
  pendingStale?: number
  right?: { text: string; to: string }
  /** 뒤로를 누를 때 따로 할 일 (있으면 back 경로 대신 이것만 부름, 예: 18에서 온 02의 뒤로 → P22) */
  onBackPress?: () => void
}

export function AppHeader({ title, big, back, historyFallback, step, showDate, pendingStale = 0, right, onBackPress }: AppHeaderProps) {
  const navigate = useNavigate()
  const onBack = () => {
    if (onBackPress) {
      onBackPress()
      return
    }
    if (back === 'history') {
      if (window.history.length > 1) navigate(-1)
      else if (historyFallback) navigate(historyFallback, { state: { navDir: 'back' } })
      return
    }
    if (back) navigate(back, { state: { navDir: 'back' } })
  }
  const stepParts = step?.split('/').map((x) => x.trim())
  const stepSpoken = stepParts?.length === 2 ? `${stepParts[1]}단계 중 ${stepParts[0]}단계` : step

  return (
    <app-header>
      <header className="app-header">
        {back !== undefined && (
          <button type="button" className="app-header__back" aria-label="뒤로" onClick={onBack}>
            <Icon name="chevronLeft" />
          </button>
        )}
        {title ? (
          <h1 className={`app-header__title${big ? ' app-header__title--big' : ''}`}>{title}</h1>
        ) : (
          <span className="app-header__spacer" />
        )}
        <div className="app-header__right">
          {pendingStale > 0 && (
            <span className="pending-chip">
              <Icon name="cloud" />
              아직 보내지 못한 체크 {pendingStale}개
            </span>
          )}
          {showDate && (
            <span>
              <span className="sr-only">오늘 날짜 </span>
              {formatDate(todayKst())}
            </span>
          )}
          {step && (
            <span className="step-indicator">
              <span aria-hidden="true">{step}</span>
              <span className="sr-only">{stepSpoken}</span>
            </span>
          )}
          {right && (
            <Link className="btn-text is-sub" to={right.to}>
              {right.text}
            </Link>
          )}
        </div>
      </header>
    </app-header>
  )
}
