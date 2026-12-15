# prep-service 데이터 설계서

- 작성: 아키 / 2026-12-11 / 설계 Phase 2 Step 4 데이터 설계 (prep-service 담당, prep-worker 포함)  
- 근거: `docs/design/class/prep-service.puml`(`{X}Row` 21개), `docs/design/class/package-structure.md`,  
  `docs/design/sequence/inner/prep-service-*.puml`·`prep-worker-*.puml`, `docs/design/api/prep-service-api.yaml`,  
  `docs/design/logical-architecture.md`(3장 캐시·보안), `docs/plan/design/PRD.md`(8.3·8.5 ~ 8.7), `userstory.md`  
- 함께 보는 파일: ERD `prep-service-erd.puml`, DDL `prep-service-schema.md`, 캐시 `cache-db-design.md`  
- 독자: 데브-백(Alembic·Row 작성), 가디언(기간 경계·수량 오류 점검)

---

## 0. 데이터설계 요약

| 항목 | 내용 |
|-----|-----|
| 저장소 | AWS RDS PostgreSQL 1개 안의 데이터베이스 `prep`, 스키마 `prep`. recipe-service는 저장소 없음 (내용 파일 + 메모리 캐시) |
| 표 수 | 21개 = 클래스 설계 `{X}Row` 21개와 1:1 (더한 표 0, 빠진 Row 0) |
| 칸별 표 | member 2 · shared 1 · worker 1 · plan 14 · challenge 3 (v1.1) |
| 외래 키 | 서비스 안에서만 23개. recipe-service 참조 0개 (레시피 번호·버전·이름은 값으로 복사) |
| 고유 키로 막는 중복 | 고유 제약 8개 + 부분 고유 색인 5개. 예: 판 결과 1개(판 번호), 진행 중 판 1개, 알림 하루 1회(회원 + 날짜), 멱등 키(sub + 키) |
| 핵심 지표 | 소비 완료율 = 먹음 통 수 ÷ 만든 통 수. 회사 지표는 `plan_results.confirmed_numbers`(확정 값)로 셈 |
| 지우기 | 탈퇴 = 회원 1줄 지우기 → CASCADE로 개인 기록 모두 + 멱등 키(sub) 지움 + 뒷정리 대기(sub) 넣기, 한 트랜잭션 |
| 캐시 | 기록 데이터는 캐시 안 함 (강한 일관성). 규칙 설정 값만 메모리 5분 (가정). Redis 없음 |
| AI 저장소 | 없음 (AI 0개, 벡터 DB·프롬프트 저장소·AI 응답 캐시 대상 아님) |
| 클래스 설계 변경 | `PlanRow`·`Plan`에 `last_container_id: int` 1칸 더함 (결정 1). 설계 통합 검증 때 멱등 키 정리 UseCase·메서드 더함 (10장 1번). `check-puml.sh` 다시 통과 |
| 검사 | ERD PlantUML 검사 통과, DDL PostgreSQL 파서 검사 통과 (실제 DB 실행 확인 아님) |

---

## 1. 설계 원칙

- 클래스 설계 `{X}Row` 칸 목록을 그대로 표 칸으로 씀. 감사 칸(`updated_at` 등)처럼 Row에 없는 칸은 더하지 않음  
- 데이터 독립성: prep-service만 이 저장소를 읽고 씀. recipe-service 값은 판에 복사해 둠 (크로스 조인 0)  
- 무결성은 도메인 규칙 + 저장소 제약 두 겹. 동시 요청·몰아 처리에서 마지막 방어선은 고유 키·CHECK  
- 상태 값은 `VARCHAR + CHECK`(enum 이름 그대로). PostgreSQL ENUM 형은 값 더할 때 바꾸기가 번거로워 쓰지 않음  
- 시각은 `TIMESTAMPTZ`(UTC 저장). `DATE` 칸은 앱이 한국 시간(Asia/Seoul)으로 계산한 날짜 (NFR-C9)  
- 숫자 번호는 `BIGINT IDENTITY`. 판 안 통 번호만 앱이 정하는 `INTEGER` (결정 1)  
- 표 이름 = 복수 snake_case. 제약 이름 = `pk_`·`fk_`·`uq_`·`ck_` + 표 + 뜻 (Alembic 비교가 쉬움)

---

## 2. Row 클래스 ↔ 표 매핑 (21개)

| # | Row (파일) | 표 | 기본 키 | 칸 수 (Row = 표) |
|---|-----------|----|--------|---------------|
| 1 | MemberRow (`member/gateway/rows.py`) | members | member_id | 10 = 10 |
| 2 | PendingCleanupRow (`member/gateway/rows.py`) | pending_cleanups | cleanup_id | 5 = 5 |
| 3 | IdempotencyRow (`shared/db.py`) | idempotency_records | owner_sub + idempotency_key | 6 = 6 |
| 4 | JobRecordRow (`worker/job_record.py`) | job_records | job_name | 6 = 6 |
| 5 | PlanRow (`plan/gateway/rows.py`) | plans | plan_id | 19 = 19 (`last_container_id` 더함) |
| 6 | ContainerRow | containers | plan_id + container_id | 9 = 9 |
| 7 | ContainerStatusHistoryRow | container_status_histories | history_id | 11 = 11 |
| 8 | ContainerCountChangeRow | container_count_changes | change_id | 5 = 5 |
| 9 | MyMenuRow | my_menus | my_menu_id | 4 = 4 |
| 10 | PlanRecipeRow | plan_recipes | plan_id + recipe_id | 4 = 4 |
| 11 | PlanResultRow | plan_results | plan_id | 9 = 9 |
| 12 | NextScheduleRow | next_schedules | plan_id | 8 = 8 |
| 13 | ReflectionRow | reflections | plan_id | 3 = 3 |
| 14 | ContainerReflectionRow | container_reflections | plan_id + container_id | 3 = 3 |
| 15 | PersonalStandardRow | personal_standards | member_id + version | 8 = 8 |
| 16 | GuideViewRow | guide_views | guide_view_id | 8 = 8 |
| 17 | ReminderReservationRow | reminder_reservations | reservation_id | 6 = 6 |
| 18 | NotificationRecordRow | notification_records | record_id | 8 = 8 |
| 19 | ChallengeRow (`challenge/gateway/rows.py`) | challenges | challenge_id | 6 = 6 |
| 20 | ChallengeParticipationRow | challenge_participations | participation_id | 8 = 8 |
| 21 | ChallengePeriodEndRow | challenge_period_ends | participation_id | 3 = 3 |

- 6 ~ 18번 파일은 `plan/gateway/rows.py`, 20 ~ 21번은 `challenge/gateway/rows.py`  
- 칸 이름은 Row 칸 이름과 같음. 형 바꾸기: `list[date]` → `DATE[]`, `list[str]` → `VARCHAR[]`, `dict` → `JSONB`  
- 위임에서 받은 "Row 19개"는 실제 클래스 설계에서 21개로 셈 (shared·worker 각 1개 포함). 21개 모두 표로 만듦

---

## 3. 표 정의

형·제약 전체 원문은 `prep-service-schema.md`. 아래는 칸 뜻과 지키는 규칙 중심으로 정리함.

