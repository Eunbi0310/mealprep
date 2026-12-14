# 프론트엔드 실제 API 연동 결과 (Phase 3 / Step 1)

> 작성: 데브-프론트 / 2026-12-14 (실행 2026-12-12 ~ 12-14) / 독자: 가디언(Phase 3 / Step 3 API 시험), Phase 4 브라우저 시험  
> 가이드: `{NPD_PLUGIN_DIR}/resources/guides/develop/frontend-integration-react.md`

## 1. 요약

- 화면 20개를 Prism 가짜 서버에서 실제 백엔드(진입점 흉내 8080 → prep 8001 · recipe 8000)로 옮겨 처음부터 끝까지 실제로 돌림  
- 판 3개(첫 판 · 둘째 판 · 빈칸만 남긴 판)로 01 → 22 → 01 흐름 확인, 연결 끊김 때 보낼 목록 쌓임 → 다시 연결 때 보내짐 확인  
- 실제 서버에서만 드러난 화면 쪽 문제 4건 고침 + D-41 반영 (3장). 서버 쪽 의심 문제 0건 (5장, 내 시험 데이터 탓 1건)  
- vitest 19파일 159개 통과, `npm run build` 성공, 스텁 게이트 0건, oxlint 0건

## 2. 전환한 설정

| 항목 | 내용 |
|------|------|
| 전환 방법 | `generate-runtime-env.sh`가 `MOCK_MODE=false`면 두 HOST를 `localhost:{GATEWAY_PORT}`로 (하드코딩 없음) |
| 이번 실행 | `.env`는 고치지 않음(제약). 셸 값이 먼저라 `MOCK_MODE=false npm run dev`로 띄움 |
| 지금 `public/runtime-env.js` | `MOCK_MODE "false"`, 두 HOST `http://localhost:8080` (git 제외 파일) |
| 늘 실제 API로 | 뿌리 `.env` `MOCK_MODE=false` 필요 (지금 `true`라 `npm run dev`만 하면 Prism). 클로니·팀 결정 |
| Prism으로 돌아가기 | `MOCK_MODE=true`(지금 `.env` 그대로)로 `npm run dev`. 화면 코드는 바꿀 것 없음 |
| API 형 | `npm run gen:api` 다시 실행 (D-41 `mealDates` · `menus` 반영된 yaml), `tsc -b` 오류 0 |
| CORS | 진입점이 origin `localhost:3000`, Authorization · Idempotency-Key 등 허용 (curl 확인), 콘솔 CORS 오류 0 |
| 시험 사용자 | `DEV_USER_SUB` 셸 값으로 `fe-int-a1` ~ `a4` 네 명. 끝에 모두 탈퇴(P16) → `members` 0줄 |

### 2-1. 가이드 기대 산출물과 지금 구조 대응

- `services/api/client.ts`(axios 인터셉터) → 같은 경로 fetch 판(D-20). 요청마다 `getAuthorizationHeader()`,  
  실패는 `errors.ts` 한 곳에서 ApiError로 맞춤  
- `services/api/authService.ts`(`/auth/login` · `/auth/refresh`) → `src/services/auth/login.ts`. 백엔드에 로그인 경로 없음.  
  운영은 Cognito 호스트 로그인 + PKCE(oidc-client-ts), 로컬은 `Bearer dev-{sub}` (D-01 · D-31)  
- 토큰 갱신 → `login.ts` `attachUser`의 `signinSilent()` (갱신 토큰 30일, IndexedDB). 경로를 짐작해 만들지 않음  
- `store/authStore.ts`(zustand) → `src/store/authSession.ts`(머리글 · sub) + `src/store/accountInfo.ts`(가입 계정).  
  앱 열 때 `restoreLogin()`이 가이드 `initialize()` 몫  
- 401 처리 → 보낼 목록 401은 보관 + "다시 로그인해 주세요"(기존), 조회 401도 같은 알림(이번에 더함, 3장 4번).  
  진입점 401 본문 `{"message":"Unauthorized"}`도 UNAUTHORIZED로 맞춤 (실제 응답으로 확인)

## 3. 고친 화면 코드 (실제 서버에서 드러난 것)

1. 첫 가입 판이 안내 규칙 4로 저장됨  
   - 재현: 첫 가입 바로 뒤 P03이 401 `MEMBER_NOT_FOUND`(회원은 P06 때 생김) → 화면이 "불러오기 실패"로 봄,  
     DB `guide_rule_no=4`  
   - 고침: `MEMBER_NOT_FOUND`는 첫 가입으로 보고 규칙 1. 고친 뒤 `guide_rule_no=1` 확인  
   - 파일: `hooks/usePlanCreation.ts`(`isNewMemberError`, `useFetchPlanGuide`가 `{guide, failed}`),  
     `pages/planNew/PlanCountPage.tsx`
