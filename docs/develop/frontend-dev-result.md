# 프론트엔드 화면 개발 결과 (Phase 2 / Step 2 1차: 공통 부품 · 바탕 · 10 ~ 13)

- 작성: 데브-프론트 / 작성일: 2026-12-12  
- 범위: 공통 부품(위 줄 · 아래 탭 · 아래 창 · 단추 · 칩 · 수 맞추기 · 알림 띠 · 빈 상태 등), 바탕 B1 ~ B9,  
  화면 10 오늘 · 11 못 먹음 고르기 · 12 통을 더 만들었나요 · 13 이번 판  
- 연결: Prism 흉내 서버(prep 4010 · recipe 4011), AUTH_MODE=dev  
- 부품 사용법: docs/develop/frontend-components.md  
- 표기: "확인" = 실제로 실행해서 본 것. "안 함" = 실행하지 않은 것

## 1. 실행 확인 (실제 실행)

| 항목 | 명령 · 방법 | 결과 |
|------|-------------|------|
| 단위 시험 | `npm test` (vitest) | 확인: 파일 9개 · 시험 65개 모두 통과 |
| 형 검사 + 빌드 | `npm run build` (`tsc -b && vite build` + 서비스 워커) | 확인: 성공, 미리 받기 12개 |
| 린트 | `npx oxlint` | 확인: 경고 0 · 오류 0 |
| 금지어 | TODO · FIXME · HACK 찾기 (src, generated 제외) | 확인: 0건 |
| CSS 변수 | pages · components의 `var(--*)`가 variables.css · components.css에 있는지 | 확인: 없는 변수 0개 |
| 화면 | Playwright, 390 × 844, 개발 서버 3000 + Prism | 확인: 아래 2장 |
| 끝 정리 | 개발 서버 끔 | 확인: 3000 포트 비어 있음 |

- 새로 넣은 꾸러미: `fake-indexeddb` 6.2.9 (devDependencies, 기기 저장소 시험용)  
- 시험 파일: utils/kstDate.test.ts(8) · domain/plan/planView.test.ts(17) · domain/plan/serverMerge.test.ts(4) ·  
  services/outbox/outbox.test.ts(9) · pages/today/TodayPage.test.tsx(6) + 1단계에서 있던 21개

## 2. 화면 확인 (Playwright, 캡처 .temp/fe-batch1/)

| 화면 | 해 본 것 | 결과 | 콘솔 오류 |
|------|----------|------|-----------|
| 10 상태 A | 열기, 프로토타입과 나란히 (app-10-A · proto-10-A) | 확인: 요약 카드 · 오늘의 통 · 다음 통 · 보관 안내 차례 같음 | 0 |
| 10 먹음 | 누르기 1번 → 오늘의 통 4번, 알림 띠 + 되돌리기 | 확인: P11, 멱등 키 UUID, pressedAt +09:00 | 0 |
| 10 되돌리기 | 알림 띠 "되돌리기" | 확인: 오늘의 통 3번으로 돌아옴, CORRECTION · UNDECIDED를 새 키로 보냄 | 0 |
| 11 못 먹음 | 못 먹음 → 아래 창 → 못 먹었어요 (app-11 · proto-11) | 확인: NOT_EATEN 보냄, "먹음 2 · 못 먹음 1 · 남은 통 2개" | 0 |
| 11 닫기 | Esc | 확인: 창 닫히고 초점이 "3번째 통, 못 먹음" 단추로 돌아옴 | 0 |
| 10 상태 E → G | 3 · 4 · 5번 먹음 → 완료 표시 → 판 끝 카드 | 확인: "이번 판 다 먹었어요" + 판 돌아보기 | 0 |
| 12 묻기 · 고치기 | 더 만들었어요 → 6통으로 고치기 (app-12-*) | 확인: P10 {containerCount: 6}, 오늘의 통 6번 | 0 |
| 10 판 끝 (ENDED) | P01 `Prefer: example=ended` (시험 때만 머리글 더함) | 확인: "이번 판을 마쳤어요" + 남은 통 안내 | 0 |
| 10 상태 C | P01 `example=noPlan` | 확인: 예정일 하루 전 카드 + 다음 판 날짜 + 새 판 시작 | 0 |
| 10 상태 D 끊김 | 인터넷 끊고 먹음 → 다시 연결 | 확인: 화면 바로 바뀜, IndexedDB outbox 1건 → 연결 뒤 같은 키로 보내고 0건 | 브라우저 연결 실패 기록 2건 (끊김이라 생김) |
| 10 상태 D 칩 | 48시간 된 건 + 서버 503 | 확인: 칩 "아직 보내지 못한 체크 1개", 13 "보내는 중", 복구 뒤 사라짐 | 503 기록 4건 (일부러) |
| 10 거절 409 | P11을 409 ALL_CONTAINERS_CHECKED로 바꿔 줌 | 확인: 서버 문구 알림 띠 + 오늘의 통 3번으로 되돌림 | 409 응답 기록 1건 (일부러 낸 실패) |
| 13 이번 판 | 열기 (app-13-A · proto-13-A) | 확인: 작은 요약 카드 · 먹을 날 줄 · 통 목록 · 만든 통 · 보관 안내 | 0 |
| 13 상태 고치기 | 4번 줄 → 못 먹음 → 되돌리기 | 확인: CORRECTION 보냄, 줄 글자 "못 먹음, 12월 12일 체크" → "안 정함" | 0 |
| 13 그날 기록 | 기록 있는 날 → 통 목록에서 보기 | 확인: 그날 통 2개 표시, 목록에서 2줄 강조 | 0 |
| 13 통 수 고치기 | − 4번 | 확인: "이미 체크한 2통보다 적게는 못 줄여요", 2통에서 멈춤 | 0 |
| 13 판 끝 | ENDED에서 통 줄 · 만든 통 누름 | 확인: "판이 끝났어요. 판 돌아보기에서 정해 주세요" / "… +/- 로 맞춰 주세요" | 0 |

- 깨끗한 열기 콘솔 오류 수: 10 = 0, 11 = 0, 12 = 0, 13 = 0 (일부러 서버 실패를 낸 시험만 위처럼 브라우저 기록이 남음)  
- 처음 열 때 React key 경고 1건 → 고침 → 다시 열어 0건 확인  
- 상태 B(통 기록 전)는 Prism 예시가 없어 화면으로는 못 봄. vitest로 확인 ("요리 다 했나요?" 입구, 먹음 버튼 없음)

## 3. 화면별 점검표

| 화면 | 명세 상태 | 결과 |
|------|-----------|------|
| 10 | A 판 진행 중 · 먹음 1번 · 되돌리기 5초 · 두 번 누름 막기 800ms | 확인 (두 번 누름은 vitest) |
| 10 | B 통 기록 전 → 08 입구 | vitest 확인 |
| 10 | C 판 없음 · 예정일 · 하루 전 카드 · 새 판 시작(→ 02) | 확인 |
| 10 | D 끊김 · 기기 먼저 · 오래 못 보냄 칩 | 확인 |
| 10 | E 마지막 통 → 0.8초 완료 표시 → G | 확인 |
| 10 | F 불러오는 중 뼈대 · 불러오기 실패 + 다시 불러오기 | 코드만 (화면 확인 안 함) |
| 10 | G 판 끝 입구(다 먹음 / 마쳤어요 / 기간 끝 작은 글 / 통 기록 없음) | 다 먹음 · 마쳤어요 확인, 나머지 둘은 코드만 |
| 10 | 글꼴 크게(24px 이상) → 오늘의 통 카드를 맨 위로 | 코드만 (200% 확인 안 함) |
| 11 | 못 먹었어요 / 상해서 버렸어요, 제목 왼쪽 메뉴 그림 40px | 못 먹었어요 확인, 상해서 버림은 같은 길 |
| 12 | ask → fix 이어짐, ended 안내, 체크한 통 수 아래로 못 줄임 | ask · fix · 아래 제한 확인, ended는 13에서 확인 |
| 13 | 요약 · 먹을 날 줄(기록 없는 지난 날 흐림) · 통 줄 · 상태 고치기 · 통 수 고치기 · 판 돌아보기 띠 · 빈 화면 | 확인 |

## 4. 프로토타입과 다른 점

| 곳 | 프로토타입 | 이번 화면 | 까닭 |
|----|-----------|-----------|------|
| 10 · 13 | 도시락 싼 날 알약 | 놓지 않음 | D-21 (v1.1). 부품 StreakPill은 만들어 둠 |
| 10 · 13 | 먹음 사진 줄 · 사진 칸 | 없음 | D-26 (이번 차례 밖) |
| 12 | 따로 된 화면 | 10 · 13 위 아래 창 | screens.ts에서 12는 아래 창 |
| 13 먹을 날 줄 · 그날 기록 | 판 사본 | 판 사본 + 못 보낸 바뀜 (P05 안 부름) | D-02, 끊김 때도 같은 값. P04 · P05 훅은 02 팀용으로 만듦 |
| 13 판 끝 통 줄 | 먹음 통은 기록(사진) 보기 | 늘 안내 알림 띠 | 사진 칸이 없어 보일 것이 없음 |
| 10 상태 G | 보관 안내 줄 없음 | 보관 안내 줄 있음 | uiux 4-10 상태 G 그림을 따름 |
| 10 · 13 메뉴 그림 | 레시피 이름이면 그림 | 레시피 메뉴만 그림, 내 메뉴는 첫 글자 | uiux 12장 31번. v1.0은 RECIPE 메뉴가 없어(D-29) 지금은 늘 첫 글자 |