### 3-1. members (회원)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| member_id | BIGINT IDENTITY | N | 기본 키. 회원 번호 |
| sub | VARCHAR(64) | N | 고유. 서버가 만든 사용자 번호 (v1.1부터 UUID, v1.0 체험 `trial-{UUID}` 그대로) |
| over14_confirmed (뺌) | - | - | v1.1에서 칸과 `ck_members_over14`를 뺌 (2026-12-15 결정 K-1, Alembic 0002) |
| account_type | VARCHAR(8) | N | `TRIAL` 체험판·`MEMBER` 회원 (v1.1). 옛 줄은 모두 TRIAL |
| login_id | VARCHAR(20) | Y | 고유. 회원만, `^[a-z0-9_]{4,20}$` (소문자로 바꿔 저장) |
| password_hash | VARCHAR(255) | Y | 회원만. argon2id 해시 문자열 (되돌릴 수 없음) |
| nickname | VARCHAR(10) | Y | 회원만. 2 ~ 10자, 겹쳐도 됨. 반 화면에 보임 |
| converted_at | TIMESTAMPTZ | Y | 체험판 → 회원 바꾼 때 (P28) |
| profile_avatar_key | VARCHAR(30) | Y | 고른 기본 그림 열쇠 (0004, G-2). 회원만, `^[a-z][a-z0-9-]{0,29}$`. NULL = 닉네임 첫 글자 |
| failed_login_count | SMALLINT | N | 연달아 틀린 횟수, 기본 0. 성공하면 0 |
| locked_until | TIMESTAMPTZ | Y | 로그인 잠금 끝 시각 |
| legacy_claimable | BOOLEAN | N | v1.0 체험 번호를 A06으로 한 번 옮길 수 있음. 0002가 `trial-` 줄만 참, 옮기면 거짓 |
| privacy_policy_version | VARCHAR(20) | N | 1 ~ 20자. 동의한 처리방침 판 번호 |
| agreed_at | TIMESTAMPTZ | N | 동의한 때 |
| notification_status | VARCHAR(16) | N | NOT_ASKED·ACCEPTED·DECLINED, 기본 NOT_ASKED |
| device_token | VARCHAR(4096) | Y | ACCEPTED일 때만 값 (CHECK). 안 받음이면 지움 |
| notification_answered_at | TIMESTAMPTZ | Y | 알림 답한 때 |
| notification_asked | BOOLEAN | N | 한 번이라도 물었는지, 기본 거짓 |
| created_at | TIMESTAMPTZ | N | 기본 now() |

- 색인: `uq_members_sub`(모든 요청이 sub로 회원을 찾음). 이름·이메일·사진·전화번호 칸 0개 (NFR-S1·S2)  
- v1.1 (2026-12-15): 카카오·구글·Cognito 쓰지 않음. 아이디 + 비밀번호 + 닉네임 가입, 체험판은 계정 칸 셋이 모두 NULL  
  (`ck_members_account_fields`: MEMBER ⇔ 셋 모두 값). 체험판 → 회원은 같은 줄을 고침 → 기록 이어 감  
- 회원 줄은 A01·A03(가입·체험판 시작)이 만듦. P06 판 시작은 회원을 만들지 않음

### 3-1-1. auth_sessions (로그인 세션, v1.1)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| session_id | BIGINT IDENTITY | N | 기본 키 |
| member_id | BIGINT | N | → members CASCADE (탈퇴하면 세션도 지움) |
| token_hash | CHAR(64) | N | 고유. 갱신 토큰(쿠키 값)의 SHA-256 16진수. 원래 값은 저장 안 함 |
| created_at · last_used_at | TIMESTAMPTZ | N | 만든 때 · 마지막 갱신 때 |
| expires_at | TIMESTAMPTZ | N | 갱신할 때마다 지금 + 90일(설정 값) |

- 색인: `uq_auth_sessions_token_hash`(A04·A05가 찾음), `ix_auth_sessions_member (member_id, last_used_at)`  
  (한 사람 5개 넘으면 오래된 것 지움)  
- 갱신(A04)은 같은 줄의 token_hash·expires_at을 바꿈 (돌려 바꿈). 만료 줄은 그 회원이 로그인·갱신할 때 지움

### 3-1-2. profile_photos (프로필 사진, v1.1 G-2)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| photo_id | BIGINT IDENTITY | N | 기본 키. 바꿀 때마다 새 번호 (화면이 옛 그림을 붙잡지 않음) |
| member_id | BIGINT | N | 고유, → members CASCADE. 한 사람 1장 |
| storage_key | VARCHAR(80) | N | 고유. 챌린지 사진과 같은 모양·같은 폴더 `{sub SHA-256 앞 32자}/{UUID}.jpg` |
| byte_size · width · height · uploaded_at | - | N | challenge_photos와 같은 뜻 (상한은 앱이 검사: 512KB·긴 쪽 512px, 설정 값) |

- 보이는 차례: 사진 줄 있음 → `members.profile_avatar_key` → 닉네임 첫 글자  
- 바꾸기 = 옛 줄 지우고 새 줄 넣기 (한 트랜잭션, 회원 줄 잠금), 옛 파일은 커밋 뒤 지움. 기본 그림을 고르면 사진 줄도 지움  
- 보는 사람: 본인 또는 주인과 같은 챌린지에 둘 다 JOINED. 문장은 `prep-service-schema.md` 9-3  
- 탈퇴: 줄은 CASCADE, 파일은 챌린지 사진과 같은 폴더라 지금 폴더 지우기(P16·아침 작업 4단계)로 함께 지워짐

### 3-2. pending_cleanups (탈퇴 뒷정리 대기)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| cleanup_id | BIGINT IDENTITY | N | 기본 키 |
| sub | VARCHAR(64) | N | 고유 (같은 sub 두 번 넣으면 그대로 둠: `ON CONFLICT DO NOTHING`) |
| created_at | TIMESTAMPTZ | N | 넣은 때 |
| attempt_count | INTEGER | N | 0 이상, 기본 0 |
| last_tried_at | TIMESTAMPTZ | Y | 마지막 시도 |

- 외래 키 없음: 회원 줄을 지운 뒤에 남는 표. Cognito 지우기에 필요한 최소 값(sub)만 둠  
- 탈퇴 표시 겸함 (2026-12-14, dev-plan D-43): P06은 이 표에 sub가 있으면 회원을 만들지 않고 401 `MEMBER_NOT_FOUND`.  
  P16은 Cognito 지우기가 성공해도 줄을 바로 지우지 않음. 아침 작업 4단계가 "Cognito 지움·이미 없음 + `created_at`이  
  접근 토큰 유효 시간(설정 값, 가정 1시간)보다 오래됨"일 때만 지움. 표·칸·제약 바뀜 없음 (조회는 고유 색인 `sub`)

### 3-3. idempotency_records (멱등 키)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| owner_sub | VARCHAR(64) | N | 기본 키 1. Cognito sub |
| idempotency_key | VARCHAR(64) | N | 기본 키 2. `^[A-Za-z0-9-]{8,64}$` (API 머리글 규칙과 같음) |
| operation | VARCHAR(40) | N | API operationId 12개 중 하나 (CHECK) |
| status_code | SMALLINT | N | 200·201 |
| response_summary | JSONB | N | 객체. 처음 응답 요약 |
| created_at | TIMESTAMPTZ | N | 색인 `ix_idempotency_records_created_at` (보관 기간 정리용, 아침 작업 5단계) |

