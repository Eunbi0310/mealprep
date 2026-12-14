# 종합 개발 계획서 - 프론트엔드 영역 초안

> 작성: 데브-프론트(프론트엔드 개발자) / 2026-12-12 / develop Phase 1 / Step 1-1 / 상태: 초안 (아키 통합 대기)  
> 개발 범위: Phase 1 MVP v1.0 (S1 ~ S6 Must, 로컬 동작 확인). v1.1 이후 기능·AWS 배포는 뺌  
> 담당 몫: 가이드 `dev-plan.md` 6 ~ 9번, 출력 형식 섹션 5, 섹션 10-5 프론트엔드 행, 프론트엔드 환경 변수  
> 입력: `docs/plan/design/uiux/uiux.md`(화면 명세, 2026-12-12판), `style-guide.md`, `prototype/README.md`,  
> `prototype/_공통사용법.md`, `docs/design/api/prep-service-api.yaml`(27개), `recipe-service-api.yaml`(6개),  
> `docs/design/high-level-architecture.md` v1.2(6.1.2 · 6.1.3 · 6.6 · 8.1.1 · 11.2.1 · 14.1),  
> `docs/design/sequence/api-path-list.md`, 외부 시퀀스 01 ~ 09, `docs/plan/design/userstory.md` 7장  
> 표기: 설계서·명세에 근거 없는 값은 "(가정)", 실제 기기·서비스에서 확인해야 하는 값은 "확인 필요(PoC)"

---

## 0. 아키에게 먼저 (요약)

- 화면 24개 중 v1.0 20개를 만듦. 조건부 2개(06 · 07, 기본 v1.1)와 v1.1 2개(23 · 24)는 뺌  
- v1.0 화면이 부르는 API는 33개 중 18개 (prep-service 17 · recipe-service 1). 안 쓰는 15개는 모두 v1.1 · 조건부 몫  
- 명세에 없는데 화면이 필요한 값 9건 (3-3장). 가장 큰 것은 "13 이번 판 통 목록을 서버에서 읽는 경로 없음"  
- 개발 차례: 공통 기반 → **10 오늘** → 11 · 12 → 13 → 판 저장 길(02 · 03 · 04 · 05 · 08) → 판 끝 길(15 ~ 19)  
  → 20 · 21 · 22 → 09 · 14 → 01 둘러보기 마무리 → 먹음 사진(4주차 관문 결과에 따름)  
- 결정이 필요한 쟁점 12건은 9장

---

## 1. 프론트엔드 범위 (가이드 6번)

### 1-1. 근거 문서 (프론트엔드 설계서 대체)

- 가이드가 읽으라는 `docs/design/frontend/*.md`는 없음. 아래 문서를 프론트엔드 계약으로 씀

| 가이드 입력 | 이 프로젝트에서 대신 쓰는 문서 | 쓰는 몫 |  
|----------|------------------------|-------|  
| `frontend/uiux-design.md` | `docs/plan/design/uiux/uiux.md` 2-3장 · 4장 | 화면 목록, 화면별 상태 · 문구 · 흐름 |  
| (스타일) | `docs/plan/design/uiux/style-guide.md` | 색 · 글꼴 · 간격 · 움직임 숫자 |  
| `frontend/api-mapping.md` | 이 문서 3장 (화면 명세 × API 명세 2개 × 외부 시퀀스) | 화면별 연동 API |  
| 화면 구조 · 부품 | `prototype/*.html`, `common.css`, `common.js`, `_공통사용법.md` | 화면 짜임, 공통 부품, 문구 |  
| 기술스택 · 화면 결정 | HL 6.1.2 · 6.1.3 · 6.6 · 8.1.1 | 버전, SW 1개, 보낼 목록 규칙, 오류 정규화 |

- 명세와 프로토타입이 다르면 명세(uiux.md)를 따름. uiux.md에 `[프로토타입 반영 전]`이 붙은 곳이 그 예  
  (01 "이미 가입했어요 · 로그인" · 로그인 풀린 사람 안내 줄, 04 구글 버튼 · 카카오톡 안 안내 · 다시 로그인 상태,  
  05 사진 한 줄, 10 첫 사진 알림 띠, 22 "통 사진 포함" 문구)

### 1-2. 앱 구성

| 항목 | 내용 | 근거 |  
|-----|-----|-----|  
| 앱 | `mealprep-web` 1개. React 정적 빌드 PWA, 서버 화면 그리기(SSR) 없음 | HL 6.1.2, 6.2 |  
| 부르는 서비스 | prep-service `/api/prep/*`(모두 토큰), recipe-service `/api/recipes/*`(GET만 공개) | HL 8.1.1 |  
| 서비스 워커 | 1개 (`injectManifest`): 미리 받기 + Firebase 알림 받기 | HL 6.1.3 1번, ADR-021 |  
| 기기 저장 | IndexedDB(idb): 오늘 판 사본, 보낼 목록, 둘러본 값, 갱신 토큰, 먹음 사진 | HL 6.1.3 · 6.6 |  
| 로그인 | Cognito 관리형 로그인 + PKCE, `identity_provider`로 카카오 · 구글 고름 | HL 11.2.1, ADR-023 |  
| 날짜 | 늘 `Asia/Seoul` 기준 (기기 시간대 무시). 판 끝 판정 주인은 서버 | HL 6.1.3 4번 |  
| 분석 도구 | 앱에 GTM 0개 (랜딩 · 프로토타입 GTM은 그대로) | HL 6.1.3 8번 |

### 1-3. 범위 안 · 밖

**범위 안**  
- 화면 20개 (2장 표의 "포함"), 아래 창 6개 포함 (04 · 09 · 11 · 12 · 18 · 19)  
- 앱 밖 알림 1종: 예정일 하루 전 알림 받기, 누르면 10 상태 C (uiux 4-25, UFR-PREP-420 · 425)  
- 공통 기반 9가지 (1-4장)  
- 먹음 사진(UFR-PREP-185): 기기 안에만. 출시 차례(v1.0 / v1.1)는 4주차 관문에서 정함 → 개발 차례 맨 뒤

**범위 밖**  
- 06 레시피 고르기 · 07 레시피 보관 방법 (조건부, 기본 v1.1 첫 묶음)  
- 23 맛 바꾸기 · 24 반 챌린지 (v1.1)  
- v1.0 화면 안 `[v1.1]` · `[v1.2]` 칸: 지난 판 보기, 1통 지름길, 예정일 미루기, 판 결과 고치기, 저녁 알림 스위치,  
  점심값 설정, 사 먹었다면 든 돈, 돌아옴 안내, 맛 바꾸기 · 반 진행 줄  
- 도시락 싼 날 수 알약: 프로토타입은 "다음 버전" 미리 보기로 보였으나 앱 v1.0에서는 숨김 (가정, 9장 쟁점 10)  
- 로그아웃 (uiux 12장 3번: 두지 않음), 사진 서버 저장, AWS 배포 · CloudFront 머리글(CSP) 설정 (배포 단계)

