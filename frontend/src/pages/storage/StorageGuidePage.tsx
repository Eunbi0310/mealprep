/**
 * 14 보관 안내 다시 보기 (UFR-PREP-155 · RCP-030, uiux 4-14)
 * - v1.0 (조건부 미통과, 기본): 공통 보관 안내 3줄(R04) + 이번 판 통마다 "보관 방법 확인 안 됨". 빈 화면 0개
 * - 같은 메뉴 통은 묶어서 한 번만 ("1 ~ 3번째 통 · 제육볶음"). 통 이름은 판 사본에 남긴 문구 (P2)
 * - 열람 기록(P13)은 부르지 않음 (조건부, D-30). 날짜 경고 0개
 * - 레시피안내가 멈추면 "지금은 볼 수 없어요" + 통 이름은 그대로 (NFR-RCP-020)
 */
import { AppHeader } from '@/components/common/AppHeader'
import { MenuThumb } from '@/components/common/MenuThumb'
import { StorageChip } from '@/components/common/StorageChip'
import { CommonStorageCard } from '@/components/plan/CommonStorageCard'
import { groupByMenu, numberRangeText } from '@/domain/plan/planDraft'
import { useTodayView } from '@/hooks/useToday'
import { PATHS } from '@/router/screens'
import '../containers/Containers.css'

const NO_MENU_NAME = '메뉴 안 붙임'

export default function StorageGuidePage() {
  const { today, isLoading } = useTodayView()
  const containers = today?.plan?.containers ?? []
  const groups = groupByMenu(containers, NO_MENU_NAME)

  return (
    <>
      <AppHeader title="보관 안내" back="history" historyFallback={PATHS.today} />
      <main id="main" className="page stack-xxl">
        <p className="t-body2 t-sub">공식 자료에서 확인한 문구만 보여 드려요.</p>
        <CommonStorageCard title="공통 보관 안내" />
        <section aria-labelledby="boxes-title" aria-busy={isLoading || undefined}>
          <h2 className="group-title" id="boxes-title">
            이번 판 통
          </h2>
          {groups.length > 0 ? (
            <ul className="group-list card-list">
              {groups.map((g) => (
                <li key={g.key}>
                  <MenuThumb size={40} menu={g.menu} />
                  <div className="group-body">
                    <p className="group-name">
                      {numberRangeText(g.ids)}번째 통 · {g.name}
                    </p>
                    <StorageChip />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            !isLoading && <p className="t-body2 t-sub">이번 판에 적은 통이 아직 없어요.</p>
          )}
        </section>
      </main>
    </>
  )
}