- operation 12개: startPlan, addMyMenu, recordContainers, adjustContainerCount, changeContainerStatus,  
  bulkChangeContainerStatus, recordGuideView, fillBlanks, recordReflection, correctPlanResult,  
  postponeNextSchedule, joinChallenge
- v1.1에서 2개 더함: convertTrialToMember(0002), createChallenge(0003)

### 3-4. job_records (작업 잠금·기록)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| job_name | VARCHAR(16) | N | 기본 키. MORNING·EVENING (처음 값 2줄 넣음) |
| locked_at | TIMESTAMPTZ | Y | 잠금 임대 시작 시각. 널 = 안 잠김 |
| last_success_date | DATE | Y | 마지막 성공 날짜 (한국 날짜) |
| last_success_at | TIMESTAMPTZ | Y | 마지막 성공 시각 (48시간 경보 기준, CloudWatch) |
| last_failed_steps | VARCHAR(40)[] | N | 마지막 실패 단계, 기본 빈 배열 |
| last_counts | JSONB | N | 단계별 건수 객체 |

### 3-5. plans (판)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| plan_id | BIGINT IDENTITY | N | 기본 키 |
| member_id | BIGINT | N | → members (CASCADE) |
| status | VARCHAR(16) | N | BEFORE_RECORD·IN_PROGRESS·ENDED |
| meal_dates | DATE[] | N | 1 ~ 14개 (UFR 먹을 날 1 ~ 14일) |
| confirmed_container_count | SMALLINT | N | 1 ~ 28. 판 시작 때 확정 통 수, 뒤에 안 바뀜 (NFR-C13) |
| last_container_id | INTEGER | N | 이 판에서 쓴 가장 큰 통 번호, 기본 0 (결정 1) |
| suggested_container_count | SMALLINT | N | 1 ~ 28. 안내 통 수 |
| kept_suggestion | BOOLEAN | N | 안내 그대로 썼는지 |
| guide_rule_no | SMALLINT | N | 1 ~ 5 (4는 화면이 고름) |
| release_no | VARCHAR(20) | N | 판 시작 때 출시 번호 (NFR-C11) |
| rule_version | VARCHAR(20) | N | 판 시작 때 규칙 버전 |
| previous_plan_id | BIGINT | Y | → plans (지난 판). 널 ⇔ continuation = FIRST |
| continuation | VARCHAR(24) | N | FIRST·CONTINUED·RETURNED_AFTER_REST |
| sauce_method | VARCHAR(8) | Y | A·B·NONE |
| evening_enabled | BOOLEAN | N | 저녁 알림 켬. 켜면 evening_time 필수 |
| evening_time | TIME | Y | 저녁 알림 시각 (한국 시간) |
| evening_asked | BOOLEAN | N | 저녁 알림을 물었는지 |
| started_at | TIMESTAMPTZ | N | 판 시작 |
| ended_at | TIMESTAMPTZ | Y | ENDED ⇔ 값 있음, started_at 이상 |

- CHECK: BEFORE_RECORD면 `last_container_id = 0`, IN_PROGRESS면 1 이상 (통 기록 없음 판은 ENDED + 0)  
- 고유: `uq_plans_plan_member(plan_id, member_id)` = 딸린 표가 "같은 회원의 판"만 가리키게 하는 복합 외래 키 대상  
- 부분 고유: `uq_plans_member_active(member_id) WHERE status IN (BEFORE_RECORD, IN_PROGRESS)`  
  = 진행 중 판 1개 (PlanInProgressExistsError의 마지막 방어선)  
- 색인: `ix_plans_member_started(member_id, started_at DESC)` 지난 판 목록·달력, `ix_plans_previous`

### 3-6. containers (통)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| plan_id | BIGINT | N | 기본 키 1, → plans (CASCADE) |
| container_id | INTEGER | N | 기본 키 2. 판 안 통 번호 1 이상 (결정 1) |
| meal_day_order | SMALLINT | N | 1 ~ 14. 먹을 날 순서 |
| status | VARCHAR(20) | N | UNDECIDED·EATEN·NOT_EATEN·DISCARDED_SPOILED, 기본 UNDECIDED |
| menu_kind | VARCHAR(8) | Y | RECIPE·MY_MENU |
| recipe_id | VARCHAR(40) | Y | `^[a-z0-9][a-z0-9-]{0,39}$` (결정 5) |
| recipe_version | INTEGER | Y | 1 이상 |
| menu_name | VARCHAR(40) | Y | 1 ~ 40자. 이름 문구 복사 |
| my_menu_id | BIGINT | Y | (plan_id, my_menu_id) → my_menus. 같은 판 내 메뉴만 |

- `menu_image_key VARCHAR(30)` (0004, G-4): 통에 복사한 메뉴 그림 열쇠. 이름과 같이 통 기록 때 복사해 조인 없이 읽음 (NFR-A3).  
  메뉴 없는 통은 NULL (`ck_containers_menu_image_key`)  
- CHECK `ck_containers_menu`: 메뉴 없음 = 다섯 칸 모두 널 / RECIPE = 레시피 번호·버전·이름 있고 내 메뉴 널 /  
  MY_MENU = 내 메뉴·이름 있고 레시피 널  
- 색인: `ix_containers_plan_status(plan_id, status)` "안 정함" 통 세기·판 끝 판정  
- 통 수 = 이 판 containers 줄 수. 통 수 칸을 따로 두지 않아 어긋날 일이 없음 (NFR-C7)

### 3-7. container_status_histories (통 상태 이력)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| history_id | BIGINT IDENTITY | N | 기본 키 |
| plan_id | BIGINT | N | → plans (CASCADE) |
| container_id | INTEGER | N | 1 이상. 통 외래 키 없음 (아래) |
| before_status·after_status | VARCHAR(20) | N | 통 상태 4개 중 하나, 서로 달라야 함 (같은 상태는 줄 안 남김, NFR-C2) |
| method | VARCHAR(20) | N | AT_THE_TIME·CORRECTION·PLAN_END_FILL·REVIEW·RESULT_CORRECTION |
| swapped | BOOLEAN | N | 맛 바꿔 먹음 (NFR-C15) |
| opened_guide_id | VARCHAR(40) | Y | 바꿔 먹을 때 연 안내 번호 |
| pressed_at | TIMESTAMPTZ | N | 누른 시각 (끊긴 체크 기준, NFR-C10) |
| received_at | TIMESTAMPTZ | N | 서버가 받은 시각 |
| elapsed_seconds | INTEGER | Y | 0 이상. 하루 10초 측정 |

- 통 외래 키를 두지 않은 까닭: 통 수를 줄이면 "안 정함" 통 줄이 지워짐. 그 통이 "먹음 → 안 정함"으로 되돌린 적이  
  있으면 이력이 있음. 이력은 NFR-C1상 남겨야 하므로 통 줄과 묶지 않고, 번호를 다시 쓰지 않아 다른 통과 섞이지 않음  
- 색인: `(plan_id, container_id, pressed_at)`  
- 달력(P04·P05) 읽기 (2026-12-14, D-46): `method IN ('AT_THE_TIME', 'CORRECTION')` 줄만, 누른 시각의 한국 날짜로 묶음.  
  판 끝 뒤 방법 3개(`PLAN_END_FILL`·`REVIEW`·`RESULT_CORRECTION`)는 달력에 잡지 않음 (이력은 그대로 남김, NFR-C1).  
  색인 바뀜 없음 (회원 판 수 × 통 수 규모라 method 거르기는 같은 색인 읽기 뒤 거름)  