2. 못 먹음 통 없이 끝난 판(상해서 버림만 · 빈칸만)은 나만의 기준이 안 정해짐  
   - 재현: 이런 판은 P19를 안 보냄 → `personal_standards` 0줄, P20 `personalStandard: null`  
   - 고침: 빈 답 `{}`을 보냄(D-38 빈 칸 = 없음, 서버가 201로 받음 확인). 빈칸만 남긴 판은 16을 건너뛰기 전에 보냄  
   - 파일: `domain/review/review.ts`(`reflectionBody`), `pages/review/ReviewReasonsPage.tsx`, `review.test.ts`
3. 17에서 다음 판 날짜를 정하면 19 · 10으로 못 넘어감  
   - 재현: "그날 시작할게요"(P22) 뒤 P01이 "판 없음"으로 바뀌어 판 번호가 사라짐 → "아직 마친 판이 없어요"만 보임  
   - 고침: 처음 받은 판 번호를 붙잡아 둠 → 19가 뜨고 "안 받을래요" 뒤 10 + "다음 판은 …이에요" 확인  
   - 파일: `pages/review/ReviewResultPage.tsx`
4. 조회 401에 알림이 없음  
   - 재현: 진입점 401 흉내(머리글 뺌)로 P01 401 → 기기 사본만 보이고 아무 알림 없음  
   - 고침: 조회 401도 "다시 로그인해 주세요" 한 번(10초 안 겹침 막음). 첫 가입 P03 `MEMBER_NOT_FOUND`는 뺌  
   - 파일: `hooks/OutboxSyncBridge.tsx`
5. D-41 반영: 17 메뉴 그림 줄 · 20 판 기간과 메뉴가 기기 사본(마지막 판일 때만)에서만 나옴  
   - 고침: P20 `menus` · `mealDates`를 먼저 쓰고, 서버 값이 없을 때만 기기 사본  
   - 파일: `pages/review/ReviewResultPage.tsx`, `pages/history/HistoryPage.tsx`

- 더한 시험: `src/hooks/usePlanCreation.test.ts` 3개 (`isNewMemberError`), `review.test.ts` 빈 답 시험 고침

## 4. 흐름 단계별 결과 (Playwright 390×844, 실제 서버)

### 4-1. 첫 판 (사용자 fe-int-a2, 판 8, 12월 12일)

| 단계 | 화면 | 호출 API | 상태 코드 | 결과 · 캡처 |
|------|------|----------|-----------|-------------|
| 1 | 01 첫 화면 | 없음 (가입 전 서버 호출 0건) | - | 통과 · `01-start.png` |
| 2 | 02 먹을 날 | 없음 | - | 3일(12/12 ~ 14) 고름 · `02-days.png` |
| 3 | 03 통 수 | 없음 | - | "첫 판이라 고른 날 수만큼" 3통 · `03-count.png` |
| 4 | 04 가입 안내 → 05 처리방침 → 뒤로 | 없음 | - | 05 표 보임 · `04-signup.png` `05-privacy.png` |
| 5 | 04 만 14세 확인 + 카카오(dev) | P03 → P06 → P03 · R04 · P01 | 401(의도, 3장 1번) · 201 · 200 · 200 · 200 | 08로 감. 규칙 1 저장 |
| 6 | 09 내 메뉴 → 통 고르기 | P07 | 201 | "엄마표 제육" 1 ~ 3번 통 · `09-mymenu.png` `09-attach.png` `08-menus.png` |
| 7 | 08 다 담았어요 | P09 → P01 | 201 · 200 | 10으로 · `10-today.png` |
| 8 | 10 먹음 (1번) | P11 | 200 | 1/3 먹음, "되돌리기" 띠 · `10-eaten.png` |
| 9 | 10 먹음 → 되돌리기 (2번) | P11 × 2 | 200 · 200 | 2번 다시 안 정함 · `10-undo.png` |
| 10 | 10 못 먹음 → 11 "못 먹었어요" (2번) | P11 | 200 | 같은 통 연속 3번 바꿈 서버 반영 · `11-miss.png` `10-after-miss.png` |
| 11 | 끊김 → 10 먹음 (3번) | P11 4번(1 · 2 · 4초 다시) | 연결 끊김 | 화면 바로 반영, 보낼 목록 1건 · `10-offline.png` |
| 12 | 다시 연결 | P11 | 200 | 보낼 목록 0건, DB 3번 EATEN · `10-online-synced.png` |
| 13 | 13 이번 판 → 상태 고치기(2번 상해서 버림) | P11 | 200 | `13-plan.png` `13-fix-sheet.png` |
| 14 | 13 만든 통 고치기 3 → 4 | P10 | 200 | 4번 통 붙음 · `13-after-adjust.png` |
| 15 | 10 먹음(4번) → 12 "통을 더 만들었나요" → 아니에요 | P11 | 200 | 마지막 통 뒤 서버가 판 끝냄(ENDED), P01 다시 안 부름 · `12-more-sheet.png` |
| 16 | 14 보관 안내 | R04(앞서 받은 값) | 200 | 실제 문구 3줄 + 출처 2개 그대로 · `14-storage.png` |
| 17 | 판 돌아보기 → 16 → 다음 | P17 · P19(`{}`) · P20 | 200 · 201 · 200 | 고친 뒤 "다음 판 4통" · `17-result.png` |
| 18 | 18 다음 판 정하기 | P22 | 200 | 7일 뒤 12/19 · `18-next.png` (이때 3장 3번 발견: `17-lost-after-p22-before-fix.png`) |
| 19 | D-41 서버로 20 · 17 보기만 | P01 · P20 | 200 · 200 | 20 판 기간 12/12 ~ 14 + 메뉴 그림, 17 메뉴 줄 (서버 값) |

