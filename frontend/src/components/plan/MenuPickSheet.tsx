/**
 * 08 안 메뉴 고르기 아래 창 (화면 번호 없음, uiux 4-8 통 칸)
 * - 1단계: 그림 메뉴 6개(G-4) + 내 메뉴 목록(메뉴 그림 40px) + "내 메뉴 이름 적기"(→ 09). v1.0은 판 레시피 없음 (06 조건부)
 *   그림 메뉴를 누르면 이름 + 그림 열쇠를 P07로 보내 내 메뉴로 만든 뒤 2단계로 (보관 방법은 "확인 안 됨")
 * - 2단계: 같은 메뉴를 붙일 통을 원형 체크로 한 번에 (기본: 누른 통 + 아직 메뉴 없는 통 모두)
 */
import { useId, useState } from 'react'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { PICTURE_MENUS, type PictureChoice } from '@/components/common/menuImages'
import { Sheet } from '@/components/common/Sheet'
import { asContainerMenu } from '@/domain/plan/planDraft'
import type { MenuChoice } from '@/services/device/planDraft'

export interface MenuPickState {
  box: number
  /** 2단계에서 붙일 메뉴 (없으면 1단계) */
  menu: MenuChoice | null
}

interface MenuPickSheetProps {
  open: boolean
  state: MenuPickState | null
  myMenus: readonly MenuChoice[]
  count: number
  assigned: ReadonlyArray<MenuChoice | null>
  onPickMenu: (menu: MenuChoice) => void
  onAddMine: () => void
  /** 그림 메뉴 6개 중 하나를 누름 (P07 저장은 부른 쪽이 함) */
  onPickPicture: (choice: PictureChoice) => void
  /** 그림 메뉴를 저장하는 중 (다시 눌러도 한 번만) */
  pictureBusy?: boolean
  onApply: (boxes: number[]) => void
  onDismiss: () => void
}

function TargetList({
  state,
  count,
  assigned,
  onApply,
}: {
  state: MenuPickState & { menu: MenuChoice }
  count: number
  assigned: ReadonlyArray<MenuChoice | null>
  onApply: (boxes: number[]) => void
}) {
  const groupId = useId()
  const [checked, setChecked] = useState<Set<number>>(() => {
    const s = new Set<number>()
    for (let i = 1; i <= count; i += 1) if (i === state.box || !assigned[i - 1]) s.add(i)
    return s
  })
  const boxes = Array.from({ length: count }, (_, i) => i + 1)
  return (
    <div>
      <p className="t-body2 t-sub" id={groupId}>
        {state.menu.name}
      </p>
      <div className="stack-s target-list" role="group" aria-labelledby={groupId}>
        {boxes.map((no) => {
          const m = assigned[no - 1]
          return (
            <label className="check-row" key={no}>
              <input
                type="checkbox"
                checked={checked.has(no)}
                onChange={(e) => {
                  const next = new Set(checked)
                  if (e.target.checked) next.add(no)
                  else next.delete(no)
                  setChecked(next)
                }}
              />
              <span className="check-mark">
                <Icon name="check" />
              </span>
              <span>
                {no}번 통{m ? ` · ${m.name}` : ''}
              </span>
            </label>
          )
        })}
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn btn-primary" onClick={() => onApply([...checked].sort((a, b) => a - b))}>
          붙이기
        </button>
      </div>
    </div>
  )
}

export function MenuPickSheet({
  open,
  state,
  myMenus,
  count,
  assigned,
  onPickMenu,
  onAddMine,
  onPickPicture,
  pictureBusy = false,
  onApply,
  onDismiss,
}: MenuPickSheetProps) {
  const titleId = useId()
  const step2 = state?.menu ? (state as MenuPickState & { menu: MenuChoice }) : null
  return (
    <Sheet open={open} onDismiss={onDismiss} labelledBy={titleId} className="menu-sheet">
      <h2 className="sheet__title" id={titleId}>
        {step2 ? '같은 메뉴를 붙일 통' : state ? `${state.box}번 통 메뉴 고르기` : ''}
      </h2>
      {step2 ? (
        <TargetList
          key={`${step2.box}|${step2.menu.myMenuId}`}
          state={step2}
          count={count}
          assigned={assigned}
          onApply={onApply}
        />
      ) : (
        <div className="row-list">
          <p className="group-title">그림 메뉴</p>
          <div className="pic-menu-grid">
            {PICTURE_MENUS.map((p) => (
              <button
                type="button"
                className="pic-menu press-92"
                key={p.key}
                disabled={pictureBusy}
                onClick={() => onPickPicture(p)}
              >
                <MenuThumb size={64} menu={{ kind: 'MY_MENU', recipeId: null, recipeVersion: null, name: p.label, myMenuId: null, imageKey: p.key }} />
                <span className="pic-menu__name">{p.label}</span>
              </button>
            ))}
          </div>
          {myMenus.length > 0 && <p className="group-title">내 메뉴</p>}
          {myMenus.map((m) => (
            <button type="button" className="row-btn" key={m.myMenuId} onClick={() => onPickMenu(m)}>
              <MenuThumb size={40} menu={asContainerMenu(m)} />
              <span className="row-btn__label">{m.name}</span>
              <Icon name="chevronRight" />
            </button>
          ))}
          <button type="button" className="row-btn" onClick={onAddMine}>
            <Icon name="plus" />
            <span className="row-btn__label">내 메뉴 이름 적기</span>
          </button>
        </div>
      )}
      <div className="sheet__actions sheet__actions--close">
        <button type="button" className="btn btn-text" data-sheet-close>
          닫기
        </button>
      </div>
    </Sheet>
  )
}