- 챌린지 달력(P39) 읽기 (2026-12-15, D-77): 지금 EATEN인 통마다 `after_status = 'EATEN'` 마지막 줄의 누른 시각 한국 날짜.  
  판 끝 뒤 방법이면 그 통의 먹을 날. 통 하나가 한 날짜에만 나와 사람별 합이 P26 먹은 통 수와 같음

### 3-8. container_count_changes (통 수 고친 이력)

- 칸: change_id(기본 키), plan_id(→ plans CASCADE), before_count·after_count(1 ~ 28, 서로 다름), changed_at  
- 색인: `(plan_id, changed_at)`

### 3-9. my_menus (내 메뉴)

- 칸: my_menu_id(기본 키), plan_id(→ plans CASCADE), name(공백 뺀 1 ~ 20자), storage_info(UNVERIFIED만, 기본값)  
- 고유: `(plan_id, my_menu_id)` = containers 복합 외래 키 대상. 본인 판 안에서만 쓰임 (NFR-S6)  
- v1.1 (0004, G-4): `image_key VARCHAR(30)` 고른 그림 열쇠. 모양만 검사, 목록은 화면이 가짐. 옛 줄·안 고름 = NULL  
- v1.1 (G-3): 챌린지에 묶인 판이면 통에 복사된 이름·그림이 같은 반 JOINED 참여자에게 보임. 묶이지 않은 판은 본인만.  
  판은 시작할 때만 묶이므로(D-63) 묶이지 않은 판이 나중에 보이게 되는 일은 없음

### 3-10. plan_recipes (판 레시피)

- 칸: plan_id + recipe_id(기본 키, recipe_id 패턴 CHECK), recipe_version(1 이상), name(1 ~ 40자)  
- recipe-service 쪽 외래 키 없음. 판 시작 뒤 레시피 내용이 바뀌어도 판은 고른 버전·이름을 그대로 보여 줌

### 3-11. plan_results (판 결과)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| plan_id | BIGINT | N | 기본 키 = 판 하나에 결과 1줄 (판 끝 판정 두 번·API와 작업 겹침에도 1개, NFR-C12) |
| member_id | BIGINT | N | (plan_id, member_id) → plans (CASCADE) |
| ended_date | DATE | N | 판 끝 날짜 (한국 날짜) |
| no_container_record | BOOLEAN | N | 통 기록 없음 판 ⇔ 만든 통 0 |
| all_checked_in_time | BOOLEAN | N | 제때 다 체크. 참이면 확정 빈칸 0 |
| includes_fill | BOOLEAN | N | 확정 값에 빈칸 메우기 들어감 |
| confirmed_numbers | JSONB | N | 확정 값 (결정 4) |
| latest_numbers | JSONB | N | 최신 값 (결정 4) |
| first_viewed_at | TIMESTAMPTZ | Y | 처음 본 때 (널일 때만 채움) |

- JSONB 모양(두 칸 같음): `{"made_count", "eaten_count", "not_eaten_count", "safe_discard_count", "blank_count",`  
  `"completion_rate"}`. 함수 `is_valid_result_numbers`로 CHECK: 다섯 개수 0 이상, 만든 통 = 네 상태 합,  
  만든 통 0이면 완료율 null, 아니면 0 ~ 1  
- CHECK: 확정·최신의 made_count 같음 (판 끝 뒤 통을 더하거나 지울 수 없음)  
- 색인: `ix_plan_results_member_ended(member_id, ended_date DESC)` 지난 판 목록·통 수 안내

### 3-12. next_schedules (다음 판 일정)

- 칸: plan_id(기본 키) + member_id(복합 → plans CASCADE), ended_date, first_days·current_days(1 ~ 60),  
  scheduled_date, postpone_count(0 이상), next_started  
- CHECK: first_days·current_days·scheduled_date는 함께 널이거나 함께 값. scheduled_date > ended_date  
- 처음 정한 일수(first_days)는 앱이 고치지 않음 (NFR-C8, 1일 → 7일로 바꿔도 그대로, D-44). 색인 `(member_id, ended_date DESC)`  
- 앱 규칙 (DB CHECK 아님, 2026-12-14 D-45): P22가 새로 정하거나 바꾸는 scheduled_date는 정한 날(한국 날짜) 이상.  
  "오늘"은 요청마다 달라 CHECK로 둘 수 없음. 이미 저장된 예정일이 날이 지나 과거가 되는 것은 그대로 둠

### 3-13. reflections · container_reflections (판 돌아보기)

- reflections: plan_id(기본 키, → plans CASCADE) = 판 하나에 답 1번. portion_answer(NOT_ENOUGH·JUST_RIGHT·TOO_MUCH·  
  SKIPPED, 널 가능), answered_at  
- container_reflections: plan_id + container_id(기본 키), → reflections(CASCADE), → containers(CASCADE),  
  answer(까닭 6개 + SKIPPED + NOT_ASKED). 글 칸 0개 (NFR-S1)  
- 줄 남기는 통 (D-37, 2026-12-12): 못 먹음 → 까닭 또는 SKIPPED, 상해서 버림 → LOOKED_SPOILED(미리 정함),  
  빈칸(안 정함) → NOT_ASKED. 먹음 통은 줄을 남기지 않음. "모두 같은 까닭"은 못 먹음 통에만 펼침

### 3-14. personal_standards (나만의 기준)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| member_id | BIGINT | N | 기본 키 1, → members (CASCADE) |
| version | INTEGER | N | 기본 키 2. 1부터 |
| next_container_count | SMALLINT | N | 1 ~ 28. 양 답 "모자랐음"이면 만든 통 + 1을 여기 저장 (+1은 이때 한 번만, D-36) |
| menu_pair | VARCHAR(40)[] | N | 메뉴 이름 0 ~ 2개, 짝 없음 = 빈 배열 (API null과 대응) |
| changed_reasons | VARCHAR(16)[] | N | API enum 8개 값만 (CHECK `<@`) |
| rule_no | SMALLINT | N | 1 이상 |
| base_plan_id | BIGINT | N | 고유. (base_plan_id, member_id) → plans (CASCADE) |
| decided_at | TIMESTAMPTZ | N | 정한 때 |

- base_plan_id 고유 = 판 하나가 근거인 기준 1줄. 판 결과 고치기(P21)는 그 줄을 새 값으로 고침  
- 지금 기준 = 회원의 가장 큰 version (기본 키 색인으로 읽음)  
- 통 수 안내 규칙 3(모자랐음)도 next_container_count를 그대로 씀. 다시 +1 하지 않음 (D-36)

### 3-15. guide_views (안내 열람 기록)

- 칸: guide_view_id(기본 키), plan_id(→ plans CASCADE), kind(4종), recipe_id·recipe_version, guide_id(1 ~ 40자),  
  container_id(1 이상, 값만), opened_at  
- CHECK: STORAGE_METHOD면 레시피 번호·버전 필수, SAME_INGREDIENT_OTHER_MEAL이면 안내 번호·통 번호 필수 (API와 같음)  
- 부분 고유: `uq_guide_views_ingredient_filter(plan_id) WHERE kind = 'INGREDIENT_FILTER_USED'` = 재료 단추 판당 1번  
- 누른 재료 칸 0개 (NFR-S7). 색인 `(plan_id, opened_at)`