### 4-2. 둘째 판 (같은 사용자, 판 9, 12월 14일) · 워커로 판 끝냄

| 단계 | 화면 | 호출 API | 상태 코드 | 결과 · 캡처 |
|------|------|----------|-----------|-------------|
| 1 | 10 "새 판 시작" → 02 → 03 | P04 · P03 | 200 · 200 | 규칙 2 "이번엔 4통 어때요?" · `p2-03-count.png` |
| 2 | 03 판 시작 → 08(3통) → 10 먹음 · 못 먹음 | P06 · P09 · P11 × 2 | 201 · 201 · 200 | `p2-08.png` `p2-10.png` |
| 3 | 판 날짜 12/12 ~ 13로 당김(DB) → `worker morning` | 워커 | ended 1 | 판 9 ENDED · `p2-10-ended.png` |
| 4 | 15 빈칸 메우기 (3번 못 먹음) | P17 · P18 | 200 · 200 | `15-blanks.png` |
| 5 | 16 까닭 (일정·약속 · 질림) | P19 | 201 | `16-reasons-p2.png` `16-reasons-p2-picked.png` |
| 6 | 17 결과 | P20 | 200 | 기준 3통, 다음 판 12/20(판이 끝난 날 12/13 + 7일), 메뉴 없음 → 그림 줄 숨김 · `17-result-p2.png` |
| 7 | 18 61일 넣기 | 없음 | - | "1일부터 60일 사이로 정해 주세요" + 값 7로 돌아감 · `18-61.png` |
| 8 | 18 3일 → 그날 시작할게요 → 19 | P22 | 200 | 19 "예정일 하루 전에 알려 드릴까요?" (3장 3번 고친 뒤) · `19-consent.png` |
| 9 | 19 안 받을래요 → 10 | P15 · P01 | 200 · 200 | "다음 판은 12월 16일 (수)이에요" · `10-after-19.png` |
| 10 | 20 돌아보기 | P01 · P20 | 200 · 200 | 기간 12/12 ~ 13, 나만의 기준 3통, 예정일 12/16 · `20-history-p2.png` |
| 11 | 21 내 정보 → 알림 스위치 켜기 | 없음 (기기 토큰 없음, D-25) | - | "이 휴대폰에서는 지금 알림을 받을 수 없어요…" · `21-me.png` `21-switch-on.png` |
| 12 | 진입점 401 흉내(머리글 뺌) → 10 | P01 | 401 `{"message":"Unauthorized"}` | "다시 로그인해 주세요" (3장 4번) · `401-gateway.png` |
| 13 | 22 탈퇴 → 01 | P16 | 204 | 01로, 기기 저장소 모두 0건, DB 회원 · 판 0줄 · `01-after-withdraw.png` |

### 4-3. 덧붙인 확인

| 확인 | 결과 |
|------|------|
| 같은 통 먹음 빠르게 두 번(사용자 a3) | P11 1번만, DB 1번 EATEN · 2번 UNDECIDED, 상태 이력 1줄 · `10-double-tap.png` |
| 빈칸만 남긴 판(a4, 워커로 끝냄 → 15 "지금은 넘어갈게요") | P19 `{}` 201 → 17 "다음 판 2통" · `17-result-blank-only.png` |

### 4-4. 콘솔 오류 · 4xx/5xx

- 콘솔 오류는 모두 브라우저의 "Failed to load resource" 줄이고 의도한 것만 있음  
  - P03 401 `MEMBER_NOT_FOUND` 네 번: 가입 때마다 한 번 (첫 가입 확인, 3장 1번)  
  - P11 `ERR_INTERNET_DISCONNECTED` 네 번: 연결 끊김 시험  
  - P01 401 두 번: 진입점 401 흉내 시험  
- 그 밖 화면 오류 · 경고 0건. 5xx 0건  
- R04가 첫 판 시작 직후 한 번 `ERR_ABORTED`(곧바로 다시 200): 화면 넘어갈 때 조회 취소. 오류 아님

## 5. 서버 쪽 의심 문제

- 화면이 받은 값 기준 서버 오류 0건  
- 시험 중 "판 9가 끝났는데 P01이 NO_PLAN(판 8 예정일)"을 봤으나, 내가 DB에서 판 9 `started_at`을 판 8보다 앞으로 당긴 탓  
  (P01은 가장 늦게 시작한 판을 봄). 시작 시각을 바로잡자 ENDED. 서버 문제 아님  
