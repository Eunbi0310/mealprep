# 프론트엔드 환경 구성 결과 (Phase 1 / Step 4)

- 작성: 데브-프론트 / 작성일: 2026-12-12 / 가이드: `frontend-env-setup-react.md`  
- 독자: Phase 2 화면 구현 에이전트  
- 지원 변수: PLATFORM=REACT, FRONTEND_PORT=3000, MOCK=MULTI(Prism 2개 4010·4011, 가이드 SINGLE 블록을 2개로 늘려 적용)  
- 표기: "확인" = 이번에 실제로 실행해 본 사실, "가정" = 근거 없이 정한 값

## 1. 실행 확인 (실제 실행)

| 항목 | 명령 | 결과 |
|-----|-----|-----|
| 런타임 설정 만들기 | `bash tools/generate-runtime-env.sh` | 확인: `frontend/public/runtime-env.js` 생성, PREP 4010·RECIPE 4011 |
| 단위 시험 | `npm test` (`vitest run`) | 확인: 시험 파일 4개·시험 21개 모두 통과 |
| 형 검사 + 빌드 | `npm run build` (`tsc -b && vite build`) | 확인: 성공. JS 343KB(gzip 108KB), CSS 38.6KB, `sw.js` 미리 받기 4개 |
| 린트 | `npx oxlint` | 확인: 경고 0 (고친 뒤) |
| 개발 서버 | `npm run dev` | 확인: `predev`로 설정 만든 뒤 Vite 8.4.2 3000 기동 |
| 응답 | `curl localhost:3000{경로}` | 확인: `/`·`/today`·`/plan/new/days`·`/runtime-env.js`·`/src/main.tsx`·글꼴 200 |
| 브라우저 | Playwright로 `/today` 열기 | 확인: 제목 "오늘"(화면 10 자리), `--c-lime` #B4E33F, Pretendard 2개 읽힘, 콘솔 오류·경고 0 |
| 종료 | 개발 서버 끔 | 확인: 3000 포트 비움 |

- Prism·진입점 흉내(8080)를 띄운 실제 API 호출은 이번에 안 함 (docker-compose는 데브-백 작업 중)

## 2. 버전 (package.json에 정확한 버전으로 고정, `package-lock.json` 있음)

| 구분 | 패키지 | 버전 |
|-----|------|-----|
| 실행 | react · react-dom | 19.3.1 |
| 실행 | react-router (v7부터 react-router-dom을 합침) | 8.5.4 |
| 실행 | @tanstack/react-query | 5.108.7 |
| 실행 | idb | 8.0.4 |
| 빌드 | vite / @vitejs/plugin-react | 8.4.2 / 6.3.1 |
| 빌드 | typescript | **5.9.3** (아래 2-1) |
| 빌드 | vite-plugin-pwa / workbox-precaching·build·window | 2.0.0 / 7.4.1 |
| API 형 | openapi-typescript | 7.13.0 |
| 시험 | vitest / jsdom / @testing-library/react·dom | 5.1.2 / 31.2.0 / 16.3.3·10.4.2 |
| 시험 | @playwright/test / @axe-core/playwright | 1.66.0 / 4.14.1 (설치만, 설정·브라우저 받기는 Phase 4) |
| 린트 | oxlint | 1.97.0 (create-vite 9.4.0 기본) |
| 런타임 | Node / npm | 22.18.0 / 10.9.3 |

### 2-1. TypeScript 7.0 → 5.9.3으로 내린 까닭

- 확인: `openapi-typescript@7.13.0`의 peer 조건이 `typescript ^5.x`라 7.0.2와 함께 설치 실패 (npm ERESOLVE)  
- 6.x도 `^5.x` 밖이라 5.x 마지막 판 5.9.3으로 내림. 그 뒤 설치·형 검사·빌드 모두 통과  
- TS 5.9는 `strict` 기본값이 꺼짐이라 `tsconfig.app.json`·`tsconfig.node.json`에 `strict: true`를 직접 넣음  
- openapi-typescript가 TS 7을 받는 판이 나오면 다시 올림

### 2-2. npm audit 경고

- 확인: 보통(moderate) 4건, 모두 `vite-plugin-pwa → workbox-build → glob·minimatch` (빌드 도구 안, 앱 번들에 안 들어감)  
- `npm audit fix --force`는 workbox-build를 7.3.0으로 내려 peer 조건(`^7.4.1`)을 깨므로 하지 않음

## 3. 만든 구조