### 1-4. 공통 기반 (Phase 1 환경 구성 몫)

| 번호 | 기반 | 하는 일 | 근거 |  
|-----|-----|-------|-----|  
| B1 | 앱 껍데기 · SW | 라우팅, 아래 탭 4칸, 판 돌아보기 띠, SW 1개(미리 받기, 알림 받기 자리) | HL 6.1.3 1번 |  
| B2 | 스타일 토큰 | style-guide 색 · 글자 단계 · 간격 → CSS 변수, 뿌리 글자 크기 시스템 값 + `rem` | HL 6.1.3 5번 |  
| B3 | 글꼴 | Pretendard woff2 한글 부분 집합, 굵기 2 ~ 3개, `font-display: swap` | HL 6.1.3 6번 |  
| B4 | 공통 부품 | 프로토타입 `common.js` 부품을 React 부품으로 (버튼 · 카드 5종 · 아래 창 · 알림 띠 등) | uiux 5장 |  
| B5 | API 층 | `openapi-typescript` 형, 오류 `ErrorResponse` 정규화, 멱등 키, `X-Client-Version` | HL 6.1.2, 8.1.1 |  
| B6 | 기기 저장 | idb 감싸기: 판 사본 · 보낼 목록 · 둘러본 값 · 갱신 토큰 · 사진, 저장 모양 판 번호 | HL 6.6 |  
| B7 | 보낼 목록 | 기록 경로를 기기 먼저 저장 → 차례대로 보냄, 응답별 처리, 24시간 칩 | HL 6.6, 결정 5 |  
| B8 | 로그인 층 | `AUTH_MODE` 갈래: dev(개발용 로그인 대체) / cognito(PKCE). 토큰 갱신(T16) | 6-4장, HL 11.2.1 |  
| B9 | 시험 바탕 | Vitest · Playwright · axe, 경계 시험 값 JSON(`tests/boundary-cases.json`, 가정) 함께 읽기 | HL 6.3 |

- 보낼 목록에 드는 경로: P09 · P10 · P11 · P13 · P18 · P19 (v1.0 6개). P12는 v1.1 (api-path-list 결정 5)  
- 그 밖의 쓰기(P06 · P07 · P15 · P16 · P22)는 응답을 기다려 다음 화면으로 갈림

---

## 2. 페이지 목록 (가이드 7번)

- 라우트 경로는 모두 (가정). 화면 번호 · 이름 · 파일은 uiux.md 2-3장 그대로  
- 아래 창은 라우트 없이 바탕 화면 위에 열림 (뒤로 가기로 닫힘, 가정)

| 번호 | 화면 | 종류 | 라우트 (가정) | 출시 | 이번 개발 | 프로토타입 파일 |  
|-----|-----|-----|-----------|-----|--------|------------|  
| 01 | 첫 화면 | 화면 | `/` | v1.0 | 포함 | `01-첫화면.html` |  
| 02 | 먹을 날 고르기 | 화면 | `/plan/new/days` | v1.0 | 포함 | `02-먹을날고르기.html` |  
| 03 | 통 수 정하기 | 화면 | `/plan/new/count` | v1.0 | 포함 | `03-통수정하기.html` |  
| 04 | 가입 안내 | 아래 창 (03 · 01 위) | - | v1.0 | 포함 | `04-가입안내.html` |  
| 05 | 개인정보 처리방침 | 화면 | `/privacy` | v1.0 | 포함 | `05-개인정보처리방침.html` |  
| 06 | 레시피 고르기 | 화면 | - | 조건부 | **제외** (기본 v1.1) | `06-레시피고르기.html` |  
| 07 | 레시피 보관 방법 | 화면 | - | 조건부 | **제외** (기본 v1.1) | `07-레시피보관방법.html` |  
| 08 | 만든 통 기록 | 화면 | `/plan/containers` | v1.0 | 포함 | `08-만든통기록.html` |  
| 09 | 내 메뉴 이름 적기 | 아래 창 (08 위) | - | v1.0 | 포함 | `09-내메뉴이름적기.html` |  
| 10 | 오늘 | 화면 (탭 1) | `/today` | v1.0 | 포함 (최우선) | `10-오늘.html` |  
| 11 | 못 먹음 고르기 | 아래 창 (10 위) | - | v1.0 | 포함 | `11-못먹음고르기.html` |  
| 12 | 통을 더 만들었나요 | 아래 창 (10 · 13 위) | - | v1.0 | 포함 | `12-통더만들었나요.html` |  
| 13 | 이번 판 | 화면 (탭 2) | `/plan` | v1.0 | 포함 | `13-이번판.html` |  
| 14 | 보관 안내 다시 보기 | 화면 | `/storage-guide` | v1.0 | 포함 | `14-보관안내다시보기.html` |  
| 15 | 빈칸 메우기 | 화면 | `/review/blanks` | v1.0 | 포함 | `15-빈칸메우기.html` |  
| 16 | 까닭과 양 | 화면 | `/review/reasons` | v1.0 | 포함 | `16-까닭과양.html` |  
| 17 | 판 결과 | 화면 | `/review/result` | v1.0 | 포함 | `17-판결과.html` |  
| 18 | 다음 판 날짜 | 아래 창 (17 위) | - | v1.0 | 포함 | `18-다음판날짜.html` |  
| 19 | 알림 동의 | 아래 창 (18 뒤) | - | v1.0 | 포함 | `19-알림동의.html` |  
| 20 | 돌아보기 | 화면 (탭 3) | `/history` | v1.0 | 포함 | `20-돌아보기.html` |  
| 21 | 내 정보 | 화면 (탭 4) | `/me` | v1.0 | 포함 | `21-내정보.html` |  
| 22 | 탈퇴 확인 | 화면 | `/me/withdraw` | v1.0 | 포함 | `22-탈퇴확인.html` |  
| 23 | 맛 바꾸기 | 화면 | - | v1.1 | **제외** | `23-맛바꾸기.html` |  
| 24 | 반 챌린지 | 화면 | - | v1.1 | **제외** | `24-반챌린지.html` |

- 합계: 포함 20 (화면 14 · 아래 창 6), 제외 4  
- 로그인 돌아오는 주소 1개 더 필요: `/auth/callback` (가정, Cognito 관리형 로그인이 코드와 함께 돌려보내는 곳)  
- 앱을 열 때 첫 화면: 가입 전 01, 가입 뒤 10 (판이 끝났으면 10 상태 G). 판 돌아보기 띠는 10 · 13 · 20 · 21 맨 위

---

## 3. API 매핑 (가이드 8번)

### 3-1. v1.0이 쓰는 API 18개 (번호 풀이)

- 번호는 `api-path-list.md` 4 · 5장의 P · R 번호. "보낼 목록 예" = 기기 먼저 저장 뒤 끊기면 다시 보냄

