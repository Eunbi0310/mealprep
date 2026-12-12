# API 경로 목록 (외부 시퀀스 정합성 정리)

> 작성: 아키(소프트웨어 아키텍트) / 작성일: 2026-12-11 / 단계: 설계 Phase 2 / Step 1 외부 시퀀스 정합성 정리  
> 입력: `sequence/outer/01 ~ 09 *.puml`(아키 3명 작성), `logical-architecture.md`, `pattern-definition.md`,  
> `docs/plan/design/userstory.md` v1.1(UFR 56개), `{NPD_PLUGIN_DIR}/resources/guides/design/api-design.md`  
> 독자: 내부 시퀀스 담당 아키 3명, API 설계 담당자. 이 문서의 경로 이름이 이후 단계의 기준임  
> 함께 고친 파일: 외부 시퀀스 9개, `logical-architecture.md`(통신 표·보안·데이터 흐름·남은 확인할 것),  
> `logical-architecture.mmd`(로그인 선 이름 한 곳)

## 읽기 전 용어 풀이

| 말 | 쉬운 설명 |
|---|---------|
| 경로 | 화면이 서버에 "무엇을 해 달라"고 보내는 주소. 예: `GET /api/prep/today` |
| 메서드 | 주소 앞의 동작 이름. GET 읽기, POST 새로 넣기, PUT 값 통째로 바꾸기, PATCH 일부 고치기, DELETE 지우기 |
| 멱등 키 (`Idempotency-Key`) | 요청마다 붙이는 고유 번호. 같은 번호가 두 번 와도 한 번만 반영 |
| 보낼 목록 | 휴대폰 안에 쌓아 둔 "아직 서버에 못 보낸 기록". 연결되면 누른 차례대로 보냄 |
| 공개 | 로그인 토큰 없이 부를 수 있는 경로 |

---

## 1. 어긋남 10건 결정표

