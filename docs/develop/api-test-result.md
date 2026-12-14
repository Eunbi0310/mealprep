# API 테스트 결과

> 작성: 가디언 (QA) / 2026-12-14 / Phase 3 / Step 3 (1차 09:50, 2차 10:45)  
> 독자: 클로니, Phase 4 브라우저 시험, 데브-백(실패 수정)

## 요약

- **최종 (2차, 13장)**: 340줄 (본편 304 + 경계편 36) 모두 PASS, FAIL 0. 버그 B-1 ~ B-3 고침 확인,  
  결정 D-42 ~ D-47 결정대로 동작. pytest 741 passed (가디언 직접 실행). 아래 표와 1 ~ 12장은 1차 기록

| 항목 | 값 (1차) |  
|------|----|  
| 대상 API | 17개 (prep 16 + recipe 1), 빠짐 0·남음 0 |  
| 시험 줄 수 | 312줄 (본편 287 + 경계편 25) |  
| PASS / FAIL | 308 / 4 (PASS율 98.7%) |  
| 서버 버그 | 3건 (B-1 중간, B-2·B-3 낮음). FAIL 4줄 = B-1 재현 2줄 + B-2 1줄 + B-3 1줄 |  
| API별 정상(2xx) 호출 | 17개 모두 PASS |  
| 확인 필요 (명세·결정) | 6건 (8장) |

- PASS는 실제로 curl을 보내 받은 상태 코드·오류 이름·응답 본문(명세 스키마)·DB 값을 모두 맞춘 줄만 셈  
- 기대값은 API 명세(yaml)·dev-plan 결정(D-01 ~ D-41)·손계산에서 정함. 실패를 맞추려고 기대값을 바꾸지 않음  
- 시험 중 기대값을 고친 곳은 모두 "시험 쪽 잘못"이었던 경우뿐이며 9장에 까닭과 함께 적음

## 1. 테스트 환경

| 항목 | 값 |  
|------|----|  
| 시험 일시 | 본편 2026-12-14 09:50 KST, 경계편 09:54 KST (최종 실행. 앞선 연습 실행 3번은 결과에 넣지 않음) |  
| 백킹 서비스 | docker (이미 떠 있던 것 사용): postgres 18 `5432`, 진입점 흉내 nginx `8080`, Prism `4010`·`4011` |  
| 본편 백엔드 | `python tools/run-local.py start` → prep-service 8001·recipe-service 8000 (컴퓨터 시계) |  
| 경계편 백엔드 | prep-service 자리 8001에 `prep-service/tests/data/clock_harness.py serve 8001` (시험 시계) |  
| 호출 경로 | 모두 진입점 `http://127.0.0.1:8080` 경유. 서비스 포트 직접 호출은 보조 2줄(M8, R04 8000)뿐 |  
| 로그인 | `Authorization: Bearer dev-{sub}` → 진입점이 `X-Mealprep-User-Sub`로 덮어씀 (D-01). 시험 sub는 `qa-` 접두어 |  
| 호출 도구 | `curl` 하위 프로세스 (`prep-service/tests/data/api_runner.py`), 응답은 yaml 스키마로 jsonschema 검사 |  
| DB 확인 | `docker exec mealprep-postgres psql` (접속 값은 컨테이너 환경 변수, 화면·문서에 적지 않음) |

**시험 시계를 쓴 까닭 (경계편)**  
- 마지막 날 23:59·다음 날 00:00·확정 마감 08:00 앞뒤는 컴퓨터 시계로 만들 수 없음 (시험 시각 09:50)  
- 서버 코드는 그대로 두고 `create_app(clock=...)`·`build_morning_runner(..., clock)`의 시계 인자만 바꿔 끼움  
  (B56-8 데브-백 안내 방식). 시계는 파일(`QA_CLOCK_FILE`)에 적은 시각을 서버·워커가 함께 읽음  
- 가짜 날짜 2026-12-20 ~ 23을 씀. 시험 뒤 `job_records`(아침 작업 기록)는 시험 전 값으로 되돌림 (11장)

## 2. 빌드 사전 확인

Java·Gradle이 아니라서 가이드의 `./gradlew clean build`를 아래 명령으로 대신함.

| 명령 | 결과 |  
|------|------|  
| `python -m uv run pytest` (전체) | 685 passed, 22 warnings, 실패 0 (8분 50초) |  
| `python -m uv run ruff check .` | All checks passed (시험 자료 파일을 더한 뒤 다시 돌려도 통과) |  
| `python -m uv run ruff format --check .` | 168 files already formatted (시험 자료 포함) |  
| `pytest prep-service/tests --collect-only` | 475개 (시험 자료 파일은 pytest가 모으지 않음) |

## 3. API 목록 (컨트롤러 ↔ yaml ↔ dev-plan v1.0 17개 대조)

- 찾은 방법: `grep "@router\.\|add_api_route"` → prep 라우터 8개 파일 16경로, recipe 1경로  
- 대조 결과: dev-plan 1장 v1.0 17개와 같음 (빠짐 0). 컨트롤러에 v1.1·조건부 경로 없음 (남음 0)  
- v1.1 경로 6개를 불러 막혀 있는지도 봄: `GET /plans` 405, `PUT /plans/1/recipes`·`GET /challenges/1/progress` 404,  
  `GET /api/recipes`·`GET /api/recipes/rcp-001` 404 (표 "v1.1 경로")

| ID | 엔드포인트 | 메서드 | 설명 | 결과 | 정상 상태코드 | 시험 줄 | 비고 |  
|----|-----------|--------|------|------|---------|:--:|------|  
| P01 | /api/prep/today | GET | 오늘 화면 | PASS | 200 | 14 | 탈퇴 뒤·남의 sub 포함 |  
| P03 | /api/prep/plan-guide | GET | 판 짜기 안내 | PASS | 200 | 5 | 규칙 1·2·3 |  
| P04 | /api/prep/calendar | GET | 기록 달력 | PASS | 200 | 12 | 26주 경계 |  
| P05 | /api/prep/calendar/{date} | GET | 그날 기록 | PASS | 200 | 7 | |  
| P06 | /api/prep/plans | POST | 판 시작(+가입) | FAIL 1 | 201 | 48 | B-2 (sub 65자 500) |  
| P07 | /api/prep/plans/{planId}/my-menus | POST | 내 메뉴 | FAIL 1 | 201 | 21 | B-3 (판 번호 넘침 500) |  
| P09 | /api/prep/plans/{planId}/containers | POST | 만든 통 기록 | PASS | 201 | 23 | 0·1·28·29통 |  
| P10 | /api/prep/plans/{planId}/containers | PATCH | 통 수 고치기 | PASS | 200 | 17 | 번호 재사용 0 |  
| P11 | …/containers/{containerId}/status-changes | POST | 끼니 체크 | PASS | 200 | 47 + 경계 10 | 동시·늦은 체크 |  
| P15 | /api/prep/members/me/notification-consent | PUT | 알림 동의 | PASS | 200 | 11 | |  
| P16 | /api/prep/members/me | DELETE | 탈퇴 | PASS | 204 | 4 (+뒤 15) | |  
| P17 | /api/prep/plans/{planId}/review | GET | 판 돌아보기 | PASS | 200 | 6 | |  
| P18 | /api/prep/plans/{planId}/blank-fills | POST | 빈칸 메우기 | FAIL 1 | 200 | 19 + 경계 2 | B-1 (확정 값) |  
| P19 | /api/prep/plans/{planId}/reflection | POST | 까닭·양 답 | PASS | 201 | 18 | |  
| P20 | /api/prep/plans/{planId}/result | GET | 판 결과 | FAIL 1 | 200 | 10 + 경계 2 | B-1 (확정 값 DB 확인 줄) |  
| P22 | /api/prep/plans/{planId}/next-schedule | PUT | 다음 판 일정 | PASS | 200 | 15 | 0·1·60·61일 |  
| R04 | /api/recipes/storage-guides/common | GET | 공통 보관 안내 | PASS | 200 | 5 | 로그인 없이 |

- "결과"는 그 API 줄 가운데 FAIL이 있으면 FAIL. 정상 2xx 호출은 17개 모두 PASS  
- 응답 본문은 모든 2xx·4xx 줄에서 yaml `components/schemas`로 검사 (allOf 칸 포함, 명세에 없는 맨 위 칸도 어긋남으로 셈).  
  진입점이 직접 만든 401·405 본문(`{"message": ...}`)은 명세 모양이 아니라 검사하지 않음 (알려진 점)

## 4. 샘플 데이터

가이드 위치(`{service}/src/test/resources/data/`)는 Java 기준이라 Python 시험 폴더 `prep-service/tests/data/`로 정함.

| 파일 | 내용 |  
|------|------|  
| `seed.sql` | 회원 2명 `qa-seed-blank`(D-4 ~ D-2 진행 중 판, 1 먹음·2 못 먹음·3·4 빈칸, 내 메뉴 1)·`qa-seed-norecord`(통 기록 없는 판) |  
| `cleanup.sql` | `qa-` 회원·멱등 키·뒷정리 대기 지움 (알림 기록 먼저) |  
| `request/*.json` | 9개: 판 시작·내 메뉴·통 기록·통 수 고치기·통 상태·빈칸 메우기·까닭·다음 판 일정·알림 동의 |  
| `expected/*.json` | 손계산 2개: plan-result-all-checked·plan-result-seed-blank |  
| `api_runner.py` | curl 호출·yaml 스키마 검사·DB 조회·결과 기록 공통 도구 |  
| `scenario_main.py` | 본편 (컴퓨터 시계) 287줄 |  
| `scenario_clock.py` | 경계편 (시험 시계) 25줄 |  
| `clock_harness.py` | 시험 시계로 prep-service·아침 작업을 띄우는 실행기 |

- seed는 TRUNCATE가 아니라 `qa-seed-` 회원만 지우고 다시 넣음 (개발 DB `prep`에 다른 사람 자료가 있을 수 있음).  
  날짜는 실행한 날 기준 상대값. 두 번 연달아 넣어 같은 결과 확인 (멱등)  
- seed가 필요한 까닭: "지난 날에 시작해 그때 체크까지 한 판"은 API로 만들 수 없음 (지난 날 시작 판은 시작 시각이 지금이라  
  체크하면 바로 끝난 판이 됨). 그 밖의 시험 자료는 모두 API로 만듦  
- `request/*.json`의 `@D+n`·`@NOW`·`@MENU1`은 실행기가 그날 날짜·지금·받은 번호로 바꿈

**다시 돌리는 법 (뿌리에서)**

```bash
python tools/run-local.py start
docker exec -i mealprep-postgres sh -c 'psql -U "$POSTGRES_USER" -d prep' < prep-service/tests/data/seed.sql
python -m uv run --package mealprep-prep python prep-service/tests/data/scenario_main.py {결과 폴더}
# 경계편: prep-service만 끄고 시험 시계로 다시 띄움 → job_records 값을 먼저 저장해 둘 것
python tools/run-local.py stop prep-service
QA_CLOCK_FILE={파일} python -m uv run --package mealprep-prep python prep-service/tests/data/clock_harness.py serve 8001
QA_CLOCK_FILE={파일} python -m uv run --package mealprep-prep python prep-service/tests/data/scenario_clock.py {결과 폴더}
docker exec -i mealprep-postgres sh -c 'psql -U "$POSTGRES_USER" -d prep' < prep-service/tests/data/cleanup.sql
```

## 5. 대표 요청 (API마다 정상 1건, 실제 보낸 모양)

