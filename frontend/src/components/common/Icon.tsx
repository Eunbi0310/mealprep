import { ICON_PATHS, type IconName } from './icons'

const SIZE_CLASS: Record<number, string> = { 16: 'icon-16', 20: 'icon-20', 28: 'icon-28', 32: 'icon-32' }

interface IconProps {
  name: IconName
  /** 16 · 20 · 24(기본) · 28 · 32 */
  size?: 16 | 20 | 24 | 28 | 32
  className?: string
}

/** 선 아이콘 (늘 aria-hidden, 글자 없이 아이콘만 쓰지 않음) */
export function Icon({ name, size = 24, className }: IconProps) {
  const cls = ['icon', SIZE_CLASS[size], className].filter(Boolean).join(' ')
  return (
    <svg
      className={cls}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      // 아이콘 모양은 코드 안 고정 글자 (사용자 입력 아님)
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }}
    />
  )
}

interface IconMarkProps extends IconProps {
  /** 바탕 원 (40 · 32px) */
  badge?: 32 | 40
  tone?: 'soft' | 'done' | 'neutral'
}

/** 프로토타입 <mp-icon>: 글자 앞 그림 아이콘, 바탕 원 선택 */
export function IconMark({ name, size = 24, badge, tone = 'soft', className }: IconMarkProps) {
  const svg = <Icon name={name} size={size} />
  return (
    <mp-icon aria-hidden="true" className={className}>
      {badge ? <span className={`icon-badge is-${badge} is-${tone}`}>{svg}</span> : svg}
    </mp-icon>
  )
}
