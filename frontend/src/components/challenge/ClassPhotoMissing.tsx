/**
 * "반에 사진 올리기" 줄 (H-1)
 * - 챌린지에 연결된 판에서 먹음인데 반에 사진이 없고, 이 기기에도 그 통 사진이 없는 통마다 한 줄
 * - 사진은 안 올려도 먹음은 반에 셈해짐. 누르면 사진만 붙이는 아래 창(EatenPhotoSheet attach)이 열림
 * - 기기에 사진이 있는 통은 자동으로 올라가므로 여기엔 나오지 않음. 단 서버가 자동 올리기를 4xx로 거절한 통은 나옴
 *   (다른 사진으로 올릴 수 있게)
 */
import { useState, useSyncExternalStore } from 'react'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { useFeedback } from '@/components/common/feedbackContext'
import { missingPhotosOf } from '@/domain/challenge/photoSync'
import { menuNameOf } from '@/domain/plan/status'
import type { TodayResponse } from '@/domain/plan/types'
import { usePlanPhotos } from '@/hooks/usePhotos'
import { useSessionSub } from '@/hooks/useSession'
import { isAutoRejected, rejectedSnapshot, subscribeRejected } from '@/services/challenge/photoSync'
import { EatenPhotoSheet, type EatenPhotoTarget } from './EatenPhotoSheet'
import './challengeSheet.css'

export function ClassPhotoMissing({ today }: { today: TodayResponse | null }) {
  const sub = useSessionSub()
  const { toast, announce } = useFeedback()
  const planId = today?.plan?.planId ?? null
  const { photos, isLoading } = usePlanPhotos(planId)
  const [target, setTarget] = useState<EatenPhotoTarget | null>(null)
  const [open, setOpen] = useState(false)

  // 기기 사진을 다 읽은 뒤에 가림 (읽기 전에 보였다 사라지지 않게)
  useSyncExternalStore(subscribeRejected, rejectedSnapshot)
  const rejectedIds = new Set(
    (today?.plan?.containers ?? []).filter((c) => !!sub && planId !== null && isAutoRejected(sub, planId, c.containerId)).map((c) => c.containerId),
  )
  const items = isLoading ? [] : missingPhotosOf(today, [...photos.values()], sub, rejectedIds)

  return (
    <>
      {items.length > 0 && today?.plan && (
        <section className="class-photo-missing stack-s" aria-labelledby="classPhotoTitle">
          <h2 className="section-title" id="classPhotoTitle">
            반에 사진 올리기
          </h2>
          <p className="t-body2 t-sub">먹은 통은 이미 반에 셈해져요. 사진은 올리고 싶을 때 올려 주세요.</p>
          <div className="row-list card-list">
            {items.map((box) => (
              <button
                key={box.containerId}
                type="button"
                className="row-btn"
                aria-label={`${box.containerId}번째 통 ${menuNameOf(box.menu)}, 반에 사진 올리기`}
                onClick={() => {
                  setTarget({ planId: today.plan!.planId, containerId: box.containerId, menu: box.menu })
                  setOpen(true)
                }}
              >
                <MenuThumb menu={box.menu} size={40} />
                <span className="row-btn__label class-photo-missing__label">
                  <span className="t-h3">{box.containerId}번째 통</span>
                  <small>{menuNameOf(box.menu)}</small>
                </span>
                <span className="row-btn__right class-photo-missing__go" aria-hidden="true">
                  <Icon name="camera" /> 사진 올리기
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <EatenPhotoSheet
        open={open}
        target={target}
        method="CORRECTION"
        mode="attach"
        sheetId="sheet-attach-photo-missing"
        onDone={(t) => {
          setOpen(false)
          toast('반에 사진을 올렸어요')
          announce(`${t.containerId}번째 통 사진을 반에 올렸어요`)
        }}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