- 제안 (서버 · 설계 판단 몫, 고치지 않음): 첫 가입 전 P03이 401 `MEMBER_NOT_FOUND`라 브라우저 콘솔에 오류 줄이 1번 남음.  
  회원 없음일 때 P03이 200 + 규칙 1 바탕을 주면 콘솔 오류 0이 됨 (아키 판단)

## 6. 게이트 · 시험

| 항목 | 명령 | 결과 |
|------|------|------|
| 단위 시험 | `npx vitest run` | 19파일 159개 통과 (156 → 159) |
| 빌드 | `MOCK_MODE=false npm run build` | 성공, precache 21파일 1,429,417바이트 (한도 1,500,000) |
| 형 검사 · 린트 | `npx tsc -b`, `npx oxlint src` | 0건 · 0건 |
| 스텁 게이트 | `MOCK_\|SAMPLE_\|FAKE_\|TODO\|FIXME\|HACK` (src · public, ALLOW · generated 제외) | 0건 |

## 7. 확인 못 한 것

- 실제 소셜 로그인(카카오 · 구글 Cognito), 토큰 갱신(`signinSilent`), 갱신 실패 뒤 다시 로그인: 키 없음 → dev 로그인으로만 확인  
- 기기 알림 토큰 · 19 "받을래요" · 21 스위치 켜기: Firebase 키 없음 → 토큰 없을 때 안내만 확인 (P15 DECLINED만 실제 호출)  
- 먹음 사진 남기기(기기 안 저장)는 이번 실제 서버 흐름에서 누르지 않음 (서버 호출 없는 기능)  
- 01 "이미 가입했어요 · 로그인" 다시 로그인 흐름, 18 "새 판 짜기" → 02 뒤로(P22 기본 일수) 흐름  
- 403 화면: v1.0 경로에 403 응답 없음  
- Prism 끈 상태 확인: Prism 컨테이너는 다른 팀원도 쓰므로 끄지 않음. 대신 모든 요청이 8080으로 가는 것을 네트워크 기록으로 확인  
- 판 시작 시각 경계(08:00 마감 바로 전후), 360px · 글꼴 200%는 이번 범위 밖 (Phase 4 브라우저 시험)

## 8. 다음 팀이 알 것

- 시험용 판 끝내기: 판 `meal_dates`와 `started_at`을 함께 당긴 뒤 `python tools/run-local.py worker morning`.  
  `started_at`을 앞 판보다 이르게 두면 P01이 앞 판을 봄 (5장)  
- 마지막 통을 체크하면 서버가 바로 판을 끝냄(ENDED). 15 빈칸 메우기를 보려면 안 정한 통을 남기고 워커로 끝내야 함  
- 작게 볼 것 (고치지 않음): 21 탈퇴 뒤 01에 화면 읽기용 "지우는 중이에요" 글이 남음, 첫 판 결과 문구  
  "까닭을 남기지 않아 지난 기준 2통을 그대로 둬요"(지난 기준이 없는 첫 판), 규칙 2 문구 "지난번 4통 먹었어요"(실제 먹은 통은 3, 기준이 4)

## 9. D-42 · D-45 반영 (2026-12-14, 데브-프론트)

- 입력: dev-plan D-23 · D-42 · D-45 (11-2장), prep yaml P20 `nextSchedule.minDays` · P22 400 `pastDate`, uiux 4-4 · 4-18  
- 서버(데브-백) 반영 전이라 확인은 vitest + Prism 4010(고친 yaml). 실제 서버 확인은 Phase 4 브라우저 시험 몫

### 9-1. 고친 것

| 파일 | 내용 | 근거 |
|-----|-----|-----|
| `src/services/api/generated/prep-service.ts` | `npm run gen:api` 다시 만듦 (`NextScheduleSummary.minDays` 필수 칸) | D-45 |
| `src/domain/review/review.ts` | `nextDaysRuleOf`(최소 = max(1, minDays), 처음 값 = max(기본 또는 정한 일수, 최소), 60 넘으면 쉬기 숨김, 최소 > 기본이면 닫을 때 안 정함), `minDaysFromError`(400 `OUT_OF_RANGE` `context.minDays`) | D-45 |
| `src/components/review/NextPlanSheet.tsx` | 수 맞추기 최소 = minDays, 범위 글자 "{최소}일부터 60일 사이로", `canRest` false면 "쉬었다가 할래요" 묶음 숨김, 열린 채 최소가 올라가면 값도 올림 | D-45 |
| `src/pages/review/ReviewResultPage.tsx` | 17 "다음 판은 N일 뒤" = 정한 일수 또는 18 처음 값(정할 수 없는 판은 줄 숨김), 닫기: `dismissDays` 있으면 P22, 없으면 P22 안 부르고 10. P22 거절 minDays로 최소 올림 + 서버 문구. 02로 갈 때 `minDays`도 넘김 | D-45 |
| `src/hooks/useReview.ts` | 02 뒤로(`useBackFromReviewNewPlan`)도 같은 규칙: 최소 > 기본이면 P22 안 부르고 10, P22 400 minDays면 정하지 않은 채 10 | D-23 · D-45 |
| `src/hooks/usePlanCreation.ts` | `accountKindOf` 새로 둠. `useAccountKind`: P01 401 `MEMBER_NOT_FOUND`만 새 계정(02), 그 밖 오류는 지금처럼 10. P01은 쿼리 캐시를 거치지 않고 불러 새 계정 401이 알림 띠로 번지지 않게 함(받으면 캐시에 넣음). `isNewMemberError`는 남기고 주석만 D-42 기준으로 | uiux 4-4, D-42 |
| `src/hooks/OutboxSyncBridge.tsx` | 401 알림에서 빼는 회원 없음 조회를 P03 하나 → P03 · P04 · P05(판 짜기 쪽)로. 02의 새 계정이 P04 401을 받아도 "다시 로그인" 알림이 안 뜸. P01 회원 없음(탈퇴 뒤 남은 토큰)은 지금처럼 알림 | uiux 4-4, D-43 |

