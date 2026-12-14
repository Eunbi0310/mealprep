/**
 * 그날 기록 아래 창 (프로토타입 MP.openDayRecord, 02 · 13 같은 규칙)
 * - 기록 있는 지난 날(오늘 포함)을 누르면 그날 체크한 통 목록. 보기만 함 (고치기는 13 통 줄)
 * - onJump가 있으면 "통 목록에서 보기" 단추 (13)
 */
import { useId } from 'react'
import type { ContainerStatus } from '@/domain/plan/types'
import { formatDate } from '@/utils/kstDate'
import { Sheet } from './Sheet'
import { StatusChip } from './StatusChip'

export interface DayRecord {
  containerId: number
  menuName: string
  status: ContainerStatus
}

interface DayRecordSheetProps {
  open: boolean
  date: string | null
  records: readonly DayRecord[]
  onClose: () => void
  onJump?: (date: string) => void
}

export function DayRecordSheet({ open, date, records, onClose, onJump }: DayRecordSheetProps) {
  const titleId = useId()
  return (
    <Sheet open={open} onDismiss={onClose} labelledBy={titleId} className="day-record">
      <h2 className="sheet__title" id={titleId}>
        {date ? `${formatDate(date)} 기록` : ''}
      </h2>
      <p className="t-body2 t-sub">그날 체크한 통이에요.</p>
      <div className="day-record__list" role="list">
        {records.map((r) => (
          <div className="day-record__row" role="listitem" key={r.containerId}>
            <span className="day-record__name">
              {r.containerId}번째 통 · {r.menuName}
            </span>
            <StatusChip status={r.status} />
          </div>
        ))}
      </div>
      <div className="sheet__actions">
        {onJump && date && (
          <button
            type="button"
            className="btn btn-secondary day-record__jump"
            onClick={() => {
              onClose()
              onJump(date)
            }}
          >
            통 목록에서 보기
          </button>
        )}
        <button type="button" className="btn btn-text" data-sheet-close>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