```bash
H='Authorization: Bearer dev-qa-a'; G=http://127.0.0.1:8080
curl -X POST $G/api/prep/plans -H "$H" -H 'Idempotency-Key: qa-start-a-0001-0000' \
  -H 'Content-Type: application/json' -d @prep-service/tests/data/request/start-plan.json   # P06 → 201
curl $G/api/prep/plan-guide -H "$H"                                                      # P03 → 200
curl -X POST $G/api/prep/plans/{A}/my-menus -H "$H" -H 'Idempotency-Key: …' -d '{"name":"  김치볶음밥  "}'  # P07
curl -X POST $G/api/prep/plans/{A}/containers -H "$H" -H 'Idempotency-Key: …' -d @…/record-containers.json   # P09
curl -X PATCH $G/api/prep/plans/{A}/containers -H "$H" -H 'Idempotency-Key: …' -d '{"containerCount":5}'    # P10
curl -X POST $G/api/prep/plans/{A}/containers/1/status-changes -H "$H" -H 'Idempotency-Key: …' \
  -d '{"newStatus":"EATEN","method":"AT_THE_TIME","pressedAt":"2026-12-14T09:50:20+09:00"}'   # P11 → 200
curl "$G/api/prep/calendar?from=2026-12-07&to=2026-12-21" -H "$H"                            # P04
curl $G/api/prep/calendar/2026-12-14 -H "$H"                                                 # P05
curl $G/api/prep/today -H "$H"                                                               # P01
curl $G/api/prep/plans/{A}/review -H "$H"                                                    # P17
curl -X POST $G/api/prep/plans/{S}/blank-fills -H "$H" -H 'Idempotency-Key: …' -d @…/fill-blanks.json  # P18
curl -X POST $G/api/prep/plans/{A}/reflection -H "$H" -H 'Idempotency-Key: …' -d '{"sameReasonForAll":"SCHEDULE"}'
curl $G/api/prep/plans/{A}/result -H "$H"                                                    # P20
curl -X PUT $G/api/prep/plans/{S}/next-schedule -H "$H" -d '{"days":7}'                      # P22
curl -X PUT $G/api/prep/members/me/notification-consent -H "$H" -d @…/set-notification-consent.json  # P15
curl -X DELETE $G/api/prep/members/me -H 'Authorization: Bearer dev-qa-d'                    # P16 → 204
curl $G/api/recipes/storage-guides/common                                                     # R04 → 200 (토큰 없이)
```

P20 실제 응답 (qa-a 판, 손계산 6장 1번과 같음)

```json
{"planId":48,"noContainerRecord":false,"mealDates":["2026-12-14","2026-12-15","2026-12-16"],
 "menus":[{"kind":"MY_MENU","recipeId":null,"recipeVersion":null,"name":"가가가가가가가가가가가가가가가가가가가가","myMenuId":23},
          {"kind":"MY_MENU","recipeId":null,"recipeVersion":null,"name":"김치볶음밥","myMenuId":24}],
 "numbers":{"madeCount":5,"eatenCount":3,"notEatenCount":1,"safeDiscardCount":1,"blankCount":0,"completionRate":0.6},
 "cheerMessageType":"EATEN_FIRST","eatOutCostWon":28500,"lunchPriceWon":9500,"personalStandard":null,
 "nextSchedule":{"defaultDays":7,"scheduledDate":null,"firstDays":null},"challengeCompleted":null}
```

## 6. 손계산 대조 (완료율 = 먹은 통 ÷ 만든 통)

| 번호 | 판 | 통 상태 (최신) | 손계산 | 서버 (P20 화면) | 확정 값 (DB) | 판정 |  
|:--:|------|------|------|------|------|:--:|  
| 1 | qa-a (모든 통 체크로 끝) | 1 먹음·2 못 먹음·3 버림·4 먹음·6 먹음 (5 지움) | 3 ÷ 5 = 0.6, 28,500원 | 0.6, 28,500 | - | PASS |  
| 2 | qa-b (1통) | 1 먹음 | 1 ÷ 1 = 1.0, 9,500원, ALL_EATEN | 1.0, 9,500 | - | PASS |  
| 3 | qa-seed-blank | 1 먹음·2 못 먹음·3 늦은 먹음·4 메움 먹음 | 화면 3 ÷ 4 = 0.75 / 확정 2 ÷ 4 | 0.75 | 3 ÷ 4 | B-1 |  
| 4 | qa-seed-norecord | 통 기록 없음 | 만든 0 → null, 사 먹었다면 null | null, null | - | PASS |  
| 5 | t1 (23:59 누름, 07:59 도착) | 1·2 먹음 | 확정·최신 2 ÷ 2 = 1.0 | 1.0 | 2 ÷ 2 | PASS |  
| 6 | t3 (마감 뒤 늦은 체크 + 메우기) | 1 늦은 먹음·2 메움 못 먹음 | 화면 1 ÷ 2 / 확정 0 ÷ 2 | 0.5 | 1 ÷ 2 | B-1 |  
| 7 | t6 (작업이 마침, 모두 먹음 메움) | 1·2 메움 먹음 | 확정·최신 2 ÷ 2 | - | 2 ÷ 2 | PASS |

- B-1 줄(3·6번)은 화면 값 PASS, 확정 값 FAIL

- 늦은 체크 규칙 (yaml P11 규칙 2, D-35): 누른 시각 ≤ 판 끝 시각이면 받음. 확정 마감(판 끝 뒤 첫 08:00 KST) 전 도착은  
  확정·최신 모두, 뒤 도착은 최신만 (`lateCheck: true`). 시험 결과 23:59:59 누름·00:00:00 도착 false, 07:59 도착 false,  
  08:00:00 정각 도착 true, 08:01 도착 true, 00:00:01 누름 409 `PLAN_ENDED` — 모두 규칙대로  
- 다음 판 통 수 (P19 → P03): 2번 "너무 많았음" → 4 - 1 = 3통, 1통 다 먹고 "모자랐음" → 1 + 1 = 2통·P03 규칙 3·기준 2  
  (+1 두 번 안 함, D-36), 모두 손계산과 같음

## 7. 버그 목록 (서버 코드는 고치지 않음, 데브-백 확인 요청)

### B-1 (중간) 빈칸 메우기(P18)가 확정 마감 뒤 늦은 체크까지 확정 값에 넣음

- 영향: 회사 지표(확정 완료율)가 늘어남. 화면 숫자(최신 값)는 맞음. 핵심 지표 "밀프렙 소비 완료율" 집계가 틀어짐  
- 기대 (yaml P18 "확정 값 = 판 마쳐짐 때 값 + 판 끝 빈칸 메우기", D-35·D-39): 마감 뒤 늦은 체크는 확정 값에 안 듦  
- 원인 추정: `plan/domain/plan_result.py` `PlanResult.recount_with_fill()`이 지금 통 상태 전체로 확정 값을 다시 셈  
  (`self.confirmed = ResultNumbers.count(plan.containers)`). 그래서 늦은 체크(최신만)·P19 "상함이 보임" 바뀜(최신만, D-39)이  
  메우기 순간 확정 값으로 옮겨감 (P19 갈래는 코드로 본 추정, 시험 안 함). 판 끝 확정 값에 "메운 통만" 더하는 식이 필요해 보임  
- 재현 1 (본편 M212·M214·M228·M232, 컴퓨터 시계, seed 사용)

```bash
# seed.sql 넣은 뒤 (qa-seed-blank: 1 먹음·2 못 먹음·3·4 빈칸, 판 끝 D-1 00:00, 확정 마감 D-1 08:00)
curl $G/api/prep/today -H 'Authorization: Bearer dev-qa-seed-blank'          # 판 끝 → 확정·최신 먹음 1·빈칸 2
curl -X POST $G/api/prep/plans/{S}/containers/3/status-changes -H '…qa-seed-blank' \
  -H 'Idempotency-Key: qa-x-0001-0000' \
  -d '{"newStatus":"EATEN","method":"AT_THE_TIME","pressedAt":"{D-2}T23:59:00+09:00"}'   # lateCheck true
#   → DB 확정 먹음 1·빈칸 2 / 최신 먹음 2·빈칸 1 (여기까지 맞음)
curl -X POST $G/api/prep/plans/{S}/blank-fills -H '…qa-seed-blank' -H 'Idempotency-Key: qa-x-0002-0000' \
  -d '{"fills":[{"containerId":1,"newStatus":"NOT_EATEN"},{"containerId":4,"newStatus":"EATEN"}]}'
#   → results 1 SKIPPED_ALREADY_DECIDED·4 FILLED (화면 값은 맞음)
# 기대 DB plan_results.confirmed_numbers: eaten 2·blank 1 / 실제: eaten 3·blank 0
```

- 재현 2 (경계편 C20 ~ C22, 시험 시계): t3 판 끝 12-22 00:00 → 08:01에 22:00 누른 1번 먹음 도착(`lateCheck: true`, 확정 먹음 0·  
  빈칸 2 그대로 확인) → P18 2번 못 먹음 → 기대 확정 먹음 0·빈칸 1 / 실제 먹음 1·빈칸 0

### B-2 (낮음) sub 65 ~ 128자면 P06이 500 `INTERNAL_ERROR`

- 진입점 흉내는 sub 1 ~ 128자를 통과시키는데 DB `idempotency_records.owner_sub`·`members.sub`는 64자.  
  `shared/idempotency.py` 160줄 → `shared/db.py` 189줄 insert에서 psycopg `DataError` → 500  
- 운영 Cognito sub는 36자라 실제로 나기 어려움. 그래도 머리글 값 길이를 `CurrentUserDependency`에서 막으면(401) 500이 사라짐  
- 재현 (M62)

```bash
curl -X POST $G/api/prep/plans -H "Authorization: Bearer dev-qa-$(printf 'x%.0s' {1..62})" \
  -H 'Idempotency-Key: qa-long-0001-0000' -H 'Content-Type: application/json' \
  -d @prep-service/tests/data/request/start-plan.json
```

- 기대: 4xx (401 또는 400) / 실제: 500 `{"code":"INTERNAL_ERROR",...}`

### B-3 (낮음) 판 번호가 int64를 넘으면 500 `INTERNAL_ERROR`

- `PlanIdPath`는 `ge=1`만 봄. `99999999999999999999` 같은 값이 DB 조회(`plan_repository.py` 206줄 `lock`)까지 가서 `DataError` → 500  
- 명세 PlanId는 `format: int64`. 같은 줄의 통 번호 int32 넘음(`2147483648`)은 404 `CONTAINER_NOT_FOUND`로 막힘 (M145)  
- 재현 (M89)

```bash
curl -X POST $G/api/prep/plans/99999999999999999999/my-menus -H 'Authorization: Bearer dev-qa-a' \
  -H 'Idempotency-Key: qa-big-0001-0000' -H 'Content-Type: application/json' -d '{"name":"x"}'
```

- 기대: 400 `VALIDATION_ERROR` (또는 404 `PLAN_NOT_FOUND`) / 실제: 500. `planId`를 받는 다른 GET·PUT 경로도 같은 길을 탈 것으로  
  보이나 P07만 실제로 불러 봄

## 8. 확인 필요 (버그로 세지 않음, 명세·결정 대상)

- 2차: 6건 모두 아키 결정(dev-plan D-42 ~ D-47)으로 닫힘. 1 → D-42, 2 → D-43, 3 → D-44(그대로), 4 → D-45, 5 → D-46,  
  6 → D-47. 결정대로 동작하는지는 13-4장

1. P03 회원 없음 401 `MEMBER_NOT_FOUND` (M70): 지금 동작 기준으로 PASS. 데브-프론트 제안 "200 + 규칙 1"은 아키 판단 대상  
2. 탈퇴 뒤 남은 토큰으로 P06을 부르면 새 회원으로 가입됨 (동의 없으면 400 `CONSENT_REQUIRED`, 있으면 201). 나머지 15개는 401·204로  
   명세대로. 명세 "처음 보는 sub면 회원을 만듦"과 맞으나, 운영에서 Cognito 계정이 지워진 뒤 남은 접근 토큰(최대 1시간)으로  
   다시 가입되는 것이 괜찮은지 확인 필요  
3. P22 처음 값이 이어 하기 판정을 고정함: 처음 1일로 정했다가 7일로 바꾸면 `firstDays` 1이 남아, 3일 뒤 새 판이  
   `RETURNED_AFTER_REST`(쉬고 돌아옴)로 저장됨. 명세 "처음 정한 일수 고정"대로지만 사용자 뜻과 다를 수 있음  
4. P22 1일이면 예정일이 이미 지난 날이 됨 (마친 날 D-2 + 1 = D-1). 지난 예정일 판을 그대로 둘지  
5. 달력(P04·P05)에 판 끝 빈칸 메우기(P18)가 "메운 날(오늘)"의 기록으로 잡힘 (qa-seed-blank: 12-14가 기록 날로 나옴).  
   먹을 날이 아닌 날에 지난 판 통이 보임. 늦은 체크는 누른 날(12-12)로 잡힘  
6. 아침 작업은 같은 날 두 번 돌면 건너뛰지 않고 단계가 0건으로 끝남 (잠금은 겹친 실행만 막음). dev-plan TC-034 "두 번째 건너뜀"은  
   결과(알림·판 끝 0건)로는 맞음. 표현을 "건너뜀"으로 둘지

## 9. 시험 쪽 잘못으로 기대값·순서를 고친 것 (서버와 무관)

