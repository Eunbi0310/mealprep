# 종합 개발 계획서 (AI 개발 키트)

- 작성: 아키 (통합·결정), 초안: 데브-백·데브-프론트·마법사  
(초안 3개는 이 문서에 합쳐져 2026-12-14 지움, git 기록에 남음)  
- 작성일: 2026-12-12 / 단계: /npd:develop Phase 1 / Step 1-1  
- 쓰임: 개발 단계 모든 에이전트(데브-백·데브-프론트·가디언·파이프)의 첫 입력. 이 문서와 설계서가 다르면 이 문서의  
"결정 표"와 "설계 보완 기록"이 앞섬 (설계서도 같은 날 함께 고침)  
- 표기: "가정" = 근거 없이 정한 값(바뀔 수 있음), "확인" = 이번에 실제로 실행해 본 사실

## 결정 표 (쟁점 결정)

- 초안 쟁점 28건(백엔드 14·프론트엔드 12·AI 2)을 겹치는 것끼리 합쳐 아래 34건으로 정함  
- D-35 ~ D-40은 B3·B4 구현 중 드러난 명세 어긋남을 아키가 정함 (2026-12-12, 11장 아래 "B3·B4 뒤 보완")  
- D-41은 데브-프론트 프로토타입 대조에서 드러난 P20 빈 칸을 아키가 정함 (2026-12-12, 11-1-1)  
- D-42 ~ D-47은 가디언 API 시험 "확인 필요" 6건(`api-test-result.md` 8장)을 아키가 정함 (2026-12-14, 11-2)  
- D-48 ~ D-70은 v1.1 추가 개발(반 챌린지·회원가입·14세 빼기) 결정, 15장 15-1에 따로 둠 (2026-12-15)  
- 원 번호: 백 = 데브-백 초안 11장, 프 = 데브-프론트 초안 9장, AI = 마법사 초안 4-6장

| 번호 | 쟁점 (원 번호) | 결정 | 근거 | 영향 |
|-----|-------------|-----|-----|-----|
| D-01 | 로컬 로그인 대체 (백5·프5) | nginx 진입점 흉내 하나로 통일. 아래 10-3 | HL 8.1.1·ADR-010 | 백·프·가디언 |
| D-02 | 13 통 목록 경로 없음, P01 보강 (프2·프7, F1 ~ F7) | 새 경로 없이 P01 응답 필드 더함 (11장) | HL 6.5 3번 | yaml·시퀀스 |
| D-03 | v1.0 API 범위 (백1·백2) | 확정 17개만 만듦. 조건부 4·v1.1 12는 안 만듦 | userstory 7장 | 백·프 |
| D-04 | v1.1 요청 칸 처리 (백9) | 기본값 아닌 값은 400 `VALIDATION_ERROR` | HL 6.5 3번 | 백·가디언 |
| D-05 | 화면 폴더 이름 (프1) | `frontend/` (서비스 이름 `mealprep-web`은 그대로) | run-frontend.py | 프·파이프 |
| D-06 | 포트 (백·프12) | prep 8001·recipe 8000·진입점 흉내 8080·Prism 4010/4011·화면 3000·DB 5432 | yaml servers | 전원 |
| D-07 | Python 버전 (백10) | 3.15 (`.python-version`), 안 되면 3.14. 패키지는 확인 버전 고정 | HL 6.1.1, 확인 | 백·파이프 |
| D-08 | 백엔드 기동 도구 | `run-backend.py`를 쓰지 않고 `uv run` 명령 (10-5) | 확인: Gradle 전용 | 백·가디언 |
| D-09 | 첫 Alembic 범위 (백3) | 표 21개 + 집계 조회 1개 모두 (챌린지 표 포함) | 데이터 0장, ADR-022 | 백 |
| D-10 | 로컬 대체 클래스 (백4) | 4개, `local_*.py`, 값 `local`·`log`. 이름에 fake·mock 안 씀 | HL 6.4 | 백 |
| D-11 | 풀 설정 칸 (백6) | `PrepSettings`에 3칸 더함 (넘침 5·풀 대기 3초·lock 3초) | HL 6.5 4번 | 백 |
| D-12 | 상태 확인 (백7) | `/health`·`/health/ready` 두 갈래, 경로 수에 안 셈 | HL 6.5 5번 | 백·파이프 |
| D-13 | recipe 오류 이름 (백8) | `ErrorPolicy`는 yaml 값 기준 (common-base 표는 낡음) | recipe yaml | 백 |
| D-14 | 429 이름 | prep 오류 이름에 `TOO_MANY_REQUESTS` 더함 (화면 정규화용) | ADR-011 | yaml·프 |
| D-15 | 행위 계약 위치 (백12) | `test/design-contract/{서비스}/*.spec.ts` 참고, pytest는 서비스별 | develop SKILL | 백·가디언 |
| D-16 | 환경 변수 이름 (백13) | 접두어 없음, 뿌리 `.env` 하나 (10-6) | develop SKILL | 전원 |
| D-17 | recipe 착수 때 (백14) | 백엔드 첫 묶음(B1)과 같은 때, R04만 | 의존 0 | 백 |
| D-18 | 점수 (백11·AI) | userstory 7장 (가) 177 / (나) 172점 사용 | userstory 7장 | 전원 |
| D-19 | 화면 OAuth 값 (프3) | Cognito 값만 화면에 넘김. 카카오·구글 비밀은 Cognito 설정용 | HL 11.2.1 | 프·파이프 |
| D-20 | HTTP 도구 (프6) | `fetch` + `openapi-typescript` 형, 정규화 함수 한 곳 | HL 6.1.2 | 프 |
| D-21 | 도시락 싼 날 알약 (프10) | 숨김 (`lunchboxDays` v1.1, 늘 null) | yaml P01 | 프 |
| D-22 | Prism 수 (프11) | 2개 (yaml 2개). 가이드 기본 SINGLE과 다름 → MULTI | backing 가이드 | 백·프 |
| D-23 | 18 "새 판 짜기" (프4) | P22 안 부르고 02로. 02에서 뒤로 가면 P22 기본 7일 | uiux 4-18 | 프 |
| D-24 | 가입 계정 표시 (프9, F8) | ID 토큰 `identities` 클레임. dev는 `DEV_LOGIN_PROVIDER` | ADR-023 | 프 |
| D-25 | 기기 토큰 없이 받을래요 (프8, F9) | 토큰 없으면 P15 안 부르고 안내 갈래만 | HL 6.1.3 2번 | 프·백 |
| D-26 | 먹음 사진 185 | v1.0 범위에 넣고 화면 마지막 차례. 서버 API 0개, 기기 안에만 | HL 6.1.3 3번 | 프 |
| D-27 | 집계 조회 없음 (AI1, HL 부채 8) | VIEW `company_metrics_monthly` 더함 (11장) | HL 9.4·15.2 | 데이터·백 |
| D-28 | AI 범위 (AI) | v1.0 AI 0개, 붙일 자리 안 비워 둠. 규칙 6개는 백엔드 일감 | ADR-006 | 마법사·백 |
| D-29 | `containers.recipe_id` 외래 키 | 두지 않음 (v1.0 RECIPE 메뉴 400) | 데이터 10장 5번 | 백 |
| D-30 | 14 보관 안내 다시 보기 열람 기록 | P13 안 부름 (조건부) | RCP-030 | 프 |
| D-31 | 화면 로그인 라이브러리 | `oidc-client-ts` 권장(가정), 구글 로그인 PoC 때 확정 | HL 6.1.2 표 | 프 |
| D-32 | 로컬 DB | PostgreSQL 18 컨테이너, compose·`.env.example`은 Step 3에서 바꿈 | ADR-014 | 백 |
| D-33 | 실행 프로파일 (Step 6) | IntelliJ `.run.xml` 대신 `tools/run-local.py` (uv 명령 감싸기) | D-08 | 백 |
| D-34 | 워커 v1.0 명령 | `morning`만. `evening`(저녁 알림)은 v1.1 | HL 6.1.1, UFR-260 | 백 |
| D-35 | `lateCheck` 뜻 (B34-7 1번) | 확정 마감 뒤 도착(최신 값에만 듦)만 true. 코드 그대로 | ADR-020, 데이터 5-3 | 가디언 |
| D-36 | 모자랐음 +1 자리 (B34-7 2번) | P19 기준 = 만든 통 + 1 한 번, P03 규칙 3은 그대로 | UFR-075·340 | 가디언·도그냥 |
| D-37 | 돌아보기 통별 줄 (B34-7 3번) | 모두 같은 까닭은 못 먹음 통에만 펼침. 코드 그대로 | FR-07-3, NFR-C14 | 가디언 |
| D-38 | P19 빈 칸 모양 (프 보고) | 빼도·null이어도 "없음". yaml enum 직접 적음 | Pydantic, Prism 확인 | 프·가디언 |
| D-39 | 상함이 보임 판 결과 (B34-7 4번) | 최신 값만 다시 셈, 확정·완료율 그대로 | NFR-C5, 데이터 5-3 | 가디언 |
| D-40 | 응원 문구 종류 (B34-7 5번) | 구현 이름 4개로 확정, yaml enum | UFR-PREP-320 | 프 |
| D-41 | 17·20 메뉴 그림 줄·판 기간 (프 대조 3-2 4번) | 새 경로 없이 P20 응답에 `mealDates`·`menus` 더함 | uiux 4-17·4-20, D-02 | 백·프·가디언 |
| D-42 | P03 회원 없음 401 (시험 8장 1번) | 회원 줄 없는 sub도 200 규칙 1. 회원 안 만듦 | UFR-070 시나리오 1, P06 결정 3, FR-01-2 | 백·프·가디언 |
| D-43 | 탈퇴 뒤 남은 토큰 P06 다시 가입 (8장 2번) | 뒷정리 대기 줄을 탈퇴 표시로 겸함. 그 sub의 P06은 401 | UFR-040, NFR-S4, 데이터 3-2·6장 | 백·가디언 |
| D-44 | P22 처음 일수 고정 (8장 3번) | 그대로 둠 (1 → 7로 바꿔도 이어 하기는 1일로 셈) | PRD FR-09-1·NFR-C8, UFR-400·430·440 | 가디언 |
| D-45 | P22 예정일이 지난 날 (8장 4번) | 예정일 < 오늘이면 400 `OUT_OF_RANGE`(`minDays`), P20에 `minDays` | UFR-400·425, ADR-020, P23 가정 | 백·프·가디언 |
| D-46 | 달력에 판 끝 메우기 (8장 5번) | 판 안에서 누른 바꿈(`AT_THE_TIME`·`CORRECTION`)만 달력에 셈 | UFR-060, uiux 4-2·12장 1번, NFR-C1 | 백·가디언 |
| D-47 | 아침 작업 같은 날 두 번 (8장 6번) | 지금대로 0건 처리. TC-034 글을 "단계마다 0건"으로 고침 | NFR-PREP-065, 데이터 7장 | 가디언 |

- D-01 근거 보충: 운영 진입점은 토큰을 검증한 뒤 `X-Mealprep-User-Sub`를 덮어씀. 흉내도 덮어쓰기라 위조 막기까지 같게  
시험 가능. Vite 프록시 안(프5)은 Playwright·curl이 Vite를 거쳐야 해서 고르지 않음  
- D-03 근거 보충: P13·R01·R02·R05는 솔루션 2 통과 때만 v1.0 (userstory 7장 기본값 "v1.1 첫 묶음"). 통과하면  
v1.1 첫 묶음으로 따로 만듦  
- D-07 확인: 클로니가 uv 0.13.14로 CPython 3.15.2를 설치하고 fastapi 0.168.0·sqlalchemy 2.1.10·alembic 1.20.1·  
psycopg 3.3.10·pydantic 2.14.4·firebase-admin 7.8.0·uvicorn 0.56.0·pytest 9.2.0 설치 성공 (2026-12-12).  
HL 6.1.1의 FastAPI 0.167·Python 3.15.3은 이 값으로 바꿔 읽음  
- D-08 확인: `{NPD_PLUGIN_DIR}/resources/tools/customs/general/run-backend.py`는 `gradlew bootRun`·`.run.xml`만 다룸  
- D-10 이름 (`src/mealprep/` 아래): `LocalFileConfigProvider`(`common/config/local_file.py`),  
`LocalFileContentRepository`(`recipe/repository/local_content_repository.py`),  
`LocalCognitoGateway`(`prep/member/gateway/local_cognito.py`, 지우기 요청을 로그에 남기고 성공 반환),  
`LoggingFcmGateway`(`prep/plan/gateway/logging_fcm.py`, 보낼 내용을 로그에 남기고 "보냄" 반환).  
`ENVIRONMENT`가 `local`이 아닌데 로컬 대체를 고르면 시작 실패. 클래스 설계 밖 새 클래스 4개 (약속 ABC는 그대로)  
- D-26 근거: 사용자 팀 결정(2026-12-12)으로 Must. 4주차 관문에서 (나)를 고르면 화면 마지막 차례 일감만 빠짐  
- D-35 근거 보충: 마감 전 도착 늦은 체크는 확정·최신 모두에 들어 "제때 체크"와 같은 뜻 → false. 화면 모양은  
그대로(uiux 12장), 값은 가디언 시험·로그용. yaml P11 규칙 2와 `StatusChangeResponse` 설명이 이미 이 뜻  
- D-36 근거 보충: P19 응답·P20 판 결과의 "다음 판 n통"과 P03 안내 통 수가 같은 숫자여야 함. P03에서 +1 하면  
P20은 4통, 안내는 5통으로 어긋남. 4통 모두 먹고 "모자랐음" → 기준 5 저장 → 안내 5 (규칙 번호 3)  
- D-37 근거 보충: 버림 통의 "상함이 보임"은 보관 안전 사실(킹핀 보관 조각)이라 한꺼번에 고른 까닭으로 덮지 않음.  
P17이 까닭을 묻는 통도 못 먹음 통뿐. 먹음 통은 물을 대상이 아니라 줄 없음, 빈칸은 NOT_ASKED  
- D-38 근거 보충: Prism 5는 allOf + nullable에서 null 형은 받지만 참조한 enum에 null이 없어 막음(실제 400 확인).  
직접 적은 enum + nullable은 null을 받음(바꾼 yaml로 따로 띄운 Prism에서 200 확인). 서버는 원래 둘 다 받음  
- D-39 근거 보충: 확정 값은 판 끝 사실 + 마감 전 늦은 체크만 담음. 돌아보기 답은 뒤에 고른 해석이라 판 결과  
고치기(P21)와 같이 최신 값만. 회사 지표 조회는 완료율만 써서 영향 0. 빈칸 메우기(P18)만 확정까지 바꾸는 예외  
- D-40 근거 보충: yaml이 "종류 이름 가정"이라 화면과 서버가 다른 이름을 쓸 위험. 화면 17은 아직 안 씀
- D-41 근거 보충: 17은 요약 카드 맨 아래 이번 판 메뉴 그림(같은 메뉴 1번, 최대 4개 + "+n", 없으면 줄 숨김, uiux 4-17),  
  20은 "지난 판 · 12월 9일 ~ 12월 13일" + 메뉴 그림 줄(uiux 4-20)이 필요함. 지금 화면은 기기 판 사본(마지막 판일 때만)에서만  
  그려 새 판을 시작했거나 기기를 바꾸면 빠짐(prototype-compare-result 3-2 4번). 값은 서버가 이미 가짐:  
  `plans.meal_dates`(데이터 3-5), `containers.menu_kind`·`menu_name` 등 메뉴 복사본(데이터 3-6). P20 쓰임새가 판을 잠가  
  통과 함께 읽으므로(`PlanRepository.lock`) DB 읽기 더함 0번  
  - 고른 모양: `mealDates`(PlanSnapshot과 같은 날짜 목록, 1 ~ 14개, 늘 채움), `menus`(`ContainerMenu` 목록, 통 번호 차례로  
    처음 나온 것, kind + name 겹침 없이, 메뉴 없는 통 뺌, 자르지 않음, 없으면 빈 목록·null 아님). 둘 다 required  
  - 버린 안: (가) 새 경로 — 경로 수 27이 늘고 화면 부르기 1번 더함 (D-02 원칙 어긋남) (나) `startDate`·`endDate` 두 칸 —  
    PlanSnapshot·화면 `rangeText(mealDates)`와 모양이 갈림 (다) `containers` 통째 — 17·20은 통별 상태가 필요 없어 과함  
    (라) 메뉴 이름 문자열만(P02 `menuNames` 꼴) — 레시피 그림인지 내 메뉴 첫 글자인지 가를 `kind`가 없음  
  - 개인 정보(NFR-S2): 새로 모으는 값 0. 같은 회원 본인 판 값을 P01 `plan`과 같은 범위로 다시 보일 뿐  
  - 호환(HL 6.5 3번): 응답 칸 더하기만. 기존 화면은 모르는 칸을 무시함  
  - 남은 것 (v1.1, 지금 안 고침): P02 `EndedPlanSummary.menuNames`는 이름만이라 20 지난 판 목록 줄 메뉴 그림에 `kind`가  
    없음. P02를 열 때 같은 `menus` 모양으로 맞출지 정함 (아키·데브-백)  
- D-42 근거 보충: 가입은 P06에서만 함(결정 3, FR-01-2 "판 저장 직전 가입"). 로그인 바로 뒤 P06 전 P03은 정상 흐름인데  
  401이라 화면이 쿼리 키로 예외를 두고(`OutboxSyncBridge`, `isNewMemberError`) 콘솔 오류 1줄이 남음. "마친 판이 없는  
  사람 = 규칙 1"(UFR-070 시나리오 1)은 회원 줄이 없어도 참이고, 읽기만 하며 개인 값을 내주지 않음(진행 중 판 null)  
  - 버린 안: (가) 401 그대로 — 정상 상태를 오류로 표시, 화면 예외 유지 (나) P01도 200 — 남은 토큰을 알아채는 자리가  
    없어짐 (P01 401은 그대로 둠)  
  - 남은 토큰이 P03에서 규칙 1을 받아도 저장은 P06에서 막힘(D-43)  
- D-43 근거 보충: 운영 진입점은 토큰 서명·만료만 봄. Cognito 사용자를 지워도 접근 토큰(Cognito 기본 1시간, 가정)은  
  살아 있고, Cognito 지우기가 실패한 동안은 갱신 토큰도 살아 있음. 그 사이 다른 기기에서 동의 후 P06을 부르면 지금은  
  같은 sub로 회원이 다시 생김(M287). 뒤에 Cognito 사용자가 지워지면 그 sub로 다시 로그인할 길이 없어 "본인이 지울 수  
  없는 기록"이 남음 (UFR-040 "기록이 모두 지워지고", NFR-S4와 어긋남). 다시 로그인하면 Cognito가 새 sub를 주므로  
  "같은 소셜 계정으로 다시 오면 새 사람"(UFR-040)은 그대로 지켜짐  
  - 고른 모양: 새 표·칸 없이 `pending_cleanups`(sub 고유)를 탈퇴 표시로 겸함. P16 성공 때 줄을 바로 지우지 않고,  
    아침 작업 4단계가 "Cognito 지움·이미 없음 + `created_at` ≤ 지금 − 접근 토큰 유효 시간(설정 값, 가정 60분)"일 때 지움  
  - 대가: sub(가명 번호) 하나를 탈퇴 뒤 최대 약 하루 더 둠 (지금도 Cognito 실패 때는 며칠 둘 수 있는 줄). 다시 지우기  
    호출이 탈퇴마다 1번 늘어남("이미 없음", 비용 무시 가능)  
  - 버린 안: (가) 그대로 — 드물지만 지울 수 없는 기록 (나) 뒷정리 대기가 있을 때만 막음 — Cognito 성공 뒤 1시간 틈이 남음  
    (다) 새 표 `withdrawn_subs` — 같은 일을 표 하나 더 들여 함  