- 아키 요청 확인 결과: 고치기 전 `useAccountKind`는 P01 오류를 모두 `'member'`로 처리해 새 sub가 10으로 갔음.  
  uiux 4-4 "새 계정이면 02"와 달라 고침  
- 7 · 60: 7은 P20 `defaultDays` 응답 값, 60 · 1은 계약 값 한 곳(`NEXT_SCHEDULE_DAYS`, yaml NextScheduleRequest)에서만 읽음

### 9-2. 시험

| 시험 | 결과 |
|-----|-----|
| vitest 전체 | 20파일 187개 통과 (159 → 187, +28) |
| `review.test.ts` | minDays 1 · 7 · 8 · 60 · 61 · null, 기본 10, 정한 일수, 범위 검사, `minDaysFromError` 2개 (+11) |
| `ReviewResultPage.test.tsx` (새 파일) | 18 화면: minDays 1 · 7(닫으면 P22 7일) · 8(처음 8, 7로 못 내림, 닫으면 P22 0번 → 10) · 60 · 61(쉬기 · 다음 판 줄 숨김, P22 0번), P22 400 minDays 9 → 값 9 · 서버 문구 · 다시 닫으면 P22 안 부름 / 02 뒤로: minDays 3 → P22 7일, 8 → P22 0번, 400 → 정하지 않고 10 (9개) |
| `usePlanCreation.test.tsx` (`.ts`에서 옮김) | `isNewMemberError` 3개 그대로 + `accountKindOf` 3개 + `useAccountKind` 실제 fetch 3개(401 MEMBER_NOT_FOUND → new · 알림 없음, 진입점 401 · 500 → member, 회원 → member · 캐시) + 알림 빼기 2개 (+8) |
| build · oxlint | `npm run build` 성공(precache 1,430,458 / 1,500,000바이트), oxlint 0건(종료 0) |
| 스텁 게이트 | `MOCK_\|SAMPLE_\|FAKE_`, `TODO\|FIXME\|HACK` (src, ALLOW · generated 제외) 0건 |

### 9-3. Prism 화면 확인 (Playwright 390×844, 캡처 `.temp/fe-d45/`)

- 방법: 셸 `MOCK_MODE=true`로 runtime-env를 만들고 dev 3000. Prism 응답 고르기는 Playwright 길 가로채기로 함  
  (P01 `Prefer: example=ended`, P20은 Prism 응답의 `minDays`만 바꿈, P22 거절은 `Prefer: code=400, example=pastDate`,  
  새 계정은 P01 · P04에 `Prefer: code=401, example=memberNotFound`). 화면 값은 가정, 규칙 동작만 봄

| 캡처 | 장면 | 결과 |
|-----|-----|-----|
| 01-min1-initial7 | minDays 1 | 처음 7, "1일부터 60일", 닫기 → P22 `{"days":7}` → 19 알림 동의 창 (Prism 예시 `askNotificationConsent: true`) |
| 02-min8-initial8 | minDays 8 | 17 줄 "8일 뒤", 처음 8, "8일부터 60일", − 누르면 8 그대로 + 빨강 글자, 닫기 → P22 0번 · /today |
| 03-min60 | minDays 60 | 쉬기 보임, 처음 60 (범위 글자 "60일부터 60일 사이로" — 아래 9-4) |
| 04-min61-no-rest | minDays 61 | "새 판 짜기"만, 17 다음 판 줄 숨김, 닫기 → P22 0번 · /today |
| 06-p22-400-minDays4 | 3일로 "그날 시작할게요" → Prism 400 pastDate | 값 4로 오름, "4일부터 정할 수 있어요", 범위 글자 "4일부터 60일" |
| 07-from18-02 | 18 "새 판 짜기" → 02 | minDays 8: 뒤로 → P22 0번 · /today. minDays 3: 뒤로 → P22 `{"days":7}` · /today |
| 05-new-account-02 | 01 "이미 가입했어요" → 14세 확인 → 카카오(dev) | P01 401 MEMBER_NOT_FOUND → `/plan/new/days`(02), 알림 띠 없음 |

