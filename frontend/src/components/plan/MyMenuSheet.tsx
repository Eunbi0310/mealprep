/**
 * 09 내 메뉴 이름 적기 아래 창 (UFR-PREP-130, uiux 4-9)
 * - 이 서비스에서 글을 쓰는 칸은 이것 하나. 앞뒤 빈칸 뺀 1 ~ 20자 (P07 범위)
 * - 건강 정보 안내는 입력칸 바로 아래 늘 보임 (지우거나 접을 수 없음, PRD 8.8 R4 · NFR-S1)
 * - 빈 이름: "메뉴 이름을 한 글자 이상 적어 주세요" / 21자째: 더 써지지 않고 "20자까지 적을 수 있어요"
 * - 그림 고르기 12개(G-4): 안 골라도 저장됨(첫 글자). 고른 열쇠는 이름과 함께 P07로 보냄
 * - 저장 = P07 바로 보냄. 끊김 · 5xx면 "저장하지 못했어요. 다시 눌러 주세요" (적은 이름은 칸에 그대로, 같은 멱등 키)
 */
import { useId, useRef, useState, type FormEvent } from 'react'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Sheet } from '@/components/common/Sheet'
import { PicturePicker } from './PicturePicker'
import { MY_MENU_NAME_RANGE } from '@/config/planDefaults'
import { charCount, clipMenuName, menuNameMaxText, validateMenuName } from '@/domain/plan/planDraft'
import type { MyMenuSummary } from '@/domain/plan/types'
import { useAddMyMenu } from '@/hooks/usePlanCreation'
import { ApiError } from '@/services/api/errors'
import { replayClass } from '@/utils/motion'

const SAVE_FAILED = '저장하지 못했어요. 다시 눌러 주세요'
const SHAKE_MS = 250

interface MyMenuSheetProps {
  open: boolean
  planId: number
  onSaved: (menu: MyMenuSummary) => void
  onDismiss: () => void
  /** 이 판이 챌린지에 묶였는지 (P01 challengeBound). 아직 모르면 null → 반에 보이는 쪽 안내 (D-85) */
  challengeBound?: boolean | null
}

export function MyMenuSheet({ open, planId, onSaved, onDismiss, challengeBound = null }: MyMenuSheetProps) {
  const titleId = useId()
  const inputId = useId()
  const helpId = useId()
  const errId = useId()
  const range = MY_MENU_NAME_RANGE
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [imageKey, setImageKey] = useState<string | null>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const addMyMenu = useAddMyMenu(planId)

  const fail = (msg: string) => {
    setError(msg)
    replayClass(fieldRef.current, 'is-shake', SHAKE_MS)
    inputRef.current?.focus()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (addMyMenu.isPending) return
    const bad = validateMenuName(value, range)
    if (bad) {
      fail(bad)
      return
    }
    const name = value.trim()
    addMyMenu.mutate(
      { name, imageKey },
      {
        onSuccess: (res) => {
          setValue('')
          setImageKey(null)
          setError(null)
          onSaved({ myMenuId: res.myMenuId, name: res.name, imageKey: res.imageKey ?? imageKey })
        },
        onError: (err) => {
          const api = err instanceof ApiError ? err : null
          fail(api && !api.isRetryable && api.status !== 401 && api.message ? api.message : SAVE_FAILED)
        },
      },
    )
  }

  const trimmed = value.trim()
  return (
    <Sheet
      open={open}
      onDismiss={onDismiss}
      onClosed={() => {
        setError(null)
        setImageKey(null)
      }}
      labelledBy={titleId}
      className="mine-sheet"
    >
      <form onSubmit={onSubmit} noValidate>
        <h2 className="sheet__title" id={titleId}>
          <label htmlFor={inputId}>내 메뉴 이름</label>
        </h2>
        <div className="name-row">
          <MenuThumb
            size={40}
            menu={
              trimmed
                ? { kind: 'MY_MENU', recipeId: null, recipeVersion: null, name: trimmed, myMenuId: null, imageKey }
                : null
            }
          />
          <div className={`field${error ? ' is-error' : ''}`} ref={fieldRef}>
            <input
              id={inputId}
              ref={inputRef}
              name="menuName"
              autoComplete="off"
              enterKeyHint="done"
              value={value}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${helpId} ${errId}`}
              onChange={(e) => {
                const clipped = clipMenuName(e.target.value, range)
                setValue(clipped.value)
                if (clipped.cut) fail(menuNameMaxText(range))
                else if (error) setError(null)
              }}
            />
            <span className="field-count" aria-hidden="true">
              {Math.min(charCount(value), range.max)}/{range.max}
            </span>
          </div>
        </div>
        <PicturePicker value={imageKey} onChange={setImageKey} />
        <div className="field-help" id={helpId}>
          <Icon name="info" size={16} />
          <div>
            <p>질환·알레르기 같은 건강 정보는 적지 않아요.</p>
            <p>{challengeBound === false ? '지금은 나만 봐요. 반 챌린지에 참여하면 반에도 보여요.' : '챌린지 반에도 보여요.'}</p>
            <p>보관 방법은 "확인 안 됨"으로 보여요.</p>
          </div>
        </div>
        <p className="error-text" id={errId} role="alert">
          {error && (
            <>
              <Icon name="alert" />
              <span>{error}</span>
            </>
          )}
        </p>
        <div className="sheet__actions">
          <button type="submit" className={`btn btn-primary${addMyMenu.isPending ? ' is-busy' : ''}`}>
            저장
          </button>
        </div>
      </form>
    </Sheet>
  )
}