- D-44 근거 보충: PRD FR-09-1 "처음 값 고정", NFR-C8, UFR-400 검증 요구사항, UFR-440 "이어 하기는 처음 일수로 셈"이  
  모두 같은 규칙. 목적은 일수를 늘려 이어 하기 비율이 부풀지 않게 함(FR-09-5). v1.0 화면은 18에서 날짜를 보여 준 뒤  
  P22를 한 번만 부르고(그날 시작할게요·닫음) 다시 바꾸는 입구가 없어 1 → 7 사례는 API로만 생김. D-45로 지난 날을  
  고르는 실수도 막힘. 코드 변경 없음, M257 기대 `RETURNED_AFTER_REST` 그대로  
- D-45 근거 보충: 판 끝은 앱 열 때 판정(ADR-020)이라 마친 날 며칠 뒤에 18을 볼 수 있음. 지금은 1일을 고르면 예정일이  
  어제가 되고 10·02 화면에 "다음 판은 (지난 날)"이 보이며, 이어 하기 마감도 이미 지남. P23 가정도 "오늘과 지금 예정일  
  중 늦은 날"로 지난 날을 피함. 예정일 바탕(마친 날 + N)은 NFR-C8 이어 하기 마감과 같아야 하므로 바탕은 그대로 두고  
  지난 날만 거절함. 오늘은 허용 (오늘 시작 = 이어 하기)  
  - 서버: 검사 차례 범위 → 같은 값(200 바뀜 없음) → 지난 날(400 `OUT_OF_RANGE`, `context.minDays`). P20  
    `nextSchedule.minDays` = max(1, 오늘 − 마친 날) 늘 채움  
  - 화면 18: 숫자 맞추기 최소 = `minDays`, 처음 값 = max(기본 7, `minDays`). 정하지 않고 닫을 때 `minDays`가 기본 7보다  
    크면(이미 7일 마감이 지남) P22를 부르지 않고 10으로 감 → 일정 없음 = 기본 7일로 판정되어 늦게 온 사람이 저절로  
    "이어 감"으로 세지지 않음. `minDays` > 60이면 "쉬었다가 할래요"를 숨김  
  - 버린 안: (가) 그대로 (나) 예정일 = 정한 날 + N — 이어 하기 마감(마친 날 기준)과 예정일이 갈림 (다) 지난 날이면 오늘로  
    끌어올림 — 고른 일수와 예정일이 어긋남  
- D-46 근거 보충: 달력 점의 뜻은 "그날 체크한 통"(uiux 4-2 "누르면 그날 체크한 통", 사용자 팀 "실제로 기록한 날들").  
  판 끝 메우기는 "판 동안 먹었는지"를 뒤에 몰아 채운 값이라 메운 날에 먹은 것이 아님. 그대로 두면 먹을 날이 아닌 날  
  (다음 판 전 쉬는 날)에 지난 판 통이 보임(M261). `REVIEW`(P19 상함이 보임)·`RESULT_CORRECTION`(P21)도 같은 판 끝 뒤  
  바꿈이라 함께 뺌. 늦은 체크·판 안 지난 날 고치기는 "누른 날"에 잡힘 (13 "체크한 날"과 같은 기준)  
  - 버린 안: (가) 그대로 (나) 메운 통을 그 통의 먹을 날에 둠 — "모두 먹음"은 언제 먹었는지 모르는 값이라 지어낸 날이 됨  
- D-47 근거 보충: NFR-PREP-065는 "두 번 돌아도 결과가 같음"(판 결과 1개·추가 알림 0건)만 요구함. 지금 구현은 고유 키  
  (`plan_results` 기본 키, `notification_records` 회원 + 날짜)와 상태 조건으로 두 번째 실행이 0건이 됨(가디언 확인).  
  `last_success_date`로 건너뛰면 일부 실패 뒤 다시 돌리기·오늘 새로 생긴 뒷정리 몫까지 막혀 고르지 않음

---

## 0. 개발 범위

| 항목 | 내용 |
|-----|-----|
| 선택 Phase | Phase 1 MVP v1.0 (HL 14.1). userstory Sprint 1 ~ 6의 Must + NFR 12개 |
| 완료 기준 | 로컬에서 동작 확인 (실제 PostgreSQL 컨테이너 + 로컬 대체 4개, 화면은 Prism → 실제 API) |
| 점수 | (가) 177점 (먹음 사진 포함) / (나) 172점. 4주차 관문에서 고름 (userstory 7장) |
| 포함 서비스 | `prep-service`·`prep-worker`(같은 코드)·`recipe-service`·`mealprep.common`·`mealprep-web` |
| 포함 API | 17개 (prep 16 + recipe 1). 1장 표 |
| 포함 화면 | 20개 (화면 14 + 아래 창 6). 5장 표 |

- 제외 범위  
  - 조건부 2개 UFR-RCP-010·050과 경로 4개(P13·R01·R02·R05), 화면 06·07: 솔루션 2 통과 때 v1.1 첫 묶음  
  - v1.1 이후 UFR(Should 23·Could 3), 경로 12개(P02·P08·P12·P14·P21·P23 ~ P27·R03·R06), 화면 23·24  
  - 저녁 알림 작업(`evening`), 반 챌린지 코드(표만 첫 Alembic에 있음, D-09)  
  - AI 기능 전부 (4장)  
  - 1-0 준비 몫: AWS 계정·CDK·ECS/EKS(D4 미정, ADR-003)·Cognito·FCM·S3 실제 구성, PoC 5개 (HL 14.1)  
  - 물리 인프라·CI/CD (배포 단계 /npd:deploy·/npd:cicd)

## 1. 마이크로서비스 목록

| 서비스명 | 설명 | 주요 API 수 | 의존 서비스 | 패턴 | 포트 |
|---------|-----|-----------|---------|-----|-----|
| `prep-service` | 회원·판·통·끼니 체크·판 끝·돌아보기·다음 판·알림 동의 | 27 (v1.0 16) | 없음 | Clean | 8001 |
| `prep-worker` | 08:00 KST 아침 작업 (판 끝·알림·탈퇴 뒷정리·멱등 키 정리) | 0 (작업) | 없음 | Clean (같은 코드) | 없음 |
| `recipe-service` | 레시피·보관 안내 읽기 전용 (DB 없음, 내용 파일) | 6 (v1.0 1) | 없음 | Layered | 8000 |
| `mealprep.common` | 오류 모양·camelCase·KST 시계·설정·`/health`·사용자 머리글 | 0 (라이브러리) | 없음 | 라이브러리 | 없음 |
| `mealprep-web` | PWA 화면, 기기 먼저 저장, 보낼 목록 | 0 (화면) | prep·recipe (진입점 거쳐) | React SPA | 3000 |

- API 수 확인: yaml 경로·메서드를 직접 셈 → prep 27·recipe 6 = 33 (12장)  
- v1.0 확정 17개  
  - prep 16: P01 `getToday`, P03 `getPlanGuide`, P04 `getCalendar`, P05 `getCalendarDay`, P06 `startPlan`,  
    P07 `addMyMenu`, P09 `recordContainers`, P10 `adjustContainerCount`, P11 `changeContainerStatus`,  
    P15 `setNotificationConsent`, P16 `withdrawMember`, P17 `getPlanReview`, P18 `fillBlanks`,  
    P19 `recordReflection`, P20 `getPlanResult`, P22 `setNextSchedule`  
  - recipe 1: R04 `getCommonStorageGuide` (`GET /api/recipes/storage-guides/common`)  
- 서비스 목록 = `logical-architecture.md` 2장 표 4개 + 공통 라이브러리 (설계서에 없는 서비스 0개)

## 2. 서비스 간 의존관계

```mermaid
graph LR
  web["mealprep-web (PWA)"]
  gw["진입점 (운영 API Gateway / 로컬 nginx 흉내)"]
  prep["prep-service"]
  worker["prep-worker"]
  recipe["recipe-service"]
  pg[("PostgreSQL 18 (prep 스키마)")]
  content[("레시피 내용 파일 (S3 / 로컬 파일)")]
  ssm[("설정 값 (Parameter Store / 로컬 파일)")]
  cognito["Cognito (로그인·탈퇴 지우기)"]
  fcm["FCM (알림)"]
  sched["스케줄러 08:00 KST"]

  web -->|"/api/prep/* (토큰)"| gw
  web -->|"/api/recipes/* GET"| gw
  web -->|로그인 PKCE| cognito
  web -->|기기 토큰 받기| fcm
  gw --> prep
  gw --> recipe
  prep --> pg
  prep --> ssm
  prep -->|탈퇴 때 계정 지우기| cognito
  sched --> worker
  worker --> pg
  worker --> ssm
  worker -->|알림 보내기| fcm
  worker -->|탈퇴 뒷정리 다시| cognito
  recipe --> content
  recipe --> ssm
```

- 서비스 사이 직접 호출 0건 (논리 아키텍처 P2). 레시피 값은 화면이 넘김 (v1.0은 레시피 고르기 없음)  
- 칸 사이(회원·판·챌린지)는 같은 프로세스 안 사건 호출, 브로커 없음 (ADR-007)  
- 시퀀스와 맞춤 확인: 내부 시퀀스 29개 참여자 중 서비스 바깥 참여자는 DB·Parameter Store·Cognito·FCM·S3·CloudWatch·  
  스케줄러뿐이고, prep ↔ recipe 호출 0건 (클래스 통합 검증 4번 항목 어긋남 0, package-structure 8-1)

## 3. 백킹서비스 요구사항

| 백킹서비스 | 필요 | 쓰는 서비스 | 근거 | 로컬 구성 |
|-----------|-----|---------|-----|---------|
| PostgreSQL | O | prep·worker | 데이터 설계 표 21개·FK 23, ADR-004·014 | `postgres:18`, 5432, DB `prep`·스키마 `prep` |
| 시험 DB | O | 저장소 시험 | HL 6.3 | 같은 컨테이너 안 `prep_test` |
| Redis | X | - | ADR-005, cache-db-design (메모리 캐시 5분) | 없음 |
| MQ | X | - | ADR-007, HL 8.3.1 (같은 트랜잭션 사건) | 없음 |
| Prism Mock | O | mealprep-web | develop Phase 2 / Step 2 | `mock` 프로파일 2개 (4010 prep, 4011 recipe) |
| 진입점 흉내 | O | mealprep-web·가디언 | D-01 | nginx(프로파일 없이 늘 기동), 127.0.0.1:8080 |
| 내용 파일 | 대체 | recipe-service | HL 6.4 | 로컬 JSON 파일 (`CONTENT_FILE_PATH`) |
| 설정 값 | 대체 | 세 실행 단위 | HL 6.4 | 로컬 JSON 파일 (`RULE_CONFIG_FILE`) |
| Cognito | 대체 | prep(탈퇴) | 크리덴셜 나중에 설정 | `LocalCognitoGateway` |
| FCM | 대체 | prep-worker | 크리덴셜 나중에 설정 | `LoggingFcmGateway` |
| 스케줄러 | 대체 | prep-worker | 로컬 스케줄 불필요 | 손으로 `uv run python -m mealprep.prep.worker morning` |

- 백킹서비스는 데이터 설계와 같음: prep만 DB(PostgreSQL), recipe는 DB 없음(`recipe-service.md`),  
  캐시는 메모리(`cache-db-design.md` 첫 버전 Redis 없음)

## 4. AI 서비스 범위

- **결정: AI SKIP** (v1.0 AI 0개, ADR-006)  
- 확인 두 가지 (가이드 주의 "파일 존재와 내용 둘 다")  
  - 파일 있음: `docs/design/ai-service-design.md` (18장)  
  - 내용: v1.0 AI 엔드포인트 0개, 모델 0개, AI 서비스 0개. P3 후보 4개(C4 → C3 → C5 → C1)는 도입 조건을  
    채울 때만 (ai-service-design 1·15장, 마법사 초안 1·2장)  
- 건너뛰는 단계: develop Phase 1 / Step 5, Phase 2 / Step 3, Phase 3 / Step 2, 행위 계약의 AI 테스트  
- v1.0에 AI 붙일 자리를 미리 비워 두지 않음. 대신 아래 규칙 구현 6개를 백엔드 일감으로 넣음 (마법사 초안 3장)

| 규칙 구현 | 어디 | 나중 AI 쓰임 |
|---------|-----|-----------|
| `PortionGuidePolicy` 규칙 1 ~ 5 | prep plan.domain | C4 통 수 예측의 비교 기준 |
| `plans.guide_rule_no`·`rule_version` 저장 | P06 | 규칙과 AI 결과 견주기 |
| `plans.kept_suggestion`·`containers.menu_kind` 저장 | P06·P09 | C4 도입 조건 지표 |
| 집계 조회 `company_metrics_monthly` | DB | AI 도입 조건 확인 (D-27) |
| 레시피 내용 `AuthoredBy` 검사 | recipe 내용 파일 시험 | C5 사람 확인 표시 |
| `_filter_by_ingredients` | recipe (R01, v1.1) | C1 재료 추천 (v1.0 안 만듦) |

## 5. 프론트엔드 범위

- 프로토타입 경로: `docs/plan/design/uiux/prototype/` (화면 HTML·`common.css`·`images/`)  
- 화면 명세: `docs/plan/design/uiux/uiux.md` 4장, 스타일: `style-guide.md`  
- 폴더 `frontend/` (D-05). 라우트는 데브-프론트 초안 3-1 (가정, 구현 때 바꿀 수 있음)

| 페이지 | 주요 기능 | 연동 API | 우선순위 |
|------|--------|--------|-------|
| 01 첫 화면 `/` | 가입 벽 없는 시작, 다시 로그인 입구 | 없음 (정적, 로그인됐으면 P01) | Must (S1 준비·S6) |
| 02 먹을 날 고르기 `/plan/new/days` | 달력, 1 ~ 14일, 기록 있는 지난 날 보기 | P04, P05 | Must (S1) |
| 03 통 수 정하기 `/plan/new/count` | 안내 규칙 1 ~ 5, 통 1 ~ 28, 판 시작 | P03, P06 | Must (S1·S4) |
| 04 가입 안내 (아래 창) | 14세 확인, 카카오·구글 로그인 | P06, P01 + Cognito | Must (S1·S5) |
| 05 개인정보 처리방침 `/privacy` | 받는 정보 표, 본문 | 없음 | Must (S1) |
| 08 만든 통 기록 `/plan/containers` | 통 수, 통마다 내 메뉴, 공통 보관 3줄 | P09, R04 | Must (S1·S5) |
| 09 내 메뉴 이름 적기 (아래 창) | 1 ~ 20자, 건강 정보 안내 | P07 | Must (S5) |
| 10 오늘 `/today` | 오늘의 통, 먹음·못 먹음, 되돌리기, 끊김 칩, 판 끝 입구 | P01, P11 | Must 최우선 (S2 ~ S4) |
| 11 못 먹음 고르기 (아래 창) | 못 먹음·상해서 버림 | P11 | Must (S2) |
| 12 통을 더 만들었나요 (아래 창) | 통 넘는 체크 막기, 통 수 늘리기 | P10 | Must (S2) |
| 13 이번 판 `/plan` | 기간·먹을 날 줄, 통 목록·상태·체크한 날, 통 수 고치기 | P01(`plan`), P04, P05, P10, P11 | Must (S2·S3) |
| 14 보관 안내 다시 보기 `/storage-guide` | 공통 3줄, 통 메뉴 이름 묶음 | R04 (P13 안 부름, D-30) | Must (S5) |
| 15 빈칸 메우기 `/review/blanks` | 빈칸 통, 다 먹음 한 번에 | P17, P18 | Must (S3) |
| 16 까닭과 양 `/review/reasons` | 통별 까닭·양 한 번 | P17, P19 | Must (S3) |
| 17 판 결과 `/review/result` | 결과 숫자·완료율·응원·나만의 기준 | P20 | Must (S3·S4) |
| 18 다음 판 날짜 (아래 창) | 1 ~ 60일, 기본 7일 | P22 | Must (S4) |
| 19 알림 동의 (아래 창) | 받을래요(기기 토큰)·안 받을래요 | P15 | Must (S4) |
| 20 돌아보기 `/history` | 최근 끝난 판 결과·다음 판 예정일 | P01(`lastPlanId`), P20 | Must (S4) |
| 21 내 정보 `/me` | 가입 계정, 알림 스위치, 탈퇴 입구 | P01(`notificationStatus`), P15 | Must (S4·S5) |
| 22 탈퇴 확인 `/me/withdraw` | 탈퇴 → 기기 저장소 모두 비움 | P16 | Must (S5) |

- 먹음 사진(UFR-PREP-185): 10·13 안 기능, IndexedDB Blob, 서버 API 0개 (D-26). 화면 마지막 차례  
- 제외 화면: 06·07(조건부), 23·24(v1.1). 재료 단추(v1.2)는 넣지 않음  
- 화면 공통 기반 B1 ~ B9 (데브-프론트 초안 3-4): API 층·오류 정규화, 판 사본(IndexedDB), 보낼 목록(HL 6.6),  
  로그인(PKCE·토큰 보관), KST 날짜, 서비스 워커 1개(ADR-021), 디자인 토큰, 아래 창, 접근성

## 6. 개발 순서

- develop SKILL Phase 2 / Step 1 규칙: 백엔드는 스프린트로 쪼개지 않고 서비스 하나를 한 작업 단위로 끝냄.  
  아래 묶음 순서는 의존관계 순서임. 스프린트 열은 출시 우선순위 참고용 (userstory 7장)

| Phase | 백엔드 | 프론트엔드 | AI | 백킹서비스 |
|------|------|--------|----|---------|
| 1 환경 구성 | uv 작업공간·`common`·Alembic(D-09)·로컬 대체 4 | `frontend/` 골격·runtime-env·기반 B1 ~ B9 | SKIP | PG18·Prism·nginx |
| 2 병렬 개발 | B1 ~ B6 + R1 (아래 표) | Prism 기반 화면 1 ~ 10차례 (아래 표) | SKIP | 시험 DB `prep_test` |
| 3 통합 연동 | 진입점 흉내 거쳐 실제 응답 맞춤, API 시험(가디언) | `MOCK_MODE=false`로 실제 API | SKIP | 진입점 흉내(늘 기동) |
| 4 종합 시험 | 경계·시간대·멱등·작업 2번 시험 | Playwright E2E·비행기 모드·axe | SKIP | 같음 |

- Phase 1에는 `tools/run-local.py`(D-33)와 `.env.example` 고치기(D-32)도 들어감

**백엔드 묶음 순서** (데브-백 초안 5장, 결정 D-17)

| 묶음 | 내용 | API | 스프린트 | 선행 |
|-----|-----|-----|-------|-----|
| B1 | 회원·판 시작·판 짜기 안내·달력 | P03·P04·P05·P06 | S1 | Phase 1 |
| R1 | recipe 내용 파일 읽기·공통 보관 안내 (B1과 동시) | R04 | S5 | Phase 1 |
| B2 | 만든 통 기록·내 메뉴·통 수 고치기 | P07·P09·P10 | S1·S2·S5 | B1 |
| B3 | 오늘 화면(판 끝 판정 포함)·끼니 체크 | P01·P11 | S2·S3 | B2 |
| B4 | 돌아보기·빈칸·까닭·결과·나만의 기준 + 아침 작업 판 끝 | P17·P18·P19·P20 + worker | S3·S4 | B3 |
| B5 | 다음 판 일정·알림 동의·아침 알림 | P15·P22 + worker | S4 | B4 |
| B6 | 탈퇴·탈퇴 뒷정리·멱등 키 정리·집계 조회 시험 | P16 + worker | S5·S6 | B5 |