### 3-16. reminder_reservations (알림 예약)

- 칸: reservation_id(기본 키), member_id + plan_id(복합 → plans CASCADE), kind(NEXT_PLAN_DAY_BEFORE·REST_3DAYS),  
  send_date, status(RESERVED·CANCELLED·SENT, 기본 RESERVED)  
- status SENT = 알림 차례를 씀 (보냄·앱 안내로 대신함 모두). 전달 결과는 `notification_records.status` 한 곳에만 둠  
  (10장 3번). 지난 "보내는 중" 기록을 앱 안내로 바꿀 때도 그 예약을 SENT로 고침  
- 부분 고유: `(plan_id, kind, send_date) WHERE status <> 'CANCELLED'` (결정 3)  
- 색인: `ix_reminder_reservations_due(send_date) WHERE status = 'RESERVED'`(아침 작업 고르기), `(member_id)`  
- 저녁 알림은 예약을 만들지 않고 판 설정(`plans.evening_*`)으로 고름 → kind CHECK에서 EVENING_REMINDER 뺌

### 3-17. notification_records (알림 기록)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| record_id | BIGINT IDENTITY | N | 기본 키 |
| member_id | BIGINT | N | → members (CASCADE) |
| notice_date | DATE | N | 알림 날짜 (한국 날짜) |
| kind | VARCHAR(24) | N | 알림 3종 |
| reservation_id | BIGINT | Y | → reminder_reservations. 저녁 알림 ⇔ 널 (CHECK) |
| status | VARCHAR(16) | N | SENDING·SENT·FAILED·UNDELIVERABLE·NO_RESPONSE·APP_NOTICE, 기본 SENDING |
| created_at | TIMESTAMPTZ | N | 넣은 때 (먼저 넣고 확정, NFR-N3) |
| finished_at | TIMESTAMPTZ | Y | SENDING ⇔ 널. 결과 남길 때 채움 |

- 고유: `uq_notification_records_member_date(member_id, notice_date)` = 하루 1회 (NFR-N1, 결정 3)  
- 부분 고유: `(reservation_id) WHERE reservation_id IS NOT NULL` = 예약 하나에 기록 1개  
- 색인: `ix_notification_records_sending(created_at) WHERE status = 'SENDING'` 지난 "보내는 중" 정리

### 3-18. challenges · challenge_participations · challenge_period_ends (v1.1)

- challenges: challenge_id(기본 키), name(1 ~ 40자), invite_code(고유, `^[A-Z0-9]{6,10}$`), start_date ≤ end_date,  
  days(1 이상). 개인 기록이 아니라 탈퇴 때 남김  
  - v1.1 (0003): host_member_id(→ members SET NULL, 만든 사람), created_at, days 1 ~ 14, end_date = start_date + days − 1.  
    초대 번호는 헷갈리는 글자 뺀 31자에서 6자 (`secrets`)  
- challenge_participations: participation_id(기본 키), challenge_id(→ challenges RESTRICT), member_id(→ members  
  CASCADE), status(JOINED·QUIT, QUIT ⇔ quit_at 값), plan_id((plan_id, member_id) → plans, 본인 판만), completed  
  (plan_id 있을 때만 값), joined_at, quit_at  
  - 고유 `(member_id, challenge_id)`, 부분 고유 `(plan_id) WHERE plan_id IS NOT NULL`, 색인 `(challenge_id, status)`  
- challenge_period_ends: participation_id(기본 키, → 참가 CASCADE) = 참가 하나에 기간 끝남 1줄,  
  outcome(NOT_COMPLETED·COMPLETION_KEPT·JUDGED_ON_PLAN_END), ended_on

### 3-18-1. challenge_photos (챌린지 먹음 사진, v1.1)

| 칸 | 형 | 널 | 제약·뜻 |
|----|----|----|--------|
| photo_id | BIGINT IDENTITY | N | 기본 키 |
| member_id · plan_id | BIGINT | N | (plan_id, member_id) → plans CASCADE (본인 판만) |
| container_id | INTEGER | N | (plan_id, container_id) → containers CASCADE. 고유 (plan_id, container_id) = 통 하나에 1장 |
| storage_key | VARCHAR(80) | N | 고유. `{sub SHA-256 앞 32자}/{UUID}.jpg` (`PHOTO_STORAGE_DIR` 아래 상대 경로) |
| byte_size | INTEGER | N | 1 이상 (상한은 설정 값 1MB, 앱이 검사) |
| width · height | SMALLINT | N | 1 ~ 4096 |
| uploaded_at | TIMESTAMPTZ | N | 올린 때 (P33 차례) |

- 사진 파일은 DB가 아니라 VM 디스크 볼륨(`photo-data`)에 둠. 줄이 파일의 유일한 목록  
- 보이는 사진 = 참가 JOINED + 그 참가의 판 + 통 지금 상태 EATEN. 되돌린 통 사진은 숨고 다시 먹음이면 다시 보임  
- 다시 올리면 같은 줄의 storage_key를 바꾸고 옛 파일을 커밋 뒤 지움

### 3-19. company_metrics_monthly (회사 지표 집계 조회, VIEW, v1.0) — 2026-12-12 개발 계획 보완

- 근거: HighLevel 9.4 3번·15.2 8번 (사용자 팀 확정 "개인 번호 없는 집계 조회를 v1.0에 둠"). 표가 아니라 조회라  
  Row 클래스·표 수(21개)는 그대로. 원문 DDL은 `prep-service-schema.md` 6-1  
- 묶음: 판 끝 달(`ended_month`) × 출시 번호(`release_no`). 칸: 끝난 판 수, 통 기록 있는 판 수, Σ 만든 통·먹은 통·빈칸,  
  완료율(Σ ÷ Σ, 확정 값), 안내 그대로 쓴 판 수·그 판들의 완료율(AI C4 도입 조건), 다음 판이 이어진 판 수  
- 개인 번호(회원 번호·sub·판 번호) 칸 0개. 읽는 길은 기록 남는 운영 열람 계정뿐 (API 없음, NFR-PREP-035)  
- "이어 하기 비율"의 기간 기준(예: 7일 안)은 이 조회에 넣지 않음. 다음 판 이어짐 여부만 셈 (기간 기준은 가정, 피오 확인)

---

## 4. 결정 대기 1 ~ 6 결정