| 번호 | operationId | 메서드 · 경로 | 보낼 목록 | 멱등 키 |  
|-----|-------------|-------------|--------|------|  
| P01 | `getToday` | `GET /api/prep/today` | - | - |  
| P03 | `getPlanGuide` | `GET /api/prep/plan-guide` | - | - |  
| P04 | `getCalendar` | `GET /api/prep/calendar?from=&to=` | - | - |  
| P05 | `getCalendarDay` | `GET /api/prep/calendar/{date}` | - | - |  
| P06 | `startPlan` | `POST /api/prep/plans` | - | 필수 |  
| P07 | `addMyMenu` | `POST /api/prep/plans/{planId}/my-menus` | - | 필수 |  
| P09 | `recordContainers` | `POST /api/prep/plans/{planId}/containers` | 예 | 필수 |  
| P10 | `adjustContainerCount` | `PATCH /api/prep/plans/{planId}/containers` | 예 | 필수 |  
| P11 | `changeContainerStatus` | `POST .../plans/{planId}/containers/{containerId}/status-changes` | 예 | 필수 |  
| P13 | `recordGuideView` | `POST /api/prep/plans/{planId}/guide-views` | 예 | 필수 |  
| P15 | `setNotificationConsent` | `PUT /api/prep/members/me/notification-consent` | - | - |  
| P16 | `withdrawMember` | `DELETE /api/prep/members/me` | - | - |  
| P17 | `getPlanReview` | `GET /api/prep/plans/{planId}/review` | - | - |  
| P18 | `fillBlanks` | `POST /api/prep/plans/{planId}/blank-fills` | 예 | 필수 |  
| P19 | `recordReflection` | `POST /api/prep/plans/{planId}/reflection` | 예 | 필수 |  
| P20 | `getPlanResult` | `GET /api/prep/plans/{planId}/result` | - | - |  
| P22 | `setNextSchedule` | `PUT /api/prep/plans/{planId}/next-schedule` | - | - |  
| R04 | `getCommonStorageGuide` | `GET /api/recipes/storage-guides/common` (공개) | - | - |

- REST가 아닌 연동 3가지: (1) Cognito 관리형 로그인 + PKCE (04, T5) (2) 갱신 토큰으로 토큰 새로 받기 (T16)  
  (3) Firebase `getToken` → 기기 토큰 (19 · 21, P15에 실어 보냄)

### 3-2. 화면별 연동 API

- 한 줄 = 화면 하나 × API 하나. API가 없는 화면은 "없음"과 까닭

| 화면 | 연동 API | 부르는 때 · 쓰는 값 |  
|-----|--------|----------------|  
| 01 | 없음 | 정적 화면. 둘러본 값은 기기 저장. 로그인된 사람이면 P01로 10으로 감 (10 몫) |  
| 02 | P04 `getCalendar` | 가입한 사람만. 첫 판 시작 날 · 기록 있는 날로 달력 범위 · 점 표시 |  
| 02 | P05 `getCalendarDay` | 기록 있는 지난 날을 누를 때. 그날 통 · 메뉴 · 상태 칩 (보기만) |  
| 02 | (가입 전) 없음 | 범위 값(먹을 날 1 ~ 14, 기본 7일)은 화면 파일 상수 (api-path-list 결정 4) |  
| 03 | P03 `getPlanGuide` | 가입한 사람만. 안내 규칙 번호 · 기준 통 수 · 범위 · 진행 중 판. 실패면 규칙 4 |  
| 03 | P06 `startPlan` | "판 시작". 가입한 사람은 바로, 가입 전이면 04 로그인 성공 뒤. 409면 "진행 중인 판" |  
| 04 | P06 `startPlan` | 로그인 성공 뒤 `consent`(14세 확인 · 처리방침 판) 실어 판 시작 → `memberCreated` |  
| 04 | P01 `getToday` | "다시 로그인" 상태일 때 로그인 뒤. 판 기록 없으면 02, 있으면 10 |  
| 05 | 없음 | 정적 글 (처리방침 판 번호는 환경 값 `PRIVACY_POLICY_VERSION`) |  
| 08 | P09 `recordContainers` | "다 담았어요". 통 수 + 통마다 메뉴. 409 `CONTAINERS_ALREADY_RECORDED`면 서버 값 |  
| 08 | R04 `getCommonStorageGuide` | 화면 열 때. 공통 보관 안내 3줄 (UNVERIFIED 줄은 "보관 방법 확인 안 됨") |  
| 09 | P07 `addMyMenu` | "저장". 응답 `myMenuId`를 08 통 칸에 붙임 |  
| 10 | P01 `getToday` | 앱 열 때 · 다시 보일 때 · 보낼 목록 비운 뒤. 판 상태 A · B · C · G, 오늘의 통, 진행 현황 |  
| 10 | P11 `changeContainerStatus` | "먹음"(EATEN, AT_THE_TIME), 되돌리기(UNDECIDED, CORRECTION). 409 → 12 또는 G |  
| 11 | P11 `changeContainerStatus` | 줄 하나 누름: NOT_EATEN 또는 DISCARDED_SPOILED |  
| 12 | P10 `adjustContainerCount` | "n통으로 고치기". 409 `BELOW_CHECKED_COUNT` · `PLAN_ENDED` 문구 갈림 |  
| 13 | P01 `getToday` | 판 번호 · 진행 현황 (통 목록은 3-3장 F1: 경로 없음) |  
| 13 | P04 `getCalendar` · P05 `getCalendarDay` | 먹을 날 줄의 기록 있는 날 점, 날짜를 누를 때 그날 통 (02와 같은 규칙) |  
| 13 | P11 `changeContainerStatus` | 통 줄 상태 고치기 (CORRECTION, 판 끝 전까지). 409 `PLAN_ENDED`면 알림 띠 |  
| 13 | P10 `adjustContainerCount` | "만든 통 수 고치기" (12와 같은 짜임) |  
| 14 | R04 `getCommonStorageGuide` | 화면 열 때. 공통 3줄. 통 이름은 판 사본의 메뉴 이름으로 묶어 보임 |  
| 14 | P13 `recordGuideView` | 화면 열 때 kind `STORAGE_REVISIT` (보낼 목록) |  
| 15 | P17 `getPlanReview` | 빈칸 통 목록. 빈칸 0이면 16으로 건너뜀 |  
| 15 | P18 `fillBlanks` | "다음": `fills` 또는 `allEaten`. "지금은 넘어갈게요"는 부르지 않음 (가정) |  
| 16 | P17 `getPlanReview` | 까닭 물을 통 · 미리 정한 통 · 양 물을지 · 이미 남긴 답 |  
| 16 | P19 `recordReflection` | "다음" · "넘어가기"(SKIPPED). 응답 `personalStandard`를 17에 넘김. 409 이미 답함 |  
| 17 | P20 `getPlanResult` | 결과 숫자 · 완료율 · 응원 종류 · 나만의 기준 · 다음 판 기본 일수 |  
| 18 | P22 `setNextSchedule` | "그날 시작할게요" · 창 닫기(기본 7일). 응답 `askNotificationConsent`면 19 |  
| 19 | P15 `setNotificationConsent` | "받을래요"(기기 허락 → Firebase 기기 토큰) / "안 받을래요" |  
| 20 | P01 `getToday` | 지난 판 번호 · 다음 판 예정일 · 진행 중 판 숫자 (3-3장 F6 참고) |  
| 20 | P20 `getPlanResult` | 가장 최근 마친 판 결과 · 나만의 기준 (보기만) |  
| 21 | P15 `setNotificationConsent` | 예정일 알림 스위치 켬 · 끔 (지금 값 읽기는 3-3장 F7) |  
| 21 | 없음 (토큰) | 가입한 계정(카카오 · 구글): ID 토큰 클레임에서 읽음 (가정, 3-3장 F8) |  
| 22 | P16 `withdrawMember` | "탈퇴하기". 204 뒤 기기 저장소 모두 비움(사진 포함) → 01 |