- 콘솔: 앱이 남긴 오류 0. 브라우저 네트워크 줄만 있음 — 06의 의도한 P22 400 1줄, 05의 P01 · P04 401 2줄  
  (P01 회원 없음 401은 D-42 버린 안 (나)로 서버가 그대로 둠. 실제 서버도 같은 2줄이 남을 것)

### 9-4. 남은 것

- 실제 서버(데브-백 D-42 · D-45 반영 뒤)로 같은 장면: Phase 4 가디언 브라우저 시험. 판 끝 며칠 뒤는 `ended` 날짜를 당겨 만듦  
- minDays 60일 때 범위 글자가 "60일부터 60일 사이로 정해 주세요"로 어색함. 문구는 도그냥 확인 대상 (동작은 맞음)  
- 02의 새 계정이 P04를 불러 401을 받음(화면은 오늘이 든 주 달력으로 정상). 회원 없음이면 P04를 안 부르게 할지는 서버 P04 200 여부와 함께 정할 일  
- 탈퇴 뒤 남은 토큰으로 다시 로그인한 경우도 P01 401 MEMBER_NOT_FOUND라 02로 감. 판 시작(P06)에서 401로 막힘(D-43)

## 10. 브라우저 시험 1회차 고침 (2026-12-14, 데브-프론트, Phase 4 / Step 1-2c)

- 입력: docs/develop/test/e2etest-1.md FAIL-1(GAP-13, Major) · FAIL-2(GAP-12, Minor)  
- 고치지 않은 것(제품 검증에서 판단): 끝난 판 10 요약 "남은 통 1개", 먹을 날 전 체크가 13 날짜 줄에 안 보임,  
  18 "1일 뒤"가 오늘과 같은 날  

### 10-1. 원인과 고침

| 결함 | 원인 | 고침 |
|-----|-----|-----|
| GAP-13 끝난 판 직후 03 막힘 | P03 캐시 10분, 판 끝 뒤 무효로 안 해 지난 진행 중 판 번호를 씀 | ① 03 들어올 때 새로 받음 ② 판 상태 바뀔 때 무효 |
| GAP-12 같은 값에 오류 글 남음 | Stepper onBlur가 값이 같으면 오류 글을 안 지움 | 값이 같으면 오류 글만 지움 (03 · 08 · 13 · 18 같은 부품) |

- GAP-13 ①: `usePlanGuideState`에 `refetchOnMount: 'always'`와 `checking`(들어올 때 받기가 끝나기 전) 추가.  
  받는 중에 누른 "판 시작"은 받는 중인 P03을 기다렸다가 그 값으로 이어서 함(`useFetchPlanGuide({ latest: true })`).  
  새 값이 진행 중 판이 있다고 하면 P06을 보내지 않고 안내만 보여 줌  
- GAP-13 ②: 새 파일 `hooks/planStateSync.ts`(`invalidatePlanState` — P03 · P04 · P05 무효)를 아래 때 부름  

| 판 상태가 바뀌는 때 | 어디서 |
|-----|-----|
| 판 끝: 마지막 통 체크 · 돌아보기를 서버가 받음 | `OutboxSyncBridge` onApplied (무효 표시만, 끼니 체크마다 다시 부르지 않음) |
| 판 끝: P01 ENDED · 워커가 끝낸 판 | `OutboxSyncBridge`가 오늘 값 캐시를 지켜봄 (아래 줄) |
| P06 판 시작 | `useStartPlan` onSuccess (P01과 함께) |
| 로그인 바뀜 | `useLogin` dev 로그인 끝남. cognito는 돌아올 때 페이지를 새로 열어 캐시가 빔 |
| P16 탈퇴 | 22가 이미 쿼리 캐시를 모두 비움 (바꾸지 않음) |

- 오늘 값 지켜보기: 판 상태 열쇠(상태 · 판 번호 · 지난 판 번호)가 바뀌거나, 받아 둔 P03 진행 중 판과 어긋나면 무효  

- 함께 고침: 판 시작 성공 뒤 08로 넘어가기 전 "진행 중인 판이 있어요"가 깜빡이던 것(e2etest-1 7-1, 같은 캐시).  
  방금 판 시작에 성공했으면 다시 받은 P03(진행 중 = 내 새 판)으로 막지 않음  
- 고친 파일: `components/common/Stepper.tsx`, `hooks/planStateSync.ts`(새), `hooks/OutboxSyncBridge.tsx`,  
  `hooks/usePlanCreation.ts`, `pages/planNew/PlanCountPage.tsx`  

### 10-2. 시험 (빨강 → 초록)

| 시험 | 고치기 전 | 고친 뒤 |
|-----|-----|-----|
| `components/common/Stepper.test.tsx` 새 5개 | 2개 실패 (0 → 3, validate 뒤 같은 값) | 5개 통과 |
| `pages/planNew/PlanNew.test.tsx` 03 새 5개 | 3개 실패 (처음 작성 때). 고친 훅을 잠시 되돌려 다시 돌림 → 3개 실패 | 5개 통과 |
| `hooks/planStateSync.test.tsx` 새 8개 | 파일 없음으로 실패 | 8개 통과 |