**화면 차례** (데브-프론트 초안 4-4)

| 차례 | 화면 | 쓰는 API (선행 묶음) |
|-----|-----|--------------|
| 1 | 10 오늘 (최우선) | P01·P11 (Prism 먼저, B3) |
| 2 | 11·12 아래 창 | P11·P10 |
| 3 | 13 이번 판 | P01 `plan`·P04·P05 |
| 4 | 02 ~ 05 판 짜기·가입 | P03 ~ P06 |
| 5 | 08 만든 통 | P09·R04 |
| 6 | 15 ~ 17 돌아보기 | P17 ~ P20 |
| 7 | 18·19 다음 판·알림 | P22·P15 |
| 8 | 20 ~ 22 돌아보기 탭·내 정보·탈퇴 | P01·P20·P15·P16 |
| 9 | 09·14 내 메뉴·보관 다시 보기 | P07·R04 |
| 10 | 01 둘러보기 완성·먹음 사진 | 없음 (4주차 관문 뒤) |

- Phase 사이 의존 위반 없음: 화면은 Prism(계약)으로 먼저 만들고, 실제 연동(Phase 3)은 그 API 묶음이 끝난 뒤.  
  워커 단계(B4·B5·B6)는 같은 UseCase를 쓰므로 API 묶음 뒤에 둠

## 7. 주요 아키텍처 결정 요약 (ADR)

| 결정 | 선택지 | 결정 사유 | 영향 범위 |
|-----|------|--------|--------|
| ADR-001 백엔드 언어 | Spring Boot / **Python 3.15 + FastAPI** | 사용자 지시, Pydantic·OpenAPI | 백엔드 전부 |
| ADR-002 서비스 수 | 서비스 쪼갬 / **2개 + worker(같은 코드)** | 한 트랜잭션, 규칙 하나 입구 둘 | prep·worker |
| ADR-003 실행 기반 | **ECS Fargate(권장)** / EKS | 배포 단계 전 결정 (개발과 무관) | 배포 |
| ADR-004 저장소 | **PostgreSQL 하나 + S3 내용 파일** / DB 둘 | 규칙을 제약으로, 내용은 파일 | prep·recipe |
| ADR-005 캐시 | Redis / **메모리 5분** | 1,000명 규모 | recipe·설정 값 |
| ADR-006 AI | **v1.0 0개** / 처음부터 | 규칙으로 해결 | 4장 |
| ADR-007 칸 사이 사건 | 브로커 / **같은 트랜잭션 사건 호출** | 완주 판정과 판 결과 함께 되돌림 | prep 안 |
| ADR-009 앱 | 앱 장터 / **PWA** | 심사 없음·프로토타입 재사용 | 화면 |
| ADR-010 인증 | 서비스 JWT 검증 / **진입점 검증 + 머리글** | 관리형, 덮어쓰기로 위조 막기 | 전부, D-01 |
| ADR-011 진입점 오류 | 진입점 꾸미기 / **화면 정규화** | HTTP API 제약 | 화면 API 층 |
| ADR-013 알림 | **FCM** / 웹 푸시 직접 | 나중 앱도 같은 길 | worker·화면 |
| ADR-014 로컬 DB | MariaDB / **PostgreSQL 18** | DDL이 PG 기능 씀 | compose (D-32) |
| ADR-015 패턴 | **prep Clean, recipe Layered** | 규칙·입구 수 차이 | 패키지 |
| ADR-018 동기 | async / **동기 Session + def** | worker와 같은 코드 | 백엔드 |
| ADR-020 확정 마감 | 판 끝 즉시 / **판 끝 뒤 첫 08:00 KST** | NFR-C10 | 판 결과·221 |
| ADR-021 서비스 워커 | 2개 / **1개 injectManifest** | 범위 다툼 막기 | 화면 |
| ADR-022 스키마 바꾸기 | 앱 시작 때 / **배포 앞 일회 작업** | Rolling 안전 | Alembic |
| ADR-023 로그인 | 카카오만 / **카카오 + 구글** (별도 회원) | 사용자 팀 결정 | 04·21 |

- 전체 23개는 HL 13.1. 개발 단계 결정은 맨 위 결정 표 D-01 ~ D-34

## 8. 서비스별 입력 파일 매핑

- 경로 줄임: API 명세 = `docs/design/api/`, DB 설계 = `docs/design/database/`,  
  행위 계약 = `test/design-contract/` 아래

| 서비스 | API 명세 | DB 설계 | 패키지 구조 | 행위 계약 테스트 |
|------|--------|-------|---------|-------------|
| `prep-service` | `prep-service-api.yaml` (v1.0 16) | `prep-service.md`·`-schema.md`·`-erd` | 3장 | `prep-service/` |
| `prep-worker` | 없음 (작업 입구) | prep과 같음 (`job_records` 등) | 3장 `worker/` | `prep-worker/` |
| `recipe-service` | `recipe-service-api.yaml` (v1.0 1) | `recipe-service.md` (DB 없음) | 5장 | `recipe-service/` |
| `mealprep.common` | 두 yaml `ErrorResponse`·머리글 | 없음 | 2장, `common-base.puml` | 없음 (서비스 시험) |
| `mealprep-web` | 두 yaml (`openapi-typescript`) | 없음 (IndexedDB는 HL 6.6) | 데브-프론트 초안 5장 | 없음 (E2E는 9장) |

- 패키지 구조 열의 장 번호는 클래스 `package-structure.md`의 장. 클래스 상세는 `class/prep-service.puml`·  
  `recipe-service.puml`. 계약 파일은 `*.spec.ts`. recipe 내용 파일 모양은 `recipe-service-schema.md`

- 공통 입력: 이 문서, `docs/design/high-level-architecture.md`, 내부 시퀀스 `sequence/inner/*.puml` 29개,  
  외부 시퀀스 `sequence/outer/*.puml` 9개, `cache-db-design.md`, 화면은 `docs/plan/design/uiux/` 전체  
- 행위 계약 파일은 Step 1-2에서 만듦 (지금 없음). 실행하지 않는 참고 자료 (D-15)

## 9. 테스트 시나리오

- 범위: v1.0 Must UFR 32개 + 조건부 2개(만들 때 씀) + NFR 12개. 단위·API는 pytest, 화면은 Playwright  
- 시퀀스 이름은 `sequence/inner/` 파일 이름 (앞의 `prep-service-` 등 생략 가능), `외부 NN`은 `sequence/outer/`

| TC-ID | 유저스토리 | 시나리오 | 검증 포인트 | 관련 시퀀스 |
|------|---------|-------|---------|---------|
| TC-001 | UFR-PREP-010 | 처음 연 사람이 가입 없이 02·03을 봄 | 로그인 벽 0, 건강 정보 칸 0, 고른 값 가입 뒤 이어짐 | 외부 01 |
| TC-002 | UFR-PREP-020 | 가입 전 판 저장 → 04 카카오 로그인 → P06 | `memberCreated` true, 14세·처리방침 판 저장 | 판시작, 외부 01 |
| TC-003 | UFR-PREP-020 | 같은 sub로 P06 두 번 (같은 멱등 키) | 회원 1명·판 1개, 같은 응답 | 판시작 |
| TC-004 | UFR-PREP-025 | 구글로 가입 (dev는 `DEV_LOGIN_PROVIDER=google`) | 카카오 회원과 다른 회원, 21에 구글 표시 | 판시작 |
| TC-005 | UFR-PREP-040 | 탈퇴 P16 → 204 | 회원·판·통·이력·알림 줄 0, Cognito 지우기 호출 1 | 회원탈퇴 |
| TC-006 | UFR-PREP-040 | 탈퇴 때 Cognito 실패 → 아침 작업 다시. 탈퇴한 sub로 P06 (D-43) | 뒷정리 줄 남고 다음 작업에서 지움(성공도 1시간 뒤), P06 401 | 탈퇴뒷정리다시하기, 판시작 |
| TC-007 | UFR-PREP-060 | 달력 P04, 기록 있는 지난 날 P05 | 첫 판 시작 주부터, 남의 날 0, 판 끝 메우기 날 0 (D-46) | 기록달력조회 |
| TC-008 | UFR-PREP-060 | 먹을 날 0·15개, 지난 날로 P06 | 400 `VALIDATION_ERROR` | 판시작 |
| TC-009 | UFR-PREP-070 | 첫 판 P03 (회원 줄 없는 sub 포함, D-42) | 규칙 번호·기준 통 수가 첫 판 규칙, 회원 없음도 200 | 판짜기안내조회 |
| TC-010 | UFR-PREP-075 | 나만의 기준 있는 사람 P03 | 기준 통 수 = 나만의 기준 | 판짜기안내조회 |
| TC-011 | UFR-PREP-100 | 통 1 ~ 28로 판 시작, 진행 중 판 있을 때 다시 | 201, 두 번째 409 `PLAN_IN_PROGRESS_EXISTS` | 판시작 |
| TC-012 | UFR-PREP-100 | 판 시작 때 `release_no`·`guide_rule_no`·`kept_suggestion` 저장 | 줄 값이 설정 값과 같음 | 판시작 |
| TC-013 | UFR-PREP-130 | 내 메뉴 0자·21자·20자 | 400·400·201 | 판메뉴정하기 |
| TC-014 | UFR-PREP-150 | P09 통 n개 기록, 다시 P09 | 201, 두 번째 409 `CONTAINERS_ALREADY_RECORDED` | 만든통기록 |
| TC-015 | UFR-PREP-155 | 통에 내 메뉴 붙이고 08에서 R04 3줄 | 확인 안 된 줄은 "보관 방법 확인 안 됨" | 만든통기록, 보관안내조회 |
| TC-016 | UFR-PREP-160 | 통 수를 체크한 수보다 적게 P10 | 409 `BELOW_CHECKED_COUNT`, 통 번호 재사용 0 | 만든통기록 |
| TC-017 | UFR-PREP-170 | 판 없음·기록 전·진행 중·끝남 네 상태 P01 | status·`plan`·`progress`·`lastPlanId` 채움 규칙 (11장) | 오늘화면조회 |
| TC-018 | UFR-PREP-170 | 남의 sub로 P01 | 남의 판 값 0, 회원 없음 401 `MEMBER_NOT_FOUND` | 오늘화면조회 |
| TC-019 | UFR-PREP-180 | 먹음 한 번 누름 | 1초 안 화면 반영, 이력 1줄, 같은 키 두 번 1줄 | 끼니체크 |
| TC-020 | UFR-PREP-185 | 먹음 뒤 사진 남기기·빼기 | 서버 요청 0건, 탈퇴 때 사진 지워짐 | 외부 05 |
| TC-021 | UFR-PREP-190 | 못 먹음·상해서 버림 | 상태 NOT_EATEN·DISCARDED_SPOILED, 완료율 분자 아님 | 끼니체크 |
| TC-022 | UFR-PREP-200 | 모든 통 체크 뒤 먹음 | 409 `ALL_CONTAINERS_CHECKED` → 12 창 | 끼니체크 |
| TC-023 | UFR-PREP-210 | 되돌리기(UNDECIDED, CORRECTION), 지난 날 고치기 | 이력 남고 현재 상태 바뀜, 판 끝 뒤 409 `PLAN_ENDED` | 끼니체크 |
| TC-024 | UFR-PREP-220 | 비행기 모드에서 먹음 3번 → 연결 | 보낼 목록 3건 차례로, 서버 중복 0 | 끼니체크, 외부 05 |
| TC-025 | UFR-PREP-221 | 마지막 날 23:59 누름, 다음 날 07:59 도착 | 확정 값에 들어감, 08:01 도착은 최신 값만 | 끼니체크, 판끝판정과완주판정 |
| TC-026 | UFR-PREP-222 | 24시간 넘게 못 보냄, 로그인 풀림 | 상태 D 칩, 401 뒤 보관하고 다시 로그인 뒤 보냄 | 외부 05 |
| TC-027 | UFR-PREP-290 | 판 끝 다음 날 앱 열기 / 08:00 작업 먼저 | 둘 중 먼저 한 쪽만 판 결과 1개 | 오늘화면조회, 판끝판정과완주판정 |
| TC-028 | UFR-PREP-300 | 빈칸 2통, "다 먹음" 한 번에 | 빈칸 0, 확정 마감 전 값 반영 | 판돌아보기와빈칸메우기 |
| TC-029 | UFR-PREP-310 | 통별 까닭·양 한 번, 두 번째 | 201, 409 `ALREADY_ANSWERED` | 까닭기록과나만의기준 |
| TC-030 | UFR-PREP-320 | 결과 보기 P20 | 완료율 = 먹음 ÷ 만든 통, 만든 통 0 → null, 응원 종류 | 판결과보기와고치기 |
| TC-031 | UFR-PREP-340 | 까닭 기록 뒤 나만의 기준 | 기준 생기고 다음 P03에 반영 | 까닭기록과나만의기준 |
| TC-032 | UFR-PREP-400 | 다음 판 0·1·60·61일, 예정일이 지난 날 (D-45) | 400·200·200·400, 기본 7일, 지난 날 400 `minDays` | 다음판일정정하기 |
| TC-033 | UFR-PREP-410 | 받을래요(토큰)·안 받을래요, 21 스위치 | `notificationStatus` 바뀜, 토큰 없이 P15 안 부름 | 알림설정 |
| TC-034 | UFR-PREP-420 | 아침 작업 두 번 실행 | 알림 기록 1개, 두 번째는 단계마다 0건 (D-47) | 아침작업실행, 아침알림보내기 |
| TC-035 | UFR-PREP-425 | 예정일 하루 전 알림, 그날 작업 못 돎 | 다음 날 안 보냄, P01 앱 안내로 대신 | 아침알림보내기 |
| TC-036 | UFR-PREP-430 | 예정일에 다음 판 시작 | `previous_plan_id`·`continuation` 저장, 예약 취소 | 판시작, 외부 09 |
| TC-037 | UFR-RCP-030 | 출처·발행일·확인 날짜 중 하나 빠진 줄 | 그 줄은 "확인 안 됨"으로 표시 | 보관안내조회 |
| TC-038 | UFR-RCP-010 (조건부) | 레시피 목록 R01 | 만들 때만 실행 (v1.0 안 함) | 레시피목록조회 |
| TC-039 | UFR-RCP-050 (조건부) | 담은 통 보관 다시 보기 R05·P13 | 만들 때만 실행 (v1.0 안 함) | 보관안내조회, 안내열람기록 |
| TC-040 | NFR-PREP-010 | FCM·Cognito·recipe 멈춤 | 끼니 체크·판 시작 성공 | 아침알림보내기 |
| TC-041 | NFR-PREP-020 | 하루 1번 복사·되살리기 연습 | 운영 확인 항목 (배포 단계, 로컬은 pg_dump 복원 1회) | - |
| TC-042 | NFR-PREP-030 | 남의 판 번호로 P11·P20 | 404 `PLAN_NOT_FOUND` (없는 판과 같음) | 끼니체크 |
| TC-043 | NFR-PREP-035 | 집계 조회 칸에 개인 번호 0 | VIEW 칸 목록 검사 | - |
| TC-044 | NFR-PREP-040 | 비용 경보 | 배포 단계 확인 (로컬 해당 없음) | - |
| TC-045 | NFR-PREP-050 | 알림 하루 1개, 광고 문구 0 | 같은 날 두 번째 알림 0 | 아침알림보내기 |
| TC-046 | NFR-PREP-060 | 경계 표 (데이터 5-3), 1/8·3/8·5/8·7/8 반올림 | 경계 JSON 모두 통과, 회사 지표 Σ ÷ Σ | 판끝판정과완주판정 |
| TC-047 | NFR-PREP-065 | 작업 하루 거름·겹친 실행 | 이틀 몫 처리, 겹친 실행 건너뜀, `TZ=UTC` 08:00 KST 앞뒤 | 아침작업실행 |
| TC-048 | NFR-PREP-070 | 색만으로 구분 안 함, 글꼴 200% | axe 위반 0, 먹음 버튼 보임 | 외부 05 |
| TC-049 | NFR-RCP-010 | 내용 파일만 바꿔 문구 바뀜 | 코드 배포 없이 5분 안 반영 | 보관안내조회 |
| TC-050 | NFR-RCP-020 | recipe 멈춤 | 08 보관 칸만 "지금은 볼 수 없어요", 기록 성공 | 보관안내조회 |
| TC-051 | NFR-RCP-030 | 금지 문구·출처 없는 문구 | 내용 파일 시험이 거름 | 보관안내조회 |

- Must 커버: v1.0 Must UFR 32개 모두 TC 1개 이상 (TC-001 ~ 037), 조건부 2개 TC-038·039, NFR 12개 TC-040 ~ 051  
- 필수 시험(HL 6.3): 같은 멱등 키 2번(동시 포함)·작업 2번·하루 거름·남의 판 404 → TC-003·019·034·047·042

## 10. 개발 공통 구성

### 10-1. 공통 모듈 구성

| 모듈 | 클래스 (common-base·package-structure 2장) | 쓰는 곳 |
|-----|------------------------------------|-------|
| `mealprep.common.schema` | `CamelModel` (API camelCase, 안쪽 snake_case) | 두 서비스 |
| `mealprep.common.errors` | `ErrorResponse`, `FieldError`, `ApiError` 갈래 7개 | 두 서비스 |
| `mealprep.common.time` | `Clock`, `SystemClock`, `FixedClock`, KST 날짜 셈 | 두 서비스·worker |
| `mealprep.common.config` | `BaseServiceSettings`, `ConfigProvider`, `ParameterStore…`, `LocalFile…`(D-10) | 세 실행 단위 |
| `mealprep.common.web` | `AppFactory`, `ErrorPolicy`, `CurrentUserDependency`, `AuthenticatedUser` | 두 서비스 |
| (같은 모듈) | `RequestLoggingMiddleware`, `HealthRouter` | 두 서비스 |

- 보탤 것: `HealthRouter`에 `/health/ready`(D-12), `PrepSettings`에 `db_max_overflow`·`db_pool_timeout_seconds`·  
  `db_lock_timeout_ms`(D-11). recipe `ErrorPolicy` 값은 recipe yaml enum 기준(D-13)  
- 공통 모듈이 서비스 클래스를 모름 (클래스 통합 검증 0건)

### 10-2. 백킹서비스 구성

| 항목 | 필요 | 설정 |
|-----|-----|-----|
| PostgreSQL | O | `postgres:18`, 5432, DB `prep`·스키마 `prep`·시험 DB `prep_test`, `TZ=UTC`, 볼륨 하나 |
| Redis | X | 없음 (ADR-005) |
| MQ | X | 없음 (ADR-007) |
| Prism Mock | O | `stoplight/prism` 2개 (`mock` 프로파일): prep yaml → 4010, recipe yaml → 4011 |
| 진입점 흉내 | O | nginx (프로파일 없이 늘 기동), 127.0.0.1:8080, 10-3 |

- `docker-compose.yml`·`.env.example`은 Phase 1 / Step 3에서 데브-백이 MariaDB → PostgreSQL 18로 바꿈 (D-32)  
- Alembic 첫 판 = `prep-service-schema.md` DDL 블록 0 ~ 8 그대로 (함수 1, 표 21, 조회 1, 처음 값 2줄). 확인: pglast  
  파서로 97문장 통과 (12장), 실제 DB 실행은 Step 3에서 처음 함

### 10-3. 보안 구성