## 5. 정한 것 (가정 포함)

- 화면 값 = 서버 P01(없으면 기기 사본) 위에 못 보낸 바뀜을 차례대로 얹은 값  
- 서버가 받음(alreadyApplied=false): 보낸 값을 사본에 남김. P10은 응답 통 목록 수가 요청과 같을 때만 그 목록으로 바꿈  
- 서버가 받음(alreadyApplied=true) · 거절(4xx): P01을 다시 부름  
- 되돌리기 = 앞 상태로 CORRECTION 한 건 더 보냄 (나중에 누른 것이 이김)  
- 13 상태 고치기 = CORRECTION, 10 · 11 = AT_THE_TIME  
- 오래 못 보냄 기준 24시간, 다시 보내기 1 · 2 · 4 ··· 60초 (services/outbox/config.ts, 가정 값)  
- 판 끝 알림 띠 문구 두 개(상태 · 통 수)는 화면에서 정함 (uiux에 13 상태 고치기용 문구가 따로 없음)  
- 새 서비스 워커는 보낼 목록이 빈 때 화면이 가려지면 바꿈 (저절로 skipWaiting 안 함)

## 6. 남은 것 · 다음 팀이 알 것

- Prism은 값을 기억하지 않음: 체크 뒤 P01을 다시 부르면(30초 지남 · 창 다시 보임) 예시 값으로 돌아감.  
  P10은 늘 6통을 돌려줘 6이 아닌 수로 고치면 다시 불러 5통으로 보임. 실제 서버에서는 생기지 않음  
- 다른 기기에서 다 체크된 판에서 먹음(409 ALL_CONTAINERS_CHECKED): 지금은 서버 문구 알림 띠 + 되돌림 → 판 끝 카드의  
  "통을 더 만들었어요"로 12에 감. uiux는 12 창을 바로 띄우라 함 → 다음 차례에서 맞춤  
- 15 · 16 팀: P17은 판 끝 조건 전이면 409 PLAN_IN_PROGRESS. 판 기간 안에 다 정한 판(IN_PROGRESS)에서 돌아보기에 들어가면  
  이 응답을 받을 수 있음  
- appNotices 중 NEXT_PLAN_DAY_BEFORE만 10 상태 C 카드로 씀. EVENING_REMINDER · REST_3DAYS 표시는 19 · 21 차례에서 정함  
- 상태 F 뼈대 · 불러오기 실패, 글꼴 200%, 360px 폭은 화면으로 확인하지 않음  
- 글꼴 woff2 바꾸기는 안 함 (1단계 그대로 ttf)  
- 레시피안내 공통 보관 문구 실제 값 49자 (데브-백 알림): 08 · 14에서 줄바꿈 확인 필요  
- 로그인 cognito 모드: `setSessionSubProvider`를 로그인 부품이 넣어야 보낼 목록 · 판 사본이 사용자별로 동작

## 둘째 묶음 1조: 01 · 02 · 03 · 04 · 05 · 08 · 09 · 14 (데브-프론트, 2026-12-12)

### 1) 실행 확인 (실제 실행)

| 항목 | 결과 |
|------|------|
| `npm test` | 17개 파일 · 154개 모두 통과 (이번에 더한 시험 53개: planDraft 37 · planCreation 8 · 화면 8, 2조 시험 포함) |
| `npm run build` | 성공 (큰 묶음 크기 경고 · inlineDynamicImports 경고는 전부터 있던 것) |
| `npx tsc -b`, `npx oxlint src` | 오류 0. 경고는 2조 PhotoImage.tsx 2건뿐 |
| TODO · FIXME · MOCK_ · SAMPLE_ · FAKE_ | 새 파일에서 0건 |
| Playwright 390×844, dev 서버(3101) + Prism | 01 → 02 → 03 → 04 → 05 → 03 → 04 로그인 → 08 → 09 → 08 → 10 → 14 한 번에 눌러 봄 |
| 화면별 콘솔 오류 | 01 · 02 · 03 · 04 · 05 · 08 · 09 · 14 모두 0건 (마지막 실행 기준) |
| 가입 전 서버 호출 | 01 · 02 · 03 · 05와 04 창을 여는 동안 /api 호출 0건 (SC7) |
| 가로 넘침 | 14 화면 0px |

- 캡처: `.temp/fe-batch2a/` (side-{화면}.png = 왼쪽 앱 · 오른쪽 프로토타입, app-* 상태별)  
- 일부러 만든 실패 시험: R04 503을 흉내 내면 14가 "지금은 볼 수 없어요"를 보이고 통 이름은 그대로 (그때 콘솔에는  
  브라우저의 503 자원 오류 1건이 남음. 화면 코드 오류 아님)  
- 실제 공통 보관 문구(content.local.json 3줄, 출처 2개)를 넣어 14 줄바꿈 확인: 3번째 줄은 두 줄로 접히고 넘침 0,  
  출처는 "1 · 2번째 줄 출처 …", "3번째 줄 출처 …"로 나뉨. 날짜는 끊기지 않게 함  
- 시험 도중 2조가 고치던 PhotoImage.tsx를 Vite가 빈 모듈로 기억해 첫 화면이 안 뜬 일이 있었음 → 내 dev 서버를 다시 띄워 풂

### 2) 만든 것

| 화면 | 파일 | 요점 |
|------|------|------|
| 01 첫 화면 | start/StartPage.tsx | 로그인 남으면 10. 둘러본 값 있으면 "이어서 보기". 못 보낸 체크 줄. 다시 로그인 = 04 |
| 02 먹을 날 | pages/planNew/PlanDaysPage.tsx | 내일부터 7일 기본, 0일 · 15일째 문구와 흔들림, 화살표 키 이동, 기록 있는 지난 날 → 그날 기록 창(P05) |
| 03 통 수 | pages/planNew/PlanCountPage.tsx | 규칙 1 ~ 5 안내 카드, 1 ~ 28통, 진행 중 판이면 "오늘로 가기", P06 오류 4종 처리 |
| 04 가입 안내 | components/plan/SignupSheet.tsx | 카카오 위 · 구글 아래, 14세 확인 전 흐림 + 화면 읽기 안내, 14세 미만 화면, 카카오톡 안 구글 안내 카드 |
| 05 처리방침 | pages/privacy/PrivacyPage.tsx | 표 8줄 + 받지 않는 것 + 먹음 사진 한 줄 + 본문 자리 + 처리방침 판 |
| 08 만든 통 | containers/ContainersPage.tsx, plan/MenuPickSheet.tsx | 메뉴 → 붙일 통 2단계, 내 메뉴 줄, 보관 카드, P09 보낼 목록 |
| 09 내 메뉴 | components/plan/MyMenuSheet.tsx | 1 ~ 20자(앞뒤 빈칸 뺌), 21자째 막음, 건강 정보 안내 늘 보임, 실패 때 이름 유지 · 같은 키 |
| 14 보관 안내 | storage/StorageGuidePage.tsx, plan/CommonStorageCard.tsx | 확인된 줄만, 출처 나눔, 같은 메뉴 묶음, P13 안 부름 |
| 로그인 | auth/login.ts, auth/AuthCallbackPage.tsx | dev = 기기 로그인 표시만(요청 머리 그대로), cognito = oidc-client-ts 3.5.0 |

- 공용 파일 작은 고침: router/index.tsx(화면 6개 + /auth/callback), domain/plan/types.ts · planView.ts(recordContainers),  
  services/outbox/outboxSync.ts(recordContainers 보내기), main.tsx(restoreLogin 뒤 그리기), styles/variables.css(카카오 · 구글 색)  
- 새 파일: config/planDefaults.ts(가입 전 범위 · 기본 7일 · 달력 27일 등), config/service.ts(서비스 이름 가칭),  
  domain/plan/planDraft.ts(순수 셈), services/device/planDraft.ts(둘러본 값 · 시작한 판 · 적던 통 칸),  
  services/api/planCreation.ts(P06 · P07 · P09), hooks/usePlanCreation.ts

### 3) 정한 것 (가정 포함)

- 가입 전 범위는 화면 파일 값(1 ~ 14일 · 1 ~ 28통), 가입 뒤는 P03 ranges  
- 로그인 바로 뒤 판 시작은 P03을 먼저 받아 안내 통 수 · 규칙 번호를 서버 값으로 맞춰 P06에 실음. 확정 통 수는  
  가입 안내 때 화면에 보였던 수 그대로  