| 번호 | 어긋남 | 결정 | 근거 | 버린 대안 (까닭) |
|-----|------|-----|-----|--------------|
| 1 | 오늘 화면 조회: 05 `GET /api/prep/today` vs 07·09 `GET /api/prep/plans/current` | `GET /api/prep/today` 하나로 통일. 응답 범위는 3장 표 (판 끝 요약·예정일·앱 안내 포함) | 판 없음 상태(예정일·앱 안내)도 같은 10 화면이라 "판" 하나가 아님. 앱 열 때 한 번 불러 2초 목표(NFR-P7) | `GET /plans/current` + 예정일·안내 따로 (앱 열 때 호출 2 ~ 3번, 판 없을 때 404 처리 복잡) |
| 2 | 저녁 알림 켜기(02, 기기 토큰 함께) vs 알림 동의(09) | 셋으로 나눔. ① 동의·기기 토큰 = `PUT /api/prep/members/me/notification-consent` (사용자 단위, 02·09 중 먼저 온 곳 한 번, 설정에서 끄기도 같은 경로) ② 저녁 알림 켬·시각 = `PUT /api/prep/plans/{planId}/evening-reminder` (판 단위, 기기 토큰 안 보냄, 동의 없으면 409) ③ 어떤 알림을 보낼지 판별 = 경로 없음, `prep-worker` 안 규칙(P4) | UFR-PREP-410 "한 번"(사용자)과 110 "판마다"(판)의 단위가 다름. 기기 토큰은 한 곳에만 저장 | 02처럼 저녁 알림에 토큰을 실음 (토큰이 판마다 흩어지고 09 동의와 두 곳에서 고침) |
| 3 | 판 시작 `POST /api/prep/plans` 본문: 02(가입+판 시작, 멱등 키·동의, 1통 지름길) vs 09(지난 판 번호) | 한 본문으로 통일: {먹을 날 목록, 확정 통 수, 안내 통 수, 안내 규칙 번호, 동의(첫 가입 때만), 1통 지름길(v1.1)} + `Idempotency-Key` 머리글. 지난 판 번호는 받지 않고 `prep-service`가 본인 마지막 끝난 판을 찾음. 09 판 짜기 안내는 `GET /api/prep/plan-guide`로 적음 | 이어 하기 판정 기준은 서버 기록이 주인(P5). 기기에 둔 지난 판 번호는 다른 기기·비운 기기에서 낡을 수 있음 | 본문에 지난 판 번호 (기기 값과 서버 값이 어긋날 때 어느 쪽을 믿을지 규칙이 또 필요) |
| 4 | 02(실제는 01)의 `GET /api/prep/public/plan-settings`(로그인 없이)가 SC7(레시피 GET만 공개)과 어긋남 | 이 경로 없앰. 가입 전 첫 판 기본값(먹을 날 1 ~ 14, 통 수 1 ~ 28, 기본 7일, 안내 규칙 1)은 화면 파일에 넣어 둠. 판 저장 때 `prep-service`가 다시 검증(400). 논리 아키텍처 남은 확인 1번 닫음 | SC7 공개 범위를 레시피 GET만으로 좁게 유지. `/api/prep/*` 공개 경로 0개 → 진입점 규칙이 "prep는 모두 토큰" 한 줄. 대가: 범위 값이 바뀌면 화면 배포 전까지 둘러보기 화면만 옛 값(저장은 서버 기준이라 잘못된 기록 0건) | 공개 설정 경로 + SC7 넓힘 (`prep-service`에 로그인 없는 입구가 생기고 요청 상한 대상이 늘어남) |
| 5 | 기기 먼저 저장 + 보낼 목록 + 멱등 키 범위: 논리 아키텍처는 끼니 체크만, 04·07·09도 같은 방식으로 그림 | 보낼 목록은 "판 안에서 일어난 사실의 기록" 7개 경로만 (status-changes, bulk-status-changes, containers POST·PATCH, blank-fills, reflection, guide-views). 판 시작·내 메뉴·레시피 확정·판 결과 고치기·예정일·미루기·알림 동의·저녁 알림·챌린지는 응답을 기다림. 멱등 키는 POST·PATCH에만, PUT·DELETE는 없음. 논리 아키텍처 "보낼 목록과 멱등 키 범위" 표 새로 넣음 | 1초 반영(NFR-P4)과 끊김 중 기록(NFR-A2)이 필요한 것은 기록. 결정·설정은 응답(409 진행 중 판, 알림 동의 물을지)으로 다음 화면이 갈림 | 모든 쓰기를 보낼 목록으로 (큐 안에서 난 409를 나중에 알려야 해 화면 되돌림이 늘어남) |
| 6 | 05의 재전송 전 토큰 갱신을 T5로 표기, T5는 로그인 용도 | 통신 표에 T16 새로 둠: `mealprep-web` → Cognito, 갱신 토큰으로 토큰 새로 받기(카카오·구글 거치지 않음). T5는 로그인만. 05·07·08·09 갱신 줄을 T16으로 고침 | 갱신은 카카오·구글을 거치지 않아 실패 범위가 다름. 카카오·구글이 멈춰도 재전송은 됨(NFR-A1) | T5에 갱신 포함 (카카오 멈춤이 재전송까지 막는 것처럼 읽힘) |
| 7 | 안내 열람 기록: 03 `view-logs` vs 04·06 `guide-views` | `POST /api/prep/plans/{planId}/guide-views` 하나. 본문에 안내 종류(보관 방법·보관 다시 보기·같은 재료 다른 한 끼·재료 단추 씀), 레시피 번호·버전, 안내 번호, 통 번호, 연 시각. 응답 201 / 200 이미 반영됨 (03의 202 안 씀) | 같은 열람 기록 표에 넣는 같은 일(NFR-C15) | 종류마다 경로 (경로 4개, 지표 조회만 흩어짐) |
| 8 | 레시피 경로 이름: 03 `/sauce-guides`, 04 `/storage/common`·`/storage?refs=`, 06 `/flavor-guide` | 규칙 "모음은 복수 명사, 안내는 `{주제}-guides`": `/api/recipes`, `/{recipeId}`, `/sauce-guides`, `/storage-guides/common`, `/storage-guides?refs=`, `/flavor-guides?recipeId=&version=`. flavor-guides 한 번에 받기 유지 | 23 화면은 한 번 열고 세 칸을 오가므로 호출 1번, 실패 처리 1가지. 메모리 캐시라 응답 크기 부담 작음 | 칸마다 경로 3개 (호출 3번, 일부만 실패하는 경우 처리가 늘어남) |
| 9 | 08 반 묶기를 초대 번호로 가정, 챌린지 여는 사람 미정 | 초대 번호 **확정** (2026-12-12 사용자 팀 결정, v1.1). 찾기는 `GET /api/prep/challenge-invites/{inviteCode}`, 참여·진행·그만두기는 `{challengeId}`. 챌린지 여는 사람은 아직 정하지 않음 (v1.1 첫 묶음 전, 11주차 전. 논리 아키텍처 남은 확인 7번) | 같은 자리에 두 종류 번호가 들어가던 것(`challenges/{inviteCode}` vs `challenges/{challengeId}`)을 나눔. 결정이 바뀌어도 찾기 경로 하나만 바뀜 | `GET /challenges?inviteCode=` (결과가 0 또는 1개 목록이라 "없는 초대 번호" 404 뜻이 흐림) |
| 10 | 레시피 GET 로그인 없이 허용 (논리 아키텍처 "정의서와 다른 점" 1) | 확정. `/api/recipes/*` GET만 공개, 진입점 요청 상한(SC7) | 개인 정보 0개, 가입 전에도 보관 방법을 봄, `recipe-service`가 토큰 검증에 묶이지 않음 | 로그인 필요 (가입 전 보관 방법 못 봄, 레시피 경로가 Cognito 서명 키에 기대게 됨) |