- vitest 22파일 204개 통과, `npm run build` 성공(precache 1,431,601바이트 / 한도 1,500,000), oxlint 0건, 스텁 게이트 0건  
- 실제 서버(prep 8001 · recipe 8000 · 진입점 8080, MOCK_MODE=false, dev 3000)로 e2e를 고치지 않고 돌림  
  (`npx playwright test --project=m390 -g ...`, 캡처 `.temp/iter-fix2c/`)  

| e2e | 결과 | 기록 |
|-----|-----|-----|
| GAP-12 | 통과 | 0 넣은 뒤 같은 값 3: 오류 글 0개, 새 값 4: 0개 |
| GAP-13 | 통과 | 돌아보기 뒤 판 ENDED, 같은 세션 03 진행 중 안내 false, 판 2개 |
| TC-031 | 통과 | 새로고침 없이 03 통 수 = 나만의 기준 2통, 둘째 판 규칙 2 · CONTINUED |

- 3개 모두 콘솔 오류 0 · 화면 스크립트 오류 0. selector는 바뀌지 않음  
- 덧붙여 같은 부품 · 03을 쓰는 9개도 돌림(TC-001 · 011 · 012 · 020 · 021 · 032 · 036, GAP-10 · 14): 9개 통과  
  (`.temp/iter-fix2c-reg/`)  
- 시험 회원은 e2e 뒷정리가 탈퇴(2명 + 9명), DB `qa-` 회원 0명 다시 셈  

### 10-3. 남은 것

- 03에 들어올 때마다 P03을 한 번 더 부름(로그인한 사용자만). 받는 동안 "판 시작" 단추는 눌리고, 누르면 받는 중 표시 뒤 이어서 함  
- 받기가 끝나는 바로 그 순간에 누르면 P03을 한 번 더 부를 수 있음(값은 맞음, 호출 1번 더)  
- 가디언 2회차 전체 다시 시험에서 확인할 것: 360폭, 끊김 상태(오프라인이면 받는 중이 아니라 받아 둔 값으로 판단)  

## 11. 제품 검증 1차 개선 (2026-12-14, 데브-프론트, Phase 4 / Step 2-1c)

- 근거: `docs/develop/test/verify-po-2.md` · `verify-sp-2.md`. 서버 응답 · API는 바꾸지 않음 (모두 화면에서 해결)  
- 방법: 항목마다 실패하는 vitest 먼저 → 고침 → 통과. 실제 서버(MOCK_MODE=false)로 e2e 다시 돌림  

### 11-1. 항목별 전후

| # | 화면 | 전 | 후 | 주요 파일 |
|---|------|----|----|-----------|
| M1 | 03 끊긴 채 판 시작 | 단추 "•••"만 11초 넘게 | 단추 위 회색 안내 "인터넷이 연결되면 바로 저장돼요" (구름 아이콘), 단추 글자는 "판 시작", 기다리는 동안 다시 눌러도 안 보냄. 다시 연결되면 지금처럼 저절로 저장 · 08 (판 1개) | `pages/planNew/PlanCountPage.tsx` · `PlanNew.css` |
| M2 | 17 · 18 다음 판 날짜 | "N일 뒤"를 판 끝난 날부터 셈 → 며칠 뒤 열면 "10일 뒤"도 오늘 | 화면 숫자는 오늘부터 셈 (11-2) | `domain/review/review.ts` · `NextPlanSheet.tsx` · `ReviewResultPage.tsx` · `hooks/useReview.ts` |
| M3 | 10 상태 G 요약 카드 | "남은 통 2개" | "체크 안 된 통 2개" (아래 카드와 같은 말, 화면 읽기 글도) | `SummaryCard.tsx` · `planView.ts` · `TodayPage.tsx` |
| M4 | 17 첫 판 까닭 넘어감 | "지난 기준 4통을 그대로 둬요" | "까닭을 남기지 않아 이번 판 4통을 다음 판 기준으로 둬요" (P19 SET일 때). 다음 판부터(UPDATED)는 지난 문구, 모르면 "다음 판 기준을 n통으로 둬요" | `review.ts standardTextOf` |
| M5 | 03 규칙 2 | "지난번 5통 먹었어요. 이번엔 5통 어때요?" | "나만의 기준은 5통이에요. 이번엔 5통 어때요?" | `domain/plan/planDraft.ts` |
| M6 | 로그인 풀림 (10 · 03 등) | 알림 띠 "다시 로그인해 주세요"만 | 알림 띠에 "다시 로그인" 단추 → 이 기기 로그인만 지우고 01, 다시 로그인 창을 연 채. 01 위쪽에 "로그인하면 보내지 못한 체크 n개를 이어서 보내요". 보낼 목록은 그대로 | `hooks/useRelogin.ts` · `services/auth/relogin.ts` · `OutboxSyncBridge.tsx` · `StartPage.tsx` · 두 레이아웃 |
| m-7 | 17 기준 제목 | 둘째 판 5 → 6통에도 "정해졌어요" | P19 응답 standardChange: SET "정해졌어요", UPDATED "고쳐졌어요", 모르면 "나만의 기준" | `OutboxSyncBridge.tsx`(응답을 판 돌아보기 기록에 남김) · `reviewDraft.ts` |
| m-6 | 17 기준 까닭 줄 | "양이 많아 남은 통 · 상함이 보인 통 → 5통" | 통 수를 바꾼 까닭만: "양이 많아 남은 통 1개 → 5통"(개수는 P17 이미 남긴 답에서 셈), "양이 모자랐다고 한 판 5통 → 6통". 상함 · 일정 등은 뺌 | `review.ts` · `ReviewResultPage.tsx` · `useReview.ts usePlanReview` |