| 항목 | 설정 | 근거 |
|-----|-----|-----|
| 인증 (운영) | Cognito 관리형 로그인 + PKCE → JWT. 진입점 JWT 인증기가 검증, 서비스는 토큰 안 봄 | ADR-010 |
| 사용자 전달 | 진입점이 `X-Mealprep-User-Sub` 덮어씀, `X-Mealprep-User-Groups` 지움, `X-Request-Id` 넣음 | HL 8.1.1 |
| 서비스 쪽 | `CurrentUserDependency`: sub 머리글 없으면 401, 회원 없으면 401 `MEMBER_NOT_FOUND` | 시퀀스 |
| 보호 API | `/api/prep/**` 전부 | prep yaml |
| 공개 API | `/api/recipes/**` GET만 (`security: []`) | recipe yaml |
| 본인 판만 | 남의 판·없는 판 같은 404 `PLAN_NOT_FOUND`, sub는 경로·본문으로 안 받음 | NFR-PREP-030 |
| 로그 | sub 해시 앞 12자, 본문·토큰·질의·입력 값 0, Uvicorn 접근 로그 끔 | HL 6.5 6번 |
| 비밀 값 | 이름만 문서에, 값은 `.env`(커밋 안 함)·운영은 Parameter Store | `.gitignore` |

**로컬 진입점 흉내 (D-01)**

- nginx 하나, `127.0.0.1:8080`에만 엶. 로컬 전용 (운영 이미지에 안 들어감)  
- `/api/prep/*`  
  - `Authorization: Bearer dev-{sub}`에서 sub를 뽑아 `X-Mealprep-User-Sub`로 **덮어씀** (요청에 온 같은 머리글은 버림)  
  - `X-Mealprep-User-Groups` 지움, `X-Request-Id` = `$request_id`  
  - 토큰 없음·모양 다름 → 401 본문 `{"message":"Unauthorized"}` (code 없음, 운영 진입점과 같은 모양)  
- `/api/recipes/*`: GET만 받음, 사용자 머리글 둘 지움  
- CORS 허용 출처 `http://localhost:3000`, 허용 머리글 `Authorization`·`Content-Type`·`Idempotency-Key`·  
  `X-Client-Version`, 401에도 CORS 머리글 (`always`)  
- 화면: `AUTH_MODE=dev`면 `Bearer dev-{DEV_USER_SUB}`, `AUTH_MODE=cognito`면 실제 토큰. Prism도 같은 머리글로 통과  
- 운영 진입점은 `dev-` 토큰을 JWT 검증에서 거절함 (흉내 설정이 운영으로 새도 열리지 않음)

### 10-4. AI 연동 구조

- 해당 없음 (AI SKIP, 4장). AI 서비스 0개, LLM 키 0개  
- `.env.example`의 `GEMINI_API_KEY`는 개발 중 그림 생성 도구용이며 앱·서비스가 읽지 않음

### 10-5. 기술스택

| 구분 | 기술 | 버전 | 근거 |
|-----|-----|-----|-----|
| 언어 (백) | Python | 3.15 (확인 3.15.2), 안 되면 3.14 | ADR-001, D-07 |
| 패키지 관리 | uv 작업공간 (`common`·`prep-service`·`recipe-service`) + 잠금 파일 1개 | uv 0.13.14 (확인) | HL 6.1.1 |
| 웹 | FastAPI + Uvicorn | 0.168.0 / 0.56.0 (확인) | HL 6.1.1 |
| 검증 | Pydantic / pydantic-settings | 2.14.4 (확인) / 2.16 | HL 6.1.1 |
| DB 접근 | SQLAlchemy(동기 Session) + Alembic + psycopg | 2.1.10 / 1.20.1 / 3.3.10 (확인) | ADR-018 |
| AWS | boto3 (Cognito·Parameter Store·S3) | 1.44 (HL 값, 설치 확인 안 함) | HL 6.1.1 |
| 알림 | firebase-admin | 7.8.0 (확인) | ADR-013 |
| 기타 | tenacity (FCM 다시 보내기), cachetools (recipe 캐시) | 9.2 / 8.0 (HL 값) | HL 6.1.1 |
| 시험 (백) | pytest (+ `-m integration` 저장소 시험) | 9.2.0 (확인) | HL 6.3 |
| DB | PostgreSQL | 18 | ADR-014 |
| 화면 | Node / TypeScript / React / Vite | 22.18.0 (확인) / 7.0 / 19.3 / 8.4 | HL 6.1.2 |
| PWA | vite-plugin-pwa (`injectManifest`) + idb | 2.0 / 최신 | ADR-021 |
| 화면 도구 | React Router, TanStack Query, `openapi-typescript`, Firebase JS SDK | - / - / - / 13.5 | HL 6.1.2 |
| 화면 시험 | Vitest, Playwright, axe | - | HL 6.3 |
| Mock | Prism (`stoplight/prism`) | 이미지 최신 | develop SKILL |

- 기동 명령 (D-08, `tools/run-local.py`가 감쌈)  
  - prep: `uv run --package mealprep-prep uvicorn mealprep.prep.main:app --port $PREP_SERVICE_PORT --no-access-log`  
  - recipe: `uv run --package mealprep-recipe uvicorn mealprep.recipe.main:app`  
    `--port $RECIPE_SERVICE_PORT --no-access-log`  
  - worker: `uv run --package mealprep-prep python -m mealprep.prep.worker morning`  
  - DB 바꾸기: `uv run --package mealprep-prep alembic upgrade head` (prep-service 폴더에서)  
  - 화면: `python3 {NPD_PLUGIN_DIR}/resources/tools/customs/general/run-frontend.py start` (`frontend/` 찾음)  
- 패키지 이름 `mealprep-prep`·`mealprep-recipe`·`mealprep-common`은 package-structure 3·5장 (가정 표시 그대로)

**develop 가이드 용어 바꿔 읽기 (Java → Python, 데브-백 초안 0장)**

| 가이드 (Java·Spring) | 이 프로젝트 (Python) |
|-------------------|------------------|
| Gradle 멀티 프로젝트·`build.gradle` | uv 작업공간 + 묶음마다 `pyproject.toml`, 잠금 파일 1개 |
| `application.yml`·Spring Profile | `pydantic-settings` 환경 변수 (`BaseServiceSettings` 상속), 값은 뿌리 `.env` |
| `GlobalExceptionHandler`·`ApiResponse` | `ErrorPolicy`·예외 처리기, 성공 응답 감싸기 없음 (DTO 그대로) |
| `SecurityConfig`·JWT 필터 | 없음. 진입점 머리글만 읽음 (`CurrentUserDependency`) |
| Flyway·Liquibase | Alembic (prep만, 배포 앞 일회 작업) |
| JUnit·Testcontainers | pytest (`-m integration`은 실제 PostgreSQL) |
| `@Scheduled` | 같은 코드 다른 입구 `python -m mealprep.prep.worker morning` |
| `.run/*.run.xml` 실행 프로파일 | `tools/run-local.py` (D-33) |
| `src/main/java/...` | `{서비스}/src/mealprep/{common,prep,recipe}/`, 시험은 `{서비스}/tests/` |

### 10-6. 환경 변수 표

- 뿌리 `.env` 하나 (커밋 안 함), 키 목록은 `.env.example`. 접두어 없음 (D-16). 비밀 칸 O는 값 적지 않음  
- 운영에서는 같은 이름을 작업 정의·Parameter Store가 넣음 (배포 단계)

**백엔드·worker**

| 이름 | 쓰는 곳 | 용도 | 로컬 값 | 비밀 |
|-----|-------|-----|-------|-----|
| `SERVICE_NAME` | 셋 | 로그 서비스 이름 | `prep-service` 등 | X |
| `ENVIRONMENT` | 셋 | `local`·`dev`·`prod`. local 아니면 로컬 대체 금지 | `local` | X |
| `LOG_LEVEL` | 셋 | 로그 수준 | `INFO` | X |
| `TZ` | 셋·DB | 프로세스 시간대 (날짜는 코드가 KST로 셈) | `UTC` | X |
| `PREP_SERVICE_PORT` | prep·화면 | prep 포트 | `8001` | X |
| `RECIPE_SERVICE_PORT` | recipe·화면 | recipe 포트 | `8000` | X |
| `AUTH_SUB_HEADER` | prep | 사용자 sub 머리글 이름 | `X-Mealprep-User-Sub` | X |
| `AUTH_GROUPS_HEADER` | prep | 그룹 머리글 이름 | `X-Mealprep-User-Groups` | X |
| `AWS_REGION` | 셋 | AWS 지역 | `ap-northeast-2` | X |
| `CONFIG_BACKEND` | 셋 | `parameter-store` / `local-file` | `local-file` | X |
| `PARAMETER_PATH` | 셋 | Parameter Store 경로 | `/mealprep/local/` | X |
| `RULE_CONFIG_FILE` | 셋 | 로컬 규칙 설정 파일 | `config/rule-config.local.json` | X |
| `CONFIG_REFRESH_SECONDS` | 셋 | 설정 값 메모리 유지 | `300` | X |
| `DATABASE_URL` | prep·worker | DB 연결 | (`.env`에만) | O |
| `TEST_DATABASE_URL` | 시험 | 시험 DB 연결 | (`.env`에만) | O |
| `DB_POOL_SIZE` | prep·worker | 연결 풀 | `5` | X |
| `DB_MAX_OVERFLOW` | prep·worker | 풀 넘침 | `5` | X |
| `DB_POOL_TIMEOUT_SECONDS` | prep·worker | 풀 대기 | `3` | X |
| `DB_STATEMENT_TIMEOUT_MS` | prep·worker | 문장 시간 제한 | `5000` | X |
| `DB_LOCK_TIMEOUT_MS` | prep·worker | 잠금 대기 | `3000` | X |
| `POSTGRES_DB` | compose | DB 이름 | `prep` | X |
| `POSTGRES_USER` | compose | DB 사용자 | (`.env`에만) | O |
| `POSTGRES_PASSWORD` | compose | DB 암호 | (`.env`에만) | O |
| `POSTGRES_PORT` | compose | DB 포트 | `5432` | X |
| `COGNITO_BACKEND` | prep·worker | `cognito` / `local` | `local` | X |
| `COGNITO_USER_POOL_ID` | prep·worker·화면 | 사용자 풀 (탈퇴 지우기·로그인) | (나중에 설정) | X |
| `FCM_BACKEND` | worker | `firebase` / `log` | `log` | X |
| `FCM_CREDENTIALS_PARAMETER` | worker | 서비스 계정 키가 든 Parameter 이름 | (나중에 설정) | X (키는 O) |
| `CONTENT_BACKEND` | recipe | `s3` / `local-file` | `local-file` | X |
| `CONTENT_BUCKET` | recipe | 내용 파일 버킷 | (나중에 설정) | X |
| `CONTENT_KEY` | recipe | 내용 파일 키 | `content/recipes.json` (가정) | X |
| `CONTENT_FILE_PATH` | recipe | 로컬 내용 파일 | `recipe-service/content/content.local.json` (가정) | X |
| `CONTENT_CACHE_SECONDS` | recipe | 내용 메모리 캐시 | `300` | X |
| `S3_TIMEOUT_SECONDS` | recipe | S3 읽기 시간 제한 | `2` (가정) | X |
| `GATEWAY_PORT` | compose | 진입점 흉내 포트 | `8080` | X |
| `GATEWAY_ALLOWED_ORIGIN` | compose | CORS 허용 출처 | `http://localhost:3000` | X |
| `MOCK_PORT` | compose·화면 | Prism prep | `4010` | X |
| `MOCK_RECIPE_PORT` | compose·화면 | Prism recipe | `4011` | X |

**화면 (`tools/generate-runtime-env.sh` → `frontend/public/runtime-env.js`, 공개 값만)**

| 이름 | 용도 | 로컬 값 | 비밀 |
|-----|-----|-------|-----|
| `FRONTEND_PORT` | 개발 서버 포트 | `3000` | X |
| `MOCK_MODE` | `true`면 PREP_HOST→4010·RECIPE_HOST→4011, `false`면 둘 다 진입점 흉내 8080 | `true` | X |
| `APP_ENV` | 화면 환경 이름 | `local` | X |
| `APP_VERSION` | `X-Client-Version` 머리글 값 | `0.1.0` | X |
| `AUTH_MODE` | `dev`(Bearer dev-{sub}) / `cognito` | `dev` | X |
| `DEV_USER_SUB` | dev 로그인 sub (시험 사용자) | (`.env`, 시험 값) | X |
| `DEV_LOGIN_PROVIDER` | dev 가입 계정 표시 `kakao`·`google` | `kakao` | X |
| `COGNITO_REGION` | Cognito 지역 | (나중에 설정) | X |
| `COGNITO_APP_CLIENT_ID` | 앱 클라이언트 (공개 클라이언트, 비밀 없음) | (나중에 설정) | X |
| `COGNITO_DOMAIN` | 관리형 로그인 주소 | (나중에 설정) | X |
| `OAUTH_REDIRECT_URI` | 로그인 돌아올 주소 | `http://localhost:3000/auth/callback` | X |
| `COGNITO_IDP_KAKAO` | Cognito의 카카오 IdP 이름 | (나중에 설정) | X |
| `COGNITO_IDP_GOOGLE` | Cognito의 구글 IdP 이름 | `Google` (가정) | X |
| `FIREBASE_API_KEY` | Firebase 웹 설정 | (나중에 설정) | X (공개 키) |
| `FIREBASE_PROJECT_ID` | Firebase 웹 설정 | (나중에 설정) | X |
| `FIREBASE_APP_ID` | Firebase 웹 설정 | (나중에 설정) | X |
| `FIREBASE_MESSAGING_SENDER_ID` | Firebase 웹 설정 | (나중에 설정) | X |
| `FIREBASE_VAPID_KEY` | 웹 푸시 공개 키 | (나중에 설정) | X |
| `PRIVACY_POLICY_VERSION` | 처리방침 판 번호 (P06 동의에 실음) | `2026-12-01` (가정) | X |

**화면에 넘기지 않는 값 (Cognito·도구 설정용)**

| 이름 | 용도 | 비밀 |
|-----|-----|-----|
| `KAKAO_CLIENT_ID`·`KAKAO_CLIENT_SECRET` | Cognito 카카오 OIDC 연합 설정 (배포 단계) | O (SECRET) |
| `GOOGLE_CLIENT_ID`·`GOOGLE_CLIENT_SECRET` | Cognito 구글 설정 (배포 단계) | O (SECRET) |
| `GEMINI_API_KEY` | 개발 중 그림 생성 도구 | O |

- 지우는 값: `MARIADB_*` 5개 (D-32, Step 3)  
- 규칙 숫자(먹을 날 1 ~ 14, 통 1 ~ 28, 다음 판 1 ~ 60·기본 7, 점심값 9,500원 등)는 환경 변수가 아니라  
  `RuleConfig`(Parameter Store / `RULE_CONFIG_FILE`). 화면 범위 값은 P03 응답에서 받음 (가입 전은 화면 상수, 가정)

## 11. 설계 보완 기록 (2026-12-12)

- 모두 `docs/design/` 아래 파일

| 고친 파일 | 내용 | 근거 결정 |
|---------|-----|--------|
| `api/prep-service-api.yaml` | P01 `TodayResponse`에 `plan`(PlanSnapshot)·`notificationStatus` 더함 | D-02 |
| 같은 파일 | `progress`는 ENDED도 채움, `lastPlanId`는 늘 최근 끝난 판, x-user-story에 210·410 | D-02 |
| 같은 파일 | 예시 3개 고침 (v1.0에 없는 RECIPE 메뉴 예시를 내 메뉴로) | D-02·D-04 |
| 같은 파일 | 새 스키마 `PlanSnapshot`·`PlanSnapshotContainer`(Container + `checkedDate`)·`MyMenuSummary` | D-02 |
| 같은 파일 | `ErrorResponse.code`에 `TOO_MANY_REQUESTS`, info에 `/health`·머리글·v1.1 칸 400 | D-04·D-12·D-14 |
| `database/prep-service-schema.md` | 6-1장 VIEW `company_metrics_monthly`, 대상 버전 PostgreSQL 18 문구 | D-27·D-32 |
| `database/prep-service.md` | 3-19 집계 조회 절, 10장 5번 `recipe_id` 외래 키 처리함 | D-27·D-29 |
| `sequence/inner/prep-service-오늘화면조회.puml` | 6단계 판 사본·최근 끝난 판·알림 동의 상태 읽기 | D-02 |
| `high-level-architecture.md` | 6.2 화면 폴더 `frontend/`, 14.1 점수 177/172 | D-05·D-18 |

- P01 보강의 데이터·시퀀스 영향  
  - 표·칸 바뀜 0. 읽기만 더함: `my_menus` 판 번호로 1번, `container_status_histories` 통별 마지막 `pressed_at` 1번  
    (색인 `(plan_id, container_id, pressed_at)` 있음), 최근 끝난 판 번호 1번  
  - 판 끝 판정·확정 마감 흐름 바뀜 0. 외부 호출 0개 그대로 (NFR-P7 2초)  
  - API 경로 수 27 그대로, 필드 더하기만 (HL 6.5 3번 호환 규칙)  
- 집계 조회 영향: 표 수 21 그대로, Row 클래스 없음, API 없음. 읽는 길은 기록 남는 운영 열람 계정 (NFR-PREP-035)  
- 클래스 설계(`TodayResponse` DTO, `PlanReadRepository`)에 칸·메서드 더할 것은 데브-백이 구현 때 반영  
  (`PlanSnapshotDto`·`MyMenuSummaryDto`, 판 사본 읽기 메서드). 클래스 puml은 이번에 고치지 않음

### 11-1. B3·B4 뒤 보완 (2026-12-12, 아키)

| 고친 파일 | 내용 | 근거 결정 |
|---------|-----|--------|
| `api/prep-service-api.yaml` | P11 200 응답 `lateCheck` 설명을 "확정 마감 뒤 도착만 true"로 맞춤 | D-35 |
| 같은 파일 | P03 설명·`guideRuleNo` 설명: 규칙 3도 기준 통 수 그대로 (+1은 P19에서) | D-36 |
| 같은 파일 | P19 설명: 모두 같은 까닭은 못 먹음 통에만, 통별 줄 규칙, 빈 칸은 빼도·null이어도 됨 | D-37·D-38 |
| 같은 파일 | `ReflectionRequest.sameReasonForAll` allOf 없이 `type: string` + enum + nullable | D-38 |
| 같은 파일 | P19 설명: "상함이 보임" 바꿈은 최신 값만 다시 셈 | D-39 |
| 같은 파일 | `PlanResultResponse.cheerMessageType` enum 4개 | D-40 |
| `database/prep-service.md` | 3-13 통별 줄 규칙, 3-14 모자랐음 +1 한 번, 5-3 "상함이 보임" 줄 더함 | D-36·D-37·D-39 |
| `sequence/inner/prep-service-끼니체크.puml` | 늦게 온 체크 두 갈래에 `lateCheck` 값 적음 | D-35 |
| `sequence/inner/prep-service-까닭기록과나만의기준.puml` | 통별 줄·펼침 주체(Reflection)·최신 값만·+1 한 번 | D-36·D-37·D-39 |
| `sequence/inner/prep-service-판짜기안내조회.puml` | 규칙 3 기준 통 수 = 나만의 기준 그대로 | D-36 |
| `class/prep-service.puml` | `PortionGuidePolicy`·`RecordReflectionUseCase`·`Reflection` 메모 | D-36·D-37·D-39 |
| `test/design-contract/prep-service/` 3개 | 끼니체크 마감 전 늦은 체크 `lateCheck` false, 까닭기록 머리 주석, 판짜기안내 규칙 3 제목 | D-35 ~ D-39 |