- 참고: 요청서의 "남은 확인 1번"은 논리 아키텍처에서 "첫 판 안내 규칙 값 공개 여부"였음. 이 내용은 4번에서 닫았고,  
  레시피 공개는 "정의서와 다른 점" 1번을 10번에서 확정함  
- 정리하며 더 맞춘 것 (같은 일 두 이름·같은 규칙 어긋남): 몰아 체크 `status-changes/bulk` →  
  `containers/bulk-status-changes`, 반 진행 `challenges/current/progress` → `challenges/{challengeId}/progress`,  
  `PUT .../recipes`·`PUT .../next-schedule` 멱등 키 뺌(5번 규칙), 판 결과 고치기는 보낼 목록에서 뺌(5번 규칙),  
  `{containerId}`는 판 안 통 번호(1부터)로 정함(5장)

---

## 2. 경로 이름 규칙

| 번호 | 규칙 | 예 |
|-----|-----|---|
| R1 | 앞머리로 서비스를 나눔: `/api/prep/*` → `prep-service`, `/api/recipes/*` → `recipe-service` | 진입점 경로 나누기 (정의서 GR) |
| R2 | 모두 소문자 kebab-case. 경로에 버전 숫자 넣지 않음 (화면과 함께 배포하는 첫 버전) | `bulk-status-changes`, `plan-guide` |
| R3 | 여러 개인 것은 복수 명사, 판 하나에 하나뿐인 것은 단수 | `containers`, `guide-views` / `result`, `review`, `reflection`, `next-schedule`, `evening-reminder` |
| R4 | 경로 변수는 camelCase | `{planId}`, `{containerId}`, `{challengeId}`, `{recipeId}`, `{inviteCode}`, `{date}`(YYYY-MM-DD, 한국 날짜) |
| R5 | 내 것은 `me`. 사용자 번호는 토큰에서만 꺼내고 경로·본문으로 받지 않음 (SC1) | `/members/me`, `/participants/me` |
| R6 | 동사 대신 "일어난 일" 명사로 기록 | `status-changes`, `blank-fills`, `guide-views` |
| R7 | 거르기·찾기는 질의 문자열 | `?status=ended`, `?ingredients=`, `?refs=`, `?method=` |
| R8 | 화면 이름 경로는 `today` 하나만 예외 (10 화면 한 장을 한 번에 채움) | `GET /api/prep/today` |
| R9 | 멱등 키는 요청 머리글 `Idempotency-Key`, POST·PATCH 쓰기에만. 처음 받으면 201/200, 같은 키면 200 "이미 반영됨" | 1장 5번 |
| R10 | 공통 응답: 201 만듦, 200 반영·이미 반영됨, 204 지움, 400 범위 밖, 401 토큰, 404 없음, 409 상태 충돌 | 409 = 진행 중 판 있음·모든 통 체크됨·판 끝남·다음 판 시작됨·알림 동의 없음 |
| R11 | 고정 글자 경로가 경로 변수보다 먼저 맞춰지게 둠 (구현 주의) | `containers/bulk-status-changes`를 `containers/{containerId}`보다 먼저 |