| 처음 기대 | 고친 까닭 |  
|------|------|  
| P04 기간 없이 200 | yaml에서 `from`·`to`가 필수 → 400 `VALIDATION_ERROR`가 맞음. 기간 없는 호출들에 기간을 붙임 |  
| P11 "오늘 00:00:01에 누른 옛 체크"는 바뀜 없음 | 판 시작보다 이른 누른 시각은 받은 시각으로 바꿈 (B34-7 6번) → 시작 1초 뒤로 다시 시험 |  
| P10 체크 4통 판을 4통으로 줄이면 409 | 안 정함 통(2번)이 있어 지울 수 있음 → 200이 맞음. 시험 흐름이 깨져 qa-e 28 → 27 시험으로 바꿈 |  
| P19 없는 통 404 | yaml P19의 404는 판 없음뿐, 물을 수 없는 통은 400 `NOT_ASKABLE_CONTAINER` |  
| 이어 하기 CONTINUED | 처음 정한 일수 1일 고정이라 `RETURNED_AFTER_REST`가 규칙대로 (8장 3번) |  
| 같은 날 두 번째 아침 작업 "건너뜀" | 잠금은 겹친 실행만 막음 (8장 6번). 0건 처리로 기대를 바꿈 |

- 첫 연습 실행에서 실행기의 허용 칸 검사가 allOf를 못 따라가 "명세에 없는 칸"을 잘못 냈음 → 실행기를 고친 뒤 다시 돌림  
- 경계편 첫 실행은 워커를 부르는 명령이 틀려(`python -m uv` 없음) 작업 줄이 깨짐 → 고치고 처음부터 다시 돌림

## 10. 확인 못 한 것

- 운영 Cognito·FCM·S3 실제 호출 (키 없음). 탈퇴 Cognito 지우기 실패 갈래(TC-006)·FCM 못 닿음 갈래는 API로 못 만듦  
- 진입점 운영 429 `TOO_MANY_REQUESTS` (로컬 흉내에 속도 제한 없음), recipe 503 `CONTENT_UNAVAILABLE`(내용 파일을 치워야 함,  
  공유 파일이라 안 건드림)  
- 비행기 모드 보낼 목록 3건 차례 전송(TC-024)·24시간 못 보냄(TC-026)은 화면 몫 → Phase 4 브라우저 시험  
- 아침 작업의 알림 보내기(TC-034·035)는 이번에 다시 보지 않음 (B56-6에서 데브-백이 확인). 작업은 판 끝 단계 위주로 봄  
- 앱 P01·P17과 아침 작업 동시 판 끝(C25)은 워커가 `uv` 없이 떠도 시작에 1 ~ 2초 걸려 실제로 겹쳤는지 장담 못 함  
  (결과 1개·상태 맞음만 확인). 앱끼리 동시 3번은 본편에서 확인 (판 결과 1개)  
- 경계편은 시험 시계를 쓴 prep-service라 "컴퓨터 시계 그대로"의 운영과 시계만 다름  
- 시험 자료 파일은 최종 실행 뒤 `ruff format`으로 줄만 바꿈 (문법 트리 같음, 손으로 바꾼 곳은 주석 1줄·SQL 글 이어 붙이기 1곳).  
  바꾼 뒤 다시 돌리지는 않음

## 11. 시험 자료 정리와 서비스 끄기

- `cleanup.sql` 실행 뒤 `qa-` 회원 0·멱등 키 0·뒷정리 대기 0, 표 전체 회원 0·판 0·멱등 키 0·알림 기록 0·예약 0 확인  
- `job_records` MORNING을 시험 전 값(마지막 성공 2026-12-14 00:29 UTC, 판 끝 1건)으로 되돌림, 시험 전 저장 값과 diff 0  
- 끈 것: 시험 시계 prep-service(내가 띄운 PID 2개), `run-local.py stop recipe-service`. 본편 prep-service는 경계편 전에  
  `run-local.py stop prep-service`로 끔. 마지막 `run-local.py status` 두 서비스 모두 꺼짐  
- docker 백킹 서비스(postgres·진입점·Prism)는 처음부터 떠 있던 것이라 그대로 둠

## 12. 테스트 상세 (1차)

- 2차 상세는 13-7장. 2차에서 줄이 늘어 M 번호가 1차와 다름 (대응은 13-3장)

- 번호 M은 본편, C는 경계편. 요청 요약 "DB"·"DB·작업" 줄은 HTTP 응답이 아니라 DB·작업 결과 확인이라 기대·실제를 200으로 둠  
- 메모가 길면 줄 끝을 "…"로 줄임. 실패 줄의 온전한 내용은 7장

#### 인증

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M1 | 토큰 없음 | GET /today, Authorization 없음 | 401 | 401 | PASS | 진입점 본문 {message}만 (명세 모양 아님, 알려진 점) |  
| M2 | dev- 아닌 토큰 | Bearer abc.def.ghi | 401 | 401 | PASS |  |  
| M3 | sub 빈 dev 토큰 | Bearer dev- | 401 | 401 | PASS |  |  
| M4 | sub 129자 | Bearer dev-(129자) | 401 | 401 | PASS |  |  
| M5 | sub에 빈칸 | Bearer dev-qa bad | 401 | 401 | PASS |  |  
| M6 | Basic 방식 | Basic qa-a | 401 | 401 | PASS |  |  
| M8 | 서비스 직접(보조) 머리글 없음 | GET 8001/today | 401 UNAUTHORIZED | 401 UNAUTHORIZED | PASS |  |  
| M9 | CORS 사전 요청 | OPTIONS, Origin localhost:3000 | 204 | 204 | PASS |  |

#### 위조 머리글

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M65 | X-Mealprep-User-Sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M66 | x-mealprep-user-sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M67 | X_Mealprep_User_Sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M68 | 토큰 없이 머리글만 | X-Mealprep-User-Sub: qa-a | 401 | 401 | PASS |  |  
| M69 | 그룹 머리글 위조 | X-Mealprep-User-Groups: admin | 200 | 200 | PASS |  |

#### v1.1 경로

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M10 | listEndedPlans 토큰 없음 | GET /plans | 401 | 401 | PASS |  |  
| M11 | listEndedPlans 안 만듦 | GET /plans | 405 | 405 METHOD_NOT_ALLOWED | PASS | v1.0 범위 밖(D-03), 서비스가 405로 막음 |  
| M12 | confirmPlanRecipes 안 만듦 | PUT /plans/1/recipes | 404 | 404 ROUTE_NOT_FOUND | PASS |  |  
| M13 | getChallengeProgress 안 만듦 | GET /challenges/1/progress | 404 | 404 ROUTE_NOT_FOUND | PASS |  |  
| M18 | listRecipes 안 만듦 | GET /api/recipes | 404 | 404 RECIPE_NOT_FOUND | PASS |  |  
| M19 | getRecipe 안 만듦 | GET /api/recipes/rcp-001 | 404 | 404 RECIPE_NOT_FOUND | PASS |  |

#### R04

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M14 | 로그인 없이 | GET /api/recipes/storage-guides/common | 200 | 200 | PASS |  |  
| M15 | 토큰·위조 머리글 붙여도 같음 | Bearer + X-Mealprep-User-Sub | 200 | 200 | PASS |  |  
| M16 | POST | POST 같은 경로 | 405 | 405 | PASS | 진입점이 GET·HEAD만 받음 |  
| M17 | 모르는 질의 붙임 | ?refs=abc&x=1 | 200 | 200 | PASS |  |  
| M20 | 서비스 직접(보조) | GET 8000 | 200 | 200 | PASS |  |

