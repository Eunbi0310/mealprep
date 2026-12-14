import { STATUS_CLASS, STATUS_ICON, STATUS_LABEL } from '@/domain/plan/status'
import type { ContainerStatus } from '@/domain/plan/types'
import { Icon } from './Icon'

/** 통 상태 칩 (아이콘 + 글자, 색만으로 구분하지 않음). swapped = [v1.1] 바꿔 먹음 */
export function StatusChip({ status, swapped = false }: { status: ContainerStatus; swapped?: boolean }) {
  return (
    <mp-status-chip>
      <span className={`status-chip status-chip--${STATUS_CLASS[status]}`}>
        <Icon name={swapped ? 'swap' : STATUS_ICON[status]} />
        {STATUS_LABEL[status]}
        {swapped ? ' · 바꿔 먹음' : ''}
      </span>
    </mp-status-chip>
  )
}