---

## 3. `GET /api/prep/today` 응답 범위 (결정 1)

| 칸 | 언제 들어감 | 관련 UFR | 나오는 외부 시퀀스 |
|---|----------|--------|--------------|
| 판 상태 (진행 중·통 기록 전·판 끝남·판 없음), 판 번호 | 늘 | PREP-170 | 05 |
| 오늘의 통, 진행 현황 (만든·먹은·남은 통 수) | 진행 중 | PREP-170 | 05 |
| 도시락 싼 날 수·몇 판째 | v1.1 | PREP-230 | 05 |
| 돌아옴 대상 지난 통 | v1.1, 있을 때 | PREP-240 | 05 |
| 맛 바꾸기 링크 표시 여부 (남은 통 2개 이하, 설정 값) | v1.1 | PREP-270 | 06 |
| 판 끝 요약 {마친 날, 만든 통 수, 빈칸 수} | 판 끝남. 앱 열 때 판 끝 판정을 같은 규칙으로 함 | PREP-290 | 07 |
| 다음 판 예정일, 지난 판 번호 | 판 없음 | PREP-420·440 | 09 |
| 앱 안내 (못 닿은 알림) | 있을 때 | PREP-260·420 | 05·09 |
| 참여 중 챌린지 번호 | v1.1, 있을 때 | PREP-370 | 08 |

- 넣지 않는 것: 반 진행 숫자(따로 부름, 챌린지 쪽 실패가 오늘 화면을 막지 않게), 레시피·보관 문구(`recipe-service` 몫)  
- 주의: 읽기(GET)지만 판 끝 조건을 넘었으면 "판 마쳐짐"을 같은 고유 키로 넣음(P4). 두 번 불러도 결과 1개

---

## 4. prep-service 경로 (27개)

- 인증: 모두 필요 (토큰, 공개 경로 0개)  
- 멱등 키: "필수" = `Idempotency-Key` 머리글. 보낼 목록: "예" = 기기 먼저 저장 후 끊기면 재전송