- 코드 변경 필요 0건: 결정 6개 모두 지금 구현(B3·B4·B1 고친 시험)과 같음. D-40 enum은 화면 17이 쓸 때 맞춤  
- B34-7 나머지 6건(6 미래 누른 시각, 7 P11 시간 조건만, 8 끝 시각 맞춤, 9 옛 자료, 10 작업 종료 코드, 11 다음 판 일정)은  
  가정 유지. 7번은 ADR-020("앱 열 때 판정")과 같음. 다만 마지막 통 체크 뒤 화면이 P01을 다시 부르면 판이 끝나  
  되돌리기가 409 `PLAN_ENDED`가 됨 → 데브-프론트는 P11 성공 뒤 P01을 바로 다시 부르지 않음(지금 `serverMerge` 그대로)  
- 기획 문구 보완 요청 (도그냥, docs/plan은 이번에 안 고침): UFR-PREP-075 시나리오 2의 "나만의 기준이 4통"은  
  "모자랐음 답 전, 지난 판 만든 통 4통"으로 읽음. 070 "규칙 3 = 나만의 기준 + 1통"도 같은 뜻 (+1 한 번, 안내 5통)  
- 다른 allOf + nullable 칸(P06 `consent` 등 객체 참조)은 Prism이 null을 받음 (enum 참조만 막힘, 확인)

#### 11-1-1. 프로토타입 대조 뒤 보완 (2026-12-12, 아키, D-41)

| 고친 파일 | 내용 | 근거 결정 |
|---------|-----|--------|
| `api/prep-service-api.yaml` | P20 응답에 `mealDates`·`menus`(`ContainerMenu` 목록) 더함, required, 예시 | D-41 |
| `sequence/inner/prep-service-판결과보기와고치기.puml` | P20 판 기간·이번 판 메뉴 꺼내기 단계와 규칙 메모 | D-41 |
| `test/design-contract/prep-service/` 2개 | `expectPlanResultResponse` 칸 검사, P20 "판 결과 있음" it에 기간·겹침 없는 메뉴·빈 목록 | D-41 |
| `test/design-contract/integration/` 2개 | `PLAN_RESULT_FIELDS`에 두 칸, 07 6장 it에 기간·메뉴 모양 | D-41 |

- 표·칸 바뀜 0, 경로 수 27 그대로, it() 수 그대로 (분기가 아닌 응답 칸)  
- 확인 (실제 실행): swagger-cli 4.0.4 validate 통과, `test/design-contract`에서 `npx tsc --noEmit` 통과,  
  고친 puml PlantUML 문법 + 블록 짝 검사 통과. 서버 코드·화면 코드 실행 확인은 안 함 (아래 할 일 뒤)  
- 데브-백 할 일: `GetPlanResultUseCase`의 `PlanResultView`에 `meal_dates`·`menus`(잠근 `plan.sorted_containers()`에서  
  kind + name 겹침 없이) 더하고 `PlanResultResponse` DTO에 두 칸, pytest에 겹침·메뉴 없음·통 기록 없음 3건  
- 데브-프론트 할 일: `gen:api` 다시 만든 뒤 17 `MenuStack`·20 `rangeText`·`MenuStack`을 P20 `mealDates`·`menus`로 그림  
  (기기 사본은 끊겼을 때만 대신 씀), 대조 결과 3-2 4번 닫음  
- 가디언 확인: 같은 메뉴 여러 통·메뉴 안 붙인 통 섞임·통 기록 없음 판·먹을 날 사이 빠진 날 있는 판의 20 기간 글자

### 11-2. API 시험 "확인 필요" 6건 뒤 보완 (2026-12-14, 아키, D-42 ~ D-47)

- 입력: `api-test-result.md` 8장 1 ~ 6번 (PASS 308 / FAIL 4). 버그 B-1 ~ B-3은 데브-백이 따로 고치는 중이라 여기서 안 다룸

| 고친 파일 | 내용 | 근거 결정 |
|---------|-----|--------|
| `api/prep-service-api.yaml` | P03 설명·401 응답: 회원 줄 없는 sub도 200 규칙 1 | D-42 |
| 같은 파일 | P06 설명: 탈퇴 표시 sub는 401 `MEMBER_NOT_FOUND`(동의 검사보다 먼저). P16 설명: 성공해도 줄 남김 | D-43 |
| 같은 파일 | P22 설명·400 예시 2개(`pastDate`), `NextScheduleSummary.minDays`(required), P20 예시, `context` 키 `minDays` | D-44·D-45 |
| 같은 파일 | P04·P05 설명: 판 안에서 누른 바꿈만. P18 설명: 메운 통은 달력에 안 잡힘 | D-46 |
| `database/prep-service.md` | 3-2 탈퇴 표시, 3-7 달력 읽기 방법 거르기, 3-12 앱 규칙(예정일 ≥ 정한 날), 6장 보관 기간, 7장 같은 날 두 번 | D-43 ~ D-47 |
| `sequence/inner/` 7개 | 판짜기안내조회(회원 없음 → 규칙 1), 판시작(탈퇴 표시 갈래 + `PendingCleanupRepository`), 회원탈퇴·탈퇴뒷정리다시하기(줄 남김·1시간), 기록달력조회(방법 거르기), 다음판일정정하기(D-44·45 note), 판결과보기와고치기(`minDays`) | D-42 ~ D-46 |
| `test/design-contract/prep-service/` 6개 | 판짜기안내조회 회원 없음 it 200으로, 판시작 it 1개 더함(19 → 20), 회원탈퇴 줄 남김, 다음판일정정하기 지난 날 400(범위 it에 합침), 기록달력조회 주석, `_helpers` `givenWithdrawnSub` 뜻·`minDays` 검사 | D-42 ~ D-46 |
| `test/design-contract/prep-worker/` 2개 | 탈퇴뒷정리다시하기 1시간 안 줄 남김, 아침작업실행 같은 날 두 번 주석 | D-43·D-47 |
| `test/design-contract/integration/` 2개 | 01 탈퇴 성공 it 이름·주석, 07 `nextSchedule.minDays` | D-43·D-45 |

- it() 수 554 → 555 (판시작 탈퇴 표시 갈래 1개). 표·칸·제약·경로 수(27) 바뀜 0, 응답 칸 더하기 1개(`minDays`)  
- 확인 (실제 실행): swagger-cli 4.0.4 validate 통과, `test/design-contract`에서 `npx tsc --noEmit` 통과, 고친 puml 7개  
  PlantUML 문법 + 블록 짝 검사 통과. 서버·화면 코드는 고치지 않았고 실행 확인도 안 함 (아래 할 일 뒤 가디언 다시 시험)  
- 클래스 puml은 이번에 고치지 않음: `StartPlanUseCase`가 `PendingCleanupRepository`(member 칸 약속)를 더 받음,  
  `PendingCleanupRepository.exists_by_sub`·아침 작업용 "오래된 줄만 지우기" 메서드, `NextScheduleSummary` DTO `min_days`는  
  데브-백이 구현 때 반영 (11장 P01 보강과 같은 처리)

| 결정 | 코드 변경 | 담당 | 고칠 내용 |
|-----|--------|-----|--------|
| D-42 | 필요 | 데브-백 | `GetPlanGuideUseCase`: `find_by_sub`가 None이면 규칙 1·기준 통 수 null·진행 중 판 null로 200 (회원 안 만듦) |
| D-42 | 선택 | 데브-프론트 | `isNewMemberError`·`OutboxSyncBridge` P03 예외는 지워도 됨 (남겨도 동작 같음) |
| D-43 | 필요 | 데브-백 | P06 회원 없음 + `pending_cleanups`에 sub 있음 → `MemberNotFoundError`(동의 검사 앞). P16 성공 때 줄 안 지움. 아침 작업 4단계는 지움·이미 없음 + `created_at` ≤ 지금 − 설정 값(가정 60분)일 때만 지움 |
| D-44 | 없음 | - | - |
| D-45 | 필요 | 데브-백 | `SetNextScheduleUseCase`: 같은 값이 아니고 `ended_date + days < 오늘`이면 400 `OUT_OF_RANGE` `context.minDays`. P20 `nextSchedule.minDays` = max(1, 오늘 − 마친 날) |
| D-45 | 필요 | 데브-프론트 | `gen:api` 뒤 18 `NextPlanSheet` 최소 = `minDays`, 처음 값 = max(기본, `minDays`), 닫을 때 `minDays` > 기본이면 P22 안 부르고 10, `minDays` > 60이면 "쉬었다가 할래요" 숨김 |
| D-46 | 필요 | 데브-백 | `find_calendar`·`find_calendar_day`에 `method IN (AT_THE_TIME, CORRECTION)` 조건 |
| D-47 | 없음 | - | - (TC-034 글만 고침) |

- 가디언 다시 시험: M70·M273(P03 → 200 규칙 1), M286·M287(P06 탈퇴 뒤 → 401, 회원 0), M268 뒤 `pending_cleanups` 1줄 남음과  
  아침 작업에서 1시간 지난 줄만 지움, M241(마친 날 D-2에서 1일 → 400 `minDays` 2, 2일 → 200 예정일 오늘), P20 `minDays`,  
  M261(메운 날 12-14가 기록 날에서 빠짐, 늦은 체크 12-12는 그대로), TC-034 기대 글  
- 데브-프론트 함께 볼 것 (이번 결정 밖, 코드 읽기만 한 관찰): `useAccountKind`는 P01 오류를 모두 `'member'`로 보내므로 새 sub의  
  401 `MEMBER_NOT_FOUND`도 10으로 감. uiux 4-4 "새 계정이면 02"와 맞는지 확인 요청

## 12. 검증 기록 (실제 실행)

- `SWAGGER` = `node .temp/tools/swagger/node_modules/@apidevtools/swagger-cli/bin/swagger-cli.js`

| 검사 | 명령 | 결과 |
|-----|-----|-----|
| prep API 명세 | `SWAGGER validate docs/design/api/prep-service-api.yaml` (고친 뒤 2번) | `is valid` |
| recipe API 명세 | `SWAGGER validate docs/design/api/recipe-service-api.yaml` | `is valid` |
| P01 예시 3개 | js-yaml + 작은 스키마 검사(필수·enum·null·형) | 3개 OK |
| 경로 수 | js-yaml로 paths × 메서드 셈 | prep 27 (P01 ~ P27), recipe 6 → 33 |
| DDL 문법 | `python -I .temp/tools/check-sql.py docs/design/database/prep-service-schema.md` | PASS 블록 10·문장 97 |
| 시퀀스 문법 | `bash .temp/tools/check-puml.sh docs/design/sequence/inner/prep-service-오늘화면조회.puml` | PASS |
| 서비스 목록 | logical-architecture 2장 표와 1장 대조 | 4개 일치, 더한 서비스 0 |
| 의존관계 | 2장 그림 ↔ 시퀀스 참여자 | 서비스 사이 호출 0, 충돌 0 |

- 실행 안 한 것: 실제 PostgreSQL에 DDL 적용, 예시 값의 스키마 검사, 화면·서비스 실행 (Step 2 ~ 4 몫)

## 13. 사용자 팀 확인 필요

| 번호 | 내용 | 지금 처리 | 언제 |
|-----|-----|--------|-----|
| U-1 | 먹음 사진 185 출시 차례 (가)/(나) | (가) 기준으로 계획, 화면 마지막 차례 | 4주차 관문 |
| U-2 | 실행 기반 D4 (ECS / EKS) | 개발은 무관 | 배포 단계 전 |
| U-3 | 조건부 솔루션 2 통과 여부 (RCP-010·050, P13·R01·R02·R05) | 안 만듦 | 0단계 손 기록 실험 뒤 |
| U-4 | 이어 하기 비율 기간 기준 (예: 7일 안) | 집계 조회는 이어짐 여부만 (가정) | 피오, v1.0 출시 전 |
| U-5 | 진입점 401·429에 CORS 머리글이 붙는지 | 대비안(HL 6.6)으로 개발 | 1-0 PoC |
| U-6 | 구글 로그인·카카오 OIDC 실제 연결, 화면 로그인 라이브러리 | dev 로그인으로 개발 | 1-0 PoC (D-31) |
| U-7 | 처리방침 판 번호·홈 화면 추가 안내 문구 (HL 15.3.1) | 가정 값 | 도그냥 |
| U-8 | 판 끝 며칠 뒤 앱을 연 사람이 그때 고른 일수도 "처음 정한 일수"로 이어 하기를 셈 (D-44·45, U-4와 함께) | PRD 규칙 그대로, 닫으면 정하지 않음 | 피오, v1.0 출시 전 |
| U-9 | 탈퇴 뒤 sub(가명 번호)를 최대 약 하루 더 둠 (탈퇴 표시, D-43). 처리방침 보관 문구에 넣을지 | 데이터 6장에 적음 | 법률 검토 때 (인사이트·도그냥) |

## 14. 가이드 품질 기준 점검

| 번호 | 기준 | 결과 | 근거 |
|-----|-----|-----|-----|
| 1 | 섹션 0에 선택 Phase·제외 범위 | 충족 | 0장 |
| 2 | 범위 안 서비스만 목록 | 충족 | 1장 (logical 4개 + 공통) |
| 3 | 의존관계가 시퀀스와 일치 | 충족 | 2장, 12장 |
| 4 | MVP 우선순위가 유저스토리와 일치 | 충족 | 0·5·6장 (userstory 6·7장) |
| 5 | AI 포함/제외 명시 | 충족 | 4장 SKIP |
| 6 | 백킹서비스가 데이터 설계와 일치 | 충족 | 3장 |
| 7 | Phase 할당이 의존관계 위반 안 함 | 충족 | 6장 |
| 8 | 범위 밖 기능 혼입 없음 | 충족 | 0장 제외 목록, 1장 v1.0 17개 |
| 9 | 섹션 8 모든 서비스 완성 | 충족 | 8장 5행 |
| 10 | 섹션 9 Must 전체 커버 | 충족 | 9장 TC-001 ~ 039 |
| 11 | 섹션 10에 공통 모듈·백킹·보안·AI | 충족 | 10-1 ~ 10-4 (+ 10-5·10-6) |

## 15. v1.1 추가 개발 (2026-12-15)

- 작성: 아키 / 2026-12-15. 입력: `docs/develop/v1.1-사용자팀결정-20261215.md`(이하 "결정", 번호 R·A·C·K)  
- 범위: 반 챌린지(360·370·380·390 + 만들기), 회원가입·로그인·체험판, 14세 확인 빼기. 1통 지름길(120)·판 결과 고치기(350,  
  P21)·지난 통 몰아 체크(P12)는 만들지 않음 (명세에 사진 규칙만 적음)  
- 사용자 지시(2026-12-15): 가장 단순한 방식, 챌린지 사진은 연결됐을 때만 올림(보낼 목록에 넣지 않음), 시험은 새 기능만,  
  제품 검증 없이 4갈래 동시 개발  
- 고친 설계: `docs/design/api/prep-service-api.yaml`(1.1.0, 경로 27 → 40), `docs/design/database/prep-service.md`·  
  `prep-service-schema.md` 9장·`prep-service-erd.puml`. 기획 문서(docs/plan)는 고치지 않음

### 15-1. 결정 표

| 번호 | 쟁점 | 결정 | 근거 |
|-----|-----|-----|-----|
| D-48 | 토큰 발급 | prep-service가 발급 (회원 표 주인, 체험판 → 회원 전환이 같은 줄 고치기로 끝남). 새 서비스 안 만듦 | A-1 ~ A-4, 서비스 사이 호출 0 유지 |
| D-49 | 토큰 확인 | nginx `auth_request` → auth-verifier에 `local-token` 방식 더함 (DB 없이 서명·만료만 봄). 서비스는 지금처럼 `X-Mealprep-User-Sub`만 믿음 | 주석으로 남은 auth_request 연결 재사용, prep-service 코드의 인증 0줄 |
| D-50 | 토큰 모양 | 접근 토큰 JWT HS256 (sub·iss·aud·iat·exp·typ=access, 30분). 갱신 토큰 = 무작위 32바이트, HttpOnly 쿠키 (Path=/api/auth, SameSite=Strict, 90일, 쓸 때마다 돌려 바꿈), DB에는 SHA-256만 | 화면 스크립트가 갱신 토큰을 못 읽음 |
| D-51 | 비밀 키 | `AUTH_TOKEN_SECRET` 하나를 prep-service(서명)·auth-verifier(확인)가 나눔 (32바이트 이상). 비대칭 키는 VM 1대라 실익 작아 안 씀 | 단순 |
| D-52 | 비밀번호 저장 | argon2id (`argon2-cffi`, 기본 값 time 3·memory 64MiB·parallel 1). 3.15용 wheel이 없으면 `hashlib.scrypt`(n=2^15, r=8, p=1) | OWASP 권장 1순위, 확인 필요 |
| D-53 | 아이디·비밀번호·닉네임 | 아이디 `^[A-Za-z0-9_]{4,20}$`(소문자로 저장, 고유), 비밀번호 8 ~ 64자·영문+숫자·아이디와 다름, 닉네임 `^[가-힣A-Za-z0-9]{2,10}$`(겹쳐도 됨) | 가정 값 |
| D-54 | 로그인 실패 제한 | 같은 아이디 5번 연속 실패 → 10분 잠금 (429 `LOGIN_LOCKED`), 진입점 IP당 `/api/auth/` 분당 180회(버스트 60), 토큰 갱신·로그아웃은 따로 600회(버스트 120) (H-2, 2026-12-15 늘림) | 반 30명이 한 IP로 들어와도 막히지 않는 값 |
| D-55 | 체험판 | `account_type` TRIAL (아이디·비밀번호·닉네임 NULL). 갱신 쿠키가 유일한 열쇠 → 로그아웃·쿠키 지우기 뒤 못 들어옴 (화면이 미리 알림). 반 챌린지 만들기·참여는 회원만 (403 `MEMBER_ACCOUNT_REQUIRED`, 가입하면 기록 이어 감) | 서버 사진은 되찾을 수 있는 계정에만 |
| D-56 | v1.0 체험 계정 | 0002가 줄을 지우지 않음 (모두 TRIAL). `trial-{UUID}` 줄은 A06으로 한 번만 새 토큰으로 옮김 (`LEGACY_TRIAL_CLAIM_ENABLED`, 옮김 기간 뒤 false) | 배포 DB 데이터 보존 |
| D-57 | `dev-` 토큰 | 배포·로컬 진입점 모두 폐지. `AUTH_MODE=dev`는 화면이 Prism(목업)만 쓸 때만 남김 | A-4 |
| D-58 | 로그아웃·탈퇴 | 로그아웃 = 세션 줄 지움 + 쿠키 지움. 접근 토큰은 최대 30분 남지만 화면이 버림. 탈퇴 뒤 남은 토큰은 지금처럼 401 `MEMBER_NOT_FOUND` | 트레이드오프: 즉시 끊기 대신 요청마다 DB 조회 0 |
| D-59 | 14세 | `members.over14_confirmed`·`ck_members_over14` 뺌, `SignupConsent.over14Confirmed`는 보내도 무시. 처리방침에 한 줄 | K-1·K-2 |
| D-60 | 회원 만드는 곳 | A01·A03만. P06 판 시작은 회원을 만들지 않음 (회원 없으면 401 `MEMBER_NOT_FOUND`), `memberCreated`는 늘 false | 가입 흐름이 화면 01로 옮겨 감 |
| D-61 | 챌린지 만들기 | 회원 누구나 (P30). 시작일 오늘 ~ +30일, 일수 1 ~ 14 기본 7, 끝날 = 시작일 + 일수 − 1. 만든 사람 바로 참여. 초대 번호 6자, 글자 31개(0·O·1·I·L 뺌), `secrets`, 겹치면 5번 다시 | C-1 |
| D-62 | 참여 수 | 한 사람은 끝나지 않은 참여 챌린지 1개 (409 `CHALLENGE_ALREADY_JOINED`). 그만둔 챌린지 다시 참여 = 같은 줄 JOINED로 | 판 하나 ↔ 참가 하나 (지금 부분 고유 색인 그대로) |
| D-63 | 챌린지 판 묶기 **(H-1로 바뀜, 2026-12-15, D-86 ~ D-90 참고)** | 옛: 참여 뒤 처음 P06에서, 첫 먹을 날이 기간 안이면 묶음 (진행 중 판은 세지 않음). 새: 판 시작 때 묶는 길은 그대로 두고, 만들기·참여(P30·P25) 때 진행 중 판이 기간과 겹치면 그 자리에서 묶음 | 단순 → 사용자가 "내 화면 먹음이 반에 자동 반영"을 원함 |
| D-64 | 반 화면 | P26 응답을 바꿈: JOINED 참여자 모두(몇 명이든) 닉네임·먹은 통·만든 통·완료율·순위·완주·사진 수. 순위 = 완료율 → 먹은 통 수, 둘 다 같으면 같은 순위. 만든 통 0이면 순위 없음(맨 아래). 캐시 없음 | C-2 ~ C-5 |
| D-65 | 완주 판정 | 380 그대로 (빈칸 0 + 통 기록 있음 = 완주, 상해서 버림은 실패 아님). 사진 규칙 때문에 EATEN 통은 늘 사진 있음 | C-6 |
| D-66 | 사진 올리기 | 챌린지 판 "먹음"은 P32 한 요청(multipart: 사진 + 누른 시각)으로 사진 저장 + EATEN을 한 트랜잭션. 연결됐을 때만, 끊기면 "연결되면 다시 눌러 주세요" + 기록 안 함. 보낼 목록에 안 넣음 | 사용자 지시, C-6 |
| D-67 | 사진 없는 먹음 막기 | 챌린지 판에서 사진 없는 통을 EATEN으로 바꾸는 P11·P12·P18·P21은 409 `PHOTO_REQUIRED`. 못 먹음·버림·되돌리기는 그대로 P11(보낼 목록) | 규칙 한 곳 (상태 정책) |
| D-68 | 사진 저장 | VM 디스크 볼륨 `photo-data` → 컨테이너 `PHOTO_STORAGE_DIR`. 파일 `{sha256(sub) 앞 32자}/{UUID}.jpg`. JPEG만·1MB·긴 쪽 1080px 이하, 서버가 다시 저장해 EXIF 뗌(Pillow). S3는 안 씀 | 단순, VM 1대 |
| D-69 | 사진 보기 권한 | 이 챌린지 JOINED인 사람만. 보이는 사진 = JOINED 참여자의 챌린지 판 + 통 지금 상태 EATEN. 아니면 404 (남의 챌린지도 같은 404) | C-7 |
| D-70 | 사진 지우기 | 탈퇴: 줄은 CASCADE, 파일 폴더는 커밋 뒤 지움, 실패하면 아침 작업 4단계가 `pending_cleanups.sub`로 다시. 그만두기는 숨김만 | C-7 |

