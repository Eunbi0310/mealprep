/**
 * 판 사본 (P01 응답을 사용자별로 기기에 둠). 앱을 열 때 서버 응답보다 먼저 그리고, 끊김 때 그대로 씀
 */
import type { TodayResponse } from '@/domain/plan/types'
import { deviceDb } from './db'

export async function savePlanCopy(sub: string, today: TodayResponse): Promise<void> {
  const db = await deviceDb()
  if (!db) return
  try {
    await db.put('planCopy', { sub, savedAt: new Date().toISOString(), today })
  } catch {
    // 저장 공간이 모자라면 사본 없이 진행 (서버 값으로 그림)
  }
}

export async function loadPlanCopy(sub: string): Promise<TodayResponse | null> {
  const db = await deviceDb()
  if (!db) return null
  try {
    return (await db.get('planCopy', sub))?.today ?? null
  } catch {
    return null
  }
}
