/**
 * 장면 그림 (G-5 평면 일러스트, assets/images/scene/*.svg)
 * - 꾸밈 그림이라 화면 읽기에서 건너뜀(alt="" + aria-hidden). 못 불러와도 자리 없이 사라짐
 * - 같은 장면을 여러 화면에 되풀이하지 않음: 화면마다 이름이 다름 (생성기 docs/develop/design-compare/feedback-2/illust-applied/gen_scenes.py)
 * - 크기는 그림 원본 비율 그대로, 폭은 부모를 따라가되 max 로 제한
 */
import { useState } from 'react'
import start from '@/assets/images/scene/start.svg'
import days from '@/assets/images/scene/days.svg'
import count from '@/assets/images/scene/count.svg'
import cheer0 from '@/assets/images/scene/cheer-0.svg'
import cheer1 from '@/assets/images/scene/cheer-1.svg'
import cheer2 from '@/assets/images/scene/cheer-2.svg'
import cheer3 from '@/assets/images/scene/cheer-3.svg'
import week from '@/assets/images/scene/week.svg'
import resultDone from '@/assets/images/scene/result-done.svg'
import resultMiss from '@/assets/images/scene/result-miss.svg'
import blanks from '@/assets/images/scene/blanks.svg'
import reasons from '@/assets/images/scene/reasons.svg'
import historyEmpty from '@/assets/images/scene/history-empty.svg'
import rest from '@/assets/images/scene/rest.svg'
import login from '@/assets/images/scene/login.svg'
import signup from '@/assets/images/scene/signup.svg'
import errorScene from '@/assets/images/scene/error.svg'
import offline from '@/assets/images/scene/offline.svg'
import notfound from '@/assets/images/scene/notfound.svg'
import classScene from '@/assets/images/scene/class.svg'

/** 이름 → [그림, 가로, 세로] (svg 의 viewBox 와 같음) */
export const SCENES = {
  start: [start, 350, 180],
  days: [days, 350, 84],
  count: [count, 350, 84],
  'cheer-0': [cheer0, 342, 92],
  'cheer-1': [cheer1, 342, 92],
  'cheer-2': [cheer2, 342, 92],
  'cheer-3': [cheer3, 342, 92],
  week: [week, 342, 84],
  'result-done': [resultDone, 350, 120],
  'result-miss': [resultMiss, 350, 120],
  blanks: [blanks, 342, 84],
  reasons: [reasons, 342, 84],
  'history-empty': [historyEmpty, 240, 160],
  rest: [rest, 200, 160],
  login: [login, 342, 120],
  signup: [signup, 342, 120],
  error: [errorScene, 200, 120],
  offline: [offline, 200, 120],
  notfound: [notfound, 200, 140],
  class: [classScene, 342, 110],
} as const

export type SceneName = keyof typeof SCENES

/** 오늘 화면 응원 장면 단계: 0 아직 안 먹음 · 1 절반 전 · 2 절반 넘음 · 3 마지막 한 통 남음 (모두 정하면 오늘의 통이 없어 안 보임) */
export function cheerStageOf(eaten: number, made: number, left: number): 0 | 1 | 2 | 3 {
  if (made <= 0 || eaten <= 0) return 0
  if (left === 1) return 3
  return eaten * 2 < made ? 1 : 2
}

export function Scene({ name, className = '' }: { name: SceneName; className?: string }) {
  const [src, w, h] = SCENES[name]
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      className={`scene scene--${name} ${className}`.trim()}
      src={src}
      alt=""
      aria-hidden="true"
      width={w}
      height={h}
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}