### 3-3. 명세에 없는데 화면이 필요한 값 (아키 결정 필요)

- 화면은 "판 사본(기기)으로 먼저 그리고 P01로 맞춤"(외부 시퀀스 05). 그런데 P01 응답에 판 사본을 다시 채울 값이  
  모자라, 새 기기 · 기기 비움 · 다른 기기 체크 뒤에는 화면이 비거나 틀림. 아래 F1 ~ F4가 같은 뿌리

| 번호 | 화면 | 필요한 값 | 지금 명세 | 제안 (아키 결정) |  
|-----|-----|---------|--------|--------------|  
| F1 | 13 | 통 전체 목록 (번호 · 메뉴 · 상태 · 체크한 날), 먹을 날 목록 | 읽는 경로 없음 (containers는 POST · PATCH만) | 판 하나 읽기 GET 1개 더함 |  
| F2 | 10 | 판 기간(첫날 ~ 마지막 날), 통별 상태 칸, 못 먹음 · 버림 수 | `Progress`는 만든 · 먹은 · 남은 수만 | F1 값을 P01에 선택 필드로 |  
| F3 | 10 | 다음 통 미리 보기 (오늘의 통 다음 "안 정함" 통) | `todayContainer` 하나만 | F1로 해결, 또는 `nextContainer` |  
| F4 | 10 G | 끝난 판의 먹은 통 수 ("5통 중 3통 먹었어요", 다 먹음 판단) | `PlanEndSummary`는 만든 · 빈칸 수만 | ENDED에도 `progress` 채움을 명시 |  
| F5 | 08 | 메뉴 고르기 창의 내 메뉴 목록 | 내 메뉴 읽기 경로 없음 | 같은 판 P07 응답을 기기에 모음 (가정) |  
| F6 | 20 | 진행 중 판이 있을 때 "가장 최근 마친 판" 번호 | `lastPlanId`는 판 없음 · 판 끝남 때만 | `lastPlanId`를 늘 채움 |  
| F7 | 21 | 예정일 알림 스위치의 지금 값 (받음 · 안 받음 · 안 물음) | 동의 읽기 경로 없음 (P15는 PUT) | P01에 `consentStatus` 더함 |  
| F8 | 21 | 가입한 계정 (카카오 · 구글) | API에 없음 | ID 토큰 `identities` 클레임 (확인 필요(PoC)) |  
| F9 | 19 | 기기 토큰 없이 "받을래요" (아이폰 홈 화면 밖 · 로컬) | 받음이면 `deviceToken` 필수 | 6.1.3 2번 안내 갈래 + 로컬 값 |

- F1 · F2 · F3은 경로 1개(예: `GET /api/prep/plans/{planId}`)로 함께 풀림. HL 6.5 3번 "필드 더하기만" 규칙 안이라  
  P01에 선택 필드를 더하는 쪽도 됨. 어느 쪽이든 서버 먼저 배포  
- F1이 정해지기 전 13은 판 사본(기기)으로만 그림 (같은 기기에서 판을 시작한 경우만 맞음)  
- F4: P01 `progress`가 `nullable`이고 언제 채우는지 설명이 없음. ENDED에서 채운다고 적으면 끝남  
- F6 대안: v1.1 경로 P02 `listEndedPlans`를 v1.0에 앞당겨 씀 (경로는 이미 설계됨)  
- F9 로컬: Firebase 설정이 없으면 "받을래요"를 보내지 않고 안내 띠만 (가정). 백엔드와 맞출 값은 6-4장  
- 그 밖의 확인 1건: 18 "새 판 짜기"가 P22를 부르는지 명세에 없음 (uiux 4-18 "예정일 알림 예약 안 함",  
  "02에서 뒤로 → 10 상태 C 예정일 기본 7일"). 부르지 않고 바로 02로 가는 것으로 둠 (가정, 9장 쟁점 4)

### 3-4. v1.0 화면이 쓰지 않는 API (15개)

| 번호 | operationId | 안 쓰는 까닭 | 쓰게 되는 때 |  
|-----|-------------|----------|----------|  
| P02 | `listEndedPlans` | 지난 판 목록은 v1.1 (UFR-PREP-050) | v1.1 셋째 묶음 (F6 대안이면 v1.0) |  
| P08 | `confirmPlanRecipes` | 06 레시피 확정은 v1.1 (UFR-PREP-140) | 조건부 통과 · v1.1 |  
| P12 | `bulkChangeContainerStatus` | 돌아옴 몰아 체크 v1.1 (UFR-PREP-240) | v1.1 셋째 묶음 |  
| P14 | `setEveningReminder` | 저녁 알림 v1.1 (UFR-PREP-110) | v1.1 둘째 묶음 |  
| P21 | `correctPlanResult` | 판 결과 고치기 v1.1 (UFR-PREP-350) | v1.1 첫 묶음 |  
| P23 | `postponeNextSchedule` | 예정일 미루기 v1.1 (UFR-PREP-440) | v1.1 셋째 묶음 |  
| P24 | `findChallengeByInvite` | 반 챌린지 v1.1 (24 화면) | v1.1 첫 묶음 |  
| P25 | `joinChallenge` | 같음 | v1.1 첫 묶음 |  
| P26 | `getChallengeProgress` | 같음 | v1.1 첫 묶음 |  
| P27 | `quitChallenge` | 같음 | v1.1 첫 묶음 |  
| R01 | `listRecipes` | 06 조건부 (UFR-RCP-010) | 솔루션 2 통과 때 |  
| R02 | `getRecipe` | 07 조건부. 표시 규칙(RCP-030)만 v1.0이고 R04 줄에 씀 | 솔루션 2 통과 때 |  
| R03 | `getSauceGuide` | 소스 변주 v1.1 (UFR-RCP-040) | v1.1 둘째 묶음 |  
| R05 | `getStorageGuidesByRefs` | 14 메뉴별 보관 방법은 조건부 (UFR-RCP-050) | 솔루션 2 통과 때 |  
| R06 | `getFlavorGuide` | 23 맛 바꾸기 v1.1 | v1.1 둘째 묶음 |