- 동의 값 { over14Confirmed, privacyPolicyVersion }은 04를 거친 판 시작에만 실음. CONSENT_REQUIRED면 04를 다시 엶  
- 08에서 쓸 판: P01이 통 기록 전 판을 주면 그 판, 아니면 기기에 남긴 "시작한 판" (Prism이 1042를 계속 돌려주기 때문)  
- 08 "나중에 적을게요"는 적던 칸을 기기에 두고 10으로. "다 담았어요"는 보낼 목록에 넣고 바로 10 (기기 먼저)  
- 다시 로그인 뒤 갈 곳: P01이 NO_PLAN이고 지난 판 · 다음 판 날짜가 없으면 새 계정으로 보고 02, 아니면 10  
- cognito 로그인은 카카오 · 구글을 identity_provider로 넘김(COGNITO_IDP_KAKAO · COGNITO_IDP_GOOGLE), 토큰은  
  IndexedDB 'mealprep-auth'에 둠. 로그인 때 setSessionSubProvider · setIdTokenClaimsProvider(2조 요청)를 넣음

### 4) 프로토타입 · 명세와 다른 점

- 02 오늘도 고를 수 있음: 프로토타입을 따름. uiux 4-2 문구는 "내일부터" → 사용자 팀 확인 필요  
- 02 첫 주의 오늘 앞 날은 빈칸 (가입 전에는 기록이 없으므로 프로토타입의 기록 점 날짜가 없음)  
- 04 로그인 버튼: 프로토타입은 "[소셜 로그인 회사]로 계속하기" 한 개 → 결정(ADR-023)대로 카카오 · 구글 두 개  
- 01 위쪽 이름: 프로토타입 "[서비스명]" → "밀프렙 트레이너"(가칭, config/service.ts 한 곳)  
- 09 저장 성공 뒤 같은 메뉴를 붙일 통 고르기(08 2단계)로 이어짐 (프로토타입은 창을 닫고 통 칸에 바로 붙임)

### 5) 남은 것 · 다음 팀이 알 것

- cognito 모드 실제 로그인은 시험하지 못함 (COGNITO_* 값 "나중에 넣음"). 코드만 있고 dev 모드로만 흐름 확인함  
- 06 레시피 고르기 · 07(조건부)과 재료 단추(v1.2)는 만들지 않음. v1.0은 내 메뉴만 통에 붙임(D-29)  
- D-23(18에서 02로 돌아올 때 P22)은 2조 몫으로 둠  
- 22 탈퇴(2조): signOutOnDevice() · clearPlanDraftData()를 불러야 기기 로그인 · 둘러본 값이 지워짐 (단톡방으로 알림)  
- 보낼 목록에 새 종류 recordContainers가 있음. serverMerge는 그대로(adjustCount 아닌 것은 overlayToday)  
- 카카오톡 안 구글 안내 카드는 시험(사용자 에이전트 알아보기)으로만 확인, 실제 카카오톡 안에서는 안 봄  
- 글꼴 200% · 360px 폭은 이 묶음에서도 화면으로 확인하지 않음

## 둘째 묶음 2조: 15 ~ 22 · 10의 409 → 12 · 먹음 사진 (데브-프론트2, 2026-12-12)

### 1) 실행 확인 (실제 실행)

| 항목 | 방법 | 결과 |
|------|------|------|
| 단위 시험 | `npm test` (vitest) | 확인: 파일 17개 · 시험 154개 모두 통과 (이 조가 더한 시험 36개) |
| 형 검사 + 빌드 | `npm run build` | 확인: 성공, 미리 받기 18개 |
| 코드 검사 | `npx oxlint src` · TODO/FIXME 찾기 | 확인: 경고 0 · 0건 |
| 화면 | Playwright(Chrome) 390 × 844, 개발 서버 3001 + Prism 4010/4011 | 확인: 아래 2)의 16항목 모두 통과, 콘솔 오류 0 |
| 끝 정리 | 내 개발 서버(3001)만 끔 | 확인: 3001 포트 비어 있음 (1조 3101은 건드리지 않음) |

- 캡처: `.temp/fe-batch2b/` (화면 · 프로토타입 · 나란히 `*-side.png` 10쌍, 모두 46장)  
- Prism은 상태를 기억하지 않아 P01만 머리글 `Prefer: example=ended`를 붙였고, 사진 확인 때는 P01 응답의  
  3번째 통을 "오늘 먹음"으로 바꿔 돌려줌 (시험 스크립트 안에서만)

### 2) 화면 확인 (Playwright)

| 화면 | 확인한 것 | 콘솔 오류 |
|------|-----------|-----------|
| 10 판 끝 | "판 돌아보기" 입구 | 0 |
| 15 | 빈칸 카드 · "모두 먹음" 한 번에 모두 고름 · 다음 → P18 | 0 |
| 16 | "못 먹은 통은 왜 남았나요?" · 까닭 칩 · 다음 → P19 | 0 |
| 17 | 결과 숫자 · 원 그래프 80% · 응원 · 나만의 기준 · 다음 판 7일 뒤 | 0 |
| 18 | 61일 넣으면 "1일부터 60일 사이로 정해 주세요" · 그날 시작할게요 → P22 | 0 |
| 18 → 02 | "새 판 짜기" → 02, P22 0번 | 0 |
| 02 뒤로 (D-23) | P22 1번 `{"days":7}`(P20 defaultDays 값) → 10 | 0 |
| 19 | 받을래요 → 알림 안 되는 기기 안내 갈래 (P15 안 부름) → 확인 → 10 | 0 |
| 20 | 지난 판 카드 · 나만의 기준 · 판 돌아보기 띠 · 카드 → 17 보기만(제목 "판 결과", 확인) | 0 |
| 21 | "카카오 계정으로 가입했어요" · 알림 스위치 끔 → P15 안 받음 · 알림 띠 | 0 |
| 22 | 탈퇴 → 01, 앱 값 · 판 사본 · 보낼 목록 · 사진 모두 0 | 0 |
| 10 사진 | 먹음 뒤 "사진 남기기 (선택)" → 고르개 → JPEG 720 × 480 저장 · 크게 보기 Esc 닫힘 | 0 |
| 13 사진 | 통 줄 32px 사진 · 아래 창 사진 칸 · 빼기 → 되돌리기 | 0 |

- 10의 409 ALL_CONTAINERS_CHECKED → 12 창 바로 열림은 vitest로 확인 (Prism은 409 예시를 고를 수 없음)

### 3) 만든 것

- 화면: `pages/review/`(15 · 16 · 17), `pages/history/HistoryPage`(20), `pages/me/`(21 · 22),  
  `components/review/`(18 NextPlanSheet · 19 NotificationConsentSheet · 칩 묶음), `components/photo/`(사진 줄 · 칸 · 크게 보기)  
- API: `services/api/reviewService.ts` (P15 · P16 · P17 · P18 · P19 · P20 · P22). P18 · P19는 보낼 목록 종류  
  `blankFill` · `reflection`으로 보냄 (기기 먼저, 판 사본에 바로 얹음)  
- 기기: IndexedDB 2판(`photos` 저장소), 사진 줄이기 · 저장 · 오래 두기 요청, 탈퇴 비우기(`wipe.ts`), 웹 알림(`push.ts`)  
- 서비스 워커: `push` · `notificationclick` (알림 글 그대로 보이고 누르면 10)  
- 2조 화면 고침: 10(409 → 12, 사진 줄, 먹음 되돌리면 사진도 뺌), 13(사진), 02 뒤로 한 줄(D-23), AppHeader `onBackPress` 더함

### 4) 정한 것 (가정 포함)

- 다음 판 일수 범위 1 ~ 60일은 yaml 계약 값 한 곳(`NEXT_SCHEDULE_DAYS`), 기본 일수는 P20 `defaultDays`  
- 17은 보내지 못한 돌아보기 답이 있으면 기다렸다가 P20을 부름. 끊겨 있으면 기기 숫자만 보이고 안내 한 줄  
- 15 · 16의 고른 답은 sessionStorage에 판 번호별로 둠 (뒤로 나갔다 와도 남음), 이미 답한 판(P17)이면 P19 다시 안 보냄  
- P19 요청은 쓰지 않는 칸을 null 대신 뺌: `sameReasonForAll`(allOf + nullable)에 null을 넣으면 Prism이 400을 줌  
- 18을 흐름 안에서 그냥 닫으면 "그날 시작할게요"와 같게 기본 일수로 정함. "바꾸기"로 연 창은 닫기만  
- 알림 가능 = 홈 화면 실행 + FIREBASE_* 값 다 있음 + Firebase isSupported(). 아니면 P15를 부르지 않고 안내  
- 사진: 긴 쪽 720px · JPEG 0.8(가정 값, 다시 그려 찍은 곳 정보가 빠짐), 공간 모자라면 가장 오래된 사진 1장 지우고 한 번 더  
- 13 아래 창에서 사진을 빼면 창을 닫음: 알림 띠가 열린 창 뒤에 있어 "되돌리기"를 누를 수 없기 때문 (프로토타입은 창 유지)  
- 탈퇴: P16 성공 또는 401 · 404 → 기기 비움 + `clearPlanDraftData()` + `signOutOnDevice()` → "탈퇴가 끝났어요" → 01

### 5) 남은 것 · 다음 팀이 알 것

