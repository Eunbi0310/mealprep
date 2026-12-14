# 프론트엔드 공통 부품 사용법 (Phase 2 / Step 2 1차)

- 작성: 데브-프론트 / 작성일: 2026-12-12  
- 대상: 다음 화면 차례(01 ~ 09, 14 ~ 22)를 만드는 팀원  
- 원칙: 프로토타입 `docs/plan/design/uiux/prototype/common.js`의 부품을 React로 옮김. 태그 이름(`mp-*`, `app-*`)과  
  CSS 클래스는 그대로 두어 `src/styles/components.css`(프로토타입 common.css 사본)를 고치지 않고 씀  
- 가져오기: `import { AppHeader, Sheet, Stepper, useFeedback } from '@/components/common'`

## 1. 화면 틀

| 부품 | 위치 | 쓰는 곳 | 요점 |
|------|------|---------|------|
| TabLayout | layouts/TabLayout.tsx | 10 · 13 · 20 · 21 | 아래 탭 + `body.has-tabbar`. 위 줄·`<main id="main">`은 화면이 그림 |
| StepLayout | layouts/StepLayout.tsx | 아래 탭 없는 화면 | 건너뛰기 링크만. 화면 넘김 움직임 |
| useNavAnimation | layouts/useNavAnimation.ts | 두 틀 안 | `state: { navDir }` (forward · back · fade) |
| BottomCta | common/BottomCta.tsx | 단계 화면 | 아래 고정 버튼. `body.has-cta(-2)` 저절로 붙임 |

- 화면 부품은 `router/index.tsx`의 `SCREEN_ELEMENTS`에 이름으로 넣음 (없으면 자리표시 화면)

## 2. 공통 부품 (components/common)

| 부품 | 프로토타입 | 속성 요점 |
|------|-----------|-----------|
| AppHeader | `<app-header>` | `title` `big` `back`(경로 · 'history') `step` `showDate` `pendingStale`(칩 수) `right` |
| TabBar | `<app-tabbar>` | 속성 없음. 경로로 고른 탭을 앎. 탭 목록은 `tabs.ts`의 `TABS` |
| Sheet | `dialog.sheet` | `open` `onDismiss` `onClosed` `labelledBy`. 밖·Esc·밀기·`data-sheet-close` = onDismiss |
| useFeedback | MP.toast · announce · showDone | `toast(글, { actionText, onAction })` `announce` `showDone` |
| Stepper | `<mp-stepper>` | `label` `min` `max` `value` `onChange` `unit` `rangeText` `errorText` `validate` `error` |
| Icon · IconMark | MP.icon · `<mp-icon>` | `name`(icons.ts 32개) `size` 16·20·24·28·32. IconMark는 `badge` 32·40 `tone` |
| StatusChip | `<mp-status-chip>` | `status`(ContainerStatus) `swapped`([v1.1]) |
| StorageChip | `<mp-storage-chip>` | `ok`. 내 메뉴는 늘 "확인 안 됨" |
| BoxStrip | `<mp-box-strip>` | `cells=[{ key, status }]`. 먹음으로 바뀐 칸 차오름, 빠진 칸 빠짐. 15통부터 두 줄 |
| SummaryCard | `<mp-summary-card>` | `stats` `cells` `mode`(plan · result) `heading` `size` `unit` `ring` `countUp` |
| ProgressRing | `<mp-progress-ring>` | `eaten` `total` `size` 88·64·40 `tone` `label` `silent` |
| MenuThumb · MenuStack | `<mp-menu-thumb>` 등 | `menu`. 레시피 = 그림, 내 메뉴 = 첫 글자, 없음 = 도시락 통 |
| NextBox | `<mp-next-box>` | `next`(null이면 "이번 판 마지막 통이에요"). 누를 수 없음 |
| StreakPill | `<mp-streak-pill>` | `days` `ordinal`. v1.0 화면에는 놓지 않음 (D-21) |
| BoxIcons | `<mp-box-icons>` | `count`. 03 통 수 정하기용 |
| ReviewEntry | `<mp-review-entry>` | `title` `desc` `onStart`. 판이 끝난 상태일 때만 놓음 (13 · 20 · 21) |
| DayRecordSheet | MP.openDayRecord | `open` `date` `records` `onClose` `onJump`(13만). 02 달력도 같은 부품 |

- 사용 예 (아래 창 + 알림 띠)