- 합계 확인: v1.0 사용 18 + 안 씀 15 = 33 (prep 27 · recipe 6)  
- P13 kind 가운데 v1.0이 보내는 값은 `STORAGE_REVISIT` 하나 (`STORAGE_METHOD`는 07, 나머지는 v1.1 · v1.2)

### 3-5. API 층 공통 규칙 (화면 쪽에서 지킬 것)

- 오류 정규화 한 곳: 본문에 `code`가 없는 진입점 응답을 `ErrorResponse`로 맞춤 (HL 8.1.1 표)  
  - 429 → `TOO_MANY_REQUESTS`, 401 → `UNAUTHORIZED`, 5xx · 시간 초과 → prep `INTERNAL_ERROR` · recipe `CONTENT_UNAVAILABLE`  
- 보낼 목록 응답별 처리 (HL 6.6 표): 2xx 지움 / 400 · 404 · 409 그 건만 지우고 서버 값으로 되돌림 /  
  401 멈추고 T16 뒤 다시 / 429 · 5xx · 시간 초과 줄 전체 멈춤, 1 · 2 · 4 ··· 최대 60초(가정)  
- 끊김 판정은 `navigator.onLine`이 아니라 요청 실패 · 시간 초과 (HL 6.6)  
- 체크 보낼 때 누른 시각(`pressedAt`, +09:00)과 멱등 키를 처음부터 함께 보냄 (S3 UFR-PREP-221 조건, userstory 7장)  
- 보낼 목록 한 건마다 만든 사람 `sub`를 붙이고 지금 로그인한 `sub`와 다르면 보내지 않음 (HL 6.6)  
- 완료율 반올림은 화면 한 곳에서만 (HL 6.5 8번, NFR-C4)  
- recipe-service가 멈춰도 체크는 됨: 보관 안내 칸만 "지금은 볼 수 없어요" (NFR-RCP-020)

---

## 4. 개발 순서 (가이드 9번)

### 4-1. 정하는 원칙

1. **10 오늘이 먼저**: 하루 10초 끼니 체크가 제품의 가운데. API 계약(Prism 가짜 서버)으로 10을 먼저 만들고,  
   판을 만드는 길(02 · 03 · 08)은 그 뒤에 붙임 (가짜 서버가 판 있는 상태를 돌려주므로 막히지 않음)  
2. **앞 화면이 뒤 화면의 시험 바탕**: 10 → 13 (같은 체크 경로 P11) → 판 저장 길 → 판 끝 길 (P17 ~ P22)  
3. **유저스토리 스프린트 묶음과 맞춤**: 스프린트 번호는 userstory.md 7장 (S1 · S2 확정, S3 ~ S6 임시)  
4. **결정 대기 화면은 뒤로**: 13 서버 목록(F1), 먹음 사진(4주차 관문), 01 둘러보기 완성(S6)

### 4-2. Phase 1 환경 구성 (프론트엔드)

- 프로젝트 골격 (폴더 이름은 9장 쟁점 1), 패키지 설치, B1 ~ B9 공통 기반 (1-4장)  
- 가짜 서버: Prism 2개 (prep yaml · recipe yaml, 한 Prism은 명세 1개만 띄움, 가정) → `MOCK_MODE=true`  
- 개발용 로그인 대체 (6-4장), 01 첫 화면 길을 로그인 벽 없이 열어 둠 (userstory 7장 S1 준비 몫, UFR-PREP-010 조건)  
- 확인 기준: 개발 서버가 뜨고 10 빈 틀이 가짜 서버 P01 값으로 그려짐, 콘솔 오류 0

### 4-3. Phase 2 화면 개발 차례

| 차례 | 화면 | 스프린트 (UFR) | 앞선 조건 | 비고 |  
|-----|-----|-------------|--------|-----|  
| 1 | 10 오늘 (상태 A ~ G) | S2 (170 · 180 · 220), S3 (290), S4 (420) | B4 · B5 · B6 · B7 | A-2 사진 칸은 차례 10 |  
| 2 | 11 못 먹음 고르기 · 12 통을 더 만들었나요 | S2 (190 · 200 · 160) | 차례 1 | 아래 창 부품 |  
| 3 | 13 이번 판 | S2 (160 · 220), S3 (210) | 차례 1, F1 결정 | F1 전에는 판 사본으로 |  
| 4 | 02 → 03 → 04 → 05 | S1 (060 · 070 · 100 · 020), S4 (075), S5 (025) | B8 | 04 구글 버튼 · 카톡 안내는 S5 |  
| 5 | 08 만든 통 기록 | S1 (150), S5 (155 메뉴 붙이기 · 공통 안내) | 차례 4 | 통 수 먼저, 메뉴 칸은 S5 |  
| 6 | 15 → 16 → 17 | S3 (300 · 310 · 320), S4 (340) | 차례 1 (상태 G) | 판 돌아보기 띠 함께 |  
| 7 | 18 · 19 | S4 (400 · 410 · 425), S5 (430 새 판 짜기) | 차례 6, Firebase 설정 | 알림은 6.1.3 2번 갈래 |  
| 8 | 20 · 21 · 22 | S3 (320), S4 (340 · 410), S5 (040) | 차례 6 · 7 | F6 · F7 · F8 결정 |  
| 9 | 09 · 14 | S5 (130 · 155, RCP-030) | 차례 5 | R04, P13 |  
| 10 | 01 둘러보기 완성 · 먹음 사진 | S6 (010 · 185) | 4주차 관문 | 사진은 (가)안일 때만 v1.0 |

- 병렬: 차례 1 ~ 3(체크 쪽)과 차례 4 · 5(판 저장 쪽)는 공통 기반만 있으면 서로 기다리지 않음 → 두 갈래 동시 가능  
- S6 비기능(NFR-RCP-020 멈춤 대체 문구, NFR-RCP-030 문구 지킬 선, NFR-PREP-070 색만으로 구분 안 함)은  
  화면마다 만들 때 함께 넣고 S6에서는 점검만

### 4-4. Phase 3 통합 연동

- `MOCK_MODE=false`로 바꿔 로컬 prep-service · recipe-service에 붙임 (6-2장 포트)  
- 한 바퀴: 02 → 03 → 04(dev 로그인) → 08 → 10 먹음 × n → 마지막 통 → G → 15 → 16 → 17 → 18 → 19 → 10 상태 C  
- 끊김: 브라우저 오프라인 전환 뒤 체크 3번 → 다시 연결 → 중복 0, 서버 값과 같음  
- 남의 판: `DEV_USER_SUB`를 바꿔 다른 사람 판 번호로 부름 → 404 (NFR-PREP-030)