```
tools/generate-runtime-env.sh      # 뿌리 .env → frontend/public/runtime-env.js
frontend/
├── index.html                     # lang=ko, <script src="/runtime-env.js"> 를 앱보다 먼저
├── package.json                   # mealprep-web 0.1.0, predev·prebuild = 설정 만들기
├── vite.config.ts                 # @ 별칭, 포트 FRONTEND_PORT(3000 strictPort), PWA injectManifest
├── vitest.config.ts               # jsdom, src/**/*.test.ts(x)
├── tsconfig.{app,node,sw}.json    # sw.ts만 WebWorker 형으로 따로 검사
├── public/runtime-env.js          # 만들어지는 파일 (.gitignore)
└── src/
    ├── main.tsx · App.tsx          # 전역 스타일 → QueryClientProvider → RouterProvider
    ├── sw.ts                       # 서비스 워커 1개 (미리 받기만)
    ├── assets/fonts/               # Pretendard 3개 (프로토타입 그대로)
    ├── assets/images/              # g1 ~ g5.jpg, menu/ 6개 webp (프로토타입 그대로)
    ├── styles/                     # fonts · variables · reset · components · global
    ├── config/runtime.ts           # window.__runtime_config__ 읽기
    ├── router/screens.ts · index.tsx
    ├── layouts/TabLayout · StepLayout
    ├── pages/ScreenPlaceholder · NotFound
    ├── store/authSession.ts · queryClient.ts
    ├── services/api/               # client · errors · config · prepService · recipeService · generated/
    ├── types/api.ts                # 생성 형 다시 내보내기 + 꺼내 쓰는 도우미 형
    └── components/common · hooks · utils   # 빈 자리 (.gitkeep)
```

## 4. 기반 시스템 쓰는 법 (Phase 2용)

### 4-1. 스타일

- 프로토타입 `common.css`를 값 그대로 나눔: 0장 → `fonts.css`, 1장 → `variables.css`, 2 ~ 3장 → `reset.css`,  
4 ~ 24장 → `components.css` (diff로 같음 확인)  
- 클래스 이름이 화면 계약: `btn btn-eat`·`card-dark`·`bottom-cta`·`cal-day` 등은 `_공통사용법.md` 3장 그대로 씀  
- 색·크기는 `var(--c-lime)` 같은 변수만. HEX는 `variables.css`에만 있음  
- 글꼴 주의: `Pretendard-Regular.ttf` 파일 속은 Bold 700 (프로토타입과 같은 굵기 배치)  
- 프로토타입 Web Component(`<app-header>`·`<mp-stepper>` 등)는 React 부품으로 새로 만듦. 태그 선택자는 남겨 둠

### 4-2. 경로

- `router/screens.ts`: 경로 화면 14개 + 아래 창 6개 = 20개 (dev-plan 5장, 경로는 가정)  
- 아래 탭 틀(10·13·20·21)과 단계 틀로 나눔. 지금 element는 모두 `ScreenPlaceholder`  
- 화면을 만들면 `router/index.tsx`의 `screenRoutes()` 대신 그 화면 부품을 넣음  
- 화면 사이 이동은 `PATHS.today`처럼 표에서 꺼내 씀. 로그인 돌아오는 경로 `/auth/callback` 자리 있음

### 4-3. API 층

- 형: `npm run gen:api` → `services/api/generated/{prep,recipe}-service.ts` (yaml이 바뀌면 다시)  
- 꺼내 쓰기: `PrepJson<'getToday'>`(성공 응답), `PrepBody<'startPlan'>`(요청 본문), `PrepSchema<'TodayResponse'>`  
- 요청: `apiRequest<T>('prep' | 'recipe', path, { method, query, body, idempotencyKey, signal })`  
  - prep은 `Authorization` 저절로, recipe는 붙이지 않음 (공개 GET)  
  - `X-Client-Version` = `APP_VERSION`. POST·PATCH는 `idempotencyKey` 필수 (yaml R9)  
  - 시간 제한 10초 (`API_TIMEOUT_MS`, 가정)  
- 서비스 함수: `prepService.getToday`(P01), `recipeService.getCommonStorageGuide`(R04)만 있음.  
나머지 15개는 화면 차례마다 같은 모양으로 더함  
- 실패는 모두 `ApiError { status, code, message, details, context, retryAfterSeconds, isRetryable }`  
  - 서비스 ErrorResponse는 그대로, 진입점 401 `{"message":"Unauthorized"}` → `UNAUTHORIZED`,  
    code 없는 429 → `TOO_MANY_REQUESTS`(D-14), JSON 아닌 5xx → `INTERNAL_ERROR`  
  - 화면만의 코드: `NETWORK_ERROR`(연결 끊김)·`TIMEOUT`·`UNKNOWN_ERROR`, status 0  
  - `isRetryable` = 끊김·429·5xx → 보낼 목록 유지 판단에 씀 (HL 6.6)  
  - 서버 문구가 없을 때 쓰는 `CLIENT_ERROR_MESSAGES`는 가정 문구. 화면별 문구는 uiux에 맞춰 고침