| # | 항목 | 결정 | 근거·트레이드오프 |
|---|-----|-----|---------------|
| 1 | 통 번호 규칙 | 1조 가정 채택. 늘릴 때 `plans.last_container_id + 1`부터, 줄일 때 "안 정함" 통 중 번호 큰 것부터 지움, 지운 번호 재사용 안 함. `last_container_id` 칸을 Row·도메인에 더함 | 통 줄을 지우면 "가장 큰 번호"를 통 목록만으로 알 수 없음(예: 1 ~ 6에서 5·6 지운 뒤 늘리면 5 재사용). 이력·늦게 온 체크·까닭이 엉뚱한 통에 붙는 것을 막음. 대안 "지운 통 표시(소프트 삭제)"는 모든 조회에 조건이 붙어 버림 |
| 2 | 멱등 키 저장·보관 | 고유 키 `(owner_sub, idempotency_key)`, 응답 요약 JSONB. 보관 30일(가정), 탈퇴 때 즉시 지움 | sub로 묶어 가입 전 첫 판 시작도 같은 표를 씀. 30일 = 기기 보낼 목록이 끊긴 채 머무를 수 있는 기간 + 여유(가정). 30일 뒤 다시 온 요청도 도메인 규칙(같은 상태 무시, 진행 중 판 1개, 판 결과 고유)이 2차로 막음. 지우기는 prep-worker 아침 작업 5단계 (10장 1번) |
| 3 | 알림 기록 고유 키 | `notification_records(member_id, notice_date)` 고유 = 하루 1회. 3일 쉼: 예약 `(plan_id, kind, send_date)` 살아 있는 것 1개 + 기록 `(reservation_id)` 1개 | 기록에는 예정일 칸이 없어, 예정일에서 나온 보낼 날을 가진 예약을 한 줄로 묶고 예약당 기록 1개로 막음. 보낸(SENT) 예약이 있으면 같은 날 새 예약도 막힘 → 같은 예정일 두 번 0건 |
| 4 | 판 확정 값·최신 값 | 같은 줄에 JSONB 두 칸(`confirmed_numbers`, `latest_numbers`). 확정 = 판 마쳐짐 때 + 확정 마감(판 끝 뒤 첫 08:00 KST) 전 도착한 늦은 체크 + 빈칸 메우기(`includes_fill`), 최신 = 그 뒤 늦은 체크·결과 고치기까지. 두 칸 모두 같은 함수 CHECK | Row(`dict`)·도메인(`ResultNumbers`)과 모양이 같아 바꾸기 코드가 단순. 이력 표로 나누는 안은 "확정은 한 번" 규칙을 행 수로 지켜야 해 복잡. 회사 지표 쿼리는 JSONB 꺼내기가 필요하나 판 수 1,000명 × 연 50판 수준이라 부담 없음 |
| 5 | 판에 복사하는 레시피 번호 | `VARCHAR(40)` + CHECK `^[a-z0-9][a-z0-9-]{0,39}$` (containers·plan_recipes·guide_views 3곳) | recipe-service API 패턴과 같게 해 잘못된 번호가 들어오면 저장소에서도 거절. 외래 키는 두지 않음 (데이터 독립성) |
| 6 | 탈퇴 지우기 범위 | 회원 1줄 지우기 → CASCADE로 판·통·이력·통 수 이력·내 메뉴·판 레시피·판 결과·다음 판 일정·까닭·양 답·나만의 기준·열람 기록·알림 예약·알림 기록·챌린지 참가·기간 끝남 모두. 멱등 키는 sub로 지움. 뒷정리 대기에 sub 넣기. 한 트랜잭션. 챌린지(반)·작업 기록은 남김 | PRD NFR-S4 지울 목록 + 응답 요약에 남은 판 번호까지. CASCADE는 표를 더해도 지우기 빠짐이 생기지 않음(빠짐 0 검증이 쉬움). 대가: 회원 줄을 잘못 지우면 모두 사라짐 → 회원 지우기는 탈퇴 UseCase 한 곳만 씀. 시퀀스의 "딸린 것 먼저 지움" 호출은 남겨도 결과 같음 |

### 4-1. 결정 1 통 번호 예시 (가디언 점검용)

| 차례 | 동작 | 통 목록 (상태) | last_container_id |
|-----|-----|-------------|------------------|
| 1 | 만든 통 6 기록 | 1 ~ 6 (모두 안 정함) | 6 |
| 2 | 5·6 먹음 체크 | 1 ~ 4 안 정함, 5·6 먹음 | 6 |
| 3 | 통 수 4로 줄임 | 1·2 안 정함, 5·6 먹음 (3·4 지움) | 6 |
| 4 | 통 수 5로 늘림 | 1·2·7 안 정함, 5·6 먹음 | 7 |
| 5 | 통 수 1로 줄임 | 거절 409 (체크된 2통보다 적음) | 7 |

---

## 5. 소비 완료율 계산

### 5-1. 쓰는 칸

| 값 | 칸 | 뜻 |
|---|----|---|
| 만든 통 수 | `containers` 줄 수 (판별) → 판 끝 때 `*_numbers.made_count` | 통 수 = 통 목록 개수 |
| 먹은 통 수 | `containers.status = 'EATEN'` 줄 수 → `*_numbers.eaten_count` | 먹음만 분자 |
| 분모에만 드는 것 | NOT_EATEN·DISCARDED_SPOILED·UNDECIDED → `not_eaten_count`·`safe_discard_count`·`blank_count` | NFR-C3 |
| 계산 제외 | `plan_results.no_container_record = true` (만든 통 0) | 완료율 null (NFR-C4) |
| 확정·최신 | `confirmed_numbers`(회사 지표) / `latest_numbers`(화면) | NFR-C5 |

### 5-2. 계산식

- 판 하나: 완료율 = `eaten_count ÷ made_count` (made_count 0이면 계산 안 함, null)  
- 저장 값 `completion_rate`는 반올림 전 비율(0 ~ 1). 화면 표기는 소수 첫째 자리 반올림 정수 %이며 먹은 통 수를 함께 보임  
- 회사 핵심 지표(기간·출시 번호별) = Σ 확정 먹은 통 ÷ Σ 확정 만든 통 (판별 비율의 평균이 아님. 정의가 "먹은 끼니 ÷ 만든 끼니")

```sql
-- 진행 중 판 하나의 현재 값 (화면 진행 현황)
SELECT count(*) FILTER (WHERE status = 'EATEN') AS eaten_count,
       count(*) AS made_count
FROM prep.containers
WHERE plan_id = $1;

-- 회사 지표: 출시 번호별 소비 완료율 (확정 값, 통 기록 없음 판 제외)
SELECT p.release_no,
       sum((r.confirmed_numbers ->> 'eaten_count')::int)::numeric
         / NULLIF(sum((r.confirmed_numbers ->> 'made_count')::int), 0) AS completion_rate
FROM prep.plan_results r
JOIN prep.plans p ON p.plan_id = r.plan_id
WHERE r.no_container_record = FALSE
  AND r.ended_date BETWEEN $1 AND $2
GROUP BY p.release_no;
```

### 5-3. 경계 상황 (가디언 점검 대상)

| 상황 | 저장 결과 |
|-----|---------|
| 6통 중 5통 먹음, 1통 상해서 버림 | made 6, eaten 5, safe_discard 1, 83.3%(0.8333) |
| 1통 판 못 먹음 | made 1, not_eaten 1, 0% |
| 통 기록 없이 마지막 날 지남 | no_container_record 참, made 0, completion_rate null |
| 마지막 날 23:50에 끊긴 채 체크, 다음 날 07:00 도착 | 확정 마감(판 끝 뒤 첫 08:00 KST) 전 → 확정·최신 모두에 듦 (NFR-C10, APPLY_LATE_CONFIRMED). 00:05에 앱을 열어 판이 먼저 마쳐졌어도 같음 |
| 같은 체크가 09:00 도착 | 확정 값 그대로, 최신 값에만 듦 (APPLY_LATE) |
| 23:50 누름이 07:00 도착, 그 사이 00:10에 빈칸 메우기로 같은 통을 정함 | 누른 시각이 마지막 바뀜(00:10)보다 이름 → 무시 (IGNORE_OLDER), 결과 그대로 |
| 판 끝 뒤 빈칸 메우기 | 확정·최신 모두 다시 셈, includes_fill 참 |
| 판 결과 고치기 | 최신 값만 고침, made_count는 확정과 같아야 함 (CHECK) |
| 돌아보기에서 못 먹음 통을 "상함이 보임"으로 답함 | 그 통은 상해서 버림. 최신 값만 not_eaten −1·safe_discard +1, 확정 값·완료율 그대로 (D-39) |
| 판 끝 판정이 API·작업에서 동시에 | 판 결과 기본 키로 1줄만 (두 번째는 `ON CONFLICT DO NOTHING`) |

