/**
 * 통 칸 줄 (프로토타입 <mp-box-strip>). 칸 = 만든 통 수, 15통 이상이면 두 줄
 * - 먹음으로 바뀐 칸은 차오름(is-filling), 먹음에서 빠진 칸은 빠짐(is-draining) 움직임
 * - 꾸밈이라 화면 읽기는 건너뜀 (요약 카드가 같은 내용을 글자로 말함)
 */
import { useState } from 'react'
import { STATUS_CLASS } from '@/domain/plan/status'
import type { ContainerStatus } from '@/domain/plan/types'
import { Icon } from './Icon'

const TWO_ROWS_FROM = 15

export interface BoxCell {
  key: number
  status: ContainerStatus
}

export function BoxStrip({ cells }: { cells: readonly BoxCell[] }) {
  // 앞 그림 값 (칸 모양이 바뀐 때만 새로 씀: 다른 까닭의 다시 그리기에 움직임이 끊기지 않게)
  const sig = cells.map((c) => `${c.key}:${c.status}`).join(',')
  const [shown, setShown] = useState<{ sig: string; cells: readonly BoxCell[]; before: Map<number, ContainerStatus> | null }>({
    sig,
    cells,
    before: null,
  })
  if (shown.sig !== sig) setShown({ sig, cells, before: new Map(shown.cells.map((c) => [c.key, c.status])) })
  const before = shown.before
  const n = cells.length
  const cols = n >= TWO_ROWS_FROM ? Math.ceil(n / 2) : Math.max(n, 1)
  return (
    <mp-box-strip>
      <div className="box-strip" style={{ ['--cols' as string]: cols }} aria-hidden="true">
        {cells.map((c) => {
          const was = before?.get(c.key)
          let cls = `box box--${STATUS_CLASS[c.status]}`
          if (was !== undefined && was !== c.status) {
            if (c.status === 'EATEN') cls += ' is-filling'
            else if (was === 'EATEN') cls += ' is-draining'
          }
          return (
            <span key={c.key} className={cls}>
              {c.status === 'EATEN' && <Icon name="check" />}
              {c.status === 'NOT_EATEN' && <Icon name="minus" />}
            </span>
          )
        })}
      </div>
    </mp-box-strip>
  )
}