```tsx
const { toast } = useFeedback()
const titleId = useId()
<Sheet open={open} onDismiss={() => setOpen(false)} labelledBy={titleId}>
  <h2 className="sheet__title" id={titleId}>제목</h2>
  <button type="button" className="btn btn-primary" onClick={() => { setOpen(false); toast('남겼어요') }}>남기기</button>
  <div className="sheet__actions"><button type="button" className="btn btn-text" data-sheet-close>닫기</button></div>
</Sheet>
```

- 글이 긴 줄: 본문 전체에 `word-break: keep-all` + `overflow-wrap: anywhere`(reset.css)가 걸려 있어 줄바꿈은 저절로 됨.  
  레시피안내 공통 보관 문구는 실제 값이 49자 (데브-백 R04 알림, uiux 예시보다 김). 08 · 14를 만들 때 360px 폭에서  
  줄이 넘치지 않는지 꼭 확인. 이번 차례 부품 중 보관 문구를 그리는 부품은 없음

## 3. 판 부품 (components/plan)

| 부품 | 화면 | 요점 |
|------|------|------|
| MissSheet | 11 (10에서 열림) | `open` `containerId` `menu` `onPick(status)` `onClose`. 못 먹었어요 / 상해서 버렸어요 |
| ContainerCountSheet | 12 · 13 | `mode` ask · fix · ended, `current` `checked` `range` `note` `onSubmit` |

- 통 수 범위는 P03 `ranges.containerCount`(usePlanGuide)에서 받음. 화면에 1 ~ 28을 적어 두지 않음  
- 03 · 08 · 18도 같은 범위 값과 `domain/plan/containerCount.ts` 문구 함수를 쓰면 됨

## 4. 바탕 (도메인 · 훅 · 기기 저장)

| 묶음 | 위치 | 요점 |
|------|------|------|
| 한국 날짜 | utils/kstDate.ts | 화면 날짜는 늘 Asia/Seoul. `todayKst()` `kstDateTime()`(+09:00) `formatDate` `rangeText` 등 |
| 판 계산 | domain/plan/planView.ts | `statsOf` `todayContainerOf` `overlayToday` `reviewReadyOf` `todayPhaseOf` 등 |
| 상태 이름 | domain/plan/status.ts | 상태별 글자 · 클래스 · 아이콘, `menuNameOf`, `checkedMessage` |
| 오늘 값 | hooks/useToday.ts | `useTodayView()` = P01(또는 기기 사본) + 못 보낸 바뀜 얹기. phase · stats · review 함께 |
| 체크 · 통 수 | hooks/useContainerActions.ts | `changeStatus({ planId, containerId, newStatus, method })` `adjustCount` |
| 보낼 목록 보기 | hooks/useOutbox.ts | `useOutboxItems` `useStaleOutboxCount` `usePendingContainerIds(planId)` |
| 판 돌아보기 길 | hooks/useStartReview.ts | 빈칸 있으면 15, 없으면 16, 통 기록 없는 판은 17. `reviewEntryText` |
| 달력 | hooks/useCalendar.ts | P04 `useCalendar(from, to)` · P05 `useCalendarDay(date)` (02 팀용, 13은 판 사본 사용) |
| 기기 저장 | services/device/*.ts | IndexedDB `mealprep-device`: planCopy(사용자별 P01 사본) · outbox |
| 보낼 목록 | services/outbox/*.ts | HL 6.6. 한 건씩 같은 키, 4xx 그 건만 되돌림, 401 멈춤, 429/5xx/끊김 1 ~ 60초 |
| 잇는 부품 | hooks/OutboxSyncBridge.tsx | App에 한 번. 받음 → 서버 값으로 맞춤, 거절 → P01 다시 부르고 서버 문구 알림 띠 |

- 화면은 `services/api`를 직접 부르지 않고 훅만 부름 (가이드 규칙)  
- 체크 · 통 수 고치기는 반드시 `useContainerActions`로 (기기 먼저 저장 → 화면 바로 바뀜 → 보낼 목록이 보냄)  
- 서버 쓰기를 더 하는 화면(08 통 기록 등)이 끊김 때도 남아야 하면 `PendingChange` 종류를 더하고 `applyChange`·  
  `outboxSync` 보낼 함수에 한 줄씩 더함  
- 탈퇴(22) · 로그아웃 확인 뒤에는 `clearDeviceData()`로 기기 저장소를 비움