**바뀐 원칙 (결정이 기존 원칙을 바꿈)**

| 기존 원칙 | 바뀜 | 결정 |
|---------|-----|-----|
| NFR-S5 다른 사람 이름·순위 0개, 5명 미만이면 반 숫자 숨김 | 반 화면에 닉네임·순위·사진, 몇 명이든 보임 | C-2 ~ C-5 |
| 2026-12-12 "사진 기기 안에만" | 챌린지 판 사진만 서버에 둠 (챌린지 밖은 그대로 기기 안) | C-7 |
| ADR-010 Cognito + 소셜 로그인, ADR-023 카카오 + 구글 | 아이디·비밀번호 + 서버 발급 토큰. Cognito·카카오·구글 쓰지 않음 | R-2, A-1 |
| NFR-S14 만 14세 확인 | 확인란·DB 규칙 뺌, 처리방침 한 줄 | K-1·K-2 |
| D-01 진입점이 `Bearer dev-{sub}` 믿음 | 폐지, 진입점이 서명 토큰 확인 | A-4 |
| HL 6.6 체크는 모두 보낼 목록으로 (끊겨도 기록) | 챌린지 판 "먹음"만 예외 (연결됐을 때만) | 사용자 지시 |
| 이름·이메일·사진 칸 0개 (NFR-S1·S2) | 아이디·닉네임·비밀번호 해시·챌린지 사진을 받음 (이메일은 여전히 안 받음) | A-1, C-7 |

### 15-2. 인증 구조

```text
화면 ──(/api/auth/*, 쿠키)──▶ nginx ──(사용자 머리글 비움, 요청 수 제한)──▶ prep-service A01 ~ A06 ─▶ members·auth_sessions
화면 ──(/api/prep/*, Bearer 접근 토큰)──▶ nginx ──auth_request──▶ auth-verifier(local-token: 서명·만료·iss·aud·typ)
                                          └─ 200이면 X-Auth-Sub → X-Mealprep-User-Sub로 덮어써 prep-service로
```

- 흐름: 01 첫 화면 → 회원가입(A01)·로그인(A02)·체험판(A03) → 접근 토큰은 메모리, 갱신 쿠키는 브라우저가 둠  
- 앱 열 때: A04 한 번 → 성공이면 10 오늘, 401이면 localStorage `mealprep.deviceSub`(v1.0 체험 번호)가 있으면 A06 한 번  
  (성공·실패 모두 그 열쇠 지움), 없으면 01  
- API가 401이면: A04 한 번(동시에 여러 개면 하나만 부름) → 같은 요청 다시. 다시 401이면 01  
- 체험판 → 회원: 23 회원가입 화면이 체험판 세션이면 A01 대신 P28 (같은 sub, 기록 그대로, 토큰 다시 안 받음)  
- 보낼 목록의 "만든 사람 sub" 비교: 화면은 접근 토큰 몸통의 `sub`를 읽어 씀 (서명 확인은 진입점 몫). 옮김·전환 모두 sub 그대로  
- 진입점 (배포 `deployment/compose/snippets/gateway-locations.conf`, 로컬 `docker/gateway/default.conf.template` 같은 규칙)

| location | 처리 |
|---------|-----|
| `/api/auth/` | `limit_req zone=auth`(IP 분당 180, 버스트 60. 토큰 갱신·로그아웃만 `zone=session` 600·120), `X-Mealprep-User-Sub`·Groups 비움, prep-service로 |
| `= /_auth_verify` (internal) | auth-verifier `/verify`, 본문 안 넘김, 2초·5초 시간 제한 (지금 주석 그대로) |
| `~ ^/api/prep/plans/\d+/containers/\d+/eaten-photo$` | auth_request + `client_max_body_size 2m` (전체 1m 그대로) |
| `~ ^/api/prep/challenge-invites/` | auth_request + `limit_req zone=invite`(IP 분당 180, 버스트 60) |
| `/api/prep/` | auth_request, `X-Mealprep-User-Sub $auth_sub`, Groups 비움 |
| 로컬만 | CORS 허용 출처 하나 + `Access-Control-Allow-Credentials: true` (쿠키). 배포는 같은 출처라 CORS 없음 |

- auth-verifier `local-token` 검사 차례: 머리글 모양 → HS256만 → 서명 → exp·iat(시계 오차 60초) → iss·aud → typ=access →  
  sub 모양 (지금 `SUB_PATTERN`). 실패는 모두 401 `{"message":"Unauthorized"}`, 로그에 토큰 원문 0  
- prep-service는 `/api/auth/**` 경로에서 사용자 머리글을 읽지 않음 (쿠키·본문만). 서비스 포트는 지금처럼 밖에 안 엶  
  (배포 compose는 gateway만 `ports`, 확인함)

### 15-3. 챌린지·사진 구조

- 새 패키지 `prep/challenge/` (Clean 4층: controller·usecase·domain·gateway). 판 칸과는 포트 하나로만 만남:  
  `ChallengePlanQuery.photo_rule(plan_id) -> (묶인 JOINED 참가 있음, 사진 있는 통 번호 집합)`  
- 판 칸에서 쓰는 곳: P06 묶기(`ChallengeBinder.bind_if_joined(member_id, plan_id, first_meal_date)`), P01  
  `challengePhotoRequired`, P11·P18 사진 규칙, 판 끝 완주 판정(380)  
- 반 화면(P26) 계산: JOINED 참가 → 묶인 판 → `containers` 상태 개수 (한 문장 GROUP BY). 순위는 파이썬에서  
  `a.eaten × b.made` 비교로 정렬 (나눗셈 없음)  
- P32 순서: 권한·판·통 확인 → 사진 검사(형식·크기·픽셀) → Pillow로 다시 저장(EXIF 없음) → 파일 쓰기(임시 이름 → 바꿈) →  
  트랜잭션(사진 줄 넣기·바꾸기 + P11 상태 규칙 + 이력) → 커밋 실패면 새 파일 지움, 바꾸기였으면 커밋 뒤 옛 파일 지움  
- P34는 `FileResponse`(`Cache-Control: private, max-age=3600`). 화면은 fetch + blob 주소 (img src 불가)  
- 탈퇴(P16): 기존 트랜잭션 + 커밋 뒤 사진 폴더 지움 → 실패해도 204, 아침 작업 4단계가 같은 sub 폴더를 다시 지움

### 15-4. 화면·API 매핑

| 번호 | 화면 (경로) | 부르는 API | 갈래 |
|-----|-----------|----------|-----|
| 01 | 첫 화면 `/` (단추 3개: 회원가입·로그인·체험판으로 진행) | A04(앱 열 때), A06(v1.0 번호 있을 때), A03(체험판) | 프론트A |
| 04 | 가입 안내 아래 창 (체험판 시작 전 처리방침 동의, 14세 확인란 없음) | A03 | 프론트A |
| 05 | 개인정보 처리방침 `/privacy` | 없음 (글만) | 프론트A |
| 23 | 회원가입 `/signup` (아이디·비밀번호·비밀번호 다시·닉네임·처리방침 동의) | A01, 체험판 세션이면 P28 | 프론트A |
| 24 | 로그인 `/login` | A02 | 프론트A |
| 21 | 내 정보 `/me` (계정 칸: 닉네임·아이디 또는 "체험판" + 회원으로 바꾸기, 로그아웃) | P29, A05 | 프론트A |
| 22 | 탈퇴 확인 `/me/withdraw` (사진도 지운다는 글) | P16 (그대로) | 프론트A |
| 10 | 오늘 `/today` (우리 반 카드: 참여 중이면 반 화면으로, 아니면 만들기·초대 번호 넣기) | P01(`challengeId`·`challengePhotoRequired`), P31 | 프론트B |
| 25 | 챌린지 만들기 `/challenge/new` (시작일·일수 → 초대 번호·복사·공유) | P30 | 프론트B |
| 26 | 초대 번호 넣기 `/challenge/join` (`?code=` 링크로도) | P24 → P25 | 프론트B |
| 27 | 반 화면 `/challenge/:challengeId` (참여자 목록·순위·사진 모음·그만두기) | P26, P33, P34, P27 | 프론트B |
| 28 | 먹음 사진 아래 창 (10·13에서 챌린지 판 "먹음"을 누르면 열림, 사진 고르기 → 보내기) | P32 | 프론트B |
| 13·15 | 이번 판·빈칸 메우기 (챌린지 판이면 사진 없는 통의 "먹음"·"모두 먹음" 숨김) | P11, P18 (그대로) | 프론트B |

- 공유 글: `{location.origin}/challenge/join?code={초대 번호}` (주소를 코드에 적지 않음). Web Share API, 안 되면 복사  
- 28 흐름: 사진 고름 → 기기에서 720px JPEG로 줄임(지금 `photoResize`) → `navigator.onLine`이 거짓이거나 요청이 연결 오류면  
  "연결되면 다시 눌러 주세요"(기록 안 함) → 200이면 기기 판 사본 고침 + 기기 사진 저장소에도 넣음(지금 `photoStore`)  
- 체험판이 25·26에서 403을 받으면 "회원가입하면 지금 기록이 그대로 이어져요" + 23으로

### 15-5. 일감 나눔 (4갈래 동시)

**차례 고정 (막힘 줄이기)**

1. 첫날 오전: 백A `A-1`(0002 + 회원 Row·도메인 + 의존성 3개) 커밋, 프론트A `FA-1`(gen:api 결과) 커밋 → 나머지는 pull 뒤 진행  
2. 그 전까지 백B는 도메인·유스케이스 단위 시험(DB 없이), 프론트B는 Prism으로 화면 진행  
3. 백A `A-4`(진입점) 뒤 프론트A·B가 실제 백엔드로 이어 봄, 가디언 e2e

**마이그레이션 차례**: `20261212_0001` → `20261215_0002_auth_accounts.py`(백A, `down_revision = "20261212_0001"`) →  
`20261215_0003_challenge_photos.py`(백B, `down_revision = "20261215_0002"`). 내용은 `prep-service-schema.md` 9-1·9-2 그대로

경로 앞머리: 백엔드 `prep-service/src/mealprep/prep/` = `prep/`, 화면 `frontend/src/` 생략

**백A 인증·회원 표·14세·진입점·auth-verifier**

- 일감: A-1 0002·회원 Row·도메인·의존성 → A-2 A01 ~ A06·P28·P29 → A-3 auth-verifier `local-token` →  
  A-4 nginx·compose·로컬 기동  
- 새 파일  
  - `prep-service/alembic/versions/20261215_0002_auth_accounts.py`  
  - `prep/auth/`: `controller/router.py`, `domain/account.py`·`errors.py`, `usecase/signup.py`·`login.py`·  
    `start_trial.py`·`refresh_token.py`·`logout.py`·`claim_legacy_trial.py`·`convert_trial.py`·`get_my_account.py`,  
    `gateway/password_hasher.py`·`token_issuer.py`·`session_repository.py`·`rows.py`, `wiring.py`  
  - `auth-verifier/src/mealprep/auth_verifier/local_token.py`  
  - 시험: `prep-service/tests/unit/test_auth_*.py`, `tests/integration/test_auth_api.py`·`test_migration_0002.py`,  
    `auth-verifier/tests/test_local_token.py`  
- 고치는 파일  
  - `prep/member/domain/member.py`, `member/gateway/rows.py`·`repositories.py` (14세 칸 빼기, 계정 칸)  
  - `prep/member/controller/router.py` (P28·P29 더함, P16 응답에 쿠키 지우기)  
  - `prep-service/pyproject.toml`·`uv.lock` (PyJWT·argon2-cffi·pillow 셋 모두 A-1에)  
  - `prep-service/tests/data/seed.sql`·`cleanup.sql`, `tests/integration/conftest.py` (회원 도우미에 계정 칸)  
  - `auth-verifier/src/mealprep/auth_verifier/settings.py`·`main.py` (방식 고르기, Cognito 칸은 cognito 방식만 필수)  
  - `deployment/compose/nginx/*`·`snippets/gateway-locations.conf`·`templates/default.https.conf`·`env/*.example`  
  - `deployment/compose/docker-compose.yml` (auth-verifier 살림 + `photo-data` 볼륨을 prep-service·worker에)  
  - `docker/gateway/default.conf.template`, 뿌리 `docker-compose.yml`, `tools/run-local.py` (auth-verifier 기동)

**백B 챌린지·사진·완주 판정**

- 일감: B-1 0003·챌린지 Row·저장소 → B-2 P30·P24·P25·P31·P27 → B-3 P26 반 화면·순위 →  
  B-4 P06 묶기·P01 칸·완주 판정 → B-5 P32·P33·P34·사진 규칙(P11·P18) → B-6 탈퇴·아침 작업 사진 지우기  
- 새 파일  
  - `prep-service/alembic/versions/20261215_0003_challenge_photos.py`  
  - `prep/challenge/`: `controller/router.py`·`dto.py`, `domain/challenge.py`·`invite_code.py`·`ranking.py`·`errors.py`,  
    `usecase/create_challenge.py`·`find_by_invite.py`·`join_challenge.py`·`list_my_challenges.py`·`get_board.py`·  
    `quit_challenge.py`·`check_eaten_with_photo.py`·`list_photos.py`·`get_photo.py`·`plan_query.py`,  
    `gateway/rows.py`·`challenge_repository.py`·`photo_storage.py`·`image_check.py`, `wiring.py`  
  - 시험: `tests/unit/test_challenge_*.py`, `tests/integration/test_challenge_api.py`·`test_photo_api.py`·  
    `challenge_fixtures.py`  
- 고치는 파일  
  - `prep/plan/usecase/start_plan.py` (회원 안 만듦 + 챌린지 묶기)  
  - `prep/plan/controller/plan_router.py`·`dto.py` (SignupConsent 14세 무시, `challengeId`, `challengePhotoRequired`)  
  - `prep/plan/usecase/get_today.py`·`change_container_status.py`·`fill_blanks.py`·`judge_plan_end.py`  
  - `prep/wiring.py` (위 유스케이스 조립 줄만), `prep/worker/job_runner.py` (챌린지 기간 끝남 단계)  
  - `prep/member/usecase/withdraw_member.py`·`retry_withdrawal_cleanup.py` (사진 폴더 지우기)  
- 14세 중 판 칸 파일(`plan_router.py`·`dto.py`·`start_plan.py`)은 백B가 함께 고침 (파일 겹치지 않게)

**프론트A 첫 화면·가입·로그인·체험판 전환·처리방침·14세**

- 일감: FA-1 gen:api 결과 커밋 → FA-2 토큰 세션·API 401 갱신 → FA-3 01·04·23·24·A06 옮김 → FA-4 21·22·05  
- 새 파일: `pages/auth/SignupPage.tsx`·`LoginPage.tsx`·`auth.css`, `services/auth/tokenSession.ts`,  
  `services/api/authService.ts`, 시험 `*.test.ts(x)`  
- 고치는 파일  
  - `pages/start/StartPage.tsx`, `components/plan/SignupSheet.tsx`, `pages/planNew/PlanCountPage.tsx`,  
    `hooks/usePlanCreation.ts` (가입 동의를 01·04로 옮김, 14세 확인란 지움)  
  - `store/authSession.ts`·`devSub.ts`(옛 번호 읽기·지우기만)·`accountInfo.ts`, `services/api/client.ts`,  
    `services/auth/login.ts`·`relogin.ts`, `hooks/useRelogin.ts`·`useSession.ts`  
  - `config/runtime.ts`, `tools/generate-runtime-env.sh`  
  - `pages/privacy/PrivacyPage.tsx`, `pages/me/MePage.tsx`·`WithdrawPage.tsx`  
  - `services/api/generated/prep-service.ts` (gen:api, 프론트A만 커밋)  
  - 지움: `pages/auth/AuthCallbackPage.tsx`

**프론트B 챌린지 만들기·참여·반 화면·사진 필수 체크**

- 일감: FB-1 25·26 (Prism) → FB-2 27 반 화면·사진 모음 → FB-3 28 먹음 사진·13·15 숨김 → FB-4 실제 백엔드 이어 보기  
- 새 파일: `pages/challenge/ChallengeNewPage.tsx`·`ChallengeJoinPage.tsx`·`ChallengeBoardPage.tsx`·`challenge.css`,  
  `components/challenge/ParticipantList.tsx`·`PhotoGrid.tsx`·`InviteCodeCard.tsx`·`EatenPhotoSheet.tsx`,  
  `services/api/challengeService.ts`, `hooks/useChallenge.ts`, `domain/challenge/`, 시험  
- 고치는 파일: `pages/today/TodayPage.tsx`, `pages/plan/PlanPage.tsx`, `hooks/useContainerActions.ts`,  
  `hooks/useToday.ts`(형만), `pages/review/ReviewBlanksPage.tsx`