### 4-5. Phase 4 화면 시험 포인트 (테스트 시나리오에 넘길 것)

| 점검 | 방법 | 근거 |  
|-----|-----|-----|  
| 10 두 버튼이 첫 화면 600px 안 | Playwright 390 × 844, 글꼴 200%에서 버튼 줄 아래 끝 측정 | uiux 4-10, NFR-P1 |  
| 먹음 1초 반영 · 다시 보냄 중복 0 | 비행기 모드 E2E (오프라인 → 체크 → 온라인) | HL 6.3 |  
| 체크 20건 몰아 보내기 | 보낼 목록 20건 쌓은 뒤 연결 | HL 6.6, 12.4 |  
| 날짜 경계 | KST 23:59 / 00:00 / 08:00 앞뒤, 기기 시간대 UTC | HL 6.1.3 4번, 6.3 |  
| 범위 밖 수 | 0 · 29 · 2.5 (03 · 08 · 12), 0 · 61 (18), 0 · 15일 (02) | 가디언 집중 점검 |  
| 접근성 | axe 위반 0, 색만으로 구분 안 함 (통 상태 칩 · 칸) | NFR-PREP-070, uiux 7장 |  
| 화면 예산 | 10 첫 그리기 JS 200KB(gzip) 이하, 글꼴 미리 받기 1.5MB 이하 (둘 다 가정) | HL 6.1.3 6 · 7번 |  
| 금지어 | 화면 문구에 "괜찮아요" · "안전해요" · "먹어도 돼요" · "실패" 0건 | uiux 1-3, NFR-RCP-030 |

---

## 5. 프론트엔드 범위 (dev-plan 섹션 5 초안)

- 연동 API 번호 풀이는 3-1장. 우선순위 = 4-3장 개발 차례 (스프린트)

| 페이지 | 주요 기능 | 연동 API | 우선순위 |  
|-------|----------|---------|---------|  
| 01 첫 화면 | 가입 벽 없는 시작, 다시 로그인 입구, 처리방침 링크 | 없음 (정적) | 10 (S1 준비 몫 · S6) |  
| 02 먹을 날 고르기 | 달력, 기록 있는 날 보기, 1 ~ 14일 범위 | P04 `getCalendar`, P05 `getCalendarDay` | 4 (S1) |  
| 03 통 수 정하기 | 안내 규칙 1 ~ 5 문구, +/- 1 ~ 28, 판 시작 | P03 `getPlanGuide`, P06 `startPlan` | 4 (S1 · S4) |  
| 04 가입 안내 | 14세 확인, 카카오 · 구글 로그인, 다시 로그인 | P06 `startPlan`, P01 `getToday` + Cognito | 4 (S1 · S5) |  
| 05 개인정보 처리방침 | 받는 정보 표, 본문 | 없음 (정적) | 4 (S1) |  
| 08 만든 통 기록 | 통 수, 통마다 메뉴, 공통 보관 안내 3줄 | P09 `recordContainers`, R04 | 5 (S1 · S5) |  
| 09 내 메뉴 이름 적기 | 1 ~ 20자, 건강 정보 안내 | P07 `addMyMenu` | 9 (S5) |  
| 10 오늘 | 오늘의 통, 먹음 · 못 먹음, 되돌리기, 끊김, 판 끝 입구 | P01 `getToday`, P11 | **1 (S2 · S3 · S4)** |  
| 11 못 먹음 고르기 | 못 먹음 · 상해서 버림 한 번 누르기 | P11 `changeContainerStatus` | 2 (S2) |  
| 12 통을 더 만들었나요 | 통을 넘는 체크 막기, 통 수 늘리기 | P10 `adjustContainerCount` | 2 (S2) |  
| 13 이번 판 | 통 목록, 지난 날 고치기, 통 수 고치기 | P01, P04, P05, P11, P10 (+ F1) | 3 (S2 · S3) |  
| 14 보관 안내 다시 보기 | 공통 3줄, 통마다 "확인 안 됨", 연 기록 | R04, P13 `recordGuideView` | 9 (S5) |  
| 15 빈칸 메우기 | 모두 먹음, 통마다 고름, 넘어가기 | P17 `getPlanReview`, P18 `fillBlanks` | 6 (S3) |  
| 16 까닭과 양 | 통별 까닭 칩, 모두 같은 까닭, 양 | P17, P19 `recordReflection` | 6 (S3) |  
| 17 판 결과 | 먹은 통 · 완료율, 응원, 나만의 기준 | P20 `getPlanResult` | 6 (S3 · S4) |  
| 18 다음 판 날짜 | 새 판 짜기, 1 ~ 60일 뒤 예정일 | P22 `setNextSchedule` | 7 (S4 · S5) |  
| 19 알림 동의 | 받을래요 · 안 받을래요, 기기 허락 | P15 `setNotificationConsent` + Firebase | 7 (S4) |  
| 20 돌아보기 | 최근 판 결과, 나만의 기준, 예정일 | P01 `getToday`, P20 `getPlanResult` | 8 (S3 · S4) |  
| 21 내 정보 | 가입 계정, 알림 스위치, 처리방침, 탈퇴 입구 | P15 `setNotificationConsent` (+ F7 · F8) | 8 (S4 · S5) |  
| 22 탈퇴 확인 | 지워지는 것 안내, 탈퇴, 기기 비우기 | P16 `withdrawMember` | 8 (S5) |  
| 06 레시피 고르기 | (제외: 조건부, 기본 v1.1) | 없음 (v1.0 안 씀. 쓸 때 R01 · P07 · P08) | 제외 |  
| 07 레시피 보관 방법 | (제외: 조건부, 기본 v1.1) | 없음 (v1.0 안 씀. 쓸 때 R02 · P13) | 제외 |  
| 23 맛 바꾸기 | (제외: v1.1) | 없음 (v1.0 안 씀. 쓸 때 R06 · P11 · P13) | 제외 |  
| 24 반 챌린지 | (제외: v1.1) | 없음 (v1.0 안 씀. 쓸 때 P24 ~ P27) | 제외 |

- **프로토타입 경로**: `docs/plan/design/uiux/prototype/` (HTML 24개, `common.css`, `common.js`, `images/`, `fonts/`)  
  - 부품 · 저장 키 · 장면 바꾸기 설명: `prototype/_공통사용법.md`. `dist/`는 빌드 결과라 보지 않음  
  - 프로토타입은 localStorage에 기록하고 사진을 dataURL로 둠 → 앱은 IndexedDB + Blob으로 바꿈 (HL 6.1.3 3번)

---

## 6. 프론트엔드 환경 변수

### 6-1. 넘기는 방식

- 가이드(`frontend-env-setup-react.md` 7.1)대로: 저장소 뿌리 `.env` → `tools/generate-runtime-env.sh` →  
  `{프론트엔드 폴더}/public/runtime-env.js`(`window.__runtime_config__`) → `src/config/runtime.ts`  