- FIREBASE_* 값이 비어 실제 기기 토큰은 받아 보지 못함. 받을래요 → P15 받음 길은 코드만 있음 (안내 갈래만 화면 확인)  
- cognito 모드의 가입한 곳 표시는 vitest로만 확인 (`setIdTokenClaimsProvider`는 1조 로그인에서 넣음)  
- 알림 띠(FeedbackProvider)가 열린 아래 창 뒤에 깔려 누를 수 없음. 공통 부품이라 고치지 않음 (top layer로 올려야 함)  
- 17 "이번 판 메뉴" 줄은 메뉴 이름이 있는 통이 있을 때만 보임 (Prism 판 끝 예시는 메뉴가 없어 화면에 안 나옴)  
- 15의 "{날짜}에 판이 끝났어요"는 판 기간이 지난 때만 보임 (Prism 예시는 기간 안이라 안 나옴)  
- Prism은 P17 409 PLAN_IN_PROGRESS 예시를 고를 수 없어 그 안내는 화면으로 보지 못함  
- 글꼴 200% · 360px 폭은 화면으로 확인하지 않음

## v1.1 프론트A (2026-12-15)

### 한 일
- FA-1: `npm run gen:api`로 `services/api/generated/prep-service.ts` 갱신 (A01 ~ A06·P28·P29 형 포함)  
- FA-2 토큰 세션: `services/auth/tokenSession.ts` (접근 토큰 메모리, 앱 열 때 A04 한 번, 만료 10초 전 미리 갱신),  
  `services/api/client.ts` (진입점 401 `UNAUTHORIZED`일 때만 A04 한 번 → 같은 요청 다시, 동시 401도 A04는 하나)  
- FA-3: 01 첫 화면 단추 3개(회원가입·로그인·체험판으로 진행), 04 체험판 시작 아래 창(처리방침 동의, 14세 확인란 없음),  
  23 회원가입(체험판 세션이면 P28), 24 로그인(잠금 429 문구), 옛 체험 번호 A06 한 번 옮김(`restoreSession`)  
- FA-4: 21 계정 칸(닉네임·아이디 / 체험판 + 회원으로 바꾸기, P29)·로그아웃(A05, 체험판은 확인 창 먼저),  
  22 지워지는 것에 "반 챌린지 사진" 추가, 05 처리방침 15-8 표대로 고침(14세 한 줄, 판 2026-12-15)  
- 지움: Cognito·카카오·구글 코드(`AuthCallbackPage`, oidc 로그인, 소셜 단추 CSS·색 변수), 14세 확인란과 `consent` 값  
- 03 판 시작: 로그인 없으면 서버 부르지 않고 01로 (고른 날·통 수는 기기에 그대로). 판 시작 `consent`는 늘 null  

### 바꾼 파일 (프론트A 몫)
- 새로: `pages/auth/{SignupPage,LoginPage}.tsx`·`auth.css`·`auth.test.tsx`, `services/auth/tokenSession.ts`·`.test.ts`,  
  `services/api/authService.ts`, `hooks/useAuthActions.ts`, `domain/auth/validation.ts`·`.test.ts`  
- 고침: `pages/start/StartPage.tsx`, `components/plan/SignupSheet.tsx`(·test), `pages/planNew/PlanCountPage.tsx`(·css·test),  
  `hooks/usePlanCreation.ts`·`useSession.ts`·`planStateSync.test.tsx`·`relogin.test.tsx`, `store/{authSession,devSub,accountInfo,index}.ts`,  
  `services/api/{client,errors,prepService}.ts`, `services/auth/login.ts`, `config/runtime.ts`, `tools/generate-runtime-env.sh`,  
  `pages/privacy/PrivacyPage.tsx`, `pages/me/{MePage,WithdrawPage}.tsx`, `router/{index.tsx,screens.ts,screens.test.ts}`,  
  `main.tsx`, `styles/variables.css`, `components/common/icons.ts`(logOut 한 줄), `domain/plan/planCreation.test.ts`  
- 지움: `pages/auth/AuthCallbackPage.tsx`, `services/auth/login.test.ts`, `store/devSub.test.ts`, `store/accountInfo.test.ts`  
- 공유 파일은 15-5 표의 내 줄만 (screens·router·errors)  

### 실행한 명령과 결과
| 명령 | 결과 |
|-----|-----|
| `npm run gen:api` | 성공 (prep·recipe 형 갱신) |
| `npx vitest run` (frontend, 프론트B 시험 포함) | 32개 파일 304개 통과 (마지막 실행) |
| `npx tsc -b` | 오류 0 (프론트B 파일 작업 중일 때 한 번 그쪽 시험 파일 미사용 변수 오류가 있었으나 그쪽에서 고침) |
| `npm run build` | 성공 (precache 25개 파일, 1,438,468 바이트) |
| 스텁 게이트 (`MOCK_`·`SAMPLE_`·`FAKE_`·TODO·FIXME·HACK, 내 파일) | 0건 |

- 내 새 시험: 입력 검사(validation) 8, 토큰 세션 12 (옛 번호 옮김 4 포함, 401 갱신·동시 갱신·두 번째 401), 화면(01·23·24·21·05) 20  
- `oxlint`: 내 파일 경고 0 (남은 경고는 프론트B 파일)  

### 브라우저 확인 (Playwright, Prism 목업 + 가짜 갱신 401, 개발 서버 3001)
- 확인함: 01에 단추 3개, "체험판으로 진행" 아래 창(처리방침 동의 뒤 시작) → A03 → 02로 이동, 23 가입 화면에 14세·이메일 칸 없음과  
  빈 칸 오류 문구 표시, 앱 열 때 A04 성공이면 01을 건너뛰고 10으로 감  
- 개발 서버는 `runtime-env.js`를 Playwright 가로채기로 덮어 써서 공유 파일은 건드리지 않음. 내가 띄운 Prism(4012)·개발 서버(3001)는 모두 멈춤  
- Prism은 쿠키·토큰 내용을 흉내 내지 못해 쿠키 갱신 흐름은 화면으로 보지 못함 (시험 코드로만 확인)  

### 못 한 것
- 실제 백엔드로 가입 → 판 시작 → 로그아웃 → 로그인, 체험판 → 회원 전환 뒤 기록 유지: 못 함. 이 작업 중 백엔드(8001)가 꺼져 있었고  
  백A의 "A-4 끝" 알림을 받지 못함. 알림 뒤 `AUTH_MODE=token MOCK_MODE=false`로 다시 확인 필요  
- 화면에서 쿠키(`credentials: include`)가 진입점과 실제로 오가는지 (로컬 CORS 포함)는 미확인  
- 접근 토큰이 메모리에만 있어, 오프라인에서 앱을 새로 열면 01이 보임 (v1.0은 기기에 로그인이 남았음). 트레이드오프로 남김  
- `package.json`의 `oidc-client-ts`는 이제 안 쓰지만 잠금 파일을 건드리지 않으려고 빼지 않음 (정리 필요)  
- `.env`의 `AUTH_MODE=dev`·`COGNITO_*`·`PRIVACY_POLICY_VERSION=2026-12-01`은 내 갈래 밖(.env.example은 백A)이라 고치지 않음.  
  `generate-runtime-env.sh` 기본값은 `AUTH_MODE=token`, 처리방침 `2026-12-15`로 바꿈 (.env에 값이 있으면 .env가 이김)  
- 글꼴 200%·360px 폭, axe 접근성 검사는 하지 않음 (e2e는 가디언 몫)  

## v1.1 프론트B (2026-12-15)

작성: 데브-프론트. 범위: dev-plan 15-5 프론트B (FB-1 ~ FB-4), 반 챌린지 화면 25 ~ 28 + 10·13·15 변경  

### 한 일

| 일감 | 내용 | 상태 |
|-----|-----|-----|
| FB-1 | 25 챌린지 만들기(시작일·일수 → 초대 번호 · 복사 · 공유), 26 초대 번호 넣기(`?code=` 링크, 찾기 → 참여) | 완료 (Prism 확인) |
| FB-2 | 27 반 화면(닉네임·먹은 통·완료율·순위·사진 수 목록, 사진 모음 + 크게 보기, 그만두기) | 완료 (Prism 확인) |
| FB-3 | 28 먹음 사진 아래 창(10·13 챌린지 판 "먹음"), 13 "먹음"으로 고치기, 15 빈칸에서 먹음 칸·"모두 먹음" 숨김, 10 "우리 반" 카드 | 완료 (시험 + 10 화면 Prism 확인. 28 아래 창은 브라우저 미확인) |
| FB-4 | 실제 백엔드로 만들기 → 참여 → 먹음 사진 → 반 화면 | 완료 (아래 "실제 백엔드 확인") |

- 챌린지 판 "먹음": 보낼 목록을 거치지 않고 P32 한 요청(multipart). `navigator.onLine` 거짓·연결 오류·시간 초과면  
  "연결되면 다시 눌러 주세요", 기록 안 함. 성공하면 오늘 값(사본)에 먹음을 얹고 기기 사진 저장소에도 넣음  
