import { Icon } from './Icon'

/** 보관 방법 확인 칩. 내 메뉴는 늘 "확인 안 됨" (공식 자료로 확인한 레시피만 ok) */
export function StorageChip({ ok = false }: { ok?: boolean }) {
  return (
    <mp-storage-chip>
      <span className={`storage-chip storage-chip--${ok ? 'ok' : 'unknown'}`}>
        <Icon name={ok ? 'circleCheck' : 'circle'} />
        {ok ? '보관 방법 확인됨' : '보관 방법 확인 안 됨'}
      </span>
    </mp-storage-chip>
  )
}
