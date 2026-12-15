import { useEffect, useState, useSyncExternalStore } from 'react'
import { getSessionVersion, subscribeSession } from '@/services/auth/tokenSession'
import { getSessionSub } from '@/store/authSession'
import { todayKst } from '@/utils/kstDate'

/** 지금 로그인한 사용자 번호 (로그인 전 null). 가입·로그인·로그아웃으로 세션이 바뀌면 따라 바뀜 */
export function useSessionSub(): string | null {
  // 세션이 바뀔 때마다 달라지는 값으로 알아차리고, 실제 값은 getSessionSub가 줌
  useSyncExternalStore(subscribeSession, getSessionVersion)
  return getSessionSub()
}

const MINUTE_MS = 60_000

/** 오늘 한국 날짜. 화면이 다시 보일 때와 1분마다 다시 봐서 자정을 넘으면 바뀜 */
export function useKstToday(): string {
  const [today, setToday] = useState(todayKst)
  useEffect(() => {
    const check = () => setToday(todayKst())
    const t = window.setInterval(check, MINUTE_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}