- 못 먹음·상해서 버림·되돌리기는 지금처럼 P11(보낼 목록). 챌린지 밖 판은 변화 없음(누르기 1번, 사진 선택)  
- 체험판 403 `MEMBER_ACCOUNT_REQUIRED` → "회원가입하면 지금 기록이 그대로 이어져요" + 23 가입 화면 길  
- 409 `CHALLENGE_ALREADY_JOINED`(`context.challengeId`) → 참여 중인 반으로 가는 길  
- 우리 반 카드 조회(P31)가 실패하면 카드만 안 그림 (끼니 체크와 무관)  
- P32·P34는 본문이 JSON이 아니라 `challengeService`에서 부름. 공통 `apiRequest`와 같은 규칙(머리글, ApiError, 401 때 갱신 한 번)  

### 바꾼 파일

- 새로 만듦  
  - `pages/challenge/` ChallengeNewPage·ChallengeJoinPage·ChallengeBoardPage·challenge.css·challenge.test.tsx  
  - `components/challenge/` InviteCodeCard·ParticipantList·PhotoGrid·EatenPhotoSheet(+css·test)·ClassCard·MemberRequiredNotice  
  - `services/api/challengeService.ts`, `hooks/useChallenge.ts`, `hooks/useEatenPhoto.ts`  
  - `domain/challenge/`(types·challenge·challenge.test), `config/challenge.ts`  
  - 시험 `pages/today/TodayPage.challenge.test.tsx`, `pages/plan/PlanPage.challenge.test.tsx`,  
    `pages/review/ReviewBlanksPage.challenge.test.tsx`  
- 고침 (15-5 표 범위)  
  - `pages/today/TodayPage.tsx`, `pages/plan/PlanPage.tsx`, `pages/review/ReviewBlanksPage.tsx`  
  - `router/screens.ts`(25·26·27 줄, 28 아래 창), `router/index.tsx`(3줄), `router/screens.test.ts`(끝에 시험 1개)  
  - `services/api/errors.ts`(챌린지·사진 코드 7개를 `KNOWN_CODES` 끝에)  
- 표에 없지만 고침: `components/photo/PhotoViewer.tsx`(받는 형을 `{ blob }`으로 넓힘, 기존 사용처 그대로)  
- `hooks/useContainerActions.ts`·`hooks/useToday.ts`는 안 고침 (챌린지 먹음은 별도 훅 `useEatenPhoto`, 형은 생성 형 그대로)  
- 생성 형(`generated/prep-service.ts`)은 프론트A가 만든 것을 그대로 씀 (다시 만들지 않음)  

### 실행한 명령과 결과

| 명령 | 결과 |
|-----|-----|
| `npx vitest run` (전체) | 32 파일 · 304개 통과, Unhandled Errors 2건(`pages/auth/auth.test.tsx`, 프론트A 파일에서 발생. 내 시험이 아님) |
| 내 시험만 | domain 12 · pages/challenge 13 · EatenPhotoSheet 6 · Today 챌린지 7 · Plan 챌린지 2 · Review 챌린지 3 · screens 1 통과 |
| `npx tsc -b` | 오류 0 |
| `npx oxlint src` | 경고·오류 0 (EatenPhotoSheet 효과 안 setState 경고는 고침) |
| `npm run build` | 성공. 미리 담기 1,438,468바이트 (한도 1,500,000, 여유 약 61KB) |
| 스텁 게이트 (`MOCK_`·`SAMPLE_`·`FAKE_`·TODO·FIXME·HACK, 새 파일) | 0건 |

### 브라우저 확인 (Playwright MCP, Prism 4010, 390 x 844, `MOCK_MODE=true`·`AUTH_MODE=dev`, 포트 3002)

- 27 `/challenge/31`: 요약 카드, 순위 1위 밥심 100% · 2위 도시락왕(나) 60% · 순위 없는 새내기 맨 아래, 초대 번호 K7M 2QX,  
  복사·공유 단추, 그만두기 글자 확인 (화면 그림 확인)  
- 25 `/challenge/new`: 기본값으로 만들기 → "챌린지를 만들었어요" + 초대 번호 + 공유 단추  
- 26 `/challenge/join?code=K7M2QX`: 번호 채워짐 → 안내 카드(12명 참여 중 · 만든 사람) + 참여하기 단추  
- 10 `/today`: 아래쪽 "우리 반 7일 완주 챌린지" 입구 줄 보임  
- Prism의 P34는 그림 대신 글자를 줘서 사진 칸은 깨진 그림으로 보임 (목업 한계, 실제 백엔드에서 확인 필요)  

### 못 한 것 · 남은 문제

- (처음 보고 때 못 했던 FB-4는 아래 "실제 백엔드 확인"에서 함)  
- 실제 기기 카메라·앨범 고르개는 못 봄 (브라우저 시험은 파일 고르개에 사진 파일을 직접 넣음)  
- 반 화면 사진 한 장씩 P34를 따로 받음 (한 번에 최대 30장). 실제 서버·기기에서 속도는 안 재 봄  
- 사진 고르기 뒤 서버 한도(1MB, 긴 쪽 1080px) 안인지는 기존 `shrinkPhoto`(720px, 품질 0.8)에 의존 (큰 사진은 서버가 413)  
- 13에서 판 기간이 끝난 챌린지 판의 "늦은 먹음 체크"는 13이 판 끝 뒤 상태 고치기를 막고 있어 사진 먹음 길이 없음 (기존 규칙 그대로)  
- 15 빈칸을 챌린지 판에서 먹음으로 못 메우는 점은 안내 글로만 알림 (사용자 팀 확인 권장)  
- 미리 담기 한도 여유가 약 61KB로 작음

### 실제 백엔드로 이어 본 결과 (2026-12-15, 백A "A-4 끝" 알림 뒤)
- 조건: 백A가 띄운 진입점(8080)·백엔드 사용(멈추지 않음), `AUTH_MODE=token MOCK_MODE=false`, 개발 서버 3000(확인 뒤 멈춤), Playwright  
- 가입 → 판 시작: 23에서 A01 201 → 02 → 03 판 시작 P06 201 → 08. 갱신 쿠키 `mr_refresh` = HttpOnly·SameSite=Strict·Path=/api/auth  
- 새로 고침: A04 200으로 로그인 복원, 판 화면 그대로. 21에 "프론트 (fa_tester01)"  
- 로그아웃: A05 204 → 01. 새로 고침하면 A04 401 → 01 유지  
- 로그인: 틀린 비밀번호 401 "아이디 또는 비밀번호가 맞지 않아요", 맞으면 A02 200 → 10 오늘  
- 체험판 → 회원: A03 201 → 판 시작 → 21에서 P28 200 → 10. 전환 전후 sub 같음(26e2759c…), 판 번호 393·상태 BEFORE_RECORD 그대로,  
  계정 종류 TRIAL → MEMBER, 21에 "전환 (fa_conv01)"  
- 갱신 쿠키가 진입점과 오가는 것(로컬 CORS 쿠키 포함) 확인됨  
- 고친 것: 로그아웃 직후 21의 P29가 세션 없이 다시 불려 401이 나던 것 → 로그인 상태일 때만 부름 (`MePage.tsx`)  
- 다시 돌린 것: vitest 32개 파일 304개 통과, build 성공(precache 1,438,498 바이트)  
- 못 한 것: 접근 토큰 만료 뒤 화면 자동 갱신(TC-113)은 실제 서버로 보지 못함(토큰 30분). 시험 코드로만 확인  
- 시험으로 만든 계정 `fa_tester01`, `fa_conv01`(체험판에서 전환)이 로컬 DB에 남아 있음

### 실제 백엔드 확인 (FB-4, 2026-12-15)

조건: `http://127.0.0.1:8080` 진입점(`AUTH_MODE=token`) + 실제 prep-service. 화면은 포트 3000 dev 서버(진입점 허용 출처가 3000),  
`MOCK_MODE=false`·`AUTH_MODE=token`(`public/runtime-env.js` 그대로). Playwright MCP, 390 x 844, 서로 다른 브라우저 컨텍스트 2개(호스트·게스트).  
사진은 `e2e/fixtures/meal-small.jpg`. 계정·챌린지·기록은 시험용으로 로컬 DB에 남음 (아이디 `fbhost`·`fbguest` + 숫자 6자리).  