**같이 건드리는 파일 (누가 어떤 줄만)**

| 파일 | 백A / 프론트A | 백B / 프론트B |
|-----|-------------|-------------|
| `prep/main.py` | `routers=[...]`의 `build_member_router(wiring),` 바로 아래에 `build_auth_router(AuthWiring(...)),` 한 줄 + import 1줄 | `build_today_router(wiring),` 바로 위에 `build_challenge_router(ChallengeWiring(...)),` 한 줄 + import 1줄 |
| `prep/settings.py` | `auth_groups_header` 칸 바로 아래 AUTH 칸 묶음 | 클래스 맨 끝에 PHOTO·CHALLENGE 칸 묶음 |
| `prep/wiring.py` | 고치지 않음 (AuthWiring은 `prep/auth/wiring.py`) | 담당 (15-5 표의 유스케이스 조립 줄) |
| `pyproject.toml`·`uv.lock` | A-1에 셋 모두 더함 | 고치지 않음 (pull만) |
| `.env.example` | `# --- 인증 (v1.1)` 묶음을 `AUTH_GROUPS_HEADER` 아래에 | `# --- 챌린지 사진 (v1.1)` 묶음을 파일 맨 끝에 |
| 배포·로컬 compose | 백A가 `photo-data` 볼륨까지 씀 | 고치지 않음 (`PHOTO_STORAGE_DIR` 값만 15-7 표대로) |
| `router/screens.ts` | `ROUTE_SCREENS`의 01 줄 바로 아래에 23·24 줄 | `ROUTE_SCREENS` 끝에 25·26·27 줄, `SHEET_SCREENS` 끝에 28 줄 |
| `router/index.tsx` | import 2줄 + `SCREEN_ELEMENTS`의 `start` 아래 `signup`·`login` 2줄, `AUTH_CALLBACK_PATH` 경로 줄 지움 | import 3줄 + `SCREEN_ELEMENTS` 끝에 `challengeNew`·`challengeJoin`·`challengeBoard` 3줄 |
| `services/api/errors.ts` | 인증 오류 코드 문구 묶음 (LOGIN_ID_TAKEN ~ ALREADY_MEMBER) | 챌린지·사진 코드 묶음을 맨 끝에 (MEMBER_ACCOUNT_REQUIRED ~ PHOTO_NOT_FOUND) |
| `services/api/generated/prep-service.ts` | 커밋함 | 로컬에서만 다시 만듦 (같은 yaml이라 같은 결과, 커밋 안 함) |
| `e2e/tests/` | 가디언만 (`v11-auth.spec.ts`·`v11-challenge.spec.ts` 새로, `helpers.ts`에 가입·체험판 도우미) | - |

**인증 완성 전 시험 방법 (백B·프론트B)**

- 백B: 지금처럼 prep-service에 `X-Mealprep-User-Sub` 머리글을 직접 붙여 시험 (`CurrentUserDependency` 바뀜 없음).  
  pytest는 TestClient + 머리글, 손 확인은 `curl -H "X-Mealprep-User-Sub: tester-b1" http://127.0.0.1:${PREP_SERVICE_PORT}/...`.  
  회원 줄은 `challenge_fixtures.py`가 SQL로 넣음 (`account_type='MEMBER'`, 아이디·해시(아무 문자열)·닉네임). 0002가  
  필요하므로 A-1 pull 뒤 통합 시험  
- 프론트B: `MOCK_MODE=true`·`AUTH_MODE=dev`로 Prism(4010)만 씀 (Prism은 Bearer 머리글 있음만 봄). P34 그림은 목업에서  
  자리 그림으로 대신. A-4 뒤 `MOCK_MODE=false`·`AUTH_MODE=token`으로 실제 확인  
- 진입점에는 `dev-` 길을 다시 열지 않음 (로컬 포함)

### 15-6. 시험 시나리오 (가디언, 새 기능만)

| 번호 | 시나리오 | 기대 |
|-----|--------|-----|
| TC-101 | 가입 `Bab_Sim01` / 8자 영문+숫자 / 닉네임 2자 | 201, 아이디 `bab_sim01`로 저장, 쿠키 HttpOnly·SameSite=Strict, 바로 10 |
| TC-102 | 같은 아이디(대소문자만 다름) 다시 가입 | 409 `LOGIN_ID_TAKEN` |
| TC-103 | 아이디 3자·21자·한글, 비밀번호 7자·숫자만·아이디와 같음, 닉네임 1자·11자·특수문자 | 모두 400, 회원 0줄 |
| TC-104 | 없는 아이디 로그인 / 틀린 비밀번호 | 둘 다 401 같은 문구 |
| TC-105 | 5번 틀린 뒤 맞는 비밀번호 / 10분 뒤 | 429 `LOGIN_LOCKED`(`retryAfterSeconds`) / 200, 실패 횟수 0 |
| TC-106 | 체험판 시작 → 판 시작·체크 2개 → 23에서 가입(P28) | 같은 sub, 판·체크 그대로, 21에 닉네임 |
| TC-107 | 회원이 P28 / 체험판이 이미 있는 아이디로 P28 | 409 `ALREADY_MEMBER` / 409 `LOGIN_ID_TAKEN` |
| TC-108 | A04 두 번 (첫 응답 쿠키로 두 번째) / 옛 쿠키로 다시 | 200·200 / 401 `REFRESH_TOKEN_INVALID` |
| TC-109 | 로그아웃 뒤 A04 / 체험판 로그아웃 단추 | 401 / 되돌릴 수 없다는 확인 창 먼저 |
| TC-110 | v1.0 `trial-{UUID}` 기기로 v1.1 앱 열기 / 같은 번호 두 번째 A06 / `local-tester` 같은 번호 | 기록 그대로 이어짐 / 401 / 401 |
| TC-111 | 진입점에 `Bearer dev-아무개`·서명 틀린 JWT·만료 JWT·typ=refresh·다른 aud | 모두 401 `{"message":"Unauthorized"}` |
| TC-112 | 맞는 토큰 + 요청에 `X-Mealprep-User-Sub: 남의번호` 직접 붙임 / `/api/auth/login`에 같은 머리글 | 토큰 sub로 덮어씀 / prep-service가 머리글 안 받음 |
| TC-113 | 접근 토큰 만료 뒤 API | 화면이 A04 한 번 → 같은 요청 성공 (사용자 눈에 끊김 없음) |
| TC-114 | 가입 화면·DB | 14세 확인란 0개, `members`에 over14 칸 없음, 처리방침에 14세 한 줄 |
| TC-115 | 챌린지 만들기 (일수 비움) | 7일, 끝날 = 시작일 + 6, 초대 번호 6자·0·O·1·I·L 없음, 만든 사람 참여됨 |
| TC-116 | 어제 시작일·31일 뒤·일수 0·15 | 400 |
| TC-117 | 체험판이 만들기·참여 | 403 `MEMBER_ACCOUNT_REQUIRED` → 23으로 |
| TC-118 | 초대 번호 소문자·하이픈 섞어 넣기 / 없는 번호 / 끝난 챌린지 | 찾음 / 404 / 404 (참여는 409 `CHALLENGE_ENDED`) |
| TC-119 | 다른 챌린지 참여 중에 참여·만들기 | 409 `CHALLENGE_ALREADY_JOINED` + `challengeId` |
| TC-120 | 진행 중 판이 있을 때 참여 → 판 끝 → 새 판 (첫 먹을 날 기간 안 / 기간 밖) | `countsFromNextPlan` true → 새 판 묶임 / 안 묶임 |
| TC-121 | 참여자 1명·2명·4명 반 화면 | 몇 명이든 목록·숫자 보임 |
| TC-122 | 순위: 가 5/5, 나 6/10, 다 3/5, 라 3/5, 마 판 없음 | 가 1, 나 2(완료율 같고 먹은 통 많음), 다·라 3, 마 순위 null 맨 아래 |
| TC-123 | 챌린지 판 "먹음" 사진 없이 P11 | 409 `PHOTO_REQUIRED`, 통 상태 그대로 |
| TC-124 | 비행기 모드에서 챌린지 판 먹음 | "연결되면 다시 눌러 주세요", 기기·서버 기록 0, 보낼 목록 0 |
| TC-125 | 사진 1MB 넘음 / PNG / 이미지 아닌 파일 / 긴 쪽 2000px | 413 / 415 / 415 / 400 |
| TC-126 | 위치 정보 든 사진 올린 뒤 P34로 받은 파일 | EXIF 없음 |
| TC-127 | 챌린지 밖 판에 P32 | 409 `NOT_CHALLENGE_PLAN`, 챌린지 밖 먹음은 사진 선택 그대로 |
| TC-128 | 같은 통에 사진 다시 / 먹음 되돌리기 | 사진 바뀜·옛 파일 없음 / 반 사진 모음에서 숨음, 다시 먹음(P11) 가능 |
| TC-129 | 다른 챌린지 사람·그만둔 사람이 P33·P34 | 404 |
| TC-130 | 챌린지 판 끝 빈칸 메우기 | 사진 없는 통 "먹음"·"모두 먹음" 안 보임, P18로 억지로 보내면 409 |
| TC-131 | 그만두기 | 판·기록 그대로, 반 목록·사진에서 빠짐, 그 판 사진 필수 풀림, 다시 참여 가능 |
| TC-132 | 완주: 4 먹음 + 1 버림 / 통 기록 없음 / 빈칸 남음 | 완주 / 아님 / 아님 (탓하는 말 0) |
| TC-133 | 챌린지 마지막 날 23:59 KST·다음 날 00:00 참여·묶기 | 마지막 날까지 됨, 다음 날 409 |
| TC-134 | 탈퇴 | 회원·세션·사진 줄 0, 사진 폴더 없음, 챌린지 줄은 남고 `hostNickname` null |
| TC-135 | 탈퇴 때 사진 폴더 지우기 실패(권한 막아 둠) → 아침 작업 | 204, 아침 작업 뒤 폴더 없음 |

### 15-7. 환경 변수 표 추가분

**백엔드·worker·auth-verifier**

