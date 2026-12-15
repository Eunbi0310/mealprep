/**
 * 20 지난 판 카드 (F-3): 기간 · 먹은 통 수와 완료율 · 대표 사진(기기 사진 한 장). 누르면 17 판 결과 (보기만)
 */
import { Link } from 'react-router'
import { Icon } from '@/components/common/Icon'
import { MenuStack } from '@/components/common/MenuThumb'
import type { ContainerMenu } from '@/domain/plan/types'
import { PhotoImage } from '@/components/photo/PhotoImage'
import type { EndedPlan } from '@/services/api/historyService'
import { PATHS } from '@/router/screens'
import { formatDate } from '@/utils/kstDate'

function periodOf(plan: EndedPlan): string {
  const from = formatDate(plan.startDate, { weekday: false })
  return plan.endDate !== plan.startDate ? `${from} ~ ${formatDate(plan.endDate, { weekday: false })}` : from
}

/** 지난 판 메뉴를 그림 겹쳐 놓기 모양으로 (열쇠가 없으면 첫 글자, D-84). 응답에 menus가 없으면 이름만으로 */
function menusOf(plan: EndedPlan): ContainerMenu[] {
  const labels = plan.menus ?? plan.menuNames.map((name) => ({ name, imageKey: null }))
  return labels.map((m) => ({ kind: 'MY_MENU', recipeId: null, recipeVersion: null, name: m.name, myMenuId: null, imageKey: m.imageKey }))
}

export function EndedPlanCard({ plan, photo }: { plan: EndedPlan; photo: Blob | null }) {
  const rate = plan.madeCount > 0 ? Math.round((plan.eatenCount / plan.madeCount) * 100) : null
  const menus = plan.menuNames.join(', ')
  const summary = plan.madeCount > 0 ? `${plan.madeCount}통 중 ${plan.eatenCount}통 먹음${rate !== null ? ` (${rate}%)` : ''}` : '만든 통 수를 적지 않은 판'
  return (
    <Link
      className="ended-card card-press"
      to={`${PATHS.reviewResult}?planId=${plan.planId}`}
      state={{ navDir: 'forward' }}
      aria-label={`${periodOf(plan)}, ${summary}${menus ? `, ${menus}` : ''}, 판 결과 보기`}
    >
      <span className="ended-card__thumb" aria-hidden="true">
        {photo ? <PhotoImage blob={photo} alt="" className="ended-card__img" width={64} height={64} /> : <Icon name="camera" />}
      </span>
      <span className="ended-card__body" aria-hidden="true">
        <span className="ended-card__period t-h3">{periodOf(plan)}</span>
        <span className="t-body2">{summary}</span>
        {menus && (
          <span className="ended-card__menu-row">
            <MenuStack menus={menusOf(plan)} />
            <span className="t-body2 t-sub ended-card__menus">{menus}</span>
          </span>
        )}
      </span>
      <Icon name="chevronRight" />
    </Link>
  )
}