| 단계 | 한 일 | 결과 |
|-----|-----|-----|
| 1 | 두 컨텍스트에서 화면 23으로 회원가입 | 둘 다 가입되고 `/plan/new/days`로 감 |
| 2 | 호스트가 25에서 기본값(오늘 · 7일)으로 챌린지 만들기 | 만들어짐, 초대 번호 6자(`XV6 WP4`), 기간 12/15 ~ 12/21 |
| 3 | 게스트가 26 `?code=` 링크로 열기 → 찾기 결과 → 참여하기 | "1명 참여 중 · 만든 사람 호스트65" 안내 → 참여됨 → 27 반 화면으로 감 (참여 2명) |
| 4 | 각자 화면 02 → 03 → 08로 판 시작·통 7개 기록 | 둘 다 10 오늘로 감 |
| 5 | 10 오늘 "먹음" → 28 아래 창 → 파일 고르기 → "먹음으로 남기기": 호스트 2번, 게스트 1번 | 아래 창이 열리고(사진 전에는 남기기 단추 눌리지 않음), 보낸 뒤 오늘 화면이 다음 통으로 바뀜 ("7통 중 1통 먹음" 등) |
| 6 | 27 반 화면(게스트·호스트 각각) | 1위 호스트 7통 중 2통 29% 사진 2장, 2위 게스트 1통 14% 사진 1장, 두 화면에서 같은 순위. 사진 칸 3개 모두 실제 그림으로 그려짐(`naturalWidth` 400 x 300) |
| 7 | 28에서 연결 끊기(컨텍스트를 오프라인으로) 후 "먹음으로 남기기" | "연결되면 다시 눌러 주세요" 표시, 사진은 창에 그대로. 연결을 되살려 다시 누르니 남겨져 "7통 중 3통 먹음" |
| 8 | 체험판 계정(01 "체험판으로 진행" → 04에서 동의)이 25에서 만들기, 26에서 참여하기 | 둘 다 "반 챌린지는 회원가입 뒤에 할 수 있어요 / 회원가입하면 지금 기록이 그대로 이어져요" + "회원가입하기" 링크(`/signup`)가 나옴 (서버 403 `MEMBER_ACCOUNT_REQUIRED`) |

- 10 오늘 아래 "우리 반 7일 완주 챌린지" 입구 줄이 양쪽 모두 보이고 누르면 27로 감  
- 고친 코드 없음: FB-4 확인 중 화면 코드는 바꾸지 않았고, vitest·build는 앞 장의 결과(304개 통과 · 빌드 성공) 그대로  
- 이 확인에서 안 본 것: 사진 한 장 로딩 시간 측정, 30장 넘는 "사진 더 보기", 5명 넘는 반, 챌린지 기간이 끝난 뒤 화면  
- 띄운 dev 서버(3000)·Prism 컨테이너는 멈춤. 백엔드(8001·8002·8080)는 내가 띄운 게 아니라 그대로 둠

### 피드백 반영 F-2 · F-3 (2026-12-15)
- F-2 25 챌린지 만들기: "반 이름" 칸 추가 (선택, 40자까지, 앞뒤 공백을 자르고 비거나 공백뿐이면 null로 보냄 → 서버가 "우리 반 n일 완주 챌린지").
  40자 넘으면 만들기 단추가 눌리지 않고 안내 글이 나옴. 27 제목 · 26 안내 카드는 서버가 준 name을 그대로 보임 (기존 코드)
- F-3 20 돌아보기 다시 구성: 맨 위 달력(달 앞뒤 단추, 첫 판 시작한 달 앞 · 이번 달 뒤로는 못 감), 기록 있는 날에 먹은 통 수 표시와
  기기 사진 한 장 깔기, 날을 누르면 그날 통 상태 + 사진(기기 사진 + 내가 반에 남긴 사진 P33/P34) 아래 창.
  달력 아래 기존 "최근 판 결과 · 나만의 기준 · 다음 판 예정일" 카드 유지, 맨 아래 "이전 판" 카드 목록(P02, 기간 · 먹은 통 수 · 완료율 · 대표 사진, 누르면 17)
- 새 파일: domain/history/month.ts(+test), services/api/historyService.ts, hooks/useHistory.ts, components/history/{HistoryCalendar,DayLookSheet,EndedPlanCard}.tsx, pages/history/HistoryPage.test.tsx
- 생성 타입은 백B가 endDate를 더한 뒤 gen:api로 다시 만듦
- 흔들리던 PlanPage.challenge 테스트: 병렬 실행 때 findBy 기본 1초가 모자란 것으로 보고 내 챌린지 테스트 5개 파일에 asyncUtilTimeout 5초를 둠
- 확인 결과: tsc 0건, oxlint 내 파일 0건(useToday.ts 기존 경고 1건은 내 파일 아님), vitest 35파일 331개 통과(처리 안 된 오류 0), 빌드 통과 · 미리 받기 1,170,814바이트(한도 1,500,000)
- 실제 백엔드(8080, 3000 개발 서버 읽기 전용 사용, 새 브라우저 칸 + 체험판 계정): 판 시작 → 먹음 1통 → 20에서 달력 15일에 "1통 먹음" 표시,
  누르면 "1통 중 1통 먹음" 아래 창, P02 200 {"plans":[]} 확인
- 못 해 본 것: 이전 판 카드 · 반 사진이 든 날 · 달 이동은 vitest만 (끝난 판이 있는 계정으로 실제 확인 안 함), F-2 실제 서버 이름 표시 확인 안 함

### 사용자 화면 피드백 반영 F-1 · F-4 · F-5 와 D-2 (2026-12-15)  
- F-1: 01 첫 화면 아래 단추 사이가 붙던 것을 `BottomCta spaced`(`.bottom-cta--gap`, 간격 토큰 `--spacing-m` 12px)로 벌림.  
  처리방침 링크는 아래 고정 영역에서 본문 끝으로 옮겨 단추 3개(회원가입·로그인·체험판)만 남김. 로그인 화면(24)도 같은 간격  
- F-4: 앱 그림을 프로토타입 평면 svg로 교체(g1·g2·g4와 메뉴 그림 6개). 옛 jpg 4개(g1·g2·g4·g5)와 webp 6개 삭제.  
  `g3-empty.jpg`는 돌아보기(프론트B 구역)가 아직 import해서 남김 -> 프론트B가 `g3-empty.svg`로 바꾼 뒤 jpg 삭제 필요.  
  svg 그림 5개(g1~g5)는 `frontend/src/assets/images/`, 메뉴 svg 6개는 `.../menu/`. 새 공용 아이콘 부품은 만들지 않음  
  - 못 한 것: 프로토타입 화면(01·09·10)과 앱을 나란히 보고 3줄 안내 아이콘 등을 비교했으나 앱에 이미 있어 추가 아이콘은 넣지 않음.  
    나머지 화면(빈 상태·카드 아이콘) 전수 비교는 하지 않음. 사용자에게 "투박함"이 아직 남는지는 확인 필요  
- F-5: 적용하지 않고 비교 그림만 만듦. `docs/develop/design-compare/color-v11/compare-all.png`(3안 + 현재, 01·10·17)와  
  `raw/` 원본, 대비 숫자는 같은 폴더 README.md. 안3(연한 숲 초록)은 면 위 회색 보조 글자 4.48로 4.5 미달  
- D-2(TC-109c): 로그아웃 뒤 `/today`가 로딩 막대에서 멈춤. 원인 두 가지: 탭 화면에 로그인 확인이 없었고,  
  `useToday`가 로그인 없이도 판 사본 조회를 기다림. 고침: `TabLayout`이 로그인 번호가 없으면 01로 보냄, `useToday` 대기 조건에 로그인 번호 반영.  
  시험 `layouts/TabLayout.test.tsx` 3개 추가(세션 없으면 01 / 있으면 그대로 / 보다가 세션 지워지면 01).  
  브라우저에서 갱신 401을 흘려 `/today` -> `/` 이동 확인(목업 서버, 실제 백엔드로는 TC-109c 다시 돌리지 않음)  
- 실행: `npx tsc -b` 통과, `npx vitest run` 35파일 331통과(오류 0, auth.test 정리 대기 30ms 추가), `npm run build` 통과 precache 1,170,881 바이트(한도 1,500,000), oxlint 경고 0  
- 내가 띄운 3001·Prism 4012는 멈춤(3000·8080은 건드리지 않음)  


## 공유 그림·사용법 안내 (G-1 · G-6, 2026-12-15, 로컬까지·배포 안 함)

### G-1 초대 공유
- 링크 미리 보기: `frontend/index.html`에 앱 기본 og·twitter 태그, `public/og/app.png`(브랜드 og 그림 복사), `public/og/invite.png`(1200 x 630, `scripts/make-og-invite.mjs`로 만듦)  
- `deployment/container/nginx.conf`: `/challenge/join`만 같은 index.html에 초대용 글·그림으로 바꿔 줌(sub_filter). 공개 주소는 실행 환경 변수 `PUBLIC_ORIGIN`(비우면 Host·X-Forwarded-Proto로 만듦, 값은 글자 검사)  
- `Dockerfile-frontend`: nginx.conf를 템플릿으로 넣어 시작할 때 `${PUBLIC_ORIGIN}`만 채움. 배포 설정(compose·CDK)에서 `PUBLIC_ORIGIN`을 넘기는 일은 남음  
- 공유 글(초대 한 줄·서비스 소개 한 줄·기간·초대 번호·링크, 링크는 맨 끝 하나, H-4): `domain/challenge/challenge.ts inviteShareText`  
- "반에 공유"(`InviteCodeCard.tsx`): 창 없이 휴대폰은 공유 창, 그 밖은 글 복사. 모든 반이 `og/invite.png` 한 장을 씀  
  (H-3: 처음 만든 초대 카드 미리 보기·그림 저장은 사용자 피드백으로 뺌)