| 이름 | 쓰는 곳 | 용도 | 로컬 값 | 비밀 |
|-----|-------|-----|-------|-----|
| `AUTH_TOKEN_SECRET` | prep·auth-verifier | 접근 토큰 서명·확인 (32바이트 이상 무작위) | (`.env`에만) | O |
| `AUTH_TOKEN_ISSUER` | prep·auth-verifier | iss | `mealroutine` | X |
| `AUTH_TOKEN_AUDIENCE` | prep·auth-verifier | aud | `mealprep-api` | X |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS` | prep | 접근 토큰 유효 초 | `1800` | X |
| `AUTH_REFRESH_TOKEN_TTL_DAYS` | prep | 갱신 토큰 유효 일 | `90` | X |
| `AUTH_REFRESH_COOKIE_NAME` | prep | 쿠키 이름 | `mr_refresh` | X |
| `AUTH_COOKIE_SECURE` | prep | 쿠키 Secure | `false`(로컬 http) / 배포 `true` | X |
| `AUTH_MAX_SESSIONS_PER_MEMBER` | prep | 한 사람 세션 수 | `5` | X |
| `AUTH_LOGIN_MAX_FAILURES` | prep | 잠금까지 실패 횟수 | `5` | X |
| `AUTH_LOGIN_LOCK_MINUTES` | prep | 잠금 분 | `10` | X |
| `PASSWORD_HASH_TIME_COST`·`PASSWORD_HASH_MEMORY_KIB`·`PASSWORD_HASH_PARALLELISM` | prep | argon2id 값 | `3`·`65536`·`1` | X |
| `LEGACY_TRIAL_CLAIM_ENABLED` | prep | A06 켬 | `true` (옮김 기간 뒤 `false`) | X |
| `AUTH_VERIFIER_MODE` | auth-verifier | `local-token` / `cognito` | `local-token` | X |
| `AUTH_VERIFIER_PORT` | auth-verifier·진입점 | 포트 | `8002` | X |
| `PHOTO_STORAGE_DIR` | prep·worker | 사진 폴더 | `./.data/photos` (배포 `/data/photos`) | X |
| `PHOTO_MAX_BYTES` | prep | 한 장 상한 | `1048576` | X |
| `PHOTO_MAX_EDGE_PX` | prep | 긴 쪽 상한 | `1080` | X |
| `CHALLENGE_BOARD_KEEP_DAYS` | prep | 끝난 뒤 P01·P31에 남기는 일 | `7` | X |

- 규칙 숫자(챌린지 일수 1 ~ 14·기본 7, 시작일 +30일, 초대 번호 6자, 사진 목록 30장)는 `RuleConfig`(지금처럼)  
- 지우는 값 (Cognito·소셜 안 씀): `COGNITO_BACKEND`·`COGNITO_USER_POOL_ID`(prep·worker는 `local` 고정으로 남겨도 됨, 백A가  
  정리), 화면 `COGNITO_*`·`OAUTH_REDIRECT_URI`·`DEV_LOGIN_PROVIDER`, `KAKAO_*`·`GOOGLE_*`  
- 진입점 요청 수 제한 값(분당 180 등)은 nginx 설정 파일 값 (시크릿·주소·포트 아님)

**화면 (`runtime-env.js`)**

| 이름 | 용도 | 로컬 값 | 비밀 |
|-----|-----|-------|-----|
| `AUTH_MODE` | `token`(서버 토큰) / `dev`(Prism 목업 전용) | `token` | X |
| `PRIVACY_POLICY_VERSION` | 처리방침 판 (A01·A03·P28에 실음) | `2026-12-15` | X |
| `DEV_USER_SUB` | `AUTH_MODE=dev`일 때만 | (시험 값) | X |

### 15-8. 처리방침 바뀔 곳 (`frontend/src/pages/privacy/PrivacyPage.tsx`, 프론트A)

| 곳 | 지금 | 바꿈 |
|---|-----|-----|
| 표 1줄 (13행) | 소셜 계정 고유 번호 | 아이디·닉네임 (같은 사람인지 알아봄·반 화면 이름, 탈퇴할 때까지) |
| 표 새 줄 | - | 비밀번호 (되돌릴 수 없게 바꿔 저장, 로그인 확인, 탈퇴할 때까지) |
| 표 새 줄 | - | 챌린지 먹음 사진 (반 챌린지 판 "먹음"마다, 같은 반 참여자에게 보임, 탈퇴할 때까지) |
| "받지 않는 것" (52행) | 건강 정보, 위치, 연락처, 사진 | 건강 정보, 위치, 연락처, 이메일 (챌린지 밖 사진은 휴대폰 안에만) |
| 54행 | 먹음 사진은 이 휴대폰 안에만 | 반 챌린지 판 사진만 서버에 두고, 찍은 곳·기기 정보는 떼어 냄 |
| 새 단락 | - | 반 챌린지 참여 때 같은 반 참여자에게 닉네임·먹은 통 수·완료율·순위·사진이 보임 |
| 새 단락 | - | 탈퇴하면 계정·기록·사진을 지움. 체험판은 로그아웃·기기 바꾸면 다시 들어올 수 없음 |
| 14세 한 줄 | - | 표 아래 맨 끝 "만 14세 미만은 보호자와 함께 써 주세요" (개인정보 보호법 제22조의2) |
| 판 번호 | `2026-12-01` | `2026-12-15` (`PRIVACY_POLICY_VERSION`) |

### 15-9. 검증 기록 (실제 실행, 2026-12-15)

| 검사 | 명령 | 결과 |
|-----|-----|-----|
| prep API 명세 | `SWAGGER validate docs/design/api/prep-service-api.yaml` | `is valid` |
| 경로 수 | js-yaml로 paths × 메서드 셈 | 40 (P01 ~ P34 + A01 ~ A06) |
| DDL 문법 (0002·0003 포함) | `python -I .temp/tools/check-sql.py docs/design/database/prep-service-schema.md` | PASS 블록 12·문장 115 |
| ERD 문법 | `bash .temp/tools/check-puml.sh docs/design/database/prep-service-erd.puml` | PASS |

- 실행 안 한 것: 0002·0003을 실제 PostgreSQL(배포 DB 사본)에 적용, `argon2-cffi`·`pillow`의 Python 3.15 설치, 서버·화면 코드  
  (설계만 고침). 시퀀스·클래스 puml은 고치지 않음 (새 유스케이스는 이 장 15-3·15-5가 기준)

### 15-10. 남은 확인

| 번호 | 내용 | 지금 처리 | 누가·언제 |
|-----|-----|--------|--------|
| V-1 | `argon2-cffi`·`pillow`의 Python 3.15 wheel | 없으면 D-52 대안(scrypt), 사진은 JPEG 머리 검사 + EXIF 조각 떼기 | 백A A-1 |
| V-2 | 배포 DB `challenges` 줄 수 (0 예상) | 0003 전 확인 | 백B·파이프 배포 때 |
| V-3 | A06 옮김 기간 (언제 `LEGACY_TRIAL_CLAIM_ENABLED=false`) | 켜 둠 | 배포 뒤 사용자 팀 |
| V-4 | 체험판 오래 안 쓴 계정 지우기·사진 보관 기한(챌린지 끝난 뒤) | 둘 다 안 지움 (탈퇴 때만) | 법률 검토 때 |
| V-5 | 닉네임 바꾸기 | 만들지 않음 | 다음 판 |
| V-6 | 처리방침 문구 전체 | 15-8 목록으로 프론트A가 씀, 법률 검토 전 | 사용자 팀 |
| V-7 | 사진 볼륨 백업 | 매일 백업에 사진도 넣음 (`deployment/compose/backup/`, 2026-12-15 로컬 확인, 배포 전) | 파이프 배포 때 |

### 15-11. 두 번째 피드백 (G-1 ~ G-6)

- 입력: `v1.1-사용자팀결정-20261215.md` 4-2. 이 절은 G-2·G-3·G-4의 DB·API 약속과 일감 나눔을 정함 (코드는 아직 없음)  
- 계약 원본: `prep-service-api.yaml`(1.2.0, P35 ~ P39), DDL `prep-service-schema.md` 9-3 (0004)

**결정 표**

| 번호 | 결정 | 근거 |
|-----|-----|-----|
| D-71 | 프로필 값 2개: 기본 그림 열쇠(회원 칸) + 사진(표, 1장). 보이는 차례 사진 → 그림 → 첫 글자 | 사진을 지우면 고른 그림으로 돌아감 |
| D-72 | 기본 그림을 고르면 올린 사진을 지움. 사진을 바꾸면 사진 번호도 새로 | 고른 것이 바로 보임, 옛 그림이 남지 않음 |
| D-73 | 프로필 사진 512KB·긴 쪽 512px, 챌린지 사진의 검사·저장 코드와 폴더를 같이 씀 | 진입점 본문 1MB 안, 탈퇴 코드 그대로 |
| D-74 | 프로필 사진은 본인, 또는 같은 챌린지에 둘 다 JOINED일 때만. 아니면 404 | G-2, P34와 같은 방식 |
| D-75 | 프로필은 반 화면·사진·달력·내 계정 응답에만. 로그인 응답에는 안 넣음 | 로그인 코드 안 건드림 |
| D-76 | 사람 구별은 `participationId`. 회원 번호는 주지 않음 | 닉네임은 겹칠 수 있음 |
| D-77 | 달력 날짜 = 마지막으로 "먹음"이 된 누른 시각의 한국 날짜 | 실제 먹은 날에 가장 가까움, 돌아보기 달력과 같음 |
| D-78 | 판 끝 뒤 빈칸 메우기·결과 고치기로 먹음이 된 통은 그 통의 먹을 날 | 누른 날은 먹은 날이 아님 (D-46과 같은 생각) |
| D-79 | 달력에는 먹은 통만. 못 먹음·버림·먹은 시각은 안 보냄. 사람별 합 = 반 화면 먹은 통 수 | 요구가 "누가 뭘 먹었는지" |
| D-80 | 그만둔 사람은 지난 날짜에서도 빠짐, 다시 참여하면 다시 보임 | 반 화면·사진 목록과 같음 |
| D-81 | 반에 나가는 메뉴는 참가의 `plan_id`에서만 찾음 (회원 + 날짜로 판을 찾지 않음) | 묶이지 않은 판 이름이 나갈 길을 없앰 |
| D-82 | 메뉴 그림은 열쇠만 저장. `my_menus`에 두고 통 기록 때 통에 복사 | 이름과 같은 방식, 조인 0, 레시피 서비스 안 이음 |
| D-83 | 서버는 열쇠 모양만 검사. 화면이 모르는 열쇠·null은 첫 글자 | 그림을 더할 때 서버를 안 고침 |
| D-84 | 옛 메뉴는 null 그대로. 이름이 같아도 그림을 짐작해 붙이지 않음 | 직접 적은 메뉴와 헷갈림 방지 |
| D-85 | 09 안내 글은 P01 `challengeBound`(그만둔 챌린지 포함)로 가름 | 다시 참여하면 그 판 이름이 다시 보임 |
| D-86 | (H-1) 만들기·참여 때 진행 중 판(통 기록 전·진행 중, 여럿이면 가장 늦게 시작한 판)의 먹을 날이 챌린지 기간과 하루라도 겹치면 같은 트랜잭션에서 묶음. 다시 참여도 같음 | 사용자 결정 H-1. 겹치지 않으면 지금처럼 안 묶고 다음 판 시작 때 묶음 |
| D-87 | `countsFromNextPlan` = 진행 중 판이 있는데 못 묶었을 때만 true. 묶었거나 진행 중 판이 없으면 false | 값 뜻(다음 판부터 센다는 안내)을 그대로 두고 묶는 경우만 줄임 |
| D-88 | 묶을 판이 그만둔(QUIT) 참가에 묶여 있으면 그 줄의 `plan_id`를 비우고 새 참가로 옮김. 참여 중(JOINED) 다른 참가(기간 끝난 챌린지 포함)에 묶인 판, 이미 다른 판이 묶인 참가는 묶지 않음 | `uq_challenge_participations_plan`(판은 한 참가에만). 반 화면은 JOINED만 읽고 묶인 판에서만 찾으므로(D-81) 옛 챌린지 사람에게 새 기록이 안 보임 |
| D-89 | 연결 전에 먹은 통은 사진 없이도 먹은 통·완료율·달력에 셈. 이미 EATEN인 통의 P11 "먹음"은 사진 검사 없이 그대로 무시(IGNORE_SAME). EATEN으로 바뀌는 먹음만 사진 필수 | 먹은 통 수는 통 상태에서 세므로 사진과 무관. 사진 검사를 상태가 바뀔 때만 |
| D-90 | P32를 이미 EATEN인 통에 보내면 사진만 올리고 처음 누른 시각·날짜·이력은 그대로 (`alreadyApplied` true). P01 통마다 `challengePhotoId`(`ChallengePlanQuery.photo_ids`, 챌린지 밖 판은 null) | 화면이 "아직 반에 안 올린 통"을 앎. 동작은 원래 그랬고 시험으로 못 박음 |
| D-91 | 돌아옴 카드 통 수(P01 `returnContainers`) = min(지난 먹을 날 중 체크 0개인 날 수, 지난 먹을 날 수 − 체크된 통 수). 몰아 체크의 누른 날은 오늘이라, 날 수만 보면 정한 뒤에도 카드가 다시 뜸 (UFR-PREP-240) |
| D-92 | 판 결과 고치기(P21)는 최신 값·완주만 바뀜. 나만의 기준은 만든 통 수와 돌아보기 답으로만 정해져 그대로임 (UFR-PREP-350) |

- 바뀐 원칙: NFR-S6 "내 메뉴는 본인에게만" → 챌린지에 묶인 판만 같은 반 참여자에게도 보임. 묶이지 않은 판은 그대로 본인만  
- D-77 대안 "먹을 날 순서": 앞당겨·미뤄 먹으면 날짜가 틀려 안 씀. 대신 기간 밖 날짜가 올 수 있음 →  
  화면은 챌린지 기간과 `days` 첫·끝 날짜를 합친 범위를 그림

**API 표** (모두 `/api/prep` 아래, 오류 코드는 새로 만들지 않음)

| 번호 | 메서드·경로 | 요청 → 응답 |
|-----|-----|-----|
| P35 | PUT `/members/me/profile-avatar` | `{avatarKey}` (null 됨) → `{avatarKey, photoId}` |
| P36 | PUT `/members/me/profile-photo` | multipart `photo` → `{avatarKey, photoId}` |
| P37 | DELETE `/members/me/profile-photo` | 없음 → `{avatarKey, photoId: null}` |
| P38 | GET `/profile-photos/{profilePhotoId}` | 없음 → image/jpeg, 못 보면 404 |
| P39 | GET `/challenges/{challengeId}/calendar` | 없음 → 참여자 목록 + 먹은 날 목록 |
| P07 | POST 내 메뉴 | `imageKey`(선택) 더함 → 응답에도 `imageKey` |
| P01 | GET 오늘 | `challengeBound` 더함, 통 메뉴·내 메뉴에 `imageKey` |
| P02·P05 | GET 지난 판·하루 기록 | `menus[{name, imageKey}]` · `menuImageKey` 더함 |
| P26·P33 | GET 반 화면·사진 | `participationId`·`profile` 더함, P33은 `menuImageKey`도 |
| P29 | GET 내 계정 | `profile` 더함 (P28 응답도 같은 모양, 두 칸 null) |

- 통 메뉴를 담는 나머지 응답(P09 ~ P12·P17·P18·P20·P32)도 같은 `ContainerMenu`라 `imageKey`가 따라옴  
- 옛 멱등 기록에서 되살린 응답에는 열쇠가 없을 수 있음 → 서버는 없으면 null로 읽음

**그림 열쇠**

- 메뉴 첫 6개: `m-jeyuk`·`m-teriyaki`·`m-dubu`·`m-broccoli`·`m-gamja`·`m-cabbage` (지금 svg 파일 이름)  
- 직접 적는 메뉴에 고를 음식 그림과 프로필 기본 그림(`p-` 앞머리)의 목록은 화면이 정함. 한 번 내보낸 열쇠는 지우거나 뜻을 바꾸지 않음  
- 그림 메뉴 6개를 골라도 P07로 이름 + 열쇠를 보냄. 보관 방법은 지금처럼 "확인 안 됨" (확인된 레시피로 보이지 않게)

**일감 나눔 (백엔드 1명 + 프론트 2명)**

차례: 프론트A `GA-1`(gen:api + `MenuThumb`)을 먼저 넣고 나머지 동시 진행. 화면은 Prism으로 시작, 백엔드가 되면 이어 봄

*이미 진행 중인 갈래 (2026-12-15 13:26 파일 시각으로 확인) → 세 사람 모두 끝날 때까지 만지지 않음*

- G-1: `components/challenge/InviteCodeCard.tsx`·`challengeSheet.css` (초대 카드 창·그림 저장은 H-3으로 뺌),  
  `domain/challenge/challenge.ts`, `frontend/index.html`, `public/og/`, `deployment/container/nginx.conf`  
- G-6: `components/guide/`, `config/guide.ts`, `domain/guide/`, `services/device/guideState.ts`,  
  `pages/me/GuidePage.*`, `router/index.tsx`·`screens.ts`. `pages/me/MePage.tsx`도 고치는 중 → 프론트B는 G-6이 끝난 뒤 이 파일을 고침

*백엔드 (데브-백)*

- BG-1 0004: `alembic/versions/20261215_0004_profile_menu_images.py`, `member/gateway/rows.py`, 판 쪽 Row  
- BG-2 메뉴 그림: `plan/domain/plan.py`(`_menu_of`), `plan/gateway/plan_repository.py`, `plan/usecase/`의  
  `add_my_menu.py`·`containers_result.py`·`read_models.py`·`get_today.py`, `plan/controller/dto.py`·`plan_router.py`  
- BG-3 프로필: 새 묶음 `prep/profile/`(controller·usecase·domain·gateway·`wiring.py`), `auth/usecase/get_my_account.py`,  
  `auth/wiring.py`, `auth/controller/dto.py`(AccountResponse만)·`router.py`,  
  `settings.py`, `main.py`, `.env.example`, `env.example/prep-service.env`  
- BG-4 달력: 새 `challenge/usecase/get_challenge_calendar.py`, `challenge/usecase/plan_query.py`(묶임 여부),  
  `challenge/usecase/`의 `interfaces.py`·`get_board.py`·`list_photos.py`, `challenge/gateway/challenge_repository.py`,  
  `challenge/controller/dto.py`·`router.py`,  
  `challenge/wiring.py`. P26·P33 새 칸도 여기서  
- 시험: `tests/unit/test_profile_*.py`·`test_challenge_calendar.py`, `tests/integration/profile/`,  
  `tests/integration/challenge/test_calendar_api.py`·`test_migration_0004.py`

*프론트A (G-4 메뉴 그림)*

- GA-1 `services/api/generated/prep-service.ts`(gen:api, 프론트A만), `components/common/MenuThumb.tsx`·`menuImages.ts`:  
  `imageKey` 있으면 열쇠로, 없으면 RECIPE만 지금처럼 이름으로, 나머지 첫 글자. 겹쳐 놓기의 같은 메뉴 판정에 열쇠도 넣음  
- GA-2 `components/plan/MyMenuSheet.tsx`·`MenuPickSheet.tsx`, `pages/containers/ContainersPage.tsx`: 그림 메뉴 6개, 그림 고르기,  
  안내 글 (`challengeBound` true이거나 아직 모름 → "챌린지 반에도 보여요", false → "나만 보는 이름이에요")  
- GA-3 `hooks/usePlanCreation.ts`(멱등 키 비교에 열쇠도), `services/api/planCreation.ts`, `domain/plan/planDraft.ts`,  
  `services/device/planDraft.ts`(옛 기기 저장분은 열쇠 없음 → null), `hooks/useToday.ts`  
- GA-4 `components/history/EndedPlanCard.tsx`·`DayLookSheet.tsx`,  
  `services/api/historyService.ts`, `hooks/useHistory.ts`

*프론트B (G-2 프로필·G-3 달력)*

- GB-1 새 파일: `components/common/ProfileAvatar.tsx`·`profileImages.ts`, `hooks/useProfile.ts`,  
  `services/api/profileService.ts`, `components/me/ProfileSheet.tsx`, `services/device/profilePhoto.ts`  
  (512px로 줄임, `photoResize.ts`의 `fitWithin`·`browserPhotoCodec`을 불러 씀)  
- GB-2 새 파일: `components/challenge/ChallengeCalendar.tsx`·`ChallengeDaySheet.tsx`·`challengeCalendar.css`,  
  `domain/challenge/calendar.ts`  
- GB-3 고침: `components/challenge/ParticipantList.tsx`(줄 열쇠를 `participationId`로)·`PhotoGrid.tsx`,  
  `hooks/useChallenge.ts`, `services/api/challengeService.ts`,  
  `pages/challenge/ChallengeBoardPage.tsx`·`ChallengeJoinPage.tsx`·`challenge.css`  
- GB-4 고침: `pages/me/MePage.tsx`(G-6 뒤), `pages/privacy/PrivacyPage.tsx`  
- 먹음·되돌림·그만두기·다시 참여 뒤 달력 조회도 새로 읽게 함. 프로필을 바꾸면 내 계정·반 화면·사진·달력을 새로 읽음  
- 26 참여 화면 안내: "참여하면 챌린지 판의 먹은 날·메뉴 이름·사진이 같은 반에 보여요"

*두 프론트가 같이 쓰는 것*: 프론트B는 `MenuThumb`를 부르기만 함. `components/common/index.ts`는 프론트A만 고치고,  
프론트B는 `ProfileAvatar`를 파일에서 바로 불러옴. G-5는 사용자가 비교 그림을 고르기 전이라 일감 없음

**환경 변수 추가분** (15-7에 이어, prep-service만)

| 이름 | 용도 | 값 | 비밀 |
|-----|-----|-----|-----|
| `PROFILE_PHOTO_MAX_BYTES` | 프로필 사진 상한 바이트 | `524288` | X |
| `PROFILE_PHOTO_MAX_EDGE_PX` | 프로필 사진 긴 쪽 상한 | `512` | X |

**처리방침 추가분** (15-8에 이어, 프론트B)

- 표 새 줄: 프로필 사진·고른 기본 그림 (내 정보·반 화면에 보임, 바꾸거나 지울 때 또는 탈퇴할 때까지)  
- 같은 반 참여자에게 보이는 것에 더함: 프로필 사진, 챌린지에 묶인 판의 날짜별 메뉴 이름·그림

**시험 시나리오**

| 번호 | 시나리오 | 기대 |
|-----|--------|-----|
| TC-141 | 기본 그림 고르기 → 사진 올리기 → 사진 지우기 | 그림 → 사진 → 처음 고른 그림 |
| TC-142 | 사진 있는 채 기본 그림 고르기 / null 보내기 | 사진 줄·파일 없음 / 첫 글자 |
| TC-143 | 사진 두 번 올리기 | 번호 바뀜, 옛 번호 404, 파일 1개 |
| TC-144 | 체험판이 P35·P36 / P37 | 403 `MEMBER_ACCOUNT_REQUIRED` / 200 |
| TC-145 | 512KB 넘음 / PNG / 긴 쪽 513px / 찍은 곳 정보 있는 JPEG | 413 / 415 / 400 / 저장본에 정보 없음 |
| TC-146 | 사진 보기: 본인·같은 반 / 남의 반·그만둔 뒤(양쪽 모두) | 200 / 404 |
| TC-147 | 프로필 사진 있는 회원 탈퇴 | 줄·파일 0, 같은 반에서 404 |
| TC-148 | 아무 통이나 먹은 반의 달력 | 사람별 통 수 합 = 반 화면 먹은 통 수 |
| TC-149 | 23:59:59 먹음 / 00:00:00 먹음 (한국 시각) | 그날 / 다음 날 |
| TC-150 | 먹음 → 되돌림 / 먹음 → 되돌림 → 다음 날 먹음 | 달력에서 빠짐 / 다음 날에만 1번 |
| TC-151 | 판 끝 뒤 빈칸 메우기로 먹음 | 누른 날이 아닌 그 통의 먹을 날 |
| TC-152 | 챌린지 시작 전날 미리 먹음 | 기간 밖 날짜로 오고 화면에 그려짐 |
| TC-153 | 그만두기 / 다시 참여 | 지난 날짜에서도 빠짐 / 다시 나옴 |
| TC-154 | 같은 날 먹은 묶이지 않은 판에 메뉴 이름 "비밀메뉴" | 반 화면·사진·달력 응답 글자에 "비밀메뉴" 0번 |
| TC-155 | 참여 안 한 사람·그만둔 사람이 달력 열기 | 404 `PARTICIPATION_NOT_FOUND` |
| TC-156 | 닉네임이 같은 두 사람 | 달력·목록에서 따로 나옴 |
| TC-157 | 그림 메뉴 고르기 → 통 기록 | 오늘·이번 판·돌아보기·반 화면에 같은 그림 |
| TC-158 | 열쇠 `../x`·대문자·빈 글자·31자 / 모양은 맞고 모르는 열쇠 | 400 / 201, 화면은 첫 글자 |
| TC-159 | 0004 전에 적은 메뉴 / 열쇠 없는 옛 멱등 기록 다시 보내기 | null·첫 글자 / 같은 결과, 오류 없음 |
| TC-160 | 09 안내 글: 묶인 판 / 묶인 뒤 그만둔 판 / 묶이지 않은 판 | 반에도 보임 / 반에도 보임 / 나만 보임 |
| TC-161 | 0004 올림 → 내림 → 올림, 자료 있는 채로 | 오류 없음, 있던 줄 그대로 |
| TC-162 | 초대 링크 공유 (G-1 · H-3) | 링크 미리 보기 그림 한 장·문구, 글에 반 이름·기간·초대 번호, 링크는 하나, 그림 저장 없음 |
| TC-163 | 따라하기 안내 건너뛰기 → 다시 열기 / 사용 방법 보기 (G-6) | 다시 안 뜸 / 언제든 열림 |
| TC-164 | 기록 있는 체험판에서 기존 계정 로그인 (H-5) | 아이디·비밀번호 확인(A07 `POST /api/auth/login/check`, 204, 세션·쿠키 그대로, 틀린 횟수·잠금은 A02와 함께 셈) → 틀리면 오류만, 맞으면 옮겨지지 않는다는 확인 창. 닫으면 체험판 그대로. 로그인 뒤 그 계정 기록만 보임. 기록 없는 체험판은 확인 없이 로그인, 비밀번호가 틀리면 체험판 그대로 |
| TC-165 | 초대 링크 → 체험판으로 참여 → 로그인 (H-5) | 초대 화면으로 되돌아와 참여됨 |
| TC-166 | 로그인 전에 초대 링크 열기 (H-5) | 가입·로그인 안내, 로그인하면 초대 화면으로 되돌아와 반이 보임 |
| TC-167 | 지난 이틀 비운 판 → 돌아옴 카드 → 모두 먹음 (UFR-PREP-240) | P12 200, 2통 먹음, 오늘로 돌아오고 새로 열어도 카드 없음 |
| TC-168 | 돌아옴 카드에서 "나중에" | 그날은 다시 안 뜸, 통은 안 정함 그대로 |
| TC-169 | 반 챌린지 판의 밀린 체크 | "먹음"·"모두 먹음" 없음, 못 먹음만 남김 |
| TC-170 | 끝난 판 결과 고치기 → 다음 판 시작 뒤 (UFR-PREP-350) | 완료율 새 값, 확정 값 그대로 / 409 |

**검증 기록 (실제 실행, 2026-12-15)**

| 검사 | 결과 |
|-----|-----|
| `swagger-cli validate` 4.0.4 | `is valid`, 경로(메서드) 45개 |
| 명세 예시를 스키마에 맞춰 봄 (ajv) | JSON 예시 331개, 어긋남 0 |
| `check-sql.py` prep-service-schema.md | PASS 블록 14·문장 128 |
| `check-puml.sh` prep-service-erd.puml | PASS |
| 임시 PostgreSQL 18에 문서 DDL 전체 → 0004 올림·내림·올림 | 오류 0 (확인 뒤 컨테이너 지움) |
| 같은 DB에서 달력 문장 | TC-149 ~ TC-154의 날짜·빠짐이 기대와 같음 (다시 참여는 안 해 봄) |
| 같은 DB에서 사진 권한 문장 | 본인·같은 반 1줄, 그만둔 사람·남 0줄 |

- 실행 안 한 것: Alembic 0004 파일(아직 없음), 로컬·배포 DB 적용, gen:api, Prism, 서버·화면 코드와 시험

**남은 확인**

| 번호 | 내용 | 지금 처리 | 누가·언제 |
|-----|-----|-----|-----|
| V-8 | "나만 보는 이름"을 보고 적은, 이미 챌린지에 묶인 판 | v1.1은 아직 배포 전 → 새 안내 글과 달력을 한 번에 배포 | 배포 때 |
| V-9 | 메뉴 그림·프로필 기본 그림을 몇 개 더 그릴지 | 화면 목록만 늘리면 됨 | 프론트·사용자 팀 |
| V-10 | P33의 `nickname` 질의가 코드에는 있고 명세 parameters에 없음 | 이번에 안 고침 | 백엔드 |
| V-11 | 처리방침 추가 문구 | 법률 검토 전 | 사용자 팀 |