- 빌드 때 넣는 값(`VITE_*`)은 앱 버전 하나만 (가정). 나머지는 실행 때 값이라 배포 환경마다 파일만 바꿈  
- `runtime-env.js`는 SW 미리 받기 목록에서 뺌 (낡은 설정이 남지 않게, 가정)  
- 경로 앞머리: 가이드 기본 `API_GROUP=/api/v1`은 쓰지 않음. 경로가 `/api/prep/...` · `/api/recipes/...` 전체  
  (api-path-list R1 · R2: 경로에 버전 숫자 없음)

### 6-2. 변수 표

| 이름 | 로컬 예 값 | 용도 | 근거 |  
|-----|---------|-----|-----|  
| `FRONTEND_PORT` | `3000` | 개발 서버 포트. `run-frontend.py`가 읽음 | 가이드 고정 3000 |  
| `MOCK_MODE` | `true` → `false` | Prism 가짜 서버 / 로컬 서비스 갈래 | 가이드 7.1 |  
| `MOCK_PORT` | `4010` | prep yaml Prism 포트 | 가이드 기본 |  
| `MOCK_RECIPE_PORT` | `4011` | recipe yaml Prism 포트 | (가정) 명세 2개 |  
| `PREP_SERVICE_PORT` | `8001` | → `PREP_HOST` | prep yaml 로컬 서버 (가정 포트) |  
| `RECIPE_SERVICE_PORT` | `8000` | → `RECIPE_HOST` | recipe yaml 로컬 서버 |  
| `APP_ENV` | `development` | 환경 이름 (dev 로그인 허용 판단에 씀) | 가이드 7.1 |  
| `AUTH_MODE` | `dev` | `dev` 개발용 로그인 대체 / `cognito` 실제 로그인 | (가정) 6-4장 |  
| `DEV_USER_SUB` | `dev-user-1` | dev 로그인 사용자 번호 (진입점 `sub` 흉내) | (가정) 6-4장 |  
| `DEV_LOGIN_PROVIDER` | `kakao` | dev 로그인 때 21 "가입한 계정" 표시 값 | (가정) F8 |  
| `COGNITO_REGION` | (나중에 설정) | OIDC 발급자 주소 만들기 | `.env.example` |  
| `COGNITO_USER_POOL_ID` | (나중에 설정) | OIDC 발급자 주소 만들기 | `.env.example` |  
| `COGNITO_APP_CLIENT_ID` | (나중에 설정) | 공개 앱 클라이언트 (비밀 없음, PKCE) | `.env.example`, HL 11.2.1 |  
| `COGNITO_DOMAIN` | (나중에 설정) | 관리형 로그인 주소 | `.env.example` |  
| `OAUTH_REDIRECT_URI` | `http://localhost:3000/auth/callback` | 로그인 뒤 돌아올 주소 | (가정) |  
| `COGNITO_IDP_KAKAO` | (나중에 설정) | Cognito에 등록한 카카오 OIDC 제공자 이름 | HL 11.2.1 (이름 가정) |  
| `COGNITO_IDP_GOOGLE` | `Google` | Cognito 구글 제공자 이름 | HL 11.2.1 (확인 필요(PoC)) |  
| `FIREBASE_API_KEY` | (나중에 설정) | 알림 SDK 설정 | Firebase messaging 필수 값 |  
| `FIREBASE_PROJECT_ID` | (나중에 설정) | 같음 | 같음 |  
| `FIREBASE_APP_ID` | (나중에 설정) | 같음 | 같음 |  
| `FIREBASE_MESSAGING_SENDER_ID` | (나중에 설정) | 같음 | 같음 |  
| `FIREBASE_VAPID_KEY` | (나중에 설정) | `getToken`의 웹 푸시 공개 키 | Firebase `GetTokenOptions` |  
| `PRIVACY_POLICY_VERSION` | (가정) `2026-12-v1` | P06 `consent.privacyPolicyVersion`, 05 표시 | prep yaml (형식 가정) |  
| `VITE_APP_VERSION` | `package.json` 버전 | `X-Client-Version` 머리글, 21 "앱 버전" | HL 6.5 3번 |

- Firebase 필수 4개(`apiKey` · `projectId` · `appId` · `messagingSenderId`)는 Firebase JS SDK 원본 코드에서 확인  
  (Context7, 2026-12-12). 하나라도 비면 messaging이 오류를 냄 → 비어 있으면 알림 기능을 끈 채로 앱이 돎 (가정)  
- `COGNITO_*` · `FIREBASE_*`가 비어 있어도 `AUTH_MODE=dev`면 로컬 동작 확인 범위 전부가 돎 (19는 F9 갈래)

### 6-3. 화면에 넘기지 않는 값

| 이름 | 까닭 |  
|-----|-----|  
| `KAKAO_CLIENT_ID` · `KAKAO_CLIENT_SECRET` | 화면은 Cognito와만 말함. 카카오 연결은 Cognito 연합이 함 (HL 11.2.1) |  
| `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` | 같음. 비밀 값은 정적 파일에 절대 넣지 않음 |  
| `MARIADB_*` | 화면과 무관 (로컬 저장소는 PostgreSQL로 바뀜, HL 6.4) |  
| `GEMINI_API_KEY` | 개발용 그림 생성 몫. 앱 실행에 안 씀 |

- 가이드 7.1은 "OAuth2 크리덴셜을 같은 키로 전달"이라 적었으나, 이 프로젝트는 Cognito 연합이라 넘기지 않음 (9장 쟁점 3)

### 6-4. 개발용 로그인 대체 (로그인 설정 "나중에" 동안)

- 배경: 운영에서는 진입점(API Gateway)이 토큰을 검증하고 `X-Mealprep-User-Sub`를 덮어써 넘김. 서비스는 이 머리글만  
  읽음(`auth_sub_header`, HL 8.1.1). 로컬에는 진입점이 없으므로 이 머리글을 누가 붙일지 정해야 함  
- 제안 (가정, 데브-백 · 아키와 맞출 것)  
  1. `AUTH_MODE=dev`면 04의 카카오 · 구글 버튼이 Cognito로 가지 않고 "로그인됨"으로 처리 (14세 확인 · 동의 값은 그대로)  
  2. Vite 개발 서버 프록시가 `/api/prep/*` → `localhost:8001`, `/api/recipes/*` → `localhost:8000`으로 넘기며  
     `/api/prep/*`에만 `X-Mealprep-User-Sub: {DEV_USER_SUB}`를 붙임 (진입점 흉내. 같은 출처라 CORS도 없음)  
  3. 화면 코드는 운영과 같게 `Authorization: Bearer {토큰}`을 보냄. dev 모드 토큰은 고정 글자 (Prism도 통과, 가정)  
  4. 401 시험: 프록시 머리글을 끄는 스위치. 남의 판 404 시험: `DEV_USER_SUB`를 바꿔 다시 띄움  