| 번호 | 메서드 | 경로 | 한 줄 설명 | 인증 | 멱등 키 | 보낼 목록 | 관련 UFR | 외부 시퀀스 |
|-----|------|-----|---------|-----|------|-------|--------|---------|
| P01 | GET | `/api/prep/today` | 오늘 화면 값 (3장), 앱 열 때 판 끝 판정 | 필요 | - | - | PREP-170·220·230·240·260·270·290·420 | 05·06·07·09 |
| P02 | GET | `/api/prep/plans?status=ended` | 지난 판 목록 (최근 판 먼저) | 필요 | - | - | PREP-050 | 02 |
| P03 | GET | `/api/prep/plan-guide` | 판 짜기 안내 바탕 (안내 규칙 번호·기준 통 수·메뉴 짝·나눔 일수·범위·진행 중 판) | 필요 | - | - | PREP-060·070·075·080·090·430 | 02·09 |
| P04 | GET | `/api/prep/calendar?from=&to=` | 달력 (첫 판 시작 날, 기록 있는 날) | 필요 | - | - | PREP-060 | 02 |
| P05 | GET | `/api/prep/calendar/{date}` | 기록 있는 지난 날 그날 기록 | 필요 | - | - | PREP-060 | 02 |
| P06 | POST | `/api/prep/plans` | 판 시작 (첫 가입+판 시작, 가입한 사람, 1통 지름길, 다음 판 모두 같은 본문) | 필요 | 필수 | - | PREP-020·100·120·430 (360 이어짐) | 01·02·09 (08 참조) |
| P07 | POST | `/api/prep/plans/{planId}/my-menus` | 내 메뉴 이름 적기 (1 ~ 20자) | 필요 | 필수 | - | PREP-130 | 03 |
| P08 | PUT | `/api/prep/plans/{planId}/recipes` | 이번 판 레시피 확정 (번호·버전·이름 복사, 목록 통째로 바꿈) | 필요 | - | - | PREP-140, RCP-040 | 03 |
| P09 | POST | `/api/prep/plans/{planId}/containers` | 만든 통 수 기록 + 통마다 메뉴 붙이기 | 필요 | 필수 | 예 | PREP-150·155 | 04 |
| P10 | PATCH | `/api/prep/plans/{planId}/containers` | 만든 통 수 고치기 (체크된 통보다 적게 못 줄임) | 필요 | 필수 | 예 | PREP-160·200 | 04 |
| P11 | POST | `/api/prep/plans/{planId}/containers/{containerId}/status-changes` | 먹음·못 먹음·상해서 버림·되돌리기·지난 날 고치기·바꿔 먹음 | 필요 | 필수 | 예 | PREP-180·190·200·210·220·221·280 | 05·06 |
| P12 | POST | `/api/prep/plans/{planId}/containers/bulk-status-changes` | 돌아옴 몰아 체크 (판 끝 전) | 필요 | 필수 | 예 | PREP-240 | 05 |
| P13 | POST | `/api/prep/plans/{planId}/guide-views` | 안내 열람 기록 (보관 방법·다시 보기·같은 재료 다른 한 끼·재료 단추 씀) | 필요 | 필수 | 예 | RCP-020·030·050·070 | 03·04·06 |
| P14 | PUT | `/api/prep/plans/{planId}/evening-reminder` | 이 판 저녁 알림 켬·끔·시각 (동의 없으면 409) | 필요 | - | - | PREP-110 | 02 |
| P15 | PUT | `/api/prep/members/me/notification-consent` | 알림 동의·기기 토큰 (받음·안 받음, 설정에서 끄기도) | 필요 | - | - | PREP-110·410 | 02·09 |
| P16 | DELETE | `/api/prep/members/me` | 탈퇴 (기록 지움, Cognito 계정 지우기) | 필요 | - | - | PREP-040 | 01 |
| P17 | GET | `/api/prep/plans/{planId}/review` | 판 돌아보기 (빈칸 통, 까닭 물을 통) | 필요 | - | - | PREP-300·310 | 07 |
| P18 | POST | `/api/prep/plans/{planId}/blank-fills` | 판 끝 빈칸 메우기 (방법 "판 끝에 메움") | 필요 | 필수 | 예 | PREP-300 | 07 |
| P19 | POST | `/api/prep/plans/{planId}/reflection` | 통별 까닭·양 답 + 나만의 기준 정해짐 | 필요 | 필수 | 예 | PREP-310·340 | 07 |
| P20 | GET | `/api/prep/plans/{planId}/result` | 판 결과·응원·사 먹었다면 든 돈·나만의 기준·완주 여부 | 필요 | - | - | PREP-320·330·340·380·400 | 07·08 |
| P21 | PATCH | `/api/prep/plans/{planId}/result` | 판 결과 고치기 (최신 값만, 다음 판 시작 전) | 필요 | 필수 | - | PREP-350 | 07 |
| P22 | PUT | `/api/prep/plans/{planId}/next-schedule` | 다음 판까지 일수 정하기 (처음 정한 일수 고정, 알림 예약) | 필요 | - | - | PREP-400·410·425 | 09 |
| P23 | PATCH | `/api/prep/plans/{planId}/next-schedule` | 예정일 미루기 (미룬 횟수 늘어남, 알림 다시 예약) | 필요 | 필수 | - | PREP-440 | 09 |
| P24 | GET | `/api/prep/challenge-invites/{inviteCode}` | 초대 번호로 반 챌린지 안내 찾기 (결정 9, 2026-12-12 확정) | 필요 | - | - | PREP-360·370 | 08 |
| P25 | POST | `/api/prep/challenges/{challengeId}/participants` | 반 챌린지 참여 | 필요 | 필수 | - | PREP-360 | 08 |
| P26 | GET | `/api/prep/challenges/{challengeId}/progress` | 반 진행 숫자 (5명 미만이면 반 숫자 뺌) | 필요 | - | - | PREP-370 | 08 |
| P27 | DELETE | `/api/prep/challenges/{challengeId}/participants/me` | 챌린지 그만두기 (판 기록은 그대로) | 필요 | - | - | PREP-390 | 08 |

