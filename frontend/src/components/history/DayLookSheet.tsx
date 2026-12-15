/**
 * 20 그날 기록 아래 창 (F-3): 그날 통 상태 + 사진 (기기 사진 + 내가 반에 남긴 사진). 보기만 함
 * - 사진은 누르면 크게 (기존 PhotoViewer). 반 사진은 P34를 fetch로 받아 그림
 */
import { useId, useState } from 'react'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Sheet } from '@/components/common/Sheet'
import { StatusChip } from '@/components/common/StatusChip'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { PhotoViewer } from '@/components/photo/PhotoViewer'
import type { ChallengePhoto } from '@/domain/challenge/types'
import { useChallengePhotoBlob } from '@/hooks/useChallenge'
import type { DayContainers } from '@/hooks/useHistory'
import type { PhotoRecord } from '@/services/device/photoTypes'
import '@/pages/challenge/challenge.css'
import { formatDate } from '@/utils/kstDate'

interface DayLookSheetProps {
  open: boolean
  date: string | null
  /** 그날 통 (P05). 아직 못 받았으면 null */
  containers: DayContainers | null
  failed: boolean
  devicePhotos: ReadonlyMap<string, PhotoRecord>
  /** 그날 내가 반에 남긴 사진 (기기에 같은 통 사진이 있으면 뺀 것) */
  classPhotos: readonly { challengeId: number; photo: ChallengePhoto }[]
  onClose: () => void
}

export function DayLookSheet({ open, date, containers, failed, devicePhotos, classPhotos, onClose }: DayLookSheetProps) {
  const titleId = useId()
  const [viewing, setViewing] = useState<{ blob: Blob; alt: string } | null>(null)
  const rows = containers ?? []
  const eaten = rows.filter((c) => c.status === 'EATEN').length
  const own = rows.filter((c) => devicePhotos.has(`${c.planId}:${c.containerId}`))
  const total = own.length + classPhotos.length

  return (
    <>
      <Sheet open={open} onDismiss={onClose} labelledBy={titleId} className="day-record history-day-sheet">
        <h2 className="sheet__title" id={titleId}>
          {date ? `${formatDate(date)} 기록` : ''}
        </h2>
        {failed ? (
          <p className="t-body1" role="alert">
            그날 기록을 못 불러왔어요. 잠시 뒤 다시 눌러 주세요.
          </p>
        ) : containers === null ? (
          <p className="t-body2 t-sub" role="status" aria-busy="true">
            불러오는 중이에요
          </p>
        ) : (
          <>
            <p className="t-body2 t-sub">{`${rows.length}통 중 ${eaten}통 먹음`}</p>
            <div className="day-record__list" role="list">
              {rows.map((r) => (
                <div className="day-record__row" role="listitem" key={`${r.planId}:${r.containerId}`}>
                  {r.menuName && (
                    <MenuThumb
                      size={40}
                      menu={{ kind: 'MY_MENU', recipeId: null, recipeVersion: null, name: r.menuName, myMenuId: null, imageKey: r.menuImageKey ?? null }}
                    />
                  )}
                  <span className="day-record__name">
                    {r.containerId}번째 통{r.menuName ? ` · ${r.menuName}` : ''}
                  </span>
                  <StatusChip status={r.status} />
                </div>
              ))}
            </div>
            <h3 className="t-h3 history-day-sheet__photos">사진</h3>
            {total === 0 ? (
              <p className="t-body2 t-sub">이날 남긴 사진이 없어요.</p>
            ) : (
              <ul className="photo-grid" aria-label="그날 사진">
                {own.map((c) => {
                  const rec = devicePhotos.get(`${c.planId}:${c.containerId}`) as PhotoRecord
                  const alt = `${c.containerId}번째 통${c.menuName ? `, ${c.menuName}` : ''}, 내가 남긴 사진`
                  return (
                    <li key={rec.key}>
                      <button type="button" className="photo-cell" aria-label={`${alt}, 크게 보기`} onClick={() => setViewing({ blob: rec.blob, alt })}>
                        <PhotoImage blob={rec.blob} alt="" className="photo-cell__img" width={120} height={120} />
                      </button>
                    </li>
                  )
                })}
                {classPhotos.map(({ challengeId, photo }) => (
                  <li key={`c${photo.photoId}`}>
                    <ClassPhotoCell challengeId={challengeId} photo={photo} onOpen={(blob, alt) => setViewing({ blob, alt })} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <div className="sheet__actions">
          <button type="button" className="btn btn-text" data-sheet-close>
            닫기
          </button>
        </div>
      </Sheet>
      <PhotoViewer photo={viewing ? { blob: viewing.blob } : null} alt={viewing?.alt ?? ''} caption={viewing?.alt ?? ''} onClose={() => setViewing(null)} />
    </>
  )
}

function ClassPhotoCell({ challengeId, photo, onOpen }: { challengeId: number; photo: ChallengePhoto; onOpen: (blob: Blob, alt: string) => void }) {
  const query = useChallengePhotoBlob(challengeId, photo.photoId)
  const alt = `${photo.mealDayOrder}번째 통${photo.menuName ? `, ${photo.menuName}` : ''}, 반에 남긴 사진`
  if (query.data) {
    const blob = query.data
    return (
      <button type="button" className="photo-cell" aria-label={`${alt}, 크게 보기`} onClick={() => onOpen(blob, alt)}>
        <PhotoImage blob={blob} alt="" className="photo-cell__img" width={120} height={120} />
      </button>
    )
  }
  return (
    <div className="photo-cell is-empty" aria-busy={query.isPending || undefined}>
      <span className="photo-cell__name">{query.isError ? '못 불러왔어요' : '불러오는 중'}</span>
    </div>
  )
}
