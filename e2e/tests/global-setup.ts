/** 시험 전 확인: 화면 3000 · 진입점 8080 · prep · recipe 살아 있음, 캡처 폴더 만듦 */
import { mkdirSync } from 'node:fs'
import { LOG_DIR } from './helpers'

export default async function globalSetup(): Promise<void> {
  mkdirSync(LOG_DIR, { recursive: true })
  const checks: [string, string][] = [
    ['화면', `http://localhost:${process.env.FRONTEND_PORT || '3000'}/`],
    ['prep', 'http://127.0.0.1:8001/health'],
    ['recipe', 'http://127.0.0.1:8000/health'],
  ]
  for (const [name, url] of checks) {
    const r = await fetch(url).catch(() => null)
    if (!r || r.status !== 200) throw new Error(`${name} 서비스가 응답하지 않음: ${url}`)
  }
  const gw = await fetch('http://localhost:8080/api/prep/today').catch(() => null)
  if (!gw || gw.status !== 401) throw new Error('진입점 8080이 토큰 없는 요청에 401을 주지 않음')
}