- 경로 없이 `prep-worker`가 하는 UFR: 260(저녁 알림 보내기), 290(08:00 판 끝 판정), 380(완주 판정, T15),  
  390(기간 끝), 420·425·450(알림 고르기·보내기). 결과는 P01·P20 응답으로 화면에 보임  
- 운영 경로 `/health`(두 서비스)·운영자 열람 API(NFR-PREP-035)는 유저스토리 UFR 흐름 밖이라 이 표에 넣지 않음 (API 설계에서 따로)

## 5. recipe-service 경로 (6개)

- 인증: 모두 공개 (GET만, 진입점 요청 상한). 쓰기 경로 0개라 멱등 키·보낼 목록 해당 없음

| 번호 | 메서드 | 경로 | 한 줄 설명 | 인증 | 멱등 키 | 관련 UFR | 외부 시퀀스 |
|-----|------|-----|---------|-----|------|--------|---------|
| R01 | GET | `/api/recipes` (`?ingredients=` 선택, 1 ~ 3개) | 레시피 목록, 재료 단추 거르기 (누른 재료 저장 0건) | 공개 | - | RCP-010·020 | 03 |
| R02 | GET | `/api/recipes/{recipeId}` | 레시피 상세와 보관 방법 (출처·발행일·확인 날짜, 빠지면 "확인 안 됨") | 공개 | - | RCP-030 | 03 |
| R03 | GET | `/api/recipes/sauce-guides?method={a\|b}` | 소스 변주 안내 (가)·(나) | 공개 | - | RCP-040 | 03 |
| R04 | GET | `/api/recipes/storage-guides/common` | 공통 보관 안내 3줄 | 공개 | - | PREP-155 | 04 |
| R05 | GET | `/api/recipes/storage-guides?refs={번호:버전,...}` | 담은 통 메뉴의 보관 방법 다시 보기 (판에 복사된 번호·버전) | 공개 | - | RCP-050 | 04 |
| R06 | GET | `/api/recipes/flavor-guides?recipeId=&version=` | 맛 바꾸기 세 칸 한 번에 (공식 첫 줄, 같은 재료 다른 한 끼, 녹이기·데우기, 소스 목록) | 공개 | - | RCP-060·070·080 (PREP-250·270 입구) | 06 |

## 6. 합계

| 서비스 | 경로 수 | 공개 | 멱등 키 필수 | 보낼 목록 |
|------|------|-----|---------|-------|
| `prep-service` | 27 (GET 9 · POST 9 · PUT 4 · PATCH 3 · DELETE 2) | 0 | 12 | 7 |
| `recipe-service` | 6 (모두 GET) | 6 | 0 | 0 |
| 합계 | 33 | 6 | 12 | 7 |

- `prep-service` GET 9개: P01 ~ P05·P17·P20·P24·P26. 멱등 키 12개: P06·P07·P09 ~ P13·P18·P19·P21·P23·P25  
- 같은 일을 하는 경로가 두 이름으로 남은 것: 0건 (외부 시퀀스 9개에서 grep 확인, 7장)  
- 비슷해 보이지만 따로 둔 것: P12 몰아 체크(판 끝 전, 방법 "그때")와 P18 빈칸 메우기(판 끝 뒤, 방법 "판 끝에 메움")는  
  받는 조건과 남기는 방법 값이 달라 나눔. P22 정하기(처음 일수 고정)와 P23 미루기(미룬 횟수 늘어남)도 같음

