/**
 * 08 만든 통 기록 (UFR-PREP-150 · 155 · 130 입구, uiux 4-8)
 * - 통 수: 03 확정 통 수가 미리 채워짐. 범위 밖이면 받지 않음. 안내와 달라도 그대로 받음
 * - 통 칸: 통 수만큼. 누르면 메뉴 고르기 아래 창 (내 메뉴 · "+ 내 메뉴 이름 적기" → 09). 내 메뉴 통은 "보관 방법 확인 안 됨"
 * - 공통 보관 안내 3줄 (R04, 레시피안내가 멈춰도 통 기록은 그대로)
 * - "다 담았어요": 기기에 먼저 남기고 보낼 목록 → "통 n개를 기록했어요" → 10 오늘
 * - "나중에 적을게요": 적던 값은 기기에 두고 10 (10 상태 B "만든 통 수 적기" 입구)
 * - 통 기록 전 판이 없으면(이미 기록함 · 판 없음) 10 오늘로
 */
import { useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { Icon } from '@/components/common/Icon'
import { MenuThumb } from '@/components/common/MenuThumb'
import { Stepper } from '@/components/common/Stepper'
import { StorageChip } from '@/components/common/StorageChip'
import { CommonStorageCard } from '@/components/plan/CommonStorageCard'
import { MenuPickSheet, type MenuPickState } from '@/components/plan/MenuPickSheet'
import { MyMenuSheet } from '@/components/plan/MyMenuSheet'
import type { PictureChoice } from '@/components/common/menuImages'
import { rangeErrorText } from '@/domain/plan/containerCount'
import { asContainerMenu, mealDayOrderOf, numberRangeText } from '@/domain/plan/planDraft'
import type { SnapshotContainer } from '@/domain/plan/types'
import {
  useContainersPlan,
  usePlanGuideState,
  useRecordContainers,
  useAddMyMenu,
  type ContainersPlan,
} from '@/hooks/usePlanCreation'
import { PATHS } from '@/router/screens'
import { loadContainersForm, saveContainersForm, type ContainersForm, type MenuChoice } from '@/services/device/planDraft'
import type { PrepBody } from '@/types/api'
import './Containers.css'

export default function ContainersPage() {
  const state = useContainersPlan()
  if (state.kind === 'loading') {
    return (
      <main id="main" className="page" aria-busy="true">
        <p className="sr-only">불러오는 중</p>
      </main>
    )
  }
  if (state.kind !== 'ready') return <Navigate to={PATHS.today} replace />
  return <ContainersForm plan={state.plan} key={state.plan.planId} />
}

function clampCount(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function ContainersForm({ plan }: { plan: ContainersPlan }) {
  const navigate = useNavigate()
  const { showDone, announce } = useFeedback()
  const { ranges } = usePlanGuideState(true)
  const range = ranges.containerCount
  const record = useRecordContainers()

  const [form, setFormState] = useState<ContainersForm>(
    () =>
      loadContainersForm(plan.planId) ?? {
        planId: plan.planId,
        count: clampCount(plan.suggestedCount, range.min, range.max),
        menus: [],
        myMenus: [],
      },
  )
  const setForm = (next: ContainersForm) => {
    setFormState(next)
    saveContainersForm(next)
  }
  const [countError, setCountError] = useState<string | null>(null)
  const [pick, setPick] = useState<MenuPickState | null>(null)
  const [pickOpen, setPickOpen] = useState(false)
  const [mineOpen, setMineOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const addPicture = useAddMyMenu(plan.planId)

  const myMenus: MenuChoice[] = useMemo(() => {
    const seen = new Map<number, MenuChoice>()
    for (const m of [...plan.myMenus, ...form.myMenus])
      seen.set(m.myMenuId, { myMenuId: m.myMenuId, name: m.name, imageKey: m.imageKey ?? null })
    return [...seen.values()]
  }, [plan.myMenus, form.myMenus])

  const menuAt = (i: number): MenuChoice | null => (i < form.count ? (form.menus[i] ?? null) : null)
  const boxes = Array.from({ length: form.count }, (_, i) => i + 1)

  // 내 메뉴 통 줄: "3번 통 · 엄마표 제육 · 보관 방법 확인 안 됨"
  const mineGroups = useMemo(() => {
    const groups = new Map<number, { name: string; nos: number[] }>()
    form.menus.forEach((m, i) => {
      if (!m || i >= form.count) return
      const g = groups.get(m.myMenuId) ?? { name: m.name, nos: [] }
      g.nos.push(i + 1)
      groups.set(m.myMenuId, g)
    })
    return [...groups.values()]
  }, [form.menus, form.count])

  const onCount = (n: number) => {
    setCountError(null)
    setForm({ ...form, count: n, menus: form.menus.slice(0, n) })
  }

  const openBox = (no: number) => {
    setPick({ box: no, menu: null })
    setPickOpen(true)
  }

  // 그림 메뉴 6개: 같은 이름 · 같은 그림으로 이미 만든 내 메뉴가 있으면 그것을 씀, 없으면 P07로 이름 + 열쇠를 저장
  const onPickPicture = (choice: PictureChoice) => {
    if (addPicture.isPending) return
    const existing = myMenus.find((m) => m.name === choice.label && m.imageKey === choice.key)
    if (existing) {
      setPick((p) => (p ? { ...p, menu: existing } : p))
      return
    }
    addPicture.mutate(
      { name: choice.label, imageKey: choice.key },
      {
        onSuccess: (res) => {
          const saved = { myMenuId: res.myMenuId, name: res.name, imageKey: res.imageKey ?? choice.key }
          setForm({ ...form, myMenus: [...form.myMenus.filter((m) => m.myMenuId !== saved.myMenuId), saved] })
          setPick((p) => (p ? { ...p, menu: saved } : p))
        },
        onError: () => announce('저장하지 못했어요. 다시 눌러 주세요'),
      },
    )
  }

  const onApply = (nos: number[]) => {
    if (!pick?.menu) return
    const menus = [...form.menus]
    for (const no of nos) menus[no - 1] = pick.menu
    for (let i = 0; i < form.count; i += 1) if (menus[i] === undefined) menus[i] = null
    setForm({ ...form, menus })
    setPickOpen(false)
    if (nos.length) announce(`${numberRangeText(nos)}번 통에 붙였어요 · ${pick.menu.name}`)
  }

  const onDone = async () => {
    const n = form.count
    if (!Number.isInteger(n) || n < range.min || n > range.max) {
      setCountError(rangeErrorText(range))
      return
    }
    if (busy) return
    setBusy(true)
    const dayCount = plan.mealDates.length
    const body: PrepBody<'recordContainers'> = {
      containerCount: n,
      containers: boxes.map((no) => {
        const m = menuAt(no - 1)
        return { containerId: no, mealDayOrder: mealDayOrderOf(no, dayCount), menu: m ? { myMenuId: m.myMenuId } : null }
      }),
    }
    const view: SnapshotContainer[] = boxes.map((no) => ({
      containerId: no,
      mealDayOrder: mealDayOrderOf(no, dayCount),
      status: 'UNDECIDED',
      challengePhotoId: null,
      checkedDate: null,
      menu: asContainerMenu(menuAt(no - 1)),
    }))
    await record(plan.planId, body, view)
    showDone(`통 ${n}개를 기록했어요`, () => navigate(PATHS.today, { state: { navDir: 'forward' } }))
  }

  return (
    <>
      <main id="main" className="page stack-xxl">
        <section className="stack-s top-line">
          <p className="t-body2 t-sub">이번 판 · 먹을 날 {plan.mealDates.length}일</p>
          <h1 className="t-h1">다 담았나요?</h1>
          <p className="t-body1">만든 통 수를 적어 주세요.</p>
        </section>
        <section className="card-hero" aria-label="만든 통 수">
          <Stepper
            label="만든 통 수"
            min={range.min}
            max={range.max}
            value={form.count}
            onChange={onCount}
            unit="통"
            rangeText={`안내 ${plan.suggestedCount}통 · 다르게 적어도 돼요`}
            errorText={rangeErrorText(range)}
            error={countError}
          />
        </section>
        <section aria-labelledby="menu-title">
          <h2 className="sec-title" id="menu-title">
            <Icon name="utensils" size={20} />
            통마다 메뉴 붙이기 <small>(안 해도 돼요)</small>
          </h2>
          <div className="box-grid">
            {boxes.map((no) => {
              const m = menuAt(no - 1)
              return (
                <button
                  type="button"
                  className={`box-btn press-92${m ? ' has-menu' : ''}`}
                  key={no}
                  onClick={() => openBox(no)}
                >
                  <span className="sr-only">{`${no}번 통, ${m ? `${m.name}, 메뉴 바꾸기` : '메뉴 붙이기'}`}</span>
                  {m ? (
                    <MenuThumb size={40} menu={asContainerMenu(m)} />
                  ) : (
                    <span className="box-btn__slot" aria-hidden="true">
                      <Icon name="plus" />
                    </span>
                  )}
                  <span className="box-btn__no" aria-hidden="true">
                    {no}
                  </span>
                  {m && (
                    <span className="box-btn__menu" aria-hidden="true">
                      {m.name}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {mineGroups.length > 0 && (
            <div className="mine-notes">
              {mineGroups.map((g) => (
                <p className="mine-note" key={g.name + g.nos.join()}>
                  <span>
                    {numberRangeText(g.nos)}번 통 · {g.name}
                  </span>
                  <StorageChip />
                </p>
              ))}
            </div>
          )}
          <button
            type="button"
            className="add-mine"
            onClick={() => {
              setPick(null)
              setMineOpen(true)
            }}
          >
            <Icon name="pencil" size={20} />
            내 메뉴 이름 적기
          </button>
        </section>
        <hr className="divider" />
        <CommonStorageCard title="보관할 때 함께 봐 주세요" />
      </main>
      <BottomCta>
        <button type="button" className={`btn btn-primary${busy ? ' is-busy' : ''}`} onClick={() => void onDone()}>
          다 담았어요
        </button>
        <button type="button" className="btn btn-text" onClick={() => navigate(PATHS.today, { state: { navDir: 'forward' } })}>
          나중에 적을게요
        </button>
      </BottomCta>
      <MenuPickSheet
        open={pickOpen}
        state={pick}
        myMenus={myMenus}
        count={form.count}
        assigned={boxes.map((no) => menuAt(no - 1))}
        onPickMenu={(menu) => setPick((p) => (p ? { ...p, menu } : p))}
        onPickPicture={onPickPicture}
        pictureBusy={addPicture.isPending}
        onAddMine={() => {
          setPickOpen(false)
          setMineOpen(true)
        }}
        onApply={onApply}
        onDismiss={() => setPickOpen(false)}
      />
      <MyMenuSheet
        open={mineOpen}
        planId={plan.planId}
        challengeBound={plan.challengeBound}
        onDismiss={() => setMineOpen(false)}
        onSaved={(saved) => {
          const choice = { myMenuId: saved.myMenuId, name: saved.name, imageKey: saved.imageKey ?? null }
          setForm({ ...form, myMenus: [...form.myMenus.filter((m) => m.myMenuId !== saved.myMenuId), saved] })
          setMineOpen(false)
          // 저장한 메뉴로 붙일 통 고르기를 이어서 (통 칸에서 왔으면 그 통, 아니면 첫 빈 통 기준)
          const firstEmpty = boxes.find((no) => !menuAt(no - 1)) ?? 1
          setPick((p) => ({ box: p?.box ?? firstEmpty, menu: choice }))
          setPickOpen(true)
        }}
      />
    </>
  )
}