---

## 6. 보관·삭제 정책

| 데이터 | 두는 기간 | 지우는 방법 |
|-------|---------|----------|
| 회원(sub·동의) | 탈퇴할 때까지 | 탈퇴 트랜잭션 (결정 6) |
| 판·통·이력·결과·까닭·양 답·나만의 기준·내 메뉴 | 탈퇴할 때까지 | members CASCADE |
| 체크 시각·화면 연 시각 (`pressed_at`·`elapsed_seconds`) | 탈퇴할 때까지 | members CASCADE |
| 기기 토큰·알림 동의 | 알림 끄거나 탈퇴할 때까지 | 안 받음이면 앱이 지움 + CHECK로 ACCEPTED 아닌 토큰 거절 |
| 알림 예약·알림 기록 | 탈퇴할 때까지 (가정) | members CASCADE. 탈퇴 뒤 남은 예약 0건 (NFR-S8) |
| 챌린지 참가·기간 끝남 | 탈퇴할 때까지 | members CASCADE |
| 아이디·비밀번호 해시·닉네임 (v1.1) | 탈퇴할 때까지 | members 줄과 함께 |
| 로그인 세션 (v1.1) | 로그아웃·만료(90일)·탈퇴 | A05가 지움, 만료는 그 회원 로그인 때, 탈퇴는 CASCADE |
| 챌린지 먹음 사진 줄 + 파일 (v1.1) | 탈퇴할 때까지 (그만두면 숨김만) | 줄은 CASCADE, 파일 폴더는 P16 커밋 뒤 지움, 실패하면 아침 작업 4단계가 `pending_cleanups.sub`로 다시 |
| 프로필 사진 줄 + 파일, 기본 그림 열쇠 (v1.1 G-2) | 바꾸거나 지울 때, 또는 탈퇴할 때까지 | 줄 지움 + 커밋 뒤 파일 지움. 탈퇴는 폴더째 |
| 멱등 키 기록 | 30일 (가정) + 탈퇴 즉시 | 탈퇴 때 sub로 지움. 30일 지난 줄은 prep-worker 아침 작업 5단계가 `created_at` 색인으로 지움 |
| 탈퇴 뒷정리 대기 (탈퇴 표시) | Cognito 계정 지우기 성공 + 접근 토큰 유효 시간(가정 1시간) 뒤 첫 아침 작업까지 (최대 약 하루, D-43) | prep-worker 아침 작업 4단계가 지움 |
| 챌린지(반)·작업 기록 | 운영 데이터, 기간 없음 | 개인정보 없음 |
| 복사본(자동 백업) | 14일 (가정) | RDS 자동 백업 보존 14일. 탈퇴 기록은 14일 뒤 사람 손 없이 사라짐 (NFR-S4, 물리 설계) |
| 운영자 열람 기록 (NFR-S13) | 법률 검토 때 정함 | 이 저장소 표 아님. DB 감사 로그 방식 확정 (2026-12-12 사용자 팀), 세부 설정은 물리 설계 |

- 탈퇴 트랜잭션 (prep-service, 시퀀스 `prep-service-회원탈퇴.puml`)

```sql
-- 한 트랜잭션. $1 = sub
SELECT member_id FROM prep.members WHERE sub = $1 FOR UPDATE;
DELETE FROM prep.members WHERE sub = $1;                -- CASCADE로 개인 기록 모두
DELETE FROM prep.idempotency_records WHERE owner_sub = $1;
INSERT INTO prep.pending_cleanups (sub) VALUES ($1) ON CONFLICT (sub) DO NOTHING;  
-- v1.1: auth_sessions·challenge_photos·profile_photos 줄도 members CASCADE.
-- 커밋 뒤 PHOTO_STORAGE_DIR/{sha256(sub)[:32]}/ 폴더 지움
```

- 받지 않는 것: 건강 정보, 재료 단추로 누른 재료, 위치, 연락처, 이메일 → 칸 0개.  
  사진은 챌린지 판 먹음 사진과 프로필 사진만 서버에 둠 (v1.1 결정 C-7·G-2), 챌린지 밖 먹음 사진은 지금처럼 기기 안

---

## 7. 동시성·잠금

| 상황 | 방법 |
|-----|-----|
| 같은 판에 체크·통 수 고치기·빈칸 메우기가 겹침 | 판 줄 `SELECT ... FOR UPDATE` (판 애그리게이트 단위로 차례 처리) |
| 같은 회원의 판 시작이 겹침 | 회원 줄 `FOR UPDATE` + 부분 고유 `uq_plans_member_active` |
| 같은 멱등 키가 거의 동시에 두 번 | `INSERT ... ON CONFLICT DO NOTHING RETURNING` → 0줄이면 되돌리고 새 트랜잭션에서 먼저 들어간 응답을 읽음 (R9). 고유 위반 예외를 쓰지 않음 (PostgreSQL은 예외 뒤 트랜잭션이 깨짐) |
| 판 끝 판정 겹침·몰아 처리 | `plan_results` 기본 키 + `ON CONFLICT DO NOTHING` |
| 알림 두 번 | 기록 먼저 넣고 확정 (회원 + 날짜 고유) → 그 뒤 보냄 |
| 작업 두 번 시작 | `job_records` 임대 잠금 (아래). 임대 시간 지난 잠금은 다시 잡음 (작업이 죽어도 다음 실행이 이어 감) |

```sql
-- 작업 잠금 잡기. $1 = 작업 이름, $2 = 지금, $3 = 임대 시간 (아침 120분·저녁 25분, 가정)
UPDATE prep.job_records
SET locked_at = $2
WHERE job_name = $1
  AND (locked_at IS NULL OR locked_at < $2 - $3::interval)
RETURNING last_success_date;   -- 0줄이면 잠금 못 잡음 → 할 일 0건으로 끝

-- 잠금 풀기 (성공)
UPDATE prep.job_records
SET locked_at = NULL, last_success_date = $2, last_success_at = $3, last_failed_steps = '{}', last_counts = $4
WHERE job_name = $1;
```

- 행 잠금(`FOR UPDATE`)을 작업 내내 쥐는 안은 판마다 따로 확정하는 작업 구조와 맞지 않아 임대 방식을 고름  
- 잠금은 겹친 실행만 막음. 같은 날 겹치지 않은 두 번째 실행은 잠금을 잡고 단계를 모두 돌되 고유 키·상태 조건으로  
  단계마다 0건이 됨 (건너뜀 아님, 2026-12-14 D-47, NFR-PREP-065 "결과가 같음"). `last_success_date`로 건너뛰지 않는 까닭:  
  일부 실패 뒤 다시 돌리기와 오늘 새로 생긴 몫(탈퇴 뒷정리 등)을 막지 않으려 함