- M5 다른 규칙 확인: 규칙 3 "지난번 양이 모자랐다고 했어요", 규칙 5 "지난 기준 n통을 그대로 안내해요"는 먹은 수를 말하지 않음  
  (시험으로 규칙 2 · 3 · 5 모두 "먹었" 0 확인). 규칙 5의 첫 판 문구(m-5)는 이번 범위 밖이라 그대로  
- m-6 · m-7은 서버 응답을 바꾸지 않고 기존 값(P19 standardChange, P17 existingAnswers)만으로 해결  

### 11-2. M2 변환 규칙

- 지난 날 수 e = 오늘 − 판 끝난 날 (한국 날짜, P01 planEndSummary.endedDate). 모르면 0으로 보고 날짜 줄 숨김  
- 보낼 days = 화면 n + e. 예정일 = 판 끝난 날 + days = 오늘 + n  
- 화면 범위 = [max(0, 서버 최소 − e), 60 − e]. 서버 최소 = max(1, P20 minDays, 거절 context.minDays). 0은 "오늘"  
- 기본 일수(P20 defaultDays)도 화면 값: "7일 뒤" = 오늘 + 7 → 18 닫기 · 02 뒤로(D-23) 모두 7 + e를 보냄.  
  기본 일수가 화면 범위 밖이면 지금처럼 P22 안 부르고 10  
- 범위 글: "{최소}일부터 {최대}일 사이로 정해 주세요", 최소 0이면 "오늘부터 {최대}일 뒤 사이로 정해 주세요",  
  최대도 0이면 "오늘로만 정할 수 있어요"(클로니 문구에 없던 경우, 데브-프론트가 정함)  
- 고를 날이 없으면(e > 60) "쉬었다가 할래요" 숨김 + "지난 판이 끝난 지 오래돼 오늘 바로 새 판을 짜요"  
- 서버 규칙(1 ~ 60, minDays 이상, D-44 처음 일수 고정)은 그대로. 60 · 1은 계약 값 `NEXT_SCHEDULE_DAYS` 한 곳, 7은 응답 값  
- 시험: e 0 · 2 · 10 · 59 · 60 · 61, minDays 1 · 2 · 10 엮음, 보낸 days가 1 ~ 60 · minDays 이상 · 예정일 = 오늘 + n 대조  
- 보기만(20에서 온 17) 다음 판 줄은 기록 그대로(처음 정한 일수 · 예정일) 둠  

### 11-3. 확인 결과 (실제 실행)

| 항목 | 결과 |
|------|------|
| vitest | 23개 파일 222개 통과 (전 204개 + 새 18개) |
| build (tsc -b + vite build) | 통과 |
| oxlint | 경고 0 |
| 스텁 검사 (MOCK_/SAMPLE_/FAKE_/TODO, ALLOW 표시 뺌) | 0건 |
| e2e 실제 서버 (TC-006 · 017 · 026 · 030 · 031 · 032 · 032b · GAP-18 · 18b) | 9개 통과. TC-032 · 032b는 M2 표시 변경으로 기대를 고친 뒤 통과 |

- 고친 e2e 기대 (표시 변경 때문만, `e2e/tests/scenarios.spec.ts`)  
  - TC-032: 판 끝 1일 뒤 → 범위 글 "오늘부터 59일 뒤 사이로", 0은 받음 · 60은 거절, 0 고르면 "오늘 · 날짜", DB current_days 1 그대로  
  - TC-032b: 판 끝 10일 뒤 → 처음 값 7, 범위 글 "오늘부터 50일 뒤 사이로", DB current_days 17 · 예정일 오늘 이후  
- 정리: e2e 시험 회원은 시험 정리 단계가 9명 탈퇴, qa- · dev- 회원 0명 확인. 내가 띄운 prep · recipe · Vite만 멈춤  
- 확인 못 한 것: 실제 Cognito 만료(토큰 갱신 실패) 흐름은 dev 로그인 401 흉내로만 확인. "고쳐졌어요"인데 통 수가 같은  
  경우(UPDATED · 같은 수)는 서버가 지난 기준 값을 주지 않아 가를 수 없음
