/**
 * 28 먹음 사진 아래 창 (챌린지 판 "먹음", 10 · 13에서 열림, 결정 C-6 · C-8 · D-66)
 * - 챌린지 판의 "먹음"은 사진이 있어야 남겨짐. 사진 고르기 → "먹음으로 남기기" 두 번 누르기
 * - 연결됐을 때만 보냄: 끊겼으면 "연결되면 다시 눌러 주세요" (기록하지 않음, 창은 그대로 열려 있어 사진도 그대로)
 * - 닫으면 아무것도 남기지 않음 (먹음도 기록되지 않음)
 */
import { useId, useState } from 'react'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Sheet } from '@/components/common/Sheet'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { menuNameOf } from '@/domain/plan/status'
import type { ContainerMenu } from '@/domain/plan/types'
import { useEatenWithPhoto, type EatenPhotoInput } from '@/hooks/useEatenPhoto'
import { pickImageFile } from '@/services/device/pickFile'
import { PHOTO_MESSAGES, PhotoError, shrinkPhoto, type ShrunkPhoto } from '@/services/device/photoResize'
import type { ApiErrorCode } from '@/services/api/errors'
import './challengeSheet.css'

export interface EatenPhotoTarget {
  planId: number
  containerId: number
  menu?: ContainerMenu | null
}

interface EatenPhotoSheetProps {
  open: boolean
  target: EatenPhotoTarget | null
  method: EatenPhotoInput['method']
  screenOpenedAt?: string | null
  /** attach: 이미 먹음인 통에 사진만 올림 ("반에 사진 올리기", 먹음은 이미 반에 셈) */
  mode?: 'eat' | 'attach'
  /** 같은 화면에 이 창이 둘 이상이면 서로 다른 id (중복 id 방지) */
  sheetId?: string
  /** 먹음 + 사진이 서버에 남겨진 뒤 */
  onDone: (target: EatenPhotoTarget) => void
  /** 서버가 거절한 코드를 알림 (예: ALL_CONTAINERS_CHECKED면 부모가 12를 열 수 있음). true를 돌려주면 이 창은 알림 없이 닫힘 */
  onRejected?: (code: ApiErrorCode | null) => boolean
  onClose: () => void
}

export function EatenPhotoSheet({ open, target, method, screenOpenedAt, mode = 'eat', sheetId = 'sheet-eaten-photo', onDone, onRejected, onClose }: EatenPhotoSheetProps) {
  const titleId = useId()
  const submit = useEatenWithPhoto()
  const [photo, setPhoto] = useState<ShrunkPhoto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  // 창을 연 때의 통 (닫히는 0.25초 동안 제목이 바뀌지 않게)
  const [shown, setShown] = useState<EatenPhotoTarget | null>(target)

  // 창이 열릴 때마다 처음 모습으로 (렌더 중에 앞 값과 비교해 맞춤)
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setShown(target)
      setPhoto(null)
      setError(null)
      setSending(false)
    }
  }

  const attach = mode === 'attach'
  const name = shown ? `${shown.containerId}번째 통` : ''

  const choose = async () => {
    setError(null)
    const file = await pickImageFile()
    if (!file) return
    try {
      setPhoto(await shrinkPhoto(file))
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : PHOTO_MESSAGES.cannotOpen)
    }
  }

  const send = async () => {
    if (!shown || !photo || sending) return
    setSending(true)
    setError(null)
    const result = await submit({ planId: shown.planId, containerId: shown.containerId, photo, method, screenOpenedAt, attachOnly: attach })
    setSending(false)
    if (result.ok) {
      onDone(shown)
      return
    }
    if (onRejected?.(result.code)) return
    setError(result.message)
  }

  return (
    <Sheet open={open} onDismiss={() => !sending && onClose()} labelledBy={titleId} id={sheetId}>
      <h2 className="sheet__title sheet__title--thumb" id={titleId}>
        {shown && <MenuThumb menu={shown.menu} size={40} />}
        <span>
          {attach ? `${name} 반에 사진 올리기` : `${name} 먹음 사진`}
        </span>
      </h2>
      <p className="t-body1">
        {shown ? `${menuNameOf(shown.menu)} · ` : ''}
        {attach ? '먹음은 이미 반에 셈해져요. 사진만 올려요. 같은 반 친구에게 보여요.' : '챌린지에서는 먹은 통마다 사진을 남겨요. 같은 반 친구에게 보여요.'}
      </p>

      <div className="eaten-photo">
        {photo ? (
          <PhotoImage blob={photo.blob} alt={`${name} 먹음 사진 미리 보기`} className="eaten-photo__preview" width={120} height={120} />
        ) : (
          <div className="eaten-photo__empty" aria-hidden="true">
            <Icon name="camera" />
          </div>
        )}
        <button type="button" className="btn btn-secondary" onClick={() => void choose()} disabled={sending}>
          {photo ? '다른 사진 고르기' : '사진 고르기'}
        </button>
      </div>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      <div className="sheet__actions">
        <button type="button" className="btn btn-primary" onClick={() => void send()} disabled={!photo || sending} aria-busy={sending || undefined}>
          {sending ? (attach ? '올리는 중이에요' : '남기는 중이에요') : attach ? '반에 올리기' : '먹음으로 남기기'}
        </button>
        {!photo && <p className="t-body2 t-sub t-center">사진을 먼저 골라 주세요</p>}
        <button type="button" className="btn btn-text" data-sheet-close disabled={sending}>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