### 4-4. 로그인·상태

- `AUTH_MODE=dev`: `Bearer dev-{DEV_USER_SUB}` (D-01). Prism·진입점 흉내 모두 이 머리글로 통과  
- `AUTH_MODE=cognito`: 로그인 부품이 `setAccessTokenProvider(fn)`로 토큰 함수를 넣음 (oidc-client-ts는 가정, D-31)  
- TanStack Query: 4xx는 다시 부르지 않음, 끊김·429·5xx만 1번 (`QUERY_RETRY_COUNT`, 가정). staleTime 30초(가정)  
- 클라이언트 상태 라이브러리(Zustand 등)는 넣지 않음: dev-plan 10-5 기술스택에 없음. 기기 저장은 idb로 Phase 2

### 4-5. 런타임 설정 (`tools/generate-runtime-env.sh`)

- 값 찾는 차례: 셸 환경 변수 → 뿌리 `.env` → 기본값  
- `MOCK_MODE=true`(기본): `PREP_HOST=http://localhost:{MOCK_PORT=4010}`,  
`RECIPE_HOST=http://localhost:{MOCK_RECIPE_PORT=4011}`  
- `MOCK_MODE=false`: 두 HOST 모두 `http://localhost:{GATEWAY_PORT=8080}` (진입점 흉내, Vite 프록시 안 씀)  
- yaml 경로에 `/api/prep/`·`/api/recipes/`가 들어 있어 가이드의 `API_GROUP`은 두지 않음  
- 넘기는 값은 dev-plan 10-6 화면 표 21개만. 카카오·구글 클라이언트 값과 비밀 값은 넘기지 않음  
- 코드에 API 주소 기본값 없음: HOST가 없거나 비면 `RuntimeConfigError`  
- `DEV_USER_SUB`가 `.env`에 없을 때만 `local-tester`를 씀 (지금 `.env`에 값이 있어 그 값이 들어감, 확인)

### 4-6. 서비스 워커 (ADR-021)

- `src/sw.ts`: 미리 받기 + 옛 캐시 지우기만. `skipWaiting` 안 부름 (보낼 목록 빈 때만 바꿈 규칙)  
- 등록 안 함 (`injectRegister: false`). 보낼 목록 구현 때 `virtual:pwa-register`로 등록  
- `runtime-env.js`는 미리 받기에서 뺌 (확인: `dist/sw.js`에 없음)  
- 글꼴 ttf 3개(각 약 2.6MB)는 미리 받기 상한(기본 2MB, HL 1.5MB 가정)을 넘어 빠짐 → woff2·글자 줄이기 필요  
- 매니페스트 아이콘 없음 (그림 생성 키 없음)

## 5. 이 환경에서 알아 둘 것

- 확인: Windows에서 npm 스크립트의 `bash`는 PATH 첫 자리 `C:\Windows\System32\bash.exe`(WSL)로 돎.  
WSL 배포판이 있어 동작함. WSL이 없는 PC는 Git Bash를 PATH 앞에 두거나 `npm config set script-shell`로 바꿈  
- 빌드 때 경고 1건: vite-plugin-pwa가 SW 빌드에 `inlineDynamicImports`(Vite 8에서 사라질 예정)를 씀. 빌드는 성공

## 6. 남은 것

| 번호 | 내용 | 언제 |
|-----|-----|-----|
| 1 | Prism 2개·진입점 흉내 기동 뒤 `/api/prep/today` 실제 호출 확인 | docker-compose 끝난 뒤 |
| 2 | 공통 부품(위 줄·아래 탭·아래 창·stepper 등) React로 옮기기 | Phase 2 첫 차례 전 |
| 3 | 기기 저장(idb: 판 사본·보낼 목록·사진) 모양, KST 날짜 도우미 | Phase 2 (B2·B3·B5) |
| 4 | 서비스 워커 등록·보낼 목록 재전송, PWA 아이콘 | Phase 2 |
| 5 | 글꼴 woff2로 바꿔 미리 받기에 넣기 | Phase 2 |
| 6 | Playwright 설정·브라우저 받기, axe 시험 | Phase 4 |
| 7 | 오류 기본 문구를 uiux 문구와 맞추기 | Phase 2 |