---

## 8. 캐시 사용

| 대상 | 위치 | 키 | TTL | 비고 |
|-----|-----|----|-----|-----|
| 규칙 설정 값 (`RuleConfig`) | prep-service·prep-worker 메모리 (`ParameterStoreConfigProvider`) | 설정 값 경로 1개 | 5분 (가정) | 읽기 실패면 마지막 값으로 계속 (T7) |
| 판·통·결과 기록 | 캐시 안 함 | - | - | 강한 일관성 (통 수 = 통 목록 개수) |

- Redis 등 캐시 서버 없음 (논리 아키텍처 3장, NFR-PREP-040). Redis database 할당표·recipe-service 캐시는  
  `cache-db-design.md` 참조

---

## 9. 클래스 설계 변경 (이번 단계)

| 파일 | 바꾼 곳 | 까닭 |
|-----|-------|-----|
| `docs/design/class/prep-service.puml` | `PlanRow`에 `+ last_container_id: int` | 결정 1 (지운 번호 재사용 막기) |
| 같은 파일 | 도메인 `Plan`에 `+ last_container_id: int`, Plan 노트 2줄 | `_next_container_id()`가 읽을 값. `confirmed_container_count` 뜻(판 시작 때 값, 안 바뀜) 명시 |
| 같은 파일 + `prep-service-simple.puml` | `PurgeExpiredIdempotencyRecordsUseCase`·`Result` 더함, `IdempotencyRepository`·구현에 `delete_created_before(cutoff)`, `RuleConfig.idempotency_retention_days = 30`, `JobRunner` 칸·관계 | 10장 1번 (설계 통합 검증 2026-12-11) |
| 같은 파일 | `ReservationStatus` 노트(SENT = 차례 씀), `NotificationRecordRepository` 노트(결과 남길 때 예약도 SENT) | 10장 3번 (enum 값은 3개 그대로) |
| `package-structure.md` | member usecase에 `purge_expired_idempotency_records.py` 1개, 클래스 432·모듈 124 | 10장 1번 |

- `bash .temp/tools/check-puml.sh docs/design/class/prep-service.puml` 다시 실행: PASS
- 2026-12-11 HighLevel 리뷰 반영(`docs/design/review/highlevel-리뷰기록.md`): `StatusDecision`에 `APPLY_LATE_CONFIRMED`·  
  `IGNORE_OLDER`, `ContainerStatusPolicy.decide` 인자 3개(받은 시각·판 끝 시각·마지막 바뀜 누른 시각),  
  `PlanEndPolicy.confirm_deadline`, `IdempotencyRepository.insert`를 `ON CONFLICT DO NOTHING RETURNING`으로.  
  표·칸은 바꾸지 않음 (`plans.ended_at`, 통 상태 이력 `pressed_at` 색인을 그대로 씀)

---

## 10. 남은 확인

| # | 내용 | 누가 | 언제 |
|---|-----|-----|-----|
| 1 | 멱등 키 30일 정리 실행 자리 → **처리함: 더함.** 아침 작업 5단계 "멱등 키 정리"(탈퇴 뒷정리 다음) = `PurgeExpiredIdempotencyRecordsUseCase`가 `IdempotencyRepository.delete_created_before(지금 - 30일)` 부름. 보관 일수는 `RuleConfig.idempotency_retention_days`(가정). 근거: sub로 묶인 기록을 필요 이상 두지 않음, 1,000명 기준 연 약 150만 줄 쌓임 막음(가정). 기준 시각 하나라 밀린 날·두 번 실행도 결과 같음. 대안 "JobRunner가 저장소를 바로 부름"은 작업 입구가 트랜잭션을 맡게 돼 안 고름 | 아키 | 처리함 (2026-12-11 설계 통합 검증) |
| 2 | 만든통기록 시퀀스 문구 → **처리함.** 통 기록: "판 줄의 last_container_id(= n)·상태 '진행 중' 바꾸기", 통 수 고치기: "늘렸으면 last_container_id 바꾸기 (줄일 때는 그대로)" + "통 수 칸 없음, 만든 통 수 = 통 줄 수". 근거: plans 표에 통 수 칸 없음, 통 수 = containers 줄 수 (3-6장, NFR-C7). 대안 "통 수 칸을 표에 더함"은 줄 수와 어긋날 자리가 생겨 안 고름 | 아키 | 처리함 (2026-12-11 설계 통합 검증) |
| 3 | 알림 예약 상태 → **처리함: 값 안 늘림.** 예약 SENT = "알림 차례를 씀"(보냄·앱 안내 모두), 앱 안내 갈래도 예약은 SENT. 지난 "보내는 중" 정리 때도 예약을 SENT로. enum·CHECK 3개 그대로, 컬럼 COMMENT만 더함. 근거: 전달 결과는 `notification_records.status` 한 곳에만 둬야 두 표가 어긋나지 않음, 예약 상태는 "다시 고르지 않음"만 알면 됨. 대안 "APP_NOTICE 값 더함"은 같은 결과를 두 곳에 적고 enum·CHECK·시퀀스를 함께 고쳐야 해 안 고름 | 아키 | 처리함 (2026-12-11 설계 통합 검증) |
| 4 | 챌린지 완주 "판정 시각": 시퀀스는 남긴다고 하나 `ChallengeParticipationRow`에 칸 없음. 필요하면 Row·표에 함께 더함 (v1.1) | 아키 | v1.1 첫 묶음 전 |
| 5 | `containers.recipe_id`가 같은 판 `plan_recipes`에 있어야 하는지 (외래 키 후보) → **처리함 (2026-12-12 개발 계획 D-29): 외래 키 두지 않음.** v1.0은 레시피 고르기(P08)가 없어 통 메뉴 RECIPE를 400으로 거절함(D-04). v1.1 P08을 열 때 다시 봄 | 아키·데브-백 | 처리함 |
| 6 | 저장소 루트 `docker-compose.yml`은 로컬용 MariaDB. 이 설계는 PostgreSQL(부분 색인·JSONB·배열·`?&` 연산자 사용) → MariaDB에서 그대로 안 돎. 로컬도 PostgreSQL로 바꿔야 함 (이번에 안 고침) | 데브-백·파이프 | 개발 환경 구성 때 |
| 7 | DDL은 파서 검사만 통과. 실제 PostgreSQL 실행(제약·CASCADE 동작, 함수 CHECK)은 첫 Alembic 적용 때 통합 시험으로 확인 | 데브-백·가디언 | 개발 1주차 |
| 8 | 보관 기간 가정 값(멱등 키 30일, 알림 기록 탈퇴까지, 복사본 14일)은 법률 검토 때 확정 (PRD 12.3 9번). 2026-12-12 사용자 팀: 가정 값으로 시작, 출시 전 법률 검토 때 확정 (기본값 확정) | 인사이트 | 출시 전 |
| 9 | 운영자 열람 기록(NFR-S13)은 표가 아닌 DB 감사 로그로 남김 (2026-12-12 사용자 팀 확정: 기록 남는 열람 계정) → 물리 설계에서 세부 설정(pgaudit 등) 정함 | 아키 | 물리 설계 |