#### P01

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M7 | 회원 없음 | GET /today, sub qa-nobody | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M155 | 진행 중 | qa-a | 200 | 200 | PASS |  |  
| M156 | 먹을 날 뒤섞어 보낸 판 | qa-b | 200 | 200 | PASS |  |  
| M157 | 통 기록 전 | qa-g | 200 | 200 | PASS |  |  
| M184 | 모든 통 체크 → 판 마침 | qa-a | 200 | 200 | PASS |  |  
| M185 | 끝난 판 P01 동시 3번 |  | 200 | 200 | PASS |  |  
| M207 | 1통 다 먹음 → 판 마침(먹을 날 남았어도) | qa-b | 200 | 200 | PASS |  |  
| M212 | 마지막 날 다음 날 0시 지남 → 판 마침 | qa-seed-blank | 200 | 200 | PASS |  |  
| M213 | 끝 시각 = 마지막 날 다음 날 00:00 | DB | 200 | 200 | PASS | ended_at 2026-12-13 00:00 KST |  
| M260 | 새 판 통 기록 전 + 지난 판 |  | 200 | 200 | PASS |  |  
| M272 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P03

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M70 | 회원 없음(가입 전) | GET /plan-guide | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS | 지금 동작 기준. 데브-프론트 제안(200… |  
| M71 | 첫 판 진행 중 | qa-a | 200 | 200 | PASS |  |  
| M206 | 끝난 뒤 나만의 기준 | qa-a | 200 | 200 | PASS |  |  
| M209 | 모자랐음 뒤 안내 | qa-b | 200 | 200 | PASS |  |  
| M273 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P04

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M158 | 기간 없이(from·to 필수) | qa-a | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M159 | 지난주  ~  다음 주 | qa-a | 200 | 200 | PASS |  |  
| M160 | 26주 경계 182일 | from 2026-06-16 to 2026-12-14 | 200 | 200 | PASS |  |  
| M161 | 183일 | from 2026-06-15 | 400 | 400 OUT_OF_RANGE | PASS |  |  
| M162 | from이 to보다 늦음 |  | 400 | 400 VALIDATION_ERROR | PASS |  |  
| M163 | 없는 날짜 | from 2026-13-01 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M164 | from만 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M165 | 하루 | from=to | 200 | 200 | PASS |  |  
| M166 | 기록 없는 회원 | qa-g | 200 | 200 | PASS |  |  
| M167 | 회원 없음 |  | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M261 | 지난 판 기록 날 | qa-seed-blank | 200 | 200 | PASS | 늦은 체크(3번, 누른 날 D-2)·메우기(4번)가 어느 날에 잡히는지 기록 |  
| M274 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P05

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M168 | 오늘 기록 | qa-a | 200 | 200 | PASS | 되돌린 2번은 빠짐 |  
| M169 | 남의 기록 안 보임 | qa-g | 200 | 200 | PASS |  |  
| M170 | 기록 없는 날 | 30일 전 | 200 | 200 | PASS |  |  
| M171 | 날짜 모양 틀림 2027-02-30 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M172 | 날짜 모양 틀림 abc |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M173 | 날짜 모양 틀림 20261214 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M275 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P06

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M21 | 멱등 키 없음 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M22 | 멱등 키 7자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M23 | 멱등 키 65자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M24 | 멱등 키 밑줄·느낌표 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M25 | 첫 가입 동의 없음 | POST /plans | 400 CONSENT_REQUIRED | 400 CONSENT_REQUIRED | PASS |  |  
| M26 | 14세 확인 false | POST /plans | 400 | 400 CONSENT_REQUIRED | PASS | code CONSENT_REQUIRED (형식·범위 어느 쪽이든 400) |  
| M27 | 처리방침 판 빈 글 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M28 | 처리방침 판 21자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M29 | 먹을 날 0개 | POST /plans | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE (형식·범위 어느 쪽이든 400) |  
| M30 | 먹을 날 15개 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M31 | 먹을 날 겹침 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M32 | 없는 날짜 13월 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M33 | 없는 날짜 2/30 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M34 | 날짜를 숫자로 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M35 | 날짜 모양 2026/12/14 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M36 | 확정 통 수 0 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M37 | 확정 통 수 29 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M38 | 확정 통 수 -1 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M39 | 확정 통 수 2.5 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M40 | 확정 통 수 3.0 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M41 | 확정 통 수 글자 "3" | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M42 | 확정 통 수 null | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M43 | 확정 통 수 빠짐 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M44 | 제안 통 수 29 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M45 | 안내 규칙 0 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M46 | 안내 규칙 6 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M47 | 1통 지름길 true (v1.1) | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M48 | 모르는 칸 memo | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M49 | JSON 깨짐 | 본문 '{"mealDates": [' | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M50 | 본문 없음 | 빈 본문 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M51 | 본문이 목록 | [] | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M52 | 400 뒤 회원 안 생김 | DB members qa-a | 200 | 200 | PASS | 회원 0명 |  
| M53 | 정상 첫 판(오늘  ~  모레, 3통) | fixture start-plan.json | 201 | 201 | PASS |  |  
| M54 | 같은 키 다시 | 같은 키·같은 본문 | 200 | 200 | PASS |  |  
| M55 | 같은 키·다른 본문 | 같은 키, 먹을 날 1개 | 200 | 200 | PASS | 처음 결과를 돌려줌(새 판 안 만듦) |  
| M56 | 진행 중 판 있는데 다른 키 | 다른 키 | 409 PLAN_IN_PROGRESS_EXISTS | 409 PLAN_IN_PROGRESS_EXISTS | PASS |  |  
| M57 | 남이 쓴 멱등 키를 다른 회원이 씀 | qa-i, qa-a 첫 판 키 | 201 | 201 | PASS |  |  
| M58 | qa-a 판 수 | DB | 200 | 200 | PASS | 판 1개 |  
| M59 | 먹을 날 차례 뒤섞임·띄엄띄엄(내일·사흘 뒤) | qa-b [D+3, D+1], 1통 | 201 | 201 | PASS |  |  
| M60 | 경계 최대: 14일·28통 | qa-e | 201 | 201 | PASS |  |  
| M61 | 경계 최소: 1일·1통 | qa-g | 201 | 201 | PASS |  |  
| M62 | sub 65자(진입점은 128자까지 통과) | Bearer dev-(65자) | 400 | 500 INTERNAL_ERROR | FAIL | 실제 500 INTERNAL_ERROR. 회원 칸 s… |  
| M63 | 새 회원 동시 2번(다른 키) | qa-f 동시 | 201 | 201 | PASS | 코드 PLAN_IN_PROGRESS_EXISTS,None |  
| M64 | 새 회원 동시 2번(같은 키) | qa-h 동시 | 200 | 200 | PASS | 코드 None,None |  
| M256 | 끝난 판 뒤 다음 판 | qa-seed-blank | 201 | 201 | PASS |  |  
| M257 | 이어 하기 판정(처음 정한 1일 넘김) | DB plans.continuation | 200 | 200 | PASS |  |  
| M286 | 탈퇴 뒤(동의 없이) | qa-d | 400 CONSENT_REQUIRED | 400 CONSENT_REQUIRED | PASS | 회원 없음과 같게 첫 가입으로 봄 → 401 아님 (명세 '… |  
| M287 | 탈퇴 뒤(동의 붙임) | qa-d | 201 | 201 | PASS | 남은 토큰으로 다시 가입됨. 운영은 Cognito 계정이 지워져 토큰 갱신 불가 (확인 필요) |

#### P07

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M72 | 이름 빈 글 | POST /plans/{A}/my-menus {"name": ""} | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M73 | 이름 빈칸만 | POST /plans/{A}/my-menus {"name": "   "} | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M74 | 이름 21자 | POST /plans/{A}/my-menus {"name": "가가가가가가가가가가가가가가가가… | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS | |  
| M75 | 이름 숫자 | POST /plans/{A}/my-menus {"name": 123} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M76 | 이름 null | POST /plans/{A}/my-menus {"name": null} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M77 | 이름 빠짐 | POST /plans/{A}/my-menus {} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M78 | 건강 정보 칸 붙임 | POST /plans/{A}/my-menus {"name": "볶음밥"… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | |  
| M79 | 이름 20자(경계) | 20자 | 201 | 201 | PASS |  |  
| M80 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M81 | 앞뒤 빈칸 다듬기 | fixture add-my-menu.json '  김치볶음밥  ' | 201 | 201 | PASS |  |  
| M82 | 빈칸 빼면 20자(앞뒤 빈칸 포함 22자) | ' 나x20 ' | 201 | 201 | PASS |  |  
| M83 | 그림 글자 포함 | '🍱도시락' | 201 | 201 | PASS |  |  
| M84 | 멱등 키 없음 | 키 없음 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M85 | 남의 판 | qa-a → qa-b 판 | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M86 | 없는 판 | planId 999999999 | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M87 | 판 번호 0 | planId 0 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M88 | 판 번호 글자 | planId abc | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M89 | 판 번호 int64 넘음 | planId 20자리 | 400 | 500 INTERNAL_ERROR | FAIL | 실제 500 INTERNAL_ERROR. 500만 아니면 됨 |  
| M90 | qa-b 자기 판 | qa-b | 201 | 201 | PASS |  |  
| M188 | 끝난 판 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M276 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P09

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M91 | 통 수 0·빈 목록 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M92 | 통 수 29 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M93 | 통 수와 목록 수 다름(3 vs 2) | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M94 | 통 번호 겹침 1,1,2 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M95 | 통 번호 빠짐 1,2,4 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M96 | 통 번호 0 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M97 | 먹을 날 순서 4(판은 3일) | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M98 | 먹을 날 순서 0 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M99 | 남의 판 내 메뉴 번호 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M100 | 없는 내 메뉴 번호 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M101 | 레시피 메뉴(v1.1) | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M102 | 통 수 글자 "3" | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M103 | 통 수 2.5 | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M104 | 통 수 빠짐 | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M105 | 400 뒤 통 0개 | DB | 200 | 200 | PASS | 통 0 |  
| M106 | 정상 3통(내 메뉴 2개) | fixture record-containers.json | 201 | 201 | PASS |  |  
| M107 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M108 | 다른 키 다시(다른 기기) | 다른 키 | 409 CONTAINERS_ALREADY_RECORDED | 409 CONTAINERS_ALREADY_RECORDED | PASS |  |  
| M109 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M110 | 경계 최소 1통(먹을 날 2일 판) | qa-b | 201 | 201 | PASS |  |  
| M111 | 경계 최대 28통(14일) | qa-e | 201 | 201 | PASS |  |  
| M266 | 끝난 판에 통 기록 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M277 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P10

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M112 | 통 기록 전 판 | qa-g | 409 CONTAINERS_NOT_RECORDED | 409 CONTAINERS_NOT_RECORDED | PASS |  |  
| M113 | 0통 | PATCH /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M114 | 29통 | PATCH /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M115 | 글자 "4" | PATCH /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M116 | 빈 본문 | PATCH /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M117 | 멱등 키 없음 | 키 없음 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M118 | 같은 통 수 | 3 → 3 | 200 | 200 | PASS |  |  
| M119 | 늘림 3 → 5 | fixture adjust-container-count.json | 200 | 200 | PASS |  |  
| M120 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M121 | 줄임 5 → 4 | 큰 번호부터 지움 | 200 | 200 | PASS |  |  
| M122 | 다시 늘림 4 → 5 | 지운 5번 재사용 안 함 | 200 | 200 | PASS |  |  
| M123 | 28통 판에서 29 | qa-e | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M124 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M153 | 체크한 통보다 적게(체크 4 → 2통) | 1E·3D·4E·6E 체크됨 | 409 BELOW_CHECKED_COUNT | 409 BELOW_CHECKED_COUNT | PASS |  |  
| M154 | 줄일 때 체크한 통은 남김 | qa-e 28번 체크 뒤 28 → 27 | 200 | 200 | PASS |  |  
| M189 | 끝난 판 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M278 | 탈퇴 뒤 | PATCH qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P11

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M125 | 1번 먹음(제때) | fixture change-container-status.json 모양 | 200 | 200 | PASS |  |  
| M126 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M127 | 다른 키 같은 상태(두 번 누름) | 다른 키 | 200 | 200 | PASS |  |  
| M128 | 더 이른 누른 시각(뒤늦게 도착한 옛 체크) | 1번 NOT_EATEN, 판 시작 1초 뒤 2026-12-14T09:50:18+09:00 | 200 | 200 | PASS |  |  
| M129 | 2번 못 먹음 |  | 200 | 200 | PASS |  |  
| M130 | 3번 상해서 버림 |  | 200 | 200 | PASS |  |  
| M131 | 2번 되돌리기 | UNDECIDED·CORRECTION | 200 | 200 | PASS |  |  
| M132 | 미래 누른 시각(내일 12:00) | 4번 | 200 | 200 | PASS |  |  
| M133 | 새 상태 ATE | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M134 | 새 상태 소문자 eaten | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M135 | 방법 LATER | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M136 | 방법 PLAN_END_FILL(서버 전용) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M137 | 누른 시각 시간대 없음 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M138 | 누른 시각 숫자 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M139 | 누른 시각 날짜만 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M140 | 바꿔 먹음 true(v1.1) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M141 | 연 안내 번호(v1.1) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M142 | 모르는 칸 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M143 | 새 상태 빠짐 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M144 | 멱등 키 없음 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M145 | 통 번호 int32 넘음 | containerId 2147483648 | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS | 500이 아니… |  
| M146 | 없는 통 999 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M147 | 지운 통 5 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M148 | 통 번호 0 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M149 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M150 | 통 기록 전 판 | qa-g | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M151 | 같은 통 동시 3번(다른 키) | 6번 먹음 × 3 | 200 | 200 | PASS |  |  
| M152 | 같은 키 동시 3번 | qa-b 1번 | 200 | 200 | PASS |  |  
| M179 | 마지막 남은 통 체크 | 2번 먹음 | 200 | 200 | PASS |  |  
| M180 | 모든 통 체크 뒤 제때 다른 상태 | 2번 NOT_EATEN AT_TH… | 409 ALL_CONTAINERS_CHECKED | 409 ALL_CONTAINERS_CHECKED | PASS | |  
| M181 | 모든 통 체크 뒤 고치기 | 2번 NOT_EATEN CORRECTION | 200 | 200 | PASS |  |  
| M182 | 마지막 통 직후 되돌리기 | 2번 UNDECIDED (판 아직 안 끝남) | 200 | 200 | PASS |  |  
| M183 | 다시 못 먹음 |  | 200 | 200 | PASS |  |  
| M186 | 판 끝 뒤 고치기 | CORRECTION | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M187 | 판 끝 뒤 제때(누른 시각 = 지금, 끝 시각 뒤) | AT_THE_TIME | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M214 | 마지막 날 23:59 누름, 확정 마감 뒤 도착 | 3번 먹음 | 200 | 200 | PASS |  |  
| M215 | 판 끝 뒤 누름(00:00:01) | 4번 | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M216 | 끝난 판 지난 날 고치기 | 2번 CORRECTION | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M267 | 통 기록 없이 끝난 판 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS | 실제 404 CONTAINER_NOT_FOUND |  
| M279 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P15

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M246 | 받음인데 토큰 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M247 | 받음 + 빈 토큰 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M248 | 받음 + 빈칸 토큰 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M249 | 토큰 4097자 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M250 | accepted 글자 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M251 | accepted 빠짐 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M252 | 받음 + 토큰(예정일 있음) | fixture set-notification-consent.json | 200 | 200 | PASS | 예약 [['NEXT_PLAN_DAY_BEFORE', '… |  
| M253 | 토큰 4096자(경계) |  | 200 | 200 | PASS |  |  
| M254 | 안 받음(토큰 무시) |  | 200 | 200 | PASS |  |  
| M255 | 회원 없음 |  | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M280 | 탈퇴 뒤 | PUT qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P16

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M268 | 탈퇴 | qa-d (판·통·체크·알림 동의 있음) | 204 | 204 | PASS |  |  
| M269 | 다시 탈퇴 |  | 204 | 204 | PASS |  |  
| M270 | 회원 아닌 sub |  | 204 | 204 | PASS |  |  
| M271 | 토큰 없음 |  | 401 | 401 | PASS |  |

#### P17

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M174 | 진행 중 판 | qa-a | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M190 | 빈칸 없는 끝난 판 | qa-a | 200 | 200 | PASS |  |  
| M205 | 답한 뒤 다시 보기 |  | 200 | 200 | PASS |  |  
| M217 | 빈칸 1통 남음 |  | 200 | 200 | PASS |  |  
| M262 | 통 기록 없는 판(판 끝 판정 먼저) | qa-seed-norecord | 200 | 200 | PASS |  |  
| M281 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P18

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M175 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M218 | 목록과 모두 먹음 둘 다 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M219 | 둘 다 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M220 | 빈 목록 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M221 | 29개 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M222 | 통 번호 겹침 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M223 | 안 정함으로 메우기 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M224 | allEaten false |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M225 | 통 번호 0 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M226 | 없는 통 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M227 | 멱등 키 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M228 | 빈칸 4번 먹음 + 이미 정한 1번 | fixture fill-blanks.json + 1번 | 200 | 200 | PASS |  |  
| M229 | 같은 키 다시 |  | 200 | 200 | PASS |  |  
| M230 | 빈칸 없는데 모두 먹음 |  | 200 | 200 | PASS |  |  
| M258 | 다음 판 시작 뒤 옛 판 |  | 409 NEXT_PLAN_STARTED | 409 NEXT_PLAN_STARTED | PASS |  |  
| M264 | 통 기록 없는 판 모두 먹음 |  | 200 | 200 | PASS | 실제 200 None |  
| M282 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P19

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M176 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M192 | 두 방식 함께 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M193 | 먹음 통에 까닭 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M194 | 버림 통에 까닭 |  | 400 | 400 NOT_ASKABLE_CONTAINER | PASS | code NOT_ASKABLE_CONTAINER |  
| M195 | NOT_ASKED 답 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M196 | 없는 까닭 이름 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M197 | 글 칸(기타 설명) |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M198 | 통 번호 겹침 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M199 | 없는 통 99 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M200 | 다 먹지 않은 판에 양 답 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M201 | 모두 같은 까닭에 SKIPPED |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M202 | 모두 같은 까닭(일정) | sameReasonForAll SCHEDULE | 201 | 201 | PASS | standardChange SET, 다음 판 5통 |  
| M203 | 같은 키 다시 |  | 200 | 200 | PASS |  |  
| M204 | 다른 키로 또 |  | 409 ALREADY_ANSWERED | 409 ALREADY_ANSWERED | PASS |  |  
| M208 | 다 먹은 판 양 모자랐음 | qa-b | 201 | 201 | PASS |  |  
| M233 | 못 먹음 2번 너무 많았음 | fixture record-reflection.json | 201 | 201 | PASS |  |  
| M265 | 통 기록 없는 판 양 답 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS | 실제 400 NOT_ASKABLE_CONTAI… |  
| M283 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P20

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M177 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M191 | 완료율 손계산(5통 중 먹음 3) | qa-a | 200 | 200 | PASS |  |  
| M210 | 1통 다 먹음 | qa-b | 200 | 200 | PASS |  |  
| M211 | 끝 조건 넘었지만 아직 진행 중 표시인 판 | qa-seed-blank | 200 | 200 | PASS | 실제 200 None. P17처럼 판 끝 판정을 먼저 하는지 확인 |  
| M231 | 완료율 손계산(늦은 체크·빈칸 메우기 뒤) | qa-seed-blank | 200 | 200 | PASS |  |  
| M232 | 확정 값(회사 지표) 손계산 | DB plan_results | 200 | 200 | FAIL | 조건 어긋남: 확정 먹음 2·빈칸 1, 최신 먹음 3, 메우기 t (실제 [['3', '0',… |  
| M263 | 만든 통 0 → 완료율 null |  | 200 | 200 | PASS |  |  
| M284 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P22

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M178 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M234 | 0일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M235 | 61일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M236 | -1일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M237 | 글자 "7" |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M238 | 1.5일 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M239 | null |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M240 | 빈 본문 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M241 | 1일(경계) |  | 200 | 200 | PASS | 예정일이 이미 지난 날이 됨 → 확인 필요 후보 |  
| M242 | 60일(경계) |  | 200 | 200 | PASS |  |  
| M243 | 7일(기본) | fixture set-next-schedule.json | 200 | 200 | PASS |  |  
| M244 | 같은 값 다시 |  | 200 | 200 | PASS |  |  
| M245 | 남의 판 | qa-a → S | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M259 | 다음 판 시작 뒤 옛 판 |  | 409 NEXT_PLAN_STARTED | 409 NEXT_PLAN_STARTED | PASS |  |  
| M285 | 탈퇴 뒤 | PUT qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### 경계편 (시험 시계)

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| C1 | t1 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C2 | t2 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C3 | t3 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C4 | t4 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C5 | t5 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C6 | t6 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C7 | t7 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21', '2026-12-22'] | 201 | 201 | PASS |  |  
| C8 | t2 1번 먹음 (12-21 12:00) |  | 200 | 200 | PASS |  |  
| C9 | 마지막 날 23:59 아침 작업 | DB·작업 | 200 | 200 | PASS |  |  
| C10 | t1 마지막 날 23:59 누름·23:59:30 도착 |  | 200 | 200 | PASS |  |  
| C11 | t5 마지막 날 23:59:59 |  | 200 | 200 | PASS |  |  
| C12 | t5 23:59:59 누름·다음 날 00:00:00 도착 |  | 200 | 200 | PASS |  |  
| C13 | t5 다음 날 00:00 |  | 200 | 200 | PASS |  |  
| C14 | t4 판 끝 뒤(00:00:01) 누름 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| C15 | t1 23:59:30 누름(비행기 모드)·07:59 도착 | 확정 마감 전 | 200 | 200 | PASS |  |  
| C16 | t1 완료율 2/2 |  | 200 | 200 | PASS |  |  
| C17 | 12-22 07:59 KST(=UTC 12-21 22:59) 아침 작업 | DB·작업 | 200 | 200 | PASS |  |  
| C18 | 같은 날 08:00 두 번째 아침 작업 | DB·작업 | 200 | 200 | PASS | 잠금은 겹친 실행만 건너뜀. 같은 날 다시 돌면 단계가 0건으로 끝남 (B34-6과 같음) |  
| C19 | t2 23:59:59 누름·08:00:00 정각 도착 | 마감 시각 그 자체 | 200 | 200 | PASS | 08:00 정각은 '마감 전'이 아님으로 봄 |  
| C20 | t3 22:00 누름·08:01 도착 | 확정 마감 뒤 | 200 | 200 | PASS |  |  
| C21 | t3 화면 완료율은 최신 값 1/2 |  | 200 | 200 | PASS |  |  
| C22 | t3 마감 뒤 늦은 체크가 있는 판 빈칸 메우기 | 2번 못 먹음 | 200 | 200 | FAIL | 본편 qa-seed-blank와 같은 갈래 재현 / 조건 어긋남: 확정 = 판 끝 값 + … |  
| C23 | t6 작업이 마친 판 |  | 200 | 200 | PASS |  |  
| C24 | t6 마감 뒤 모두 먹음 |  | 200 | 200 | PASS |  |  
| C25 | t7 같은 판 동시 판 끝 판정 (앱 5 + 작업 1) | DB·작업 | 200 | 200 | PASS |  |

## 13. 2차 시험 (버그 고침·결정 D-42 ~ D-47 확인)

### 13-1. 무엇을 다시 봤나

- 입력: 데브-백 고침 B-1 ~ B-3 (`backend-dev-result.md` "API 시험 버그 수정"), 아키 결정 dev-plan D-42 ~ D-47·11-2장,  
  prep yaml (P03·P06·P20 `minDays`·P22)  
- 1차 FAIL 4줄(M62·M89·M232·C22)과 기대가 바뀐 줄을 다시 보고, 본편·경계편을 처음부터 끝까지 다시 돌려 되돌아감(회귀)을 봄  
- 서버·화면 코드, docker-compose, .env, 설계 문서는 고치지 않음. 고친 것은 시험 자료(`prep-service/tests/data/`)의  
  기대 값·새 줄뿐이며 줄마다 메모에 "2차: 결정 번호"를 적음

| 항목 | 값 |  
|------|----|  
| 실행 | 본편 10:45 KST 끝 (run-local 8001·8000), 경계편 10:48 KST 끝 (시험 시계 8001). 보조 2줄 빼고 진입점 8080 경유 |  
| 시험 줄 수 | 340줄 (본편 304 + 경계편 36). 1차보다 본편 +17, 경계편 +11 |  
| PASS / FAIL | **340 / 0** |  
| pytest (가디언 직접 실행) | `python -m uv run pytest` 741 passed (22 warnings), 9분 38초, 종료 0 — 데브-백 보고 741과 같음 |  
| ruff | `ruff check .` All checks passed, `ruff format --check .` 170 files already formatted (시험 자료 고치기 전) |  
| ruff (시험 자료 고친 뒤) | `prep-service/tests/data` check 통과·format 바뀜 없음 |

### 13-2. 시험 자료에서 바꾼 기대 (결정·고침 근거)

| 1차 번호 → 2차 번호 | 경우 | 1차 기대 | 2차 기대 | 근거 |  
|------|------|------|------|------|  
| M62 → M62 | P06 sub 65자 | 4xx (실제 500, FAIL) | 401 `UNAUTHORIZED` | B-2 (yaml Unauthorized·dev-plan 10-3·ADR-010) |  
| M70 → M70 | P03 회원 없음 | 401 `MEMBER_NOT_FOUND` | 200 규칙 1, 기준 통 수·진행 중 판 null, 회원 안 만듦 | D-42 |  
| M89 → M89 | P07 판 번호 20자리 | 400 (실제 500, FAIL) | 400 `VALIDATION_ERROR` | B-3 |  
| M145 → M158 | P11 통 번호 2147483648 | 404 `CONTAINER_NOT_FOUND` | 400 `VALIDATION_ERROR` | B-3 (명세 ContainerId int32) |  
| M232 → M245 | P20 확정 값 손계산 | 확정 먹음 2·빈칸 1 (실제 3·0, FAIL) | 같음 | B-1 |  
| M241 → M255 | P22 1일 (마친 날 D-2) | 200, 예정일 D-1 | 400 `OUT_OF_RANGE`, `context.minDays` 2, 저장 안 함 | D-45 |  
| M257 → M272 | 이어 하기 판정 | `RETURNED_AFTER_REST` (처음 1일) | `CONTINUED` (처음 2일) | D-45 (표 아래 글) |  
| M261 → M276 | P04 지난 판 기록 날 | D-4·D-3 포함 | + 늦은 체크 날 D-2 있음, 메우기 날 오늘 없음 | D-46 |  
| M268 → M285 | P16 탈퇴 뒤 남은 줄 | 뒷정리 대기 0 | 뒷정리 대기 1 (탈퇴 표시) | D-43 |  
| M273 → M302 | P03 탈퇴 뒤 | 401 `MEMBER_NOT_FOUND` | 200 규칙 1, 회원 안 만듦 | D-42 |  
| M286 → M303 | P06 탈퇴 뒤 동의 없이 | 400 `CONSENT_REQUIRED` | 401 `MEMBER_NOT_FOUND` (동의 검사 앞), 회원 안 만듦 | D-43 |  
| M287 → M304 | P06 탈퇴 뒤 동의 붙임 | 201 새 회원 | 401 `MEMBER_NOT_FOUND`, 회원·판 안 만듦 | D-43 |  
| C18 → C18 | 같은 날 두 번째 아침 작업 | 판 끝 0건 | + 4단계 `last_counts` 모든 칸 0 | D-47 (TC-034 "단계마다 0건") |  
| C22 → C22 | t3 메우기 확정 값 | 확정 먹음 0·빈칸 1 (실제 1·0, FAIL) | 같음 | B-1 |

- M272: D-45로 1일 저장이 막혀 처음 일수가 2일이 됨 → 마친 날 D-2 + 2 = 오늘 → 이어 함. D-44 고정 규칙은 그대로  
- 새로 넣은 줄 (본편 17)  
  - B-3: 판 번호 int64+1(`9223372036854775808`)을 P09·P10·P11·P17·P18·P19·P20·P22 8개 경로에 (M91 ~ M98) → 모두 400,  
    int64 가장 큰 값은 형식 통과 → 404 `PLAN_NOT_FOUND` (M99), 본문 번호 넘음 4갈래 (P09 `containerId`·`myMenuId`,  
    P18·P19 `containerId`, M100 ~ M103) → 모두 400 `VALIDATION_ERROR`  
  - B-1: 회사 집계 VIEW 대조 (M246)  
  - D-45: P22 2일 = 예정일 오늘 200 (M256), P20 `minDays` 검사 2곳 (qa-a 1·qa-seed-blank 2, 기존 줄 M204·M244에 더함)  
  - D-46: P05 메우기 한 날(오늘) 통 0개 (M277), P05 늦은 체크 누른 날에 3번 있음 (M278)  
- 새로 넣은 줄 (경계편 11)  
  - D-45: t5 P20 `minDays` 1 (12-22) → P22 1일 예정일 오늘 200 → 12-23 `minDays` 2 → 같은 값 1일 다시 200(바뀜 없음,  
    차례 범위 → 같은 값 → 지난 날) → 2일 200(처음 1 그대로, D-44) → 다시 1일 400 `minDays` 2  
  - D-43: t6 12-22 09:00 탈퇴 → 탈퇴 표시 1줄 → 바로 P06 401 → 09:59 아침 작업 줄 남김(4단계 kept 1) →  
    12-23 07:30 아침 작업 줄 지움(deleted 1)  
  - 이어 하기: t5 12-23 새 판 → `RETURNED_AFTER_REST` (마친 날 12-21 + 처음 1일 = 12-22 < 12-23). 1차 본편에서 보던  
    "쉬고 돌아옴" 갈래를 경계편으로 옮김 (컴퓨터 시계로는 D-45 때문에 만들 수 없음)

### 13-3. 1차 → 2차 판정 비교

| 줄 | 1차 | 2차 | 무엇이 바뀌었나 |  
|------|:--:|:--:|------|  
| M62 (sub 65자) | FAIL 500 | PASS 401 `UNAUTHORIZED` | B-2 고침 |  
| M89 (판 번호 20자리) | FAIL 500 | PASS 400 `VALIDATION_ERROR` | B-3 고침 |  
| M232 → M245 (seed 확정 값) | FAIL 확정 먹음 3·빈칸 0 | PASS 확정 먹음 2·빈칸 1·최신 먹음 3·메우기 참 | B-1 고침 |  
| C22 (t3 확정 값) | FAIL 확정 먹음 1·빈칸 0 | PASS 확정 먹음 0·빈칸 1·최신 먹음 1·빈칸 0 | B-1 고침 |  
| 나머지 1차 PASS 308줄 | PASS | PASS (기대 바뀐 10줄 포함) | 되돌아감 0 |

### 13-4. 결정 D-42 ~ D-47 동작 확인

| 결정 | 확인한 줄 | 결과 |  
|------|------|------|  
| D-42 P03 회원 없음 → 200 규칙 1 | M70 (가입 전), M302 (탈퇴 뒤) | 200, 규칙 1, 기준 통 수·진행 중 판 null, 회원 0줄 |  
| D-43 탈퇴 표시 줄 | M285·M286 (줄 1개, 다시 탈퇴해도 1개), M303·M304, C27 ~ C29·C31 | P06 401 동의 검사 앞, 60분 안 남김, 60분 지나 지움 |  
| D-44 처음 정한 일수 고정 | C34 (1 → 2일로 바꿔도 `firstDays` 1), C36 (이어 하기는 1일로 셈) | 결정대로 바뀜 없음 |  
| D-45 P22 지난 날·`minDays` | M255·M256·M272, C26·C33 ~ C35 | 차례 범위 → 같은 값 → 지난 날, 오늘 받음 |  
| D-45 P20 `minDays` | M204·M244, C25·C32 | max(1, 오늘 − 마친 날): qa-a 1, seed 2, t5 1 → 다음 날 2 |  
| D-46 달력은 AT_THE_TIME·CORRECTION만 | M276 ~ M278 | 메우기 날(오늘) 빠짐, 늦은 체크 날 남음 |  
| D-47 같은 날 두 번째 아침 작업 | C18 | 종료 0, 판 끝 0건, 4단계 `last_counts` 0 아닌 칸 없음 |

### 13-5. B-1 손계산 다시 (회사 집계 VIEW 포함)

| 판 | 흐름 | 확정 (만든·먹음·못 먹음·버림·빈칸) | 최신 | 서버 |  
|------|------|------|------|:--:|  
| qa-seed-blank | 아래 흐름 1 | 4·2·1·0·1 = 0.5 | 4·3·1·0·0 = 0.75 (P20 화면 0.75) | PASS |  
| t3 | 아래 흐름 2 | 2·0·1·0·1 = 0 | 2·1·1·0·0 = 0.5 | PASS |

- 흐름 1 (먹을 날 12-10 ~ 12-12, 판 끝 12-13 00:00, 확정 마감 12-13 08:00): 판 끝 1 먹음·2 못 먹음·3·4 빈칸 →  
  마감 뒤 3 늦은 먹음(최신만) → 메우기 1 못 먹음(이미 정함, 건너뜀)·4 먹음  
- 흐름 2 (먹을 날 12-20 ~ 12-21, 판 끝 12-22 00:00, 확정 마감 12-22 08:00): 판 끝 1·2 빈칸 → 08:01 1 늦은 먹음(최신만) →  
  메우기 2 못 먹음

- 메우기는 확정 쪽에서 빈칸인 통만 옮김 (4번은 확정·최신 모두 빈칸, 3번은 확정 쪽만 빈칸이라 메우기 대상이 아님)  
- 회사 집계 VIEW `company_metrics_monthly` (2026-12·같은 판 번호, M246): `made_sum` 10·`eaten_sum` 6·`blank_sum` 1·  
  `completion_rate` 0.6000. 같은 조건 `plan_results.confirmed_numbers` 합 10·6·1과 같음. seed-blank 줄 확정 4·2·1  
- 손계산 (그 달 끝난 판 4개 예상): qa-a 5·3·0 + qa-b 1·1·0 + qa-seed-blank 4·2·1 + qa-seed-norecord 0 = 10·6·1 → 6 ÷ 10 = 0.6.  
  VIEW와 같음 (판별 확정 값은 seed-blank만 따로 조회, 나머지는 손계산 합이 VIEW 합과 같은 것으로 확인)  
- 1차 B-1 상태였다면 seed-blank 확정 먹음 3·빈칸 0 → VIEW 먹음 7·완료율 0.7로 부풀었을 것 (계산 값, 1차에 VIEW는 안 봄)

### 13-6. 새로 본 것 (버그로 세지 않음)

1. 회원이 아닌 sub로 P16을 부르면 탈퇴 표시 줄이 생김 (M287 `qa-nobody` 1줄, 204). D-43 규칙대로라면 그 sub는 다음 아침 작업이  
   60분 넘은 줄을 지울 때까지 P06이 401이 될 것으로 보임 (실제로 P06을 부르지는 않음). 화면에 가입 전 탈퇴 단추가 없으면  
   영향 없음. 확인 필요 (낮음)  
   - 재현: `curl -X DELETE $G/api/prep/members/me -H 'Authorization: Bearer dev-qa-nobody'` → 204,  
     `pending_cleanups` 그 sub 1줄  
2. 같은 날 세 번째 아침 작업(C29, 탈퇴 59분 뒤)은 4단계가 그 줄을 보고 남김(kept 1). D-47 "두 번째는 단계마다 0건"은 새 일이  
   없을 때의 말로 봄 (C18은 0건 확인). 기록만 함

### 13-7. 정리와 서비스 끄기 (2차)

- 시작 전 `job_records` 저장 (1차 끝 값과 같음: MORNING 마지막 성공 2026-12-14 00:29 UTC, 판 끝 1건)  
- 끝난 뒤 `cleanup.sql` → `qa-` 회원 0·멱등 키 0·뒷정리 대기 0, 표 전체 판 0 확인. `job_records` MORNING을 저장 값으로  
  되돌리고 diff 0 확인  
- 끈 것: 본편 prep-service (`run-local.py stop prep-service`, 경계편 전), 시험 시계 prep-service (내가 띄운 PID 1개),  
  `run-local.py stop recipe-service`. 마지막 `run-local.py status` 두 서비스 꺼짐, 8000·8001 듣는 곳 없음  
- docker 백킹 서비스는 그대로 둠. 커밋 안 함

### 13-8. 테스트 상세 (2차)

- 번호 M은 본편, C는 경계편. "DB"·"작업" 줄은 HTTP 응답이 아니라 DB·작업 결과 확인이라 기대·실제를 200으로 둠  
- 판정에는 상태 코드·오류 이름·명세 스키마와 메모 밖의 추가 조건(DB 값 등)이 모두 듦. 메모가 길면 "…"로 줄임

#### 인증

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M1 | 토큰 없음 | GET /today, Authorization 없음 | 401 | 401 | PASS | 진입점 본문 {message}만 (명세 모양 아님, 알려진 점) |  
| M2 | dev- 아닌 토큰 | Bearer abc.def.ghi | 401 | 401 | PASS |  |  
| M3 | sub 빈 dev 토큰 | Bearer dev- | 401 | 401 | PASS |  |  
| M4 | sub 129자 | Bearer dev-(129자) | 401 | 401 | PASS |  |  
| M5 | sub에 빈칸 | Bearer dev-qa bad | 401 | 401 | PASS |  |  
| M6 | Basic 방식 | Basic qa-a | 401 | 401 | PASS |  |  
| M8 | 서비스 직접(보조) 머리글 없음 | GET 8001/today | 401 UNAUTHORIZED | 401 UNAUTHORIZED | PASS |  |  
| M9 | CORS 사전 요청 | OPTIONS, Origin localhost:3000 | 204 | 204 | PASS |  |

#### P01

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M7 | 회원 없음 | GET /today, sub qa-nobody | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M168 | 진행 중 | qa-a | 200 | 200 | PASS |  |  
| M169 | 먹을 날 뒤섞어 보낸 판 | qa-b | 200 | 200 | PASS |  |  
| M170 | 통 기록 전 | qa-g | 200 | 200 | PASS |  |  
| M197 | 모든 통 체크 → 판 마침 | qa-a | 200 | 200 | PASS |  |  
| M198 | 끝난 판 P01 동시 3번 |  | 200 | 200 | PASS |  |  
| M220 | 1통 다 먹음 → 판 마침(먹을 날 남았어도) | qa-b | 200 | 200 | PASS |  |  
| M225 | 마지막 날 다음 날 0시 지남 → 판 마침 | qa-seed-blank | 200 | 200 | PASS |  |  
| M226 | 끝 시각 = 마지막 날 다음 날 00:00 | DB | 200 | 200 | PASS | ended_at 2026-12-13 00:00 KST |  
| M275 | 새 판 통 기록 전 + 지난 판 |  | 200 | 200 | PASS |  |  
| M289 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### v1.1 경로

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M10 | listEndedPlans 토큰 없음 | GET /plans | 401 | 401 | PASS |  |  
| M11 | listEndedPlans 안 만듦 | GET /plans | 405 | 405 METHOD_NOT_ALLOWED | PASS | v1.0 범위 밖(D-03), 서비스가 405로 막음 |  
| M12 | confirmPlanRecipes 안 만듦 | PUT /plans/1/recipes | 404 | 404 ROUTE_NOT_FOUND | PASS |  |  
| M13 | getChallengeProgress 안 만듦 | GET /challenges/1/progress | 404 | 404 ROUTE_NOT_FOUND | PASS |  |  
| M18 | listRecipes 안 만듦 | GET /api/recipes | 404 | 404 RECIPE_NOT_FOUND | PASS |  |  
| M19 | getRecipe 안 만듦 | GET /api/recipes/rcp-001 | 404 | 404 RECIPE_NOT_FOUND | PASS |  |

#### R04

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M14 | 로그인 없이 | GET /api/recipes/storage-guides/common | 200 | 200 | PASS |  |  
| M15 | 토큰·위조 머리글 붙여도 같음 | Bearer + X-Mealprep-User-Sub | 200 | 200 | PASS |  |  
| M16 | POST | POST 같은 경로 | 405 | 405 | PASS | 진입점이 GET·HEAD만 받음 |  
| M17 | 모르는 질의 붙임 | ?refs=abc&x=1 | 200 | 200 | PASS |  |  
| M20 | 서비스 직접(보조) | GET 8000 | 200 | 200 | PASS |  |

#### P06

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M21 | 멱등 키 없음 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M22 | 멱등 키 7자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M23 | 멱등 키 65자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M24 | 멱등 키 밑줄·느낌표 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M25 | 첫 가입 동의 없음 | POST /plans | 400 CONSENT_REQUIRED | 400 CONSENT_REQUIRED | PASS |  |  
| M26 | 14세 확인 false | POST /plans | 400 | 400 CONSENT_REQUIRED | PASS | code CONSENT_REQUIRED (형식·범위 어느 쪽이든 400) |  
| M27 | 처리방침 판 빈 글 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M28 | 처리방침 판 21자 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M29 | 먹을 날 0개 | POST /plans | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE (형식·범위 어느 쪽이든 400) |  
| M30 | 먹을 날 15개 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M31 | 먹을 날 겹침 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M32 | 없는 날짜 13월 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M33 | 없는 날짜 2/30 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M34 | 날짜를 숫자로 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M35 | 날짜 모양 2026/12/14 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M36 | 확정 통 수 0 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M37 | 확정 통 수 29 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M38 | 확정 통 수 -1 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M39 | 확정 통 수 2.5 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M40 | 확정 통 수 3.0 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M41 | 확정 통 수 글자 "3" | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M42 | 확정 통 수 null | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M43 | 확정 통 수 빠짐 | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M44 | 제안 통 수 29 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M45 | 안내 규칙 0 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M46 | 안내 규칙 6 | POST /plans | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M47 | 1통 지름길 true (v1.1) | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M48 | 모르는 칸 memo | POST /plans | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M49 | JSON 깨짐 | 본문 '{"mealDates": [' | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M50 | 본문 없음 | 빈 본문 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M51 | 본문이 목록 | [] | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M52 | 400 뒤 회원 안 생김 | DB members qa-a | 200 | 200 | PASS | 회원 0명 |  
| M53 | 정상 첫 판(오늘 ~ 모레, 3통) | fixture start-plan.json | 201 | 201 | PASS |  |  
| M54 | 같은 키 다시 | 같은 키·같은 본문 | 200 | 200 | PASS |  |  
| M55 | 같은 키·다른 본문 | 같은 키, 먹을 날 1개 | 200 | 200 | PASS | 처음 결과를 돌려줌(새 판 안 만듦) |  
| M56 | 진행 중 판 있는데 다른 키 | 다른 키 | 409 PLAN_IN_PROGRESS_EXISTS | 409 PLAN_IN_PROGRESS_EXISTS | PASS |  |  
| M57 | 남이 쓴 멱등 키를 다른 회원이 씀 | qa-i, qa-a 첫 판 키 | 201 | 201 | PASS |  |  
| M58 | qa-a 판 수 | DB | 200 | 200 | PASS | 판 1개 |  
| M59 | 먹을 날 차례 뒤섞임·띄엄띄엄(내일·사흘 뒤) | qa-b [D+3, D+1], 1통 | 201 | 201 | PASS |  |  
| M60 | 경계 최대: 14일·28통 | qa-e | 201 | 201 | PASS |  |  
| M61 | 경계 최소: 1일·1통 | qa-g | 201 | 201 | PASS |  |  
| M62 | sub 65자(진입점은 128자까지 통과) | Bearer dev-(65자) | 401 UNAUTHORIZED | 401 UNAUTHORIZED | PASS | 2차: B-2 고침 기대 401 U… |  
| M63 | 새 회원 동시 2번(다른 키) | qa-f 동시 | 201 | 201 | PASS | 코드 PLAN_IN_PROGRESS_EXISTS,None |  
| M64 | 새 회원 동시 2번(같은 키) | qa-h 동시 | 200 | 200 | PASS | 코드 None,None |  
| M271 | 끝난 판 뒤 다음 판 | qa-seed-blank | 201 | 201 | PASS |  |  
| M272 | 이어 하기 판정(처음 정한 2일 안) | DB plans.continuation | 200 | 200 | PASS | 2차: D-45로 1일 저장이 막혀 처음 일수가 2일이 됨. 쉬고 돌아옴은 … |  
| M303 | 탈퇴 뒤(동의 없이) | qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS | 2차: D-43 탈퇴 표시 줄 있으면 동의 검사 앞에서 401… |  
| M304 | 탈퇴 뒤(동의 붙임) | qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS | 2차: D-43 남은 토큰으로 다시 가입 막음 (1차 기대 2… |

#### 위조 머리글

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M65 | X-Mealprep-User-Sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M66 | x-mealprep-user-sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M67 | X_Mealprep_User_Sub: qa-a + 토큰 qa-b | GET /today | 200 | 200 | PASS |  |  
| M68 | 토큰 없이 머리글만 | X-Mealprep-User-Sub: qa-a | 401 | 401 | PASS |  |  
| M69 | 그룹 머리글 위조 | X-Mealprep-User-Groups: admin | 200 | 200 | PASS |  |

#### P03

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M70 | 회원 없음(가입 전) | GET /plan-guide | 200 | 200 | PASS | 2차: D-42 회원 없음 → 200 규칙 1 (1차 기대 401) |  
| M71 | 첫 판 진행 중 | qa-a | 200 | 200 | PASS |  |  
| M219 | 끝난 뒤 나만의 기준 | qa-a | 200 | 200 | PASS |  |  
| M222 | 모자랐음 뒤 안내 | qa-b | 200 | 200 | PASS |  |  
| M302 | 탈퇴 뒤 | GET qa-d | 200 | 200 | PASS | 2차: D-42 회원 없음 → 200 규칙 1 (1차 기대 401) |

#### P07

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M72 | 이름 빈 글 | POST /plans/{A}/my-menus {"name": ""} | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M73 | 이름 빈칸만 | POST /plans/{A}/my-menus {"name": "   "} | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M74 | 이름 21자 | POST /plans/{A}/my-menus {"name": "가가가가가가가가가가가가가가가가가… | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M75 | 이름 숫자 | POST /plans/{A}/my-menus {"name": 123} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M76 | 이름 null | POST /plans/{A}/my-menus {"name": null} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M77 | 이름 빠짐 | POST /plans/{A}/my-menus {} | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M78 | 건강 정보 칸 붙임 | POST /plans/{A}/my-menus {"name": "볶음밥",… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M79 | 이름 20자(경계) | 20자 | 201 | 201 | PASS |  |  
| M80 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M81 | 앞뒤 빈칸 다듬기 | fixture add-my-menu.json '  김치볶음밥  ' | 201 | 201 | PASS |  |  
| M82 | 빈칸 빼면 20자(앞뒤 빈칸 포함 22자) | ' 나x20 ' | 201 | 201 | PASS |  |  
| M83 | 그림 글자 포함 | '🍱도시락' | 201 | 201 | PASS |  |  
| M84 | 멱등 키 없음 | 키 없음 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M85 | 남의 판 | qa-a → qa-b 판 | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M86 | 없는 판 | planId 999999999 | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M87 | 판 번호 0 | planId 0 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M88 | 판 번호 글자 | planId abc | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M89 | 판 번호 int64 넘음 | planId 20자리 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 고침 기대 400 VALIDATI… |  
| M90 | qa-b 자기 판 | qa-b | 201 | 201 | PASS |  |  
| M201 | 끝난 판 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M292 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P09

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M91 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M100 | 본문 번호 넘음 | {"containerCount": 1, "containers": [{"co… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M101 | 본문 번호 넘음 | {"containerCount": 1, "containers": [{"co… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M104 | 통 수 0·빈 목록 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M105 | 통 수 29 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M106 | 통 수와 목록 수 다름(3 vs 2) | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M107 | 통 번호 겹침 1,1,2 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M108 | 통 번호 빠짐 1,2,4 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M109 | 통 번호 0 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M110 | 먹을 날 순서 4(판은 3일) | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M111 | 먹을 날 순서 0 | POST /plans/{A}/containers | 400 | 400 OUT_OF_RANGE | PASS | code OUT_OF_RANGE |  
| M112 | 남의 판 내 메뉴 번호 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M113 | 없는 내 메뉴 번호 | POST /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M114 | 레시피 메뉴(v1.1) | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M115 | 통 수 글자 "3" | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M116 | 통 수 2.5 | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M117 | 통 수 빠짐 | POST /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M118 | 400 뒤 통 0개 | DB | 200 | 200 | PASS | 통 0 |  
| M119 | 정상 3통(내 메뉴 2개) | fixture record-containers.json | 201 | 201 | PASS |  |  
| M120 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M121 | 다른 키 다시(다른 기기) | 다른 키 | 409 CONTAINERS_ALREADY_RECORDED | 409 CONTAINERS_ALREADY_RECORDED | PASS |  |  
| M122 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M123 | 경계 최소 1통(먹을 날 2일 판) | qa-b | 201 | 201 | PASS |  |  
| M124 | 경계 최대 28통(14일) | qa-e | 201 | 201 | PASS |  |  
| M283 | 끝난 판에 통 기록 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M293 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P10

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M92 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M125 | 통 기록 전 판 | qa-g | 409 CONTAINERS_NOT_RECORDED | 409 CONTAINERS_NOT_RECORDED | PASS |  |  
| M126 | 0통 | PATCH /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M127 | 29통 | PATCH /plans/{A}/containers | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M128 | 글자 "4" | PATCH /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M129 | 빈 본문 | PATCH /plans/{A}/containers | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M130 | 멱등 키 없음 | 키 없음 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M131 | 같은 통 수 | 3 → 3 | 200 | 200 | PASS |  |  
| M132 | 늘림 3 → 5 | fixture adjust-container-count.json | 200 | 200 | PASS |  |  
| M133 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M134 | 줄임 5 → 4 | 큰 번호부터 지움 | 200 | 200 | PASS |  |  
| M135 | 다시 늘림 4 → 5 | 지운 5번 재사용 안 함 | 200 | 200 | PASS |  |  
| M136 | 28통 판에서 29 | qa-e | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M137 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M166 | 체크한 통보다 적게(체크 4 → 2통) | 1E·3D·4E·6E 체크됨 | 409 BELOW_CHECKED_COUNT | 409 BELOW_CHECKED_COUNT | PASS |  |  
| M167 | 줄일 때 체크한 통은 남김 | qa-e 28번 체크 뒤 28 → 27 | 200 | 200 | PASS |  |  
| M202 | 끝난 판 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M294 | 탈퇴 뒤 | PATCH qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P11

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M93 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M138 | 1번 먹음(제때) | fixture change-container-status.json 모양 | 200 | 200 | PASS |  |  
| M139 | 같은 키 다시 | 같은 키 | 200 | 200 | PASS |  |  
| M140 | 다른 키 같은 상태(두 번 누름) | 다른 키 | 200 | 200 | PASS |  |  
| M141 | 더 이른 누른 시각(뒤늦게 도착한 옛 체크) | 1번 NOT_EATEN, 판 시작 1초 뒤 2026-12-14T10:46:20+09:00 | 200 | 200 | PASS |  |  
| M142 | 2번 못 먹음 |  | 200 | 200 | PASS |  |  
| M143 | 3번 상해서 버림 |  | 200 | 200 | PASS |  |  
| M144 | 2번 되돌리기 | UNDECIDED·CORRECTION | 200 | 200 | PASS |  |  
| M145 | 미래 누른 시각(내일 12:00) | 4번 | 200 | 200 | PASS |  |  
| M146 | 새 상태 ATE | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M147 | 새 상태 소문자 eaten | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M148 | 방법 LATER | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M149 | 방법 PLAN_END_FILL(서버 전용) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M150 | 누른 시각 시간대 없음 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M151 | 누른 시각 숫자 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M152 | 누른 시각 날짜만 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M153 | 바꿔 먹음 true(v1.1) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M154 | 연 안내 번호(v1.1) | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M155 | 모르는 칸 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M156 | 새 상태 빠짐 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M157 | 멱등 키 없음 | 6번 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M158 | 통 번호 int32 넘음 | containerId 2147483648 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 명세 Con… |  
| M159 | 없는 통 999 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M160 | 지운 통 5 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M161 | 통 번호 0 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M162 | 남의 판 | qa-b → A | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M163 | 통 기록 전 판 | qa-g | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M164 | 같은 통 동시 3번(다른 키) | 6번 먹음 × 3 | 200 | 200 | PASS |  |  
| M165 | 같은 키 동시 3번 | qa-b 1번 | 200 | 200 | PASS |  |  
| M192 | 마지막 남은 통 체크 | 2번 먹음 | 200 | 200 | PASS |  |  
| M193 | 모든 통 체크 뒤 제때 다른 상태 | 2번 NOT_EATEN AT_THE… | 409 ALL_CONTAINERS_CHECKED | 409 ALL_CONTAINERS_CHECKED | PASS |  |  
| M194 | 모든 통 체크 뒤 고치기 | 2번 NOT_EATEN CORRECTION | 200 | 200 | PASS |  |  
| M195 | 마지막 통 직후 되돌리기 | 2번 UNDECIDED (판 아직 안 끝남) | 200 | 200 | PASS |  |  
| M196 | 다시 못 먹음 |  | 200 | 200 | PASS |  |  
| M199 | 판 끝 뒤 고치기 | CORRECTION | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M200 | 판 끝 뒤 제때(누른 시각 = 지금, 끝 시각 뒤) | AT_THE_TIME | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M227 | 마지막 날 23:59 누름, 확정 마감 뒤 도착 | 3번 먹음 | 200 | 200 | PASS |  |  
| M228 | 판 끝 뒤 누름(00:00:01) | 4번 | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M229 | 끝난 판 지난 날 고치기 | 2번 CORRECTION | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| M284 | 통 기록 없이 끝난 판 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS | 실제 404 CONTAINER_NOT_FOUND |  
| M295 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P17

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M94 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M187 | 진행 중 판 | qa-a | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M203 | 빈칸 없는 끝난 판 | qa-a | 200 | 200 | PASS |  |  
| M218 | 답한 뒤 다시 보기 |  | 200 | 200 | PASS |  |  
| M230 | 빈칸 1통 남음 |  | 200 | 200 | PASS |  |  
| M279 | 통 기록 없는 판(판 끝 판정 먼저) | qa-seed-norecord | 200 | 200 | PASS |  |  
| M297 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P18

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M95 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M102 | 본문 번호 넘음 | {"fills": [{"containerId": 2147483648, "n… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M188 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M231 | 목록과 모두 먹음 둘 다 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M232 | 둘 다 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M233 | 빈 목록 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M234 | 29개 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M235 | 통 번호 겹침 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M236 | 안 정함으로 메우기 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M237 | allEaten false |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M238 | 통 번호 0 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M239 | 없는 통 |  | 404 CONTAINER_NOT_FOUND | 404 CONTAINER_NOT_FOUND | PASS |  |  
| M240 | 멱등 키 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M241 | 빈칸 4번 먹음 + 이미 정한 1번 | fixture fill-blanks.json + 1번 | 200 | 200 | PASS |  |  
| M242 | 같은 키 다시 |  | 200 | 200 | PASS |  |  
| M243 | 빈칸 없는데 모두 먹음 |  | 200 | 200 | PASS |  |  
| M273 | 다음 판 시작 뒤 옛 판 |  | 409 NEXT_PLAN_STARTED | 409 NEXT_PLAN_STARTED | PASS |  |  
| M281 | 통 기록 없는 판 모두 먹음 |  | 200 | 200 | PASS | 실제 200 None |  
| M298 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P19

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M96 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M103 | 본문 번호 넘음 | {"containerAnswers": [{"containerId": 214… | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M189 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M205 | 두 방식 함께 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M206 | 먹음 통에 까닭 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M207 | 버림 통에 까닭 |  | 400 | 400 NOT_ASKABLE_CONTAINER | PASS | code NOT_ASKABLE_CONTAINER |  
| M208 | NOT_ASKED 답 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M209 | 없는 까닭 이름 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M210 | 글 칸(기타 설명) |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M211 | 통 번호 겹침 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M212 | 없는 통 99 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M213 | 다 먹지 않은 판에 양 답 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS |  |  
| M214 | 모두 같은 까닭에 SKIPPED |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M215 | 모두 같은 까닭(일정) | sameReasonForAll SCHEDULE | 201 | 201 | PASS | standardChange SET, 다음 판 5통 |  
| M216 | 같은 키 다시 |  | 200 | 200 | PASS |  |  
| M217 | 다른 키로 또 |  | 409 ALREADY_ANSWERED | 409 ALREADY_ANSWERED | PASS |  |  
| M221 | 다 먹은 판 양 모자랐음 | qa-b | 201 | 201 | PASS |  |  
| M247 | 못 먹음 2번 너무 많았음 | fixture record-reflection.json | 201 | 201 | PASS |  |  
| M282 | 통 기록 없는 판 양 답 |  | 400 NOT_ASKABLE_CONTAINER | 400 NOT_ASKABLE_CONTAINER | PASS | 실제 400 NOT_ASKABLE_CONTAIN… |  
| M299 | 탈퇴 뒤 | POST qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P20

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M97 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M99 | 판 번호 int64 가장 큰 값 | 형식 통과 → 없는 판 | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M190 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M204 | 완료율 손계산(5통 중 먹음 3) | qa-a | 200 | 200 | PASS |  |  
| M223 | 1통 다 먹음 | qa-b | 200 | 200 | PASS |  |  
| M224 | 끝 조건 넘었지만 아직 진행 중 표시인 판 | qa-seed-blank | 200 | 200 | PASS | 실제 200 None. P17처럼 판 끝 판정을 먼저 하는지 확인 |  
| M244 | 완료율 손계산(늦은 체크·빈칸 메우기 뒤) | qa-seed-blank | 200 | 200 | PASS |  |  
| M245 | 확정 값(회사 지표) 손계산 | DB plan_results | 200 | 200 | PASS | 2차: B-1 고침 확인 줄 (1차 FAIL 실제 [3,0,3,t]) |  
| M246 | 회사 집계 VIEW = 확정 값 합 | DB company_metrics_monthly | 200 | 200 | PASS | 2차: B-1 손계산 VIEW 대조. 같은 달·같은 판 번호 다른 판… |  
| M280 | 만든 통 0 → 완료율 null |  | 200 | 200 | PASS |  |  
| M300 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P22

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M98 | 판 번호 int64+1 | planId 9223372036854775808 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS | 2차: B-3 |  
| M191 | 진행 중 판 |  | 409 PLAN_IN_PROGRESS | 409 PLAN_IN_PROGRESS | PASS |  |  
| M248 | 0일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M249 | 61일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M250 | -1일 |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS |  |  
| M251 | 글자 "7" |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M252 | 1.5일 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M253 | null |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M254 | 빈 본문 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M255 | 1일(범위 안이나 예정일 지난 날) |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS | 2차: D-45 마친 날 2026-12-12 + 1 = 2026-12… |  
| M256 | 2일(minDays, 예정일 = 오늘) |  | 200 | 200 | PASS | 2차: D-45 오늘은 고를 수 있음 |  
| M257 | 60일(경계) |  | 200 | 200 | PASS |  |  
| M258 | 7일(기본) | fixture set-next-schedule.json | 200 | 200 | PASS |  |  
| M259 | 같은 값 다시 |  | 200 | 200 | PASS |  |  
| M260 | 남의 판 | qa-a → S | 404 PLAN_NOT_FOUND | 404 PLAN_NOT_FOUND | PASS |  |  
| M274 | 다음 판 시작 뒤 옛 판 |  | 409 NEXT_PLAN_STARTED | 409 NEXT_PLAN_STARTED | PASS |  |  
| M301 | 탈퇴 뒤 | PUT qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P04

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M171 | 기간 없이(from·to 필수) | qa-a | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M172 | 지난주 ~ 다음 주 | qa-a | 200 | 200 | PASS |  |  
| M173 | 26주 경계 182일 | from 2026-06-16 to 2026-12-14 | 200 | 200 | PASS |  |  
| M174 | 183일 | from 2026-06-15 | 400 | 400 OUT_OF_RANGE | PASS |  |  
| M175 | from이 to보다 늦음 |  | 400 | 400 VALIDATION_ERROR | PASS |  |  
| M176 | 없는 날짜 | from 2026-13-01 | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M177 | from만 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M178 | 하루 | from=to | 200 | 200 | PASS |  |  
| M179 | 기록 없는 회원 | qa-g | 200 | 200 | PASS |  |  
| M180 | 회원 없음 |  | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M276 | 지난 판 기록 날 | qa-seed-blank | 200 | 200 | PASS | 2차: D-46 달력은 AT_THE_TIME·CORRECTION만. 메우기(FILL)·돌아보기·결과 고치기 날… |  
| M290 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P05

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M181 | 오늘 기록 | qa-a | 200 | 200 | PASS | 되돌린 2번은 빠짐 |  
| M182 | 남의 기록 안 보임 | qa-g | 200 | 200 | PASS |  |  
| M183 | 기록 없는 날 | 30일 전 | 200 | 200 | PASS |  |  
| M184 | 날짜 모양 틀림 2027-02-30 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M185 | 날짜 모양 틀림 abc |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M186 | 날짜 모양 틀림 20261214 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M277 | 메우기 한 날(오늘) 하루 보기 | qa-seed-blank | 200 | 200 | PASS | 2차: D-46 |  
| M278 | 늦은 체크 누른 날 하루 보기 | qa-seed-blank | 200 | 200 | PASS | 2차: D-46 |  
| M291 | 탈퇴 뒤 | GET qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P15

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M261 | 받음인데 토큰 없음 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M262 | 받음 + 빈 토큰 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M263 | 받음 + 빈칸 토큰 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M264 | 토큰 4097자 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M265 | accepted 글자 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M266 | accepted 빠짐 |  | 400 VALIDATION_ERROR | 400 VALIDATION_ERROR | PASS |  |  
| M267 | 받음 + 토큰(예정일 있음) | fixture set-notification-consent.json | 200 | 200 | PASS | 예약 [['NEXT_PLAN_DAY_BEFORE', '2… |  
| M268 | 토큰 4096자(경계) |  | 200 | 200 | PASS |  |  
| M269 | 안 받음(토큰 무시) |  | 200 | 200 | PASS |  |  
| M270 | 회원 없음 |  | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |  
| M296 | 탈퇴 뒤 | PUT qa-d | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS |  |

#### P16

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| M285 | 탈퇴 | qa-d (판·통·체크·알림 동의 있음) | 204 | 204 | PASS | 2차: D-43 뒷정리 대기 줄 1개를 탈퇴 표시로 남김 (1차 기대 0) |  
| M286 | 다시 탈퇴 |  | 204 | 204 | PASS |  |  
| M287 | 회원 아닌 sub |  | 204 | 204 | PASS | qa-nobody 대기 줄 1 |  
| M288 | 토큰 없음 |  | 401 | 401 | PASS |  |

#### 경계편 (시험 시계)

| 번호 | 경우 | 요청 요약 | 기대 | 실제 | 판정 | 메모 |  
|---|---|---|---|---|---|---|  
| C1 | t1 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C2 | t2 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C3 | t3 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C4 | t4 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C5 | t5 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C6 | t6 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21'] | 201 | 201 | PASS |  |  
| C7 | t7 판 시작·통 2개 (시계 12-20 09:00) | 먹을 날 ['2026-12-20', '2026-12-21', '2026-12-22'] | 201 | 201 | PASS |  |  
| C8 | t2 1번 먹음 (12-21 12:00) |  | 200 | 200 | PASS |  |  
| C9 | 마지막 날 23:59 아침 작업 | DB·작업 | 200 | 200 | PASS |  |  
| C10 | t1 마지막 날 23:59 누름·23:59:30 도착 |  | 200 | 200 | PASS |  |  
| C11 | t5 마지막 날 23:59:59 |  | 200 | 200 | PASS |  |  
| C12 | t5 23:59:59 누름·다음 날 00:00:00 도착 |  | 200 | 200 | PASS |  |  
| C13 | t5 다음 날 00:00 |  | 200 | 200 | PASS |  |  
| C14 | t4 판 끝 뒤(00:00:01) 누름 |  | 409 PLAN_ENDED | 409 PLAN_ENDED | PASS |  |  
| C15 | t1 23:59:30 누름(비행기 모드)·07:59 도착 | 확정 마감 전 | 200 | 200 | PASS |  |  
| C16 | t1 완료율 2/2 |  | 200 | 200 | PASS |  |  
| C17 | 12-22 07:59 KST(=UTC 12-21 22:59) 아침 작업 | DB·작업 | 200 | 200 | PASS |  |  
| C18 | 같은 날 08:00 두 번째 아침 작업 | DB·작업 | 200 | 200 | PASS | 2차: D-47 TC-034 '같은 날 두 번째 실행은 단계마다 0건'. 잠금은 겹친 실행만 건너뜀 |  
| C19 | t2 23:59:59 누름·08:00:00 정각 도착 | 마감 시각 그 자체 | 200 | 200 | PASS | 08:00 정각은 '마감 전'이 아님으로 봄 |  
| C20 | t3 22:00 누름·08:01 도착 | 확정 마감 뒤 | 200 | 200 | PASS |  |  
| C21 | t3 화면 완료율은 최신 값 1/2 |  | 200 | 200 | PASS |  |  
| C22 | t3 마감 뒤 늦은 체크가 있는 판 빈칸 메우기 | 2번 못 먹음 | 200 | 200 | PASS | 본편 qa-seed-blank와 같은 갈래 재현 |  
| C23 | t6 작업이 마친 판 |  | 200 | 200 | PASS |  |  
| C24 | t6 마감 뒤 모두 먹음 |  | 200 | 200 | PASS |  |  
| C25 | t5 마친 다음 날 minDays | 오늘 12-22 - 마친 날 12-21 | 200 | 200 | PASS | 2차: D-45 |  
| C26 | t5 1일 → 예정일 오늘 12-22 |  | 200 | 200 | PASS | 2차: D-45 오늘은 고를 수 있음 |  
| C27 | t6 탈퇴 12-22 09:00 |  | 204 | 204 | PASS | 2차: D-43 |  
| C28 | t6 탈퇴 직후 다시 판 시작 |  | 401 MEMBER_NOT_FOUND | 401 MEMBER_NOT_FOUND | PASS | 2차: D-43 |  
| C29 | 탈퇴 59분 뒤 아침 작업 (같은 날 세 번째) | DB·작업 | 200 | 200 | PASS | 2차: D-43 withdrawalMarkerHoldMinutes 60. 4단계 {'kept':… |  
| C30 | t7 같은 판 동시 판 끝 판정 (앱 5 + 작업 1) | DB·작업 | 200 | 200 | PASS |  |  
| C31 | 탈퇴 22시간 30분 뒤 아침 작업 (12-23 07:30) | DB·작업 | 200 | 200 | PASS | 2차: D-43. 4단계 {'kept': 0, 'failed': 0, 'delete… |  
| C32 | t5 마친 이틀 뒤 minDays |  | 200 | 200 | PASS | 2차: D-45 |  
| C33 | t5 같은 값 1일 다시(예정일 지난 날) |  | 200 | 200 | PASS | 2차: D-45 차례 범위 → 같은 값(200) → 지난 날 |  
| C34 | t5 2일로 바꿈(예정일 오늘) |  | 200 | 200 | PASS |  |  
| C35 | t5 다시 1일(같은 값 아님, 지난 날) |  | 400 OUT_OF_RANGE | 400 OUT_OF_RANGE | PASS | 2차: D-45 |  
| C36 | t5 다음 판 시작 12-23 (처음 정한 1일 넘김) | 마친 날 12-21 + 1 = 12-22 < 12-23 | 201 | 201 | PASS | 2차: 본편에서 옮겨 온 쉬고 돌아옴 손계산… |
