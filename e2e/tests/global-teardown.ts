/** 시험 뒤 정리: qa-e2e- 시험 회원 탈퇴(P16) + 그 sub의 뒷정리 대기 줄만 지움 */
import { db, dbRows, withdrawViaApi } from './helpers'

export default async function globalTeardown(): Promise<void> {
  if (process.env.QA_KEEP_DATA === '1') return
  const subs = dbRows(`select sub from prep.members where sub like 'qa-e2e-%' or sub like 'qa-explore-%'`).map((r) => r[0])
  for (const s of subs) await withdrawViaApi(s)
  db(`delete from prep.pending_cleanups where sub like 'qa-e2e-%' or sub like 'qa-explore-%'`)
  const left = db(`select count(*) from prep.members where sub like 'qa-e2e-%' or sub like 'qa-explore-%'`)
  console.log(`[정리] 시험 회원 탈퇴 ${subs.length}명, 남은 시험 회원 ${left}명`)
}