### G-6 사용법 안내
- 따라하기: `components/guide/GuideCoach.tsx`(router 뿌리 틀에 한 번), 규칙 `domain/guide/guide.ts`, 단계·선택자 `config/guide.ts`, 기기 기억 `services/device/guideState.ts`(localStorage `mealroutine.guide.v1`)  
- 막지 않는 방식: 어두운 막 없음, 초점 안 가져옴, 밝힌 곳은 그대로 눌림(누르면 단계 끝), 아래 창이 열리면 숨김, Esc는 이 단계 닫기, 말풍선은 밝힌 곳을 가리지 않는 쪽에 놓음  
- 내 정보 "사용 방법 보기" → 새 화면 29 `/me/guide`(그림 6개, 반 챌린지 쓰는 법 포함, "따라하기 다시 시작")  
- 화면 파일은 안 고치고 클래스 선택자로 밝힘(`.cal-grid .cal-day[aria-pressed]`, `.count-card`, `main .card-hero`, `.btn-eat`, `.app-header__title`). 그 화면 클래스를 바꾸면 `config/guide.ts`도 같이 확인

### 확인한 것
- vitest 전체 40파일 362개 통과(새로 만든 것 약 30개), tsc 통과, vite build·미리 받기 크기 검사(1.06MB) 통과  
- nginx: nginx:stable-alpine 컨테이너에서 `nginx -t` 통과, `/challenge/join` og 태그 5종이 초대용으로 바뀌고 다른 주소는 기본, PUBLIC_ORIGIN 지정·비움(Host 기반) 모두 확인  
- 실제 화면(Playwright 새 context, 폭 390, localhost:3000 + 실서버 8080): 체험판으로 처음~끝(먹을 날 → 통 수 → 통 기록 → 먹음 → 돌아보기) 안내가 단계마다 한 번씩 뜨고 끝낸 단계는 다시 안 뜸, 사용 방법 화면, 다시 시작. 회원가입 후 챌린지 만들기 → 공유 창 → 그림 저장(1080 x 1080 PNG), 반 화면에서도 같은 창  
- 그림: `docs/develop/design-compare/feedback-2/guide-share/`

### 못 한 것
- 카카오톡·슬랙 등 실제 대화방 미리 보기(공개 주소 필요)  
- 옛 e2e 62개 재실행 안 함(첫 방문 흐름에 말풍선이 떠 있을 수 있음 → e2e는 `mealroutine.guide.v1`에 skipped:true를 미리 넣는 것을 권장)  
- 화면 읽기 프로그램·실제 휴대폰 확인 안 함. 글꼴 부분 집합(subset-fonts) 다시 안 돌림(ext가 받쳐 줌)  
- 기존 이용자도 첫 접속에 한 번 안내가 뜸(구분할 값이 없음)


## 프로필 · 챌린지 달력 (G-2 · G-3, 프론트B, 2026-12-15, 로컬까지·배포 안 함)

### 만든 것
- 프로필 기본 그림 8개(`assets/images/profile/p-*.svg`): 사람 얼굴 5개(머리 모양·모자만 다름, G-5 안1 그림체)와 음식 3개(밥·도시락 통·달걀).
  이름은 "그림 1 ~ 8"로 성별·나이를 적지 않음. 열쇠 `p-face1~5`·`p-rice`·`p-lunchbox`·`p-egg`는 한 번 내보내면 바꾸지 않음. 모아 본 그림 `01-profile-avatars.png`
- 내 정보(21): 계정 칸이 프로필 그림 + "프로필 그림 바꾸기" 단추가 되고 누르면 아래 창(`components/me/ProfileSheet.tsx`):
  사진 올리기·바꾸기(가운데 정사각으로 잘라 512px, 512KB 안으로 품질을 낮춰 가며 굽기) · 기본 그림 고르기 · 닉네임 첫 글자로 · 사진 지우기. 체험판은 가입 안내만
- `ProfileAvatar`: 사진(P38) → 고른 그림 → 첫 글자 차례, 사진을 못 받으면 아래 차례로. 순위 줄(27-v1 모양: 순위 · 얼굴 · 이름+나 · 완료율)과 사진 모음 칸에도 붙임
- 챌린지 달력(27, P39): `ChallengeCalendar`(20 돌아보기 달력과 같은 틀, 날마다 얼굴 최대 3개 + "+n", 기간 밖 먹은 날도 눌림, 달 이동·화살표 키)와
  `ChallengeDaySheet`(사람별 메뉴 그림·이름·사진, 사진은 P34 fetch). 계산은 `domain/challenge/calendar.ts`. 불러오기 실패는 달력 칸에서만 안내
- 참여 안내(26): "참여하면 챌린지 판의 먹은 날·메뉴 이름·사진이 같은 반에 보여요". 처리방침: 프로필 줄과 같은 반에 보이는 것 문구 추가
- 새로 읽기: 프로필을 바꾸면 내 계정·반 화면·사진·달력, 먹음 사진·그만두기·다시 참여 뒤에는 달력을 다시 읽음. 순위 줄 열쇠는 `participationId`
- 고친 남의 파일 한 줄씩: `hooks/useEatenPhoto.ts`(달력 새로 읽기), `services/api/challengeService.ts`의 `rawRequest` 내보내기(프로필 사진 올리기에 씀, GB-3 범위)

### 확인한 것
- tsc 0건, vitest 48파일 418개 통과(내 새 시험 약 40개: 달력 계산 · 사진 줄이기 · 그림 목록 · 프로필 창 · 반 화면 달력 · 참여 안내 · 처리방침 · 내 정보 프로필 칸), vite build 통과(precache 1,078KB)
- 실제 서버(8080, 0004 적용 뒤, 폭 390, Playwright `e2e/tests/gb-profile-calendar.spec.ts`): 회원 2명 가입 → 반 만들기·참여 → 메뉴 그림·이름을 붙인 판 →
  4통 먹음(사진) → 한 명은 화면에서 그림 고르기·사진 올리기·바꾸기(서버 profile.photoId 확인), 한 명은 API로 그림 고르기 → 반 화면 순위·달력·날 아래 창·사진 모음.
  그림: `docs/develop/design-compare/feedback-2/profile-calendar/01 ~ 08`. 시험 회원 pa·pb와 반 1개는 로컬 DB에 남김
- 못 한 것: 얼굴 4명 이상("+n")·기간 밖 날짜·그만둔 사람 빠짐은 vitest만(실서버 미확인). 폭 360·글꼴 확대·화면 읽기 프로그램·실제 휴대폰 확인 안 함.
  기본 그림 8개를 사용자 눈으로 고르는 일은 안 함(얼굴 모양은 단순함). 반 화면 위쪽 장면 그림 자리는 프론트D 몫


## 메뉴 그림 (G-4, 프론트A, 2026-12-15)

- 범위: dev-plan 15-11 GA-1 ~ GA-4. 그림 열쇠는 svg 파일 이름, 서버는 모양만 검사함 (D-82 ~ D-85)  
- GA-1: `gen:api` 다시 만듦, `MenuThumb`가 `imageKey`를 먼저 보고(없으면 RECIPE만 이름으로, 나머지 첫 글자) 72·88px도 받음.  
  `MenuStack`의 같은 메뉴 판정에 열쇠 포함. 열쇠 목록은 `components/common/menuImages.ts`  
- GA-2: 08 메뉴 고르기에 그림 메뉴 6개(누르면 이름 + 열쇠를 P07로 저장 뒤 붙일 통 고르기, 같은 메뉴가 이미 있으면 다시 저장 안 함),  
  09에 음식 그림 12개 고르기(`PicturePicker`, 안 골라도 저장 = 첫 글자, 단추마다 이름). 안내 글은 `challengeBound`로 가름  
  (`false`만 "나만 보는 이름이에요.", true · 모름은 "챌린지 반에도 보여요.")  
- GA-3: `useAddMyMenu`가 이름 + 열쇠로 멱등 키를 비교, `asContainerMenu`·`MenuChoice`에 열쇠 (옛 기기 저장분은 null)  
- GA-4: 돌아보기 지난 판 카드에 메뉴 그림 겹쳐 놓기(`menus`, 없으면 이름만), 그날 기록 통 줄에 메뉴 그림(`menuImageKey`)  
- 음식 그림 12개 `f-*.svg`: `frontend/scripts/make-menu-art.py`로 만듦 (밥·국찌개·카레·볶음밥·파스타·샐러드·생선·달걀·고기구이·나물·샌드위치·면)  
- 시험: vitest 418개 통과(전체), tsc·build 통과. 새 시험은 menuImages·MenuThumb·MyMenuSheet·menuPictures(돌아보기)·  
  usePlanCreation(멱등 키)·planCreation. 브라우저: `e2e/tests/ga-menu-picture.spec.ts` 1개 통과 (실제 서버, 폭 390)  
- 캡처: `docs/develop/design-compare/feedback-2/menu/` 00 ~ 05  
- 보지 못한 것: 돌아보기 달력·지난 판 카드의 실제 화면(시험 코드로만 확인), 폭 360, 반(챌린지) 화면의 메뉴 그림(프론트B 몫),  
  17 판 결과의 메뉴 그림(15-11 일감표에 없어 손대지 않음)