---

## 7. 바뀐 이름과 확인 결과

**옛 이름 → 새 이름**

| 옛 경로 | 새 경로 | 고친 파일 |
|-------|-------|--------|
| `GET /api/prep/public/plan-settings` | 없앰 (화면 파일 기본값) | 01 |
| `GET /api/prep/plans/current` | `GET /api/prep/today` | 07, 09 |
| `PUT .../evening-reminder` {켬, 시각, 기기 토큰} | `PUT /members/me/notification-consent` {받음, 기기 토큰} + `PUT .../evening-reminder` {켬, 시각} | 02 |
| `POST /api/prep/plans` {…, 지난 판 번호, 멱등 키} | `POST /api/prep/plans` (`Idempotency-Key`) 공통 본문 | 01, 02, 09 |
| 09 "판 짜기 안내 조회" | `GET /api/prep/plan-guide` | 09 |
| `POST .../view-logs` (202) | `POST .../guide-views` (201 / 200) | 03 |
| `POST .../status-changes/bulk` | `POST .../containers/bulk-status-changes` | 05 |
| `GET /api/recipes/storage/common`, `/storage?refs=` | `/api/recipes/storage-guides/common`, `/storage-guides?refs=` | 04 |
| `GET /api/recipes/flavor-guide` | `GET /api/recipes/flavor-guides` | 06 |
| `GET /api/prep/challenges/{inviteCode}` | `GET /api/prep/challenge-invites/{inviteCode}` | 08 |
| `GET /api/prep/challenges/current/progress` | `GET /api/prep/challenges/{challengeId}/progress` | 08 |
| 토큰 갱신 (T5) | 토큰 갱신 (T16) | 05, 07, 08, 09 (03·04·06은 설명 글) |

**확인 결과 (2026-12-11 실행)**

| 항목 | 방법 | 결과 |
|-----|-----|-----|
| 문법 + 블록 짝 | `bash .temp/tools/check-puml.sh docs/design/sequence/outer/*.puml` | 9개 모두 PASS, 종료 코드 0 |
| UFR 56개 유지 | userstory.md의 UFR 56개를 하나씩 외부 시퀀스 9개에서 grep | 빠짐 0 |
| 옛 이름 남음 | `plans/current`, `view-logs`, `/public/`, `flavor-guide?`, `storage/common`, `status-changes/bulk`, `challenges/current`, `challenges/{inviteCode}` grep | 0건 |
| 경로 모음 | 외부 시퀀스의 `메서드 /api/...` 줄을 모아 중복 제거 | prep 27 · recipes 6 = 33 (4·5장과 같음) |

---

## 8. 내부 시퀀스·API 설계에 넘길 것

| 번호 | 내용 | 누가 | 언제 |
|-----|-----|-----|-----|
| 1 | P01 `today` 안 판 끝 판정 쓰기(같은 고유 키)를 내부 시퀀스에 그림 | 내부 시퀀스 담당 (05·07) | 내부 시퀀스 |
| 2 | `{containerId}` = 판 안 통 번호(1부터). 통을 줄일 때 어느 번호를 지우는지, 늘릴 때 번호 잇는 법 | 아키 | 데이터 설계 |
| 3 | P22 `PUT next-schedule`이 다른 값으로 다시 올 때 처리 (처음 정한 일수는 고정, 바꾸기는 P23) | 내부 시퀀스 담당 (09) | 내부 시퀀스 |
| 4 | R06·R05의 `version`이 현재 내용 버전과 다를 때 응답 (현재 내용 + 내용 버전 표시 권장) | 내부 시퀀스 담당 (04·06) | 내부 시퀀스 |
| 5 | P15를 한 번도 부르지 않은 사람이 P14 켬을 보낼 때 409 문구 | API 설계 담당 | API 설계 |
| 6 | 반 묶는 방법·챌린지 여는 사람 (P24가 바뀔 수 있음) | 사용자 팀 | v1.1 첫 묶음 전 (11주차 전) |