- 지킬 것: `APP_ENV`가 `development`가 아니면 `AUTH_MODE=dev`를 무시하고 시작을 막음 (가정, CI 검사)  
- 백엔드에 맞출 것: 로컬 prep-service가 머리글 이름 `X-Mealprep-User-Sub`를 그대로 읽음(설정 값 같음),  
  첫 `POST /api/prep/plans`의 `consent`로 회원을 만듦, P15 받음일 때 로컬 FCM은 보내지 않는 가짜 구현 (F9)

---

## 7. 기술스택 정보 (dev-plan 섹션 10-5 프론트엔드 행)

| 영역 | 항목 | 값 | 근거 |  
|-----|-----|----|-----|  
| 프론트엔드 | Node.js | 22 LTS (로컬 22.18.0 확인). Vite 8 요구: 20.19+ · 22.12+ | HL에 없음 → (가정), Vite 공식 문서 |  
| 프론트엔드 | 프레임워크 | React 19.3 | HL 6.1.2 |  
| 프론트엔드 | 빌드 도구 | Vite 8.4 | HL 6.1.2 |  
| 프론트엔드 | 언어 | TypeScript 7.0 (7.0.2). 주변 도구가 안 되면 6.x로 내림 | HL 6.1.2 |  
| 프론트엔드 | PWA | vite-plugin-pwa 2.0 (Workbox), `injectManifest`, SW 1개 | HL 6.1.2, 6.1.3 1번 |  
| 프론트엔드 | 기기 저장 | IndexedDB + idb | HL 6.1.3 후보 표 |  
| 프론트엔드 | 화면 이동 | React Router (판 미정) | HL 6.1.3 후보 표 |  
| 프론트엔드 | 서버 값 | TanStack Query | HL 6.1.3 후보 표 |  
| 프론트엔드 | API 형 | openapi-typescript (yaml 2개에서 생성) | HL 6.1.3 후보 표 |  
| 프론트엔드 | HTTP | `fetch` 얇은 감싸기 (가이드 기본 axios 대신, 가정) | 9장 쟁점 6 |  
| 프론트엔드 | 화면 상태 | Zustand (로그인 상태 · 보낼 목록 칩 정도, 가정) | 가이드 7.3 후보 |  
| 프론트엔드 | 알림 | Firebase JS SDK 13.5 (messaging) | HL 6.1.2 |  
| 프론트엔드 | 로그인 | Cognito 관리형 로그인 + PKCE, OIDC 가벼운 라이브러리 (이름 미정) | HL 6.1.3, 11.2.1 |  
| 프론트엔드 | 시험 | Vitest + Playwright + axe | HL 6.1.3, 6.3 |  
| 프론트엔드 | 스타일 | CSS 변수 + CSS Modules (가정), Pretendard woff2 | style-guide, HL 6.1.3 6번 |  
| 프론트엔드 | 가짜 서버 | Prism (yaml 2개, 4010 · 4011) | 가이드 7.1 (포트 4011 가정) |  
| 프론트엔드 | 개발 서버 포트 | 3000 | 가이드 고정 |

- "판 미정 · 이름 미정" 3개(React Router 판, OIDC 라이브러리, CSS 방식)는 Phase 1 환경 구성 때 정하고 이 표에 적음

---

## 8. 서비스별 입력 파일 매핑 (dev-plan 섹션 8 프론트엔드 행, 참고)

| 서비스 | API 명세 | DB 설계 | 패키지 구조 | 행위 계약 테스트 |  
|-------|--------|-------|----------|--------------|  
| `mealprep-web` | `api/prep-service-api.yaml`, `recipe-service-api.yaml` | 없음 | uiux 2-3장 | E2E로 대신 |

---

## 9. 아키가 결정할 쟁점

| 번호 | 쟁점 | 선택지 | 데브-프론트 제안 |  
|-----|-----|------|-------------|  
| 1 | 프론트엔드 폴더 이름 | `mealprep-web/`(HL 6.2) / `frontend/`(가이드 · 실행 도구) | `frontend/` (아래 설명) |  
| 2 | 13 통 목록 읽기 (F1 ~ F3) | 새 GET 1개 / P01에 선택 필드 | 새 GET `/api/prep/plans/{planId}` |  
| 3 | OAuth 값 넘기기 | 가이드대로 카카오 · 구글 키 전달 / Cognito 값만 | Cognito 값만 (6-3장) |  
| 4 | 18 "새 판 짜기" 때 P22 | 부름(오늘?) / 안 부르고 02로 | 안 부름. 02에서 뒤로면 P22(7일) |  
| 5 | 개발용 로그인 대체 | Vite 프록시 머리글 / 백엔드 로컬 전용 토큰 검사 | Vite 프록시 (6-4장) |  
| 6 | HTTP 클라이언트 | `fetch` 감싸기 / axios | `fetch` (SW · 보낼 목록과 같은 바탕) |  
| 7 | P01 응답 보강 (F4 · F6 · F7) | ENDED `progress`, 늘 `lastPlanId`, `consentStatus` | 셋 다 선택 필드로 더함 |  
| 8 | 19 기기 토큰 없을 때 (F9) | 안내만 / `accepted=true` 토큰 없이 허용 | 안내만, 로컬은 가짜 토큰 값 (데브-백) |  
| 9 | 21 가입 계정 (F8) | ID 토큰 `identities` / API 필드 | ID 토큰 (Sprint 1 PoC 확인) |  
| 10 | 도시락 싼 날 알약 | 앱 v1.0에서 숨김 / 프로토타입처럼 "다음 버전" | 숨김 (`lunchboxDays`가 v1.1이라 값 없음) |  
| 11 | Prism 2개 | 가짜 서버 2개 / yaml 합침 | 2개 (4010 · 4011) |  
| 12 | 포트 | prep 8001 · recipe 8000 (yaml servers 값) | 그대로 쓰고 데브-백 `.env`와 맞춤 |

- 쟁점 1: `run-frontend.py`는 `frontend/` · `client/` · `web/` · 뿌리 차례로 `package.json`을 찾음. `mealprep-web/`이면  
  실행 도구가 못 찾아 CLAUDE.md의 기동 명령이 안 됨. 서비스 이름 `mealprep-web`은 그대로 두고 폴더만 `frontend/` 제안  
- 그 밖에 기획 쪽에 넘길 것 (HL 15.3.1과 같음): 19 "홈 화면에 추가" 안내 화면 · 문구 명세가 아직 없음  
- 참고: Firebase JS SDK에 기기 토큰 대신 설치 번호(FID)로 등록하는 `register()` API가 있음 (Context7 확인).  
  HL 6.1.3 1번은 `getToken` 기준이므로 Sprint 1 PoC (4) 때 어느 쪽인지 함께 확인
