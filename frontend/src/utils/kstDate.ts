/**
 * 한국 날짜 도우미 (HL 6.1.3 4번: 화면 날짜는 늘 Asia/Seoul, 기기 시간대 무시)
 * - 날짜는 모두 "YYYY-MM-DD" 글자로 주고받음 (API의 date 형식과 같음)
 * - 셈은 UTC 정오 Date로 해서 기기 시간대·서머타임과 상관없게 함
 * - 화면 글자 모양은 프로토타입 common.js 4장과 같음: "12월 12일 (토)", "12/9", "12월 9일 ~ 12월 13일"
 */

export const KST_TIME_ZONE = 'Asia/Seoul'
const KST_OFFSET = '+09:00'
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const
const DAY_MS = 86_400_000

const kstParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: KST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function partsOf(at: Date): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of kstParts.formatToParts(at)) out[p.type] = p.value
  return out
}

function utcNoon(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}

function isoOfUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** 지금 한국 날짜 "YYYY-MM-DD" */
export function todayKst(now: Date = new Date()): string {
  const p = partsOf(now)
  return `${p.year}-${p.month}-${p.day}`
}

/** 한국 시각 글자 "2026-12-09T12:31:05+09:00" (API pressedAt·screenOpenedAt 모양) */
export function kstDateTime(now: Date = new Date()): string {
  const p = partsOf(now)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${KST_OFFSET}`
}

/** 시각 글자(어느 시간대든)의 한국 날짜 */
export function kstDateOf(dateTime: string): string {
  return todayKst(new Date(dateTime))
}

export function addDays(iso: string, n: number): string {
  const d = utcNoon(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return isoOfUtc(d)
}

/** b − a 날 수 (a가 앞이면 양수) */
export function diffDays(a: string, b: string): number {
  return Math.round((utcNoon(b).getTime() - utcNoon(a).getTime()) / DAY_MS)
}

export function weekdayOf(iso: string): string {
  return WEEKDAYS[utcNoon(iso).getUTCDay()]
}

export function dayOfMonth(iso: string): number {
  return utcNoon(iso).getUTCDate()
}

/** "12월 12일 (토)" · weekday:false → "12월 12일" */
export function formatDate(iso: string, opts: { weekday?: boolean } = {}): string {
  const d = utcNoon(iso)
  const s = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`
  return opts.weekday === false ? s : `${s} (${WEEKDAYS[d.getUTCDay()]})`
}

/** "12/9" */
export function formatShort(iso: string): string {
  const d = utcNoon(iso)
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

/** "12월 9일 ~ 12월 13일" (날 목록 순서와 상관없이 처음 ~ 끝) */
export function rangeText(days: readonly string[]): string {
  if (days.length === 0) return ''
  const sorted = [...days].sort()
  return `${formatDate(sorted[0], { weekday: false })} ~ ${formatDate(sorted[sorted.length - 1], { weekday: false })}`
}

/** 그 날이 든 주의 일요일 (달력 첫 칸) */
export function weekStart(iso: string): string {
  return addDays(iso, -utcNoon(iso).getUTCDay())
}
