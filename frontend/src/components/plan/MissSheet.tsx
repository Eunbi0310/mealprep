/**
 * 11 못 먹음 고르기 (아래 창, UFR-PREP-190). 10 "못 먹음"에서 열림, 누르기 2번 안에 끝남
 * - 줄 두 개: 못 먹었어요 / 상해서 버렸어요. 고르면 부모가 기기에 남기고 창을 닫음
 * - 까닭은 묻지 않음 (판 돌아보기 16에서 한 번만)
 */
import { useId } from 'react'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Sheet } from '@/components/common/Sheet'
import type { MissStatus } from '@/domain/plan/status'
import type { IconName } from '@/components/common/icons'
import type { ContainerMenu } from '@/domain/plan/types'
import './planSheets.css'

const MISS_ROWS: ReadonlyArray<{ status: MissStatus; icon: IconName; title: string; help: string }> = [
  { status: 'NOT_EATEN', icon: 'minus', title: '못 먹었어요', help: '약속이 생겼거나 손이 안 갔을 때' },
  { status: 'DISCARDED_SPOILED', icon: 'squareSlash', title: '상해서 버렸어요', help: '상태가 의심되어 버렸을 때' },
]

interface MissSheetProps {
  open: boolean
  containerId: number | null
  /** 오늘의 통 메뉴 (제목 왼쪽 40px 그림) */
  menu?: ContainerMenu | null
  onPick: (status: MissStatus) => void
  onClose: () => void
}

export function MissSheet({ open, containerId, menu, onPick, onClose }: MissSheetProps) {
  const titleId = useId()
  return (
    <Sheet open={open} onDismiss={onClose} labelledBy={titleId} id="sheet-miss">
      <h2 className="sheet__title sheet__title--thumb">
        <MenuThumb menu={menu} size={40} />
        <span id={titleId}>{containerId ?? ''}번째 통을 어떻게 남길까요?</span>
      </h2>
      <div className="row-list">
        {MISS_ROWS.map((row) => (
          <button key={row.status} type="button" className="row-btn" data-miss={row.status} onClick={() => onPick(row.status)}>
            <Icon name={row.icon} />
            <span className="row-btn__label">
              <span className="t-h3">{row.title}</span>
              <br />
              <span className="t-body2 t-sub">{row.help}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn btn-text" data-sheet-close>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