## G-5 장면 그림 적용 (2026-12-15, 데브-프론트D)
- 사용자가 고른 안1(평면 일러스트)을 앱 화면 전체에 적용함. 평면 단색만 쓰고 그라데이션 · 광택 · 3D · 실제 음식 사진은 쓰지 않음  
- 그림 20장: frontend/src/assets/images/scene/*.svg (모두 4.6KB 이하, 합계 약 50KB)  
  생성기 docs/develop/design-compare/feedback-2/illust-applied/gen_scenes.py (얼굴 4종, 머리 모양 · 피부색만 다름)  
- 부품: components/common/Scene.tsx (꾸밈 그림이라 alt 비움 + aria-hidden, 못 불러오면 자리 없이 사라짐), cheerStageOf()  
- 화면별 그림  
  | 화면 | 그림 |  
  |---|---|  
  | 01 첫 화면 | start (도시락 든 사람 + 통 선반). 높이 780 이하 화면은 그림 폭을 줄여 단추를 첫 화면 안에 둠 |  
  | 02 먹을 날 | days (달력 + 손 흔드는 사람) |  
  | 03 통 수 | count (통 네 개) |  
  | 10 오늘 | 오늘의 메뉴 그림 88px(MenuThumb), 먹은 만큼 바뀌는 응원 cheer-0 ~ 3 (0 안 먹음, 1 절반 전, 2 절반 넘음, 3 마지막 한 통) |  
  | 10 쉬는 화면 · 13 쉬는 화면 | rest |  
  | 13 이번 판 | week |  
  | 17 판 결과 | 다 먹음 result-done, 아쉬움 result-miss (위로 + 새싹) |  
  | 18 · 19 | blanks · reasons |  
  | 20 돌아보기 비었을 때 | history-empty |  
  | 23 로그인 · 24 가입 | login · signup |  
  | 27 반 화면 | class (세 사람) |  
  | 오류 · 끊김 · 없는 화면 | error (이번 판 · 판 결과 불러오기 실패), offline (오늘 불러오기 실패), notfound |  
- 사용법 안내가 찾는 CSS 클래스(.cal-card, .count-card, main .card-hero 등)는 바꾸지 않음. 그림은 그 앞에 추가만 함  
- 시험: Scene.test.tsx 13개 추가. 브라우저 캡처 e2e/tests/gc-illust.spec.ts (폭 390, 01 · 10은 360x740도 단추 위치 확인)  
- 캡처: docs/develop/design-compare/feedback-2/illust-applied/  
- 남은 확인: 쉬는 화면(rest) · 13 불러오기 실패는 실제 화면 캡처로 못 봄(rest는 모음 그림으로만 확인)  

## 챌린지 연결 판의 먹음·사진 자동 반영 (H-1, 2026-12-15, 프론트)
- 까닭: 판을 시작한 뒤 챌린지를 만들면 그 판이 연결되지 않아, 먹음은 사진 없이 기록되고 사진은 기기 안에만 남았음  
  서버가 만들기(P30)·참여(P25) 때 겹치는 진행 중 판을 바로 연결하고, 오늘 값(P01) 통마다 challengePhotoId를 줌 (gen:api 다시 생성)  
- 자동 올리기 (services/challenge/photoSync.ts + hooks/OutboxSyncBridge.tsx, 순수 가르기는 domain/challenge/photoSync.ts)  
  - 대상: 연결된 판(challengePhotoRequired)에서 먹음이고 challengePhotoId가 null이며, 이 기기에 그 통 사진이 있는 통  
  - 때: 오늘 값을 새로 받을 때(앱 열기·오늘 화면·만들기/참여 직후), 인터넷이 다시 연결됐을 때  
  - 한 통씩 차례로(사슬), 한 번 올린 통은 다시 안 올림, 실패는 체크를 막지 않고 30초 뒤(연결 복구 때는 바로) 다시  
  - 다른 회원 사진(저장 열쇠 sub 다름)은 후보에서 뺌. 값이 아예 없으면(옛 서버·기기 사본) 건드리지 않음  
  - P32 method는 CORRECTION (이미 먹음인 통은 서버가 먹은 날짜를 그대로 두고 사진만 붙임)  
- 사진 없는 먹음 통: 오늘·이번 판에 "반에 사진 올리기" 줄(components/challenge/ClassPhotoMissing.tsx). 먹음+사진 창을 attach 모드로 재사용  
  (먹음을 오늘 값에 다시 얹지 않음). 안 올려도 먹음은 반에 셈  
- 새로 읽기: 만들기·참여 뒤 오늘 값을 화면이 없어도 바로 다시 읽음. 먹음·되돌림(보낼 목록 처리)·사진 올림 뒤 반 화면·사진·반 달력·돌아보기 달력/그날 반 사진 무효화  
  반 화면·사진·달력은 들어올 때마다 최신으로, 켜 둔 동안 60초마다 읽음(BOARD_REFRESH_MS)  
- 만들기·참여 화면: 진행 중 판이 있으면 누르기 전에 LINK_RUNNING_PLAN_NOTE. 결과 문구는 countsFromNextPlan에 맞춤  
  (false "하고 있던 판도 바로 반에 보여요", true "다음에 시작하는 판부터 세요")  
- 문구: 09 메뉴 이름 안내(연결 안 된 판) "지금은 나만 봐요. 반 챌린지에 참여하면 반에도 보여요", 처음 사진 알림 띠·방금 먹은 통 줄·처리방침(사진·묶임 설명) 사실에 맞게 고침  
- 타입: 통 challengePhotoId가 필수 값이 되어 새 통을 만드는 곳(planView·serverMerge·ContainersPage)과 시험 자료에 null을 채움  
- 시험 결과 (실제로 돌림)  
  - tsc -b 통과, vitest 51파일 447개 통과 (이번에 더한 것: domain photoSync 6, service photoSync 6, useChallenge 2, 만들기·참여 안내 4, 오늘 화면 자동 올리기·단추 2)  
  - npm run build 통과 (precache 1,158,820 / 1,500,000 바이트)  
  - e2e(실제 서버, 새 계정만 씀): TC-120 새 규칙으로 고침 + TC-120b 더함, 둘 다 통과  
    TC-120b: 판 시작(API) → 화면에서 먹음 + 기기 사진 → 먹음(사진 없음) → 챌린지 만들기(안내 문구·자동 PUT 200) → 반 화면 먹은 통 2·사진 1  
    → 오늘 화면 "반에 사진 올리기"로 2번 통 사진 → 반 화면 사진 2장 (같은 통 중복 올림 없음을 DB로 확인)  
  - 캡처: docs/develop/design-compare/feedback-3/h1-1 ~ h1-5 (만들기 안내, 만든 뒤, 반 화면, 오늘 단추, 사진 2장)  
- 마무리 보완 (사용자 팀 확인 뒤)  
  1. 이번 판 "통 기록" 아래 창(연결된 판 · 먹음 통, components/challenge/ClassPhotoPart.tsx): 이 기기 사진을 보여 주고, 없고 반 사진 번호만 있으면(다른 기기)  
     서버 사진(P34)을 받아 보여 줌. "사진 바꾸기" → 사진만 올리기 창(attach)으로 P32 교체. 기기 사진도 같이 바뀌고 반 사진 파일 캐시(challengePhoto)도 비움.  
     먹은 날짜는 그대로(DB 확인). "사진 빼기"는 없음(반 사진을 지우는 길이 없음, 먹음을 되돌리면 빠짐). 반 사진도 없으면 "반에 사진 올리기"  
  2. 서버가 4xx(401·408·429 제외)로 자동 올리기를 거절한 통: 이번 실행 동안 자동 재시도 멈춤(force여도), "반에 사진 올리기" 줄에 나옴.  
     연결 끊김·401·408·429·5xx는 그대로 다시 시도. 다른 사진으로 올려 성공하면 거절 표시가 풀림  
  3. "반에 사진 올리기" 줄: 번호와 메뉴 이름 위아래 두 줄, 오른쪽 글 "사진 올리기"(한 줄, aria-label은 "n번째 통 메뉴, 반에 사진 올리기" 그대로)  
  - 같은 화면에 먹음 사진 창이 여러 개라 id 중복이 생겨 sheetId 속성으로 나눔(sheet-attach-photo-plan · -missing)  
  - 브라우저 시험(실제 서버, 새 계정): TC-120 · TC-120b · TC-128 통과, TC-120c 새로 더해 통과 (서버 사진 보임 → 사진 바꾸기 → PUT 200, 서버 파일·내용 바뀜,  
    먹은 시각 그대로, 반 친구(호스트) 브라우저에서 바뀐 사진 확인). 캡처 feedback-3/h1-6 ~ h1-9 (오늘 화면 줄은 h1-4)  
- 못 본 것: 비행기 모드에서 돌아와 자동으로 올라가는 길(online 이벤트)은 vitest 안 단위로만 확인, 브라우저로는 안 봄.  
  60초 갱신은 시간 흉내 시험으로만 확인(다른 사람 기록이 실제로 뜨는 두 브라우저 시험 안 함).  
  4xx 거절 → 단추 길은 vitest(오늘 화면)로만 확인, 실제 서버로 거절을 만들어 보지 않음  
