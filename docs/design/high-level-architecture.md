# High Level 아키텍처 정의서

> 작성: 아키(소프트웨어 아키텍트) / 작성일: 2026-12-11 / 단계: 설계 Phase 3 / Step 1 HighLevel 아키텍처 정의  
> 상태: v1.1 리뷰 반영 (5명 70개, 반영결과 `docs/design/review/highlevel-반영결과.md`). 다음: 물리 아키텍처 설계  
> 가이드: `{NPD_PLUGIN_DIR}/resources/guides/design/architecture-highlevel.md`, 템플릿 `highlevel-architecture-template.md`  
> 입력: `docs/design/` 설계 산출물 전부(패턴·논리·시퀀스·API·클래스·데이터·캐시·AI), `docs/plan/design/PRD.md` v1.1,  
> `userstory.md` v1.1(UFR 56·NFR 12), `uiux/uiux.md`(화면 24개)  
> 숫자 표시: PRD·설계 문서에 있는 숫자는 출처를 적음. 출처가 없는 비용·지연·사용자 수는 모두 "(가정)"  
> 버전 표시: 패키지 버전은 2026-12-11 PyPI·npm 레지스트리, Python·RDS PostgreSQL은 endoflife.date에서 확인함  
> (`.temp/pypi/`에 받은 원본). AWS 요금은 공인 IPv4·Cognito 연합 MAU만 파이프가 공식 페이지로 확인(2026-12-11),  
> 나머지 요금·기능은 "확인 안 함". 브라우저·AWS 동작 중 확인 못 한 것은 "확인 필요(PoC)"로 적음  
> 원칙: 이 문서는 다른 산출물의 내용을 복사하지 않고 경로로 가리킴. 이 문서에서 새로 정한 것은 "결정"으로 표시

## 읽기 전 용어 풀이

| 말 | 쉬운 설명 |
|---|---------|
| 4+1 뷰 | 시스템을 논리(무엇이 있나)·프로세스(어떻게 흐르나)·개발(코드를 어떻게 나누나)·물리(어디에 놓나) 네 눈과 사용 흐름 하나로 보는 방법 |
| ADR (Architecture Decision Record) | 구조 결정 기록. 무엇을 골랐고, 무엇을 버렸고, 왜 그랬는지를 한 줄씩 남김 |
| 판 / 통 | 한 번에 만든 밀프렙 묶음 / 그 안의 도시락 한 통 (기획 용어 그대로) |
| PWA (Progressive Web App) | 휴대폰 브라우저로 열지만 홈 화면에 추가하면 앱처럼 쓰는 웹 화면 |
| 보낼 목록 (outbox) | 휴대폰 안에 쌓아 둔 "아직 서버에 못 보낸 기록". 연결되면 저절로 보냄 |
| 멱등 키 | 기록마다 붙이는 고유 번호. 같은 번호가 두 번 와도 한 번만 반영 |
| ECS on Fargate / EKS | AWS의 컨테이너 실행 기반. 서버 관리 없는 단순형 / 쿠버네티스 관리형 |
| sub | 로그인 회사(Cognito)가 사람마다 주는 바뀌지 않는 고유 번호. 이름·이메일이 아님 |

---

## 1. 개요 (Executive Summary)

### 1.1 프로젝트 개요

- **비즈니스 목적**: 도시락을 싸는 사람이 만든 밀프렙을 낭비 없이 끝까지 먹도록 도움.  
  핵심 지표는 소비 완료율 = 먹음 통 수 ÷ 만든 통 수 (PRD NFR-C3)  
- **핵심 기능**: 판 짜기(먹을 날·통 수 안내), 만든 통 기록, 하루 10초 끼니 체크, 판 끝 돌아보기와 나만의 기준,  
  다음 판 이어 하기와 알림 3종, 레시피·보관 안내, 반 완주 챌린지(v1.1)  
- **대상 사용자**: 도시락 싸는 자취 교육생·취업준비생(첫 검증), 다음은 1인 가구 직장인 (AGENTS.md 고객유형)  
- **예상 사용자 규모**: 첫 검증 50 ~ 100명 → 1년차 말 활동 1,000명 → 3,000명 때 구조 재검토  
  (PRD NFR-E1·E2, 모두 가정). 점심 1시간 몰림 초당 약 0.1 ~ 3건 (`pattern-definition.md` 규모 어림, 가정)

### 1.2 아키텍처 범위 및 경계

- **시스템 범위**: 첫 버전 v1.0(Must) ~ v1.1(Should) ~ v1.2(Could). 유저스토리 UFR 56개(PREP 48·RCP 8)·NFR 12개,  
  외부 시퀀스 9개(`docs/design/sequence/outer/01` ~ `09`), API 33개(prep 27·recipe 6)와 같은 범위  
- **포함되는 시스템**

| 이름 | 영문명 | 역할 |
|-----|------|-----|
| 밀프렙 웹앱 | `mealprep-web` | PWA 화면 24개, 기기 먼저 저장, 보낼 목록 재전송 |
| 밀프렙 서비스 | `prep-service` | 회원·판·통·끼니 기록·판 끝·이어 하기·알림 예약·챌린지. 기록의 유일한 주인 |
| 밀프렙 작업 프로세스 | `prep-worker` | `prep-service`와 같은 코드의 두 번째 입구. 아침 8시·30분 간격 작업 |
| 레시피안내 서비스 | `recipe-service` | 레시피·보관·맛 바꾸기 안내 읽기 전용. DB 없음 |
| 레시피 내용 파일 + CI 검사 | (내용 저장소) | 출처·날짜·금지어 검사를 통과한 내용만 S3에 올림 |

- **제외되는 시스템**: 흐름 10 후원 완주 챌린지(v2.0, 외부 시퀀스 E10 뺌), 앱 장터 앱, 관리 화면,  
  첫 버전 AI 기능(0개), 먹음 사진의 서버 저장(출시 결정 대기, uiux.md 12장), 홍보 랜딩페이지와 버튼 기록  
  (Netlify·Supabase에 이미 따로 있음, 이 구조 밖), 운영자 열람 API(API 설계 27개에 없음, 11.2.2)  
- **외부 시스템 연동**

| 외부 시스템 | 연동 방식 | 쓰는 곳 | 실패 영향 |
|----------|--------|------|--------|
| (E) 카카오 로그인 | Amazon Cognito 사용자 풀의 OIDC 제공자 | 가입·로그인 (T5) | 새 로그인만 막힘. 가입한 사람의 체크는 그대로 (NFR-A1) |
| (E) Firebase Cloud Messaging | `prep-worker`가 `firebase-admin`으로 발송 | 알림 3종 (T11) | 3번 재시도 뒤 앱 안내로 대신 (NFR-A4) |
| (E, 조건부) LLM API (Claude) | `recipe-service` 안 모듈(C3), 서비스 밖 도구(C5 초안, CI·내용 담당 PC). 도입 조건 충족 때만 | C3 메뉴 이름 잇기, C5 초안 | C3는 사전 결과로 폴백, C5는 사람 손 작성 (9장). API 키는 C3·C5 따로 |

### 1.3 문서 구성

이 문서는 4+1 뷰 모델을 기반으로 구성되며, 논리적/물리적/프로세스/개발 관점에서 아키텍처를 정의함.  
상세 설계는 각 산출물에 있고, 이 문서는 전체 그림·결정 이유(13장 ADR)·사용자 팀 확인 필요(15.3)를 한곳에 모음

---

## 2. 아키텍처 요구사항

### 2.1 기능 요구사항 요약

| 영역 | 주요 기능 | 우선순위 (유저스토리 6장) |
|------|-----------|----------|
| 가입·탈퇴 | 가입 없이 둘러보기, 판 저장 직전 소셜 로그인, 앱 안 탈퇴 | v1.0 Must (로그인 실패 다시 하기 v1.1) |
| 판 짜기 | 먹을 날 달력, 통 수 안내 규칙(첫 판·나만의 기준), 판 시작 | v1.0 Must (메뉴 짝 v1.1, 나눔 안내 v1.2) |
| 통 기록·체크 | 만든 통 수·고치기, 먹음 한 번 누르기, 못 먹음·버림, 되돌리기, 끊김 대비 | v1.0 Must (도시락 싼 날 수·몰아 체크 v1.1) |
| 판 끝 | 판 끝 판정, 빈칸 메우기, 까닭·양, 판 결과, 나만의 기준 | v1.0 Must (판 결과 고치기 v1.1, 든 돈 v1.2) |
| 이어 하기·알림 | 다음 판 일수, 알림 동의, 예정일 알림, 다음 판 시작 | v1.0 Must (미루기·3일 쉼·저녁 알림 v1.1) |
| 레시피 안내 | 보관 방법 표시, 레시피 목록, 맛 바꾸기 안내 | 보관 표시 v1.0, 목록·다시 보기 조건부, 나머지 v1.1 ~ v1.2 |
| 챌린지 | 반 챌린지 참여, 반 진행 숫자, 완주 판정, 그만두기 | v1.1 |

- 추적표: UFR → 패턴 `pattern-definition.md`, UFR → 서비스 `logical-architecture.md`, UFR → 화면 `uiux.md` 9장

### 2.2 비기능 요구사항 (NFRs)

#### 2.2.1 성능 요구사항

- **응답시간**: 누른 뒤 1초 안 화면 반영, 끊겨도 같음(NFR-P4). 오늘 화면 2초 안 90%(NFR-P7).  
  하루 체크 10초 안(NFR-P1). 서버 목표 체크 저장 p95 300ms·레시피 읽기 p95 200ms (가정, 논리 아키텍처)  
- **처리량**: 점심 피크 초당 약 0.1(100명) ~ 3(3,000명)건에서 오류 0 (가정, 정의서 기대 효과)  
- **동시사용자**: 100 ~ 1,000명 규모의 점심 몰림 (가정). 같은 판 겹침은 판 줄 잠금으로 차례 처리 (5.2)  
- **데이터 처리량**: 1년 쌓이는 기록 1GB 미만(1,000명, 가정). 멱등 키 기록은 30일 정리 (데이터 설계 6장)

#### 2.2.2 확장성 요구사항

- **수평 확장**: 두 서비스는 메모리에 상태를 두지 않아(캐시 빼고) 작업 수를 늘려 확장. `prep-worker`는 잠금으로 1개만  
- **수직 확장**: 저장소는 먼저 크기를 키움. 지표 조회가 무거워지면 읽기 복제본 검토 (Phase 3)  
- **글로벌 확장**: 해당 없음. 국내 단일 지역(서울), 시간 기준 한국 시간 고정 (NFR-C9)

#### 2.2.3 가용성 요구사항

- **목표 가용성**: 월 99% (끼니 체크 저장 기준, 미리 알린 점검 제외. PRD NFR-A6, 가정). 재는 법은 12.3.3  
- **다운타임 허용**: 한 달 약 7시간 (NFR-A6). 바깥 서비스·레시피안내가 멈춰도 체크 저장 실패 0건 (NFR-A1·A3)  
- **재해복구 목표**: RPO 하루치 이하, RTO 4시간 (NFR-A5, 가정). 구조상 RPO는 RDS 시점 복구로 약 5분 (가정)

#### 2.2.4 보안 요구사항

- **인증/인가**: 소셜 로그인 위임(Cognito + 카카오), 진입점 토큰 검증, 본인 판만 (NFR-S11)  
- **데이터 암호화**: 모든 연결 TLS (NFR-S12), 저장소·파일·비밀 값 저장 암호화 (11.2.2)  
- **네트워크 보안**: 서비스는 진입점을 거친 요청만 받음 (논리 SC13, 7.2.2). 저장소는 인터넷에서 닿지 않음  
- **컴플라이언스**: 개인정보 보호법(최소 수집 NFR-S2, 탈퇴 삭제 S4, 만 14세 S14), 받지 않는 정보(건강·재료·사진).  
  보관 기간 가정 값은 법률 검토 때 확정 (PRD 12.3 9번)

### 2.3 아키텍처 제약사항

- **기술적 제약**: 백엔드 Python(사용자 지시 2026-12-11), CLOUD = AWS, 앱은 PWA(정의서 D2). Docker 꺼짐 환경이라  
  로컬 검사는 `.temp/tools/`의 도구로 함  
- **비용 제약**: 운영비 월 15만 원 이내, 3년차 월 30만 원 이내 (PRD NFR-E3, 가정)  
- **시간 제약**: v1.0 약 12주차(2주 스프린트 5개 + 1주 1개 + 점검, 164점), v1.1은 첫 반 사용 기간 안 (userstory 7장, 가정)  
- **조직적 제약**: 개발 3명(데브-백·데브-프론트·파이프) + 시험 1명, 운영 1명 규모 (정의서 C9, 가정).  
  레시피 내용 담당은 인사이트(개발 손 없이 고침, NFR-E4)

---

## 3. 아키텍처 설계 원칙

### 3.1 핵심 설계 원칙

템플릿의 다섯 원칙을 이 MVP 규모에 맞게 바꿔 적용함. 상세 근거는 논리 아키텍처 설계 원칙 P1 ~ P8

1. **작게 시작, 나눌 자리는 미리**: 서비스 2개 + 작업 입구 1개. `prep-service` 안은 회원·밀프렙 기록·챌린지 칸으로  
   나누고 칸 사이는 사건 이름으로만 부름 (P7). 수평 확장은 가능하되 지금은 최소 개수  
2. **장애 격리는 구조로**: 체크 경로(화면 → 진입점 → `prep-service` → 저장소)에 바깥 호출 0개 (P1).  
   Circuit Breaker는 바깥 호출이 사용자 경로에 들어오는 Phase 2부터 (정의서 6.30점)  
3. **느슨한 결합**: 서비스 사이 동기 호출 0개 (P2). 레시피 값은 화면이 넘겨 판에 복사  
4. **관측 가능성**: `/health` 두 서비스, 작업 마지막 성공 시각, 구조화 로그(sub 해시 앞 12자만), CloudWatch 경보  
5. **보안 바이 디자인**: 받지 않는 정보는 칸을 만들지 않음, 사용자 번호는 진입점이 검증한 토큰에서만 꺼냄 (P8)  
6. **하나의 규칙, 두 개의 입구**: 판 끝 판정·알림 고르기 규칙은 한 곳, API와 `prep-worker`가 함께 씀 (P4).  
   규칙의 주인은 서버(Python)임. 화면(TypeScript)은 서버 응답을 따르고 같은 경계 시험 값만 함께 씀 (6.3)

### 3.2 아키텍처 품질 속성 우선순위

| 순위 | 품질 속성 | 중요도 | 전략 |
|------|-----------|--------|------|
| 1 | 기록 정확성 | High | 한 트랜잭션, 상태 + 변경 이력, 멱등 키 고유 제약, 판 결과 1개 (NFR-C1 ~ C12) |
| 2 | 가용성 (체크 저장) | High | 기기 먼저 저장 + 보낼 목록, 바깥 호출을 체크 경로 밖으로, 관리형 백업 |
| 3 | 운영 쉬움·비용 | High | 관리형 서비스, 캐시 서버·브로커 없음, 상시 실행 최소 (NFR-E3) |
| 4 | 보안·개인정보 | High | 최소 수집, 진입점 토큰 검증, 본인 판만, 로그에 개인 값 남기지 않음 |
| 5 | 성능 (체감) | Medium | 서버 속도보다 기기 체감(1초·2초). 오늘 화면은 기기 사본을 먼저 그림 |
| 6 | 확장성 | Low | 1,000명까지 같은 틀. 3,000명 신호 때 서비스 나누기 다시 봄 |

---

## 4. 논리 아키텍처 (Logical View)

### 4.1 시스템 컨텍스트 다이어그램

```
docs/design/logical-architecture.md   (설계서: 서비스 책임, 통신 표 T1 ~ T16, 데이터 흐름, 보안 SC1 ~ SC13)
docs/design/logical-architecture.mmd  (Context Map 그림, Mermaid)
```

### 4.2 도메인 아키텍처

#### 4.2.1 도메인 모델

| 도메인 (업무 칸) | 책임 | 주요 엔티티 (표 이름은 `database/prep-service.md`) |
|--------|------|-------------|
| 회원 (`member`) | 첫 토큰 때 회원 만들기, 동의·만 14세, 알림 동의·기기 토큰, 탈퇴 | 회원 `members`, 뒷정리 대기 `pending_cleanups` |
| 밀프렙 기록 (`plan`) | 판 짜기, 만든 통, 끼니 체크, 판 끝, 나만의 기준, 이어 하기, 알림 예약 | 판 `plans`, 통 `containers`, 통 상태 이력 `container_status_histories`, 판 결과 `plan_results`, 나만의 기준 `personal_standards`, 알림 예약 `reminder_reservations` 등 14개 표 |
| 챌린지 (`challenge`, v1.1) | 반 챌린지 참여, 반 진행 숫자, 완주 판정, 기간 끝 | `challenges`, `challenge_participations`, `challenge_period_ends` |
| 레시피 안내 (`recipe-service`) | 공식 자료로 확인된 레시피·보관·맛 바꾸기 안내 | 내용 파일 `recipes/content.json` (`ContentFile`·`Recipe`·`GuideText`) |
| (공통 운영) | 멱등 키, 작업 잠금·기록 | `idempotency_records`, `job_records` |

#### 4.2.2 바운디드 컨텍스트

```mermaid
flowchart LR
    subgraph PREP["prep-service (+ prep-worker)"]
        MEM["회원 member"]
        PLAN["밀프렙 기록 plan<br/>판 짜기 · 끼니 기록 · 판 끝 · 이어 하기"]
        CHAL["챌린지 challenge<br/>v1.1"]
    end
    subgraph RCPS["recipe-service"]
        RCP["레시피 안내<br/>내용 파일 읽기 전용"]
    end
    subgraph EXT["바깥"]
        IDP["Cognito + 카카오"]
        PUSH["FCM 알림 발송"]
    end
    WEB["mealprep-web<br/>화면이 레시피 값을 넘김"]

    MEM -->|"고객-공급자 · 회원 번호"| PLAN
    MEM -->|"고객-공급자 · 회원 번호"| CHAL
    PLAN -->|"고객-공급자 · 사건 이름 호출<br/>통 상태 바뀜 · 판 결과 기록됨"| CHAL
    CHAL -->|"고객-공급자 · 챌린지 판 시작"| PLAN
    RCP -->|"공표된 언어 · 레시피 번호 버전 이름"| WEB
    WEB -->|"판에 복사"| PLAN
    IDP -->|"순응자 · sub와 그룹"| MEM
    PLAN -->|"얇은 어댑터 · 발송 결과"| PUSH
```

- `prep-service`와 `recipe-service` 사이 선이 없는 것은 의도임 (논리 P2). 관계 유형 근거는 논리 아키텍처 "업무 칸 관계"

### 4.3 서비스 아키텍처

#### 4.3.1 마이크로서비스 구성

| 서비스명 | 책임 | 진입 경로 | 저장소 |
|----------|------|--------|------|
| `mealprep-web` | PWA 화면, 기기 저장(IndexedDB), 보낼 목록 7개 경로 재전송, 두 서비스 응답 합치기 | (화면 파일) | 기기 안 |
| `prep-service` | 회원·밀프렙 기록·챌린지 칸. 판 하나의 규칙을 한 트랜잭션으로 지킴 | `/api/prep/*` (27개) | RDS PostgreSQL `prep` |
| `prep-worker` | 아침 작업(판 끝 판정·챌린지 기간 끝·알림·탈퇴 뒷정리·멱등 키 정리), 저녁 알림 작업(v1.1) | 없음 (스케줄러) | 같은 저장소 |
| `recipe-service` | 레시피·보관·맛 바꾸기 안내, 내용 버전 알려 주기 | `/api/recipes/*` (6개, GET 공개) | 없음 (S3 내용 파일 + 메모리) |

- 경로 목록 기준: `docs/design/sequence/api-path-list.md`, 명세 `docs/design/api/*.yaml`

#### 4.3.2 서비스 간 통신 패턴

- **동기 통신**: REST(HTTPS, JSON, camelCase). 사용자 경로 동기 깊이 최대 2단(진입점 → 서비스 → 저장소).  
  GraphQL 안 씀 (화면 1종, 경로 33개로 충분)  
- **비동기 통신**: 메시지 브로커 없음. 비동기는 세 가지뿐: 기기 → 서버 보낼 목록 재전송, 스케줄러 → `prep-worker`,  
  FCM 푸시. 칸 사이 사건은 같은 프로세스·같은 트랜잭션 안 호출 (ADR-007)  
- **데이터 일관성**: 여러 서비스에 걸친 저장 0건 → Saga·Event Sourcing 안 씀 (정의서 5.15점 미적용).  
  강한 일관성은 PostgreSQL 한 트랜잭션 + 고유 제약, 중복은 멱등 키, 화면과 서버 차이는 서버 값이 기준

---

## 5. 프로세스 아키텍처 (Process View)

### 5.1 주요 비즈니스 프로세스

#### 5.1.1 핵심 사용자 여정

- 근거: `uiux.md` 3-1 한 바퀴 흐름(화면 번호), 유저스토리 E01 ~ E09. 굵은 갈래는 v1.0, (v1.1) 표시는 v1.1

```mermaid
flowchart TD
    A["01 첫 화면<br/>가입 없이 둘러보기"] --> B["02 먹을 날 고르기"]
    B --> C["03 통 수 정하기<br/>통 수 안내 규칙"]
    C -->|"판 시작"| D{"가입했나"}
    D -->|"아니오"| E["04 가입 안내 · 05 처리방침<br/>카카오 로그인"]
    E --> F["판 시작 저장<br/>POST /api/prep/plans"]
    D -->|"예"| F
    F --> G["08 만든 통 기록<br/>09 내 메뉴 이름 · 공통 보관 안내 3줄"]
    G --> H["10 오늘<br/>먹음 한 번 누르기"]
    H -->|"날마다 되풀이 · 끊겨도 기기에 먼저"| H
    H -->|"못 먹음"| I["11 못 먹음 고르기"]
    I --> H
    H -->|"마지막 통 또는 마지막 날 다음 날"| J["판 끝 판정<br/>아침 8시 작업 또는 앱 열 때"]
    J --> K["15 빈칸 메우기"]
    K --> L["16 까닭과 양"]
    L --> M["17 판 결과<br/>소비 완료율 · 나만의 기준"]
    M --> N["18 다음 판 날짜"]
    N -->|"새 판 짜기"| B
    N -->|"그날 시작할게요"| O["19 알림 동의"]
    O --> P["예정일 하루 전 알림<br/>FCM"]
    P -->|"새 판 시작"| B
    H -.->|"(v1.1) 남은 통 2개 이하"| Q["23 맛 바꾸기"]
    Q -.-> H
    M -.->|"(v1.1) 판 결과 기록됨"| R["24 반 챌린지 완주 판정"]
```

- 두 번째 판부터는 03에 나만의 기준이 미리 채워지고 가입 안내가 없음 (uiux 3-1)  
- 판이 끝나도 저절로 넘어가지 않음. 10의 "판 돌아보기" 단추를 눌러야 15로 들어감 (uiux 3-1)

#### 5.1.2 시스템 간 통합 프로세스

```
docs/design/sequence/outer/01-처음시작하기.puml            (E01, 가입·탈퇴)
docs/design/sequence/outer/02-판시작하기.puml              (E02)
docs/design/sequence/outer/03-레시피고르기와보관방법확인.puml (E03)
docs/design/sequence/outer/04-만든통기록하기.puml          (E04)
docs/design/sequence/outer/05-매끼니체크하기.puml          (E05, 끊김 대비)
docs/design/sequence/outer/06-맛바꾸기안내받기.puml        (E06)
docs/design/sequence/outer/07-판끝돌아보기.puml            (E07)
docs/design/sequence/outer/08-완주챌린지참여하기.puml      (E08, v1.1)
docs/design/sequence/outer/09-다음판이어하기.puml          (E09, 알림)
docs/design/sequence/inner/{서비스명}-{시나리오}.puml       (내부 29개: prep-service 18 · prep-worker 6 · recipe-service 5)
```

### 5.2 동시성 및 동기화

- **동시성 처리 전략**: 판 애그리게이트 단위로 차례 처리. 같은 판의 체크·통 수 고치기·빈칸 메우기는 판 줄  
  `SELECT ... FOR UPDATE`. 진행 중 판 1개는 회원 줄 잠금 + 부분 고유 색인 (데이터 설계 7장)  
- **락 관리**: 작업 겹침은 `job_records` 임대 잠금(아침 120분·저녁 25분, 가정). 작업이 죽어도 임대 시간이 지나면  
  다음 실행이 이어 감. 행 잠금을 작업 내내 쥐지 않음  
- **이벤트 순서 보장**: 보낼 목록은 누른 차례대로 보냄(기기, 막힌 건 처리는 6.6). 같은 키 두 번은 고유 제약이 막고  
  처음 응답을 돌려줌 (R9, 처리 방식 6.5 2번)  
- **누른 시각 규칙 (결정, 리뷰 반영)**  
  - 체크 시각은 기기의 누른 시각. 서버 받은 시각보다 미래이거나 판 시작보다 이르면 받은 시각으로 바꿈 (NFR-C10, 가정)  
  - "나중"은 누른 시각으로 셈: 누른 시각이 그 통의 마지막 바뀜 누른 시각보다 이르면 바꾸지 않음(`IGNORE_OLDER`).  
    두 기기 순서 뒤바뀜·멱등 키 30일 정리 뒤 다시 온 옛 체크도 이 규칙이 막음  
- **판 끝과 확정 마감 (결정 ADR-020, 가디언 1번)**  
  - 판 끝 판정은 앱 열 때(`GET /api/prep/today`)와 아침 08:00 작업 중 먼저 오는 쪽이 함 (같은 `JudgePlanEndUseCase`)  
  - 확정 마감 = 판 끝 시각 뒤 처음 오는 08:00 KST. 판이 이미 마쳐졌어도 마감 전 도착한 늦은 "그때" 체크는  
    확정·최신 값 모두에 듦(`APPLY_LATE_CONFIRMED`), 마감 뒤 도착은 최신 값에만 듦(`APPLY_LATE`, NFR-C5)  
  - 까닭: PRD NFR-C10 문구("아침 8시 전 도착이면 그때 체크")와 데이터 설계 5-3 표를 바꾸지 않고, 앱 열 때 판정으로  
    15 빈칸 메우기에 바로 들어가는 흐름도 지킴. 표·칸 추가 없음 (`plans.ended_at`으로 셈)  
  - 기각한 안: 앱 열 때 판정을 임시로 두고 08:00에 확정 → 판 상태가 하나 늘고 15 입구가 08:00까지 막힘  
  - 시험: 마지막 날 23:50 누름 → 00:05 앱 열기 → 07:00 도착 / 09:00 도착, 00:10 빈칸 메우기와 겹침 (12.4)  
- **읽기 경로의 쓰기**: `GET /api/prep/today`는 판 끝 판정(판 결과 넣기·사건 전달)을 할 수 있어 읽기 전용 세션이 아님.  
  판 결과 넣기는 `ON CONFLICT DO NOTHING`이라 두 번 열어도 결과 1개

---

## 6. 개발 아키텍처 (Development View)

### 6.1 개발 언어 및 프레임워크 선정

#### 6.1.1 백엔드 기술스택

- 가이드는 "핵심 서비스는 Spring Boot 우선, AI 구현 서비스는 Python 우선"이나, 사용자 지시("python 사용으로",  
  2026-12-11)로 모든 백엔드를 Python으로 함 → ADR-001  
- 버전: 2026-12-11 PyPI 최신 GA. 시작은 이 버전으로 고정하고 이후 올림은 CI 시험 통과 때만

| 서비스 | 언어 | 프레임워크 | 선정이유  |
|----------|------|---------------|----------|
| `prep-service` | Python 3.15 (3.15.3, 2026-12-08) | FastAPI 0.167 + Uvicorn 0.56, Pydantic 2.14, SQLAlchemy 2.1(동기 `Session`) + Alembic 1.20, psycopg 3.3, boto3 1.44(탈퇴 때 Cognito 지우기), firebase-admin 7.8(같은 이미지) | 입력 범위를 Pydantic으로 선언, OpenAPI 자동, 한 트랜잭션·고유 제약을 SQLAlchemy로 |
| `prep-worker` | 같음 (같은 이미지) | 같은 코드, 시작 명령만 `python -m mealprep.prep.worker morning`·`evening` + firebase-admin 7.8, tenacity 9.2 | "하나의 규칙, 두 개의 입구"(P4) |
| `recipe-service` | Python 3.15 | FastAPI 0.167 + Uvicorn 0.56, Pydantic 2.14, boto3 1.44, cachetools 8.0 | 읽기 전용·DB 없음. 메모리 Cache-Aside |
| 공통 `mealprep.common` | Python 3.15 | pydantic-settings 2.16, boto3 (Parameter Store) | 오류 모양·camelCase·KST 시계·설정·`/health`를 두 서비스가 같게 |
| 시험 | - | pytest 9.2 | 기록 정확성·경계(마지막 날)를 시험으로 보장 (데브-백 원칙) |

- 정의서 D1은 "SQLAlchemy 2.0"이었으나 2026-12-11 최신 GA는 2.1.10 → 2.1로 맞춤 (API 차이는 개발 시작 때 확인)  
- Python 3.15는 나온 지 두 달 남짓이라, Sprint 1 준비 몫에서 의존 패키지 설치·시험이 안 되면 3.14로 내림 (결정 규칙)  
- 토큰 검증은 진입점이 하므로 서비스에 PyJWT를 넣지 않음 (정의서 FI 수단의 PyJWT는 진입점 우회 대비 후보로만)  
- **동기·비동기 (결정 ADR-018, 데브-백 2번)**: 동기 SQLAlchemy `Session` + `def` 경로 함수(FastAPI 스레드풀).  
  `async def` 경로 안에서 동기 저장소를 부르지 않음(이벤트 루프 막힘). 까닭: `prep-worker`와 같은 코드, 0.25 vCPU 규모,  
  클래스 설계 `UnitOfWork.__enter__`가 동기. 스레드풀 수 = 연결 풀 상한(6.5 4번)으로 맞춤  
- **잠금 도구 (가정, Sprint 1 확정)**: uv 작업공간 하나(`common`·`prep-service`·`recipe-service`) + 잠금 파일 1개.  
  이미지 2개가 같은 잠금 파일로 설치. 표의 의존은 `package-structure.md` 4장 목록과 같게 둠

#### 6.1.2 프론트엔드 기술스택

- **언어**: TypeScript 7.0 (7.0.2, npm 2026-12-11)  
- **프레임워크**: React 19.3 + Vite 8.4, PWA는 vite-plugin-pwa 2.0(Workbox), 기기 저장 IndexedDB(얇은 감싸기),  
  알림은 Firebase JS SDK 13.5(messaging), 로그인은 Cognito 관리형 로그인 + PKCE(라이브러리는 프론트엔드 설계에서 확정)  
- **선정 이유**  
  - 화면 24개·부품 목록(uiux 5장)·상태가 많은 오늘 화면(상태 A ~ G)을 부품 단위로 나누고 시험하기 쉬움  
  - 서버 화면 그리기(SSR)가 필요 없음(로그인 뒤 개인 화면, 검색 노출 없음) → Next.js 대신 정적 빌드 + S3/CloudFront  
  - 보낼 목록·기기 먼저 저장은 Service Worker + IndexedDB로 PWA 표준 기능 안에서 됨 (정의서 OF)  
  - 프로토타입(HTML)의 화면 구조·문구·그림을 그대로 옮길 수 있음. 앱 장터 앱(Phase 3 후보)도 같은 API 사용  
- 화면 API 층 결정 (넘어온 항목 3): 모든 응답 오류를 `ErrorResponse` 모양으로 맞추는 정규화 함수를 한 곳에 둠 (8.1.1)  
- TypeScript 7.0은 새 컴파일러라 주변 도구가 안 되면 6.x로 내림 (6.1.1 Python 내림 규칙과 같은 결정 규칙)

#### 6.1.3 화면 결정 (리뷰 반영, 데브-프론트)

| 번호 | 결정 | 까닭·확인 |
|-----|-----|---------|
| 1 | 서비스 워커는 1개. vite-plugin-pwa `injectManifest`로 직접 쓴 SW에 미리 받기 + 알림 받기(Firebase)를 함께 넣고, `getToken`에 그 등록(`serviceWorkerRegistration`)을 넘김 (ADR-021) | 두 SW가 같은 범위를 다투면 끊김 대비나 알림 중 하나가 깨짐. Sprint 1 PoC "SW 하나로 끊김 열기 + 알림 받기" (14.1) |
| 2 | 알림 가능 판별 = 홈 화면 실행(`display-mode: standalone`) + Firebase `isSupported()`. 안 되는 기기면 19에서 허락 창 대신 "홈 화면에 추가" 안내로 갈래 | 아이폰은 홈 화면 앱에서만 웹 알림 (iOS 16.4 이상, 확인 필요(PoC)). 안내 화면·문구는 기획 쪽에 넘김 (15.3 아래) |
| 3 | 첫 체크 때 `navigator.storage.persist()` 요청. 사진은 IndexedDB에 Blob으로 크기 줄여 저장, 한도 넘으면 오래된 사진부터 안내 뒤 지움 | 홈 화면 추가 안 한 사파리는 오래 안 쓰면 스크립트 저장소를 지울 수 있음(WebKit 정책, 확인 필요(PoC)). 프로토타입 dataURL 방식은 옮기지 않음 |
| 4 | 화면 날짜는 늘 `Asia/Seoul` 기준으로 셈(기기 시간대 무시). 판 끝 판정의 주인은 서버, 화면은 표시·입구만 | 3.1 원칙 6. 경계 시험 값 JSON 한 벌을 pytest·화면 시험이 같이 읽음 (6.3) |
| 5 | 뿌리 글자 크기를 시스템 글꼴 크기에서 받고(글꼴 이름만 Pretendard로 덮음) 나머지는 `rem` | 아이폰 사파리가 설정 글자 크기를 따르는 방식은 확인 필요(PoC). 실제 기기 가장 큰 글자 수동 점검 (6.3) |
| 6 | 글꼴은 woff2 + 한글 부분 집합, 쓰는 굵기 2 ~ 3개, `font-display: swap`. 미리 받기 크기 상한 1.5MB(가정)를 CI에서 검사 | 프로토타입 TTF 3개 약 7.7MB는 NFR-P7 2초를 넘김. 공식 파일로 바꾸면 보이는 굵기가 바뀜(Regular 속이 Bold였음) → 기획 쪽 확인 |
| 7 | 화면 예산 (가정): 10 오늘 첫 그리기 JS 200KB(gzip) 이하, 알림 SDK·레시피 화면은 늦게 불러오기, Lighthouse CI(중간급 안드로이드 + 느린 4G) | NFR-P7. 숫자는 첫 측정 뒤 다시 정함 |
| 8 | 첫 버전 앱에 GTM(구글 태그 매니저)을 넣지 않음. 기기 보낼 목록 지연은 서버 로그(받은 시각 − `pressedAt`)로 셈 (8.4.2) | 최소 수집 NFR-S2, CSP 단순화. 랜딩·프로토타입의 GTM은 그대로 |

- 프론트엔드 설계에서 정할 목록과 후보 (확정은 프론트엔드 설계)

| 항목 | 후보 | 메모 |
|-----|-----|-----|
| 화면 이동 | React Router | 화면 24개 |
| 서버 값 가져오기·되돌리기 | TanStack Query | 기기 먼저 반영 뒤 서버 값으로 맞춤 (400·409) |
| IndexedDB 감싸기 | idb | 보낼 목록·오늘 판 사본·사진 |
| API 형 | `openapi-typescript`로 두 yaml에서 생성 | 계약이 바뀌면 빌드가 깨지게 함 |
| 로그인 | OIDC 전용 가벼운 라이브러리 먼저 (Amplify 전체는 무거움) | PKCE, 11.2.1 |
| 시험·접근성 | Vitest + Playwright + axe | 6.3 |

### 6.2 서비스별 개발 아키텍처 패턴

| 서비스 | 아키텍처 패턴 | 선정 이유 |
|--------|---------------|-----------|
| `prep-service` (+ `prep-worker`) | Clean | 규칙이 많고(통 상태 4개, 확정/최신 값, 이어 하기) 입구가 둘(API·작업)이라 도메인·유스케이스를 프레임워크에서 떼어 둠. 바깥 경계(FCM·Cognito·저장소)만 약속(ABC) |
| `recipe-service` | Layered | 읽기 전용, 저장소 없음, 규칙 적음. 층을 더 나눌 까닭이 없음. 구현이 하나면 약속 없음 |
| `mealprep.common` | (라이브러리) | 프레임워크 없는 모듈(`schema`·`errors`·`time`·`config` 약속)과 FastAPI 모듈(`web`)을 나눔 |

- 근거와 의존 방향: `docs/design/class/architecture-pattern-rationale.md`, 패키지·파일: `class/package-structure.md`  
- 모노레포 한 저장소: `common/`·`prep-service/`·`recipe-service/` + (결정) `mealprep-web/`. 이미지 2개(prep·recipe)

### 6.3 개발 가이드라인

- **코딩 표준**: [개발주석표준](https://github.com/unicorn-plugins/npd/blob/main/resources/references/standard_comment.md)  
  - Python 적용: PEP 8, 형 표시 필수, 린트·형 검사 도구(예: ruff·mypy)는 Sprint 1 준비 몫에서 확정  
  - API 필드 camelCase, 파이썬 안쪽 snake_case (`CamelModel`), 오류는 `ErrorResponse` 하나  
- **테스트 전략**: [테스트코드표준](https://github.com/unicorn-plugins/npd/blob/main/resources/references/standard_testcode.md)  
  - 표준 원칙을 pytest로 적용. 도메인·유스케이스는 저장소 없이 시험, 저장소 시험은 실제 PostgreSQL  
  - 저장소 시험을 돌릴 곳 (데브-백 9번): (1) CI `services: postgres:18` (2) 로컬은 Docker 켜기 또는 PostgreSQL 18 직접  
    설치 + 시험 전용 DB. 저장소 시험은 `-m integration` 표시로 나눠 단위 시험만으로도 돎  
  - 필수 시험: 같은 멱등 키 2번(동시 포함), 작업 2번 돌림·하루 거름, 남의 판 404  
  - 경계 표 시험 (`pytest.mark.parametrize`): 데이터 설계 5-3 경계 표 전부, KST 00:00·23:59·08:00 확정 마감 전후,  
    미래·판 시작 전 `pressed_at`, 만든 통 0 → null, 회사 지표가 Σ ÷ Σ(판별 비율 평균 아님), 1/8·3/8·5/8·7/8 반올림  
  - 경계 시험 값은 JSON 한 벌(`tests/boundary-cases.json`, 가정)로 두고 pytest·화면 시험이 같이 읽음  
  - 시간대 통합 시험 (가디언 4번): 컨테이너 `TZ=UTC`·DB `timezone=UTC` 상태에서 22:59/23:00/23:01 UTC(08:00 KST 앞뒤),  
    14:59/15:00 UTC(KST 자정). 시각은 앱이 `Clock`에서 모두 넣고 DB 기본값 `now()`는 예비로만 씀 (`FixedClock`이 닿게).  
    EventBridge Scheduler 일정은 시간대 `Asia/Seoul`로 인프라 코드에 지정 (UTC 식으로 쓰지 않음)  
  - 같은 규칙 두 곳 왕복 시험: 도메인 `ResultNumbers`가 만든 값은 모두 CHECK `is_valid_result_numbers` 통과, 틀린 값은  
    CHECK에 걸림. 첫 Alembic 적용 시험에서 함수·부분 색인 5개가 있는지 확인  
  - 화면: 비행기 모드 E2E(Playwright)로 1초 반영·재전송 중복 0 확인 (정의서 기대 효과), 막힌 건이 맨 앞인 보낼 목록  
  - 수동 점검: 아이폰·안드로이드 가장 큰 글자 설정에서 10 오늘 먹음 버튼이 보임 (6.1.3 5번)

### 6.4 로컬 개발 환경 (넘어온 항목 6)

- **결정: 로컬 저장소도 PostgreSQL로 맞춤.** 저장소 뿌리 `docker-compose.yml`은 MariaDB 11.4이나, 설계 DDL은  
  부분 색인·JSONB·배열·`?&` 연산자·`TIMESTAMPTZ`를 써서 MariaDB에서 그대로 돌지 않음 (데이터 설계 10장 6번)  
- 로컬 PostgreSQL 주 버전은 운영과 같은 18 (8.2.1). 이번 단계에서 파일은 고치지 않음 → 파이프가 개발 환경 구성 때 바꿈  
- 로컬 Parameter Store·S3 대신: `pydantic-settings` 환경 변수 + 로컬 내용 파일 경로로 바꿔 끼움 (`ConfigProvider` 약속)

### 6.5 백엔드 구현 규칙 (리뷰 반영, 결정)

1. **트랜잭션 경계**: UseCase 하나 = `UnitOfWork` 하나. Router·Gateway는 commit하지 않음. 칸 사이 사건을 받는 쪽은  
   같은 UoW 객체를 씀 (ADR-007). FCM·Cognito 같은 바깥 호출은 커밋 뒤에만 함  
2. **멱등 기록**: 업무 바꾸기와 같은 트랜잭션에서 `INSERT ... ON CONFLICT DO NOTHING RETURNING`으로 넣음. 0줄이면  
   예외 없이 `rollback()` 뒤 같은 UoW의 새 트랜잭션에서 먼저 들어간 응답을 읽어 돌려줌. 고유 위반 예외에 기대지 않음  
   (PostgreSQL은 예외 뒤 트랜잭션이 깨짐). 클래스·내부 시퀀스 11개·데이터 설계 7장을 이 방식으로 고침  
3. **API 호환 (v1 안)**: 필드 더하기만 함(지우기·이름 바꾸기·필수 더하기 금지), 새 응답 필드는 선택. 새 요청 필드는  
   서버를 먼저 배포하고 화면을 그 뒤에 배포(화면 배포는 서버 배포 끝난 뒤, 10.1.2). 깨지는 변경은 `/api/prep/v2` +  
   옛 경로 30일 유지(멱등 키 보관과 같음). 화면은 `X-Client-Version` 머리글을 보내고 서버 로그에 남김  
4. **연결 풀·시간 제한 예산 (가정, 물리 설계에서 DB 최대 연결 수 확인)**: 작업당 `pool_size` 5 · `max_overflow` 5,  
   풀 대기 3초, `statement_timeout` 5초, `lock_timeout` 3초 → 진입점 10초 안에 서비스가 `ErrorResponse` 500을 돌려줌.  
   합계 = prep 최대 3개 × 10 + `prep-worker` 10 = 40 연결  
5. **상태 확인 두 갈래**: `/health`는 프로세스만 봄(ECS 컨테이너 상태 확인), `/health/ready`는 DB·설정 값까지 봄(배포 뒤  
   점검·경보 지표용). 저장소가 잠깐 끊겨도 작업이 줄줄이 다시 뜨지 않게 함 (데브-백 12번·가디언 10번)  
6. **로그에 값 남기지 않음**: Uvicorn 접근 로그 끔(`--no-access-log`), 요청 로그는 `RequestLoggingMiddleware` 하나만(경로  
   틀·상태·지연·요청 번호). 400 `VALIDATION_ERROR`의 `details`·오류 로그에 입력 값(`input`)을 넣지 않음  
7. **요청 번호**: 진입점이 `X-Request-Id` = `$context.requestId`를 넣고, 미들웨어가 읽어 로그에 남김(없으면 새로 만듦)  
8. **완료율 반올림**: 반올림은 화면 한 곳만. 서버가 기준과 견줄 때는 정수 비교(`eaten × 100 ≥ 기준 × made`)  
9. **기능 켜기 (NFR-C11)**: 판마다 다른 동작은 `plans.release_no`로 가름. 출시 번호 설정 값은 배포와 따로 바꾸므로  
   Rolling 중 옛·새 작업이 함께 돌아도 판 시작 값은 하나. 진행 중 판은 끝까지 그 판의 출시 번호대로 동작  
10. **규칙 설정 값**: 판 끝 판정은 설정 값을 쓰지 않음(0시 KST·안 정함 0개). 설정 값을 쓰는 알림 고르기는 `prep-worker`  
    한 입구라 두 입구 어긋남이 없음. 운영 규칙: 설정 값 바꾸기는 07:30 ~ 08:30 KST를 피하고 `rule_version`을 올림

### 6.6 화면 보낼 목록 규칙 (리뷰 반영, 결정)

- **보내는 때**: 앱 열 때 · `online` 사건 · 화면이 다시 보일 때 · 다른 요청 성공 직후. Background Sync는 되는 기기에서만  
  덤(아이폰 사파리는 지원 안 함, 확인 필요(PoC)). 끊김 판정은 `navigator.onLine` 대신 요청 실패·시간 초과로 함  
- **응답별 처리** (데브-프론트 3번·가디언 9번)

| 응답 | 보낼 목록 | 화면 |
|-----|---------|-----|
| 2xx (같은 상태·이미 반영됨 포함) | 그 건 지움 | 서버 값으로 맞춤 |
| 400·404·409 (`PLAN_ENDED`·`ALL_CONTAINERS_CHECKED` 등) | 그 건만 지우고 다음 건 진행 | 서버 값으로 되돌림 + 안내 (논리 329행) |
| 401 | 멈춤 → 토큰 새로 받기(T16) 뒤 다시. 안 되면 다시 로그인까지 보관 | "다시 로그인해 주세요" |
| 429·5xx·시간 초과·읽을 수 없는 실패 | 줄 전체 멈춤, 대기 늘리며 다시(1·2·4 ··· 최대 60초, 가정) | 끊김과 같게 다룸 |

- **오래 못 보냄 칩**: 가장 오래된 건이 24시간(가정) 넘게 남으면 10 오늘 상태 D 칩 표시 (uiux 상태 D)  
- **몰아 보내기**: 한 번에 한 건씩, 체크 20건 몰아 보내기 시험(12.4). 진입점 상한(초당 50)보다 충분히 낮음  
- **토큰과 기기 (데브-프론트 6번)**: 접근 토큰은 메모리, 갱신 토큰은 IndexedDB(끊김 뒤 재전송용). 갱신 토큰 수명 30일  
  (Cognito 설정, 가정 → 15.3). 보낼 목록 한 건마다 만든 사람 `sub`를 붙이고 지금 로그인한 `sub`와 다르면 보내지 않음.  
  로그아웃 때 남은 건 수를 보여 주고 확인. 토큰을 스크립트 저장소에 두므로 CloudFront 응답 머리글로 CSP를 씀  
- **401·429 구분 대비안**: 진입점이 직접 만든 거절 응답에 CORS 머리글이 빠지면 화면이 상태 번호를 못 읽음(확인 필요(PoC)).  
  그러면 보내기 전 토큰 `exp`를 보고 미리 갱신하고, 읽을 수 없는 실패는 끊김으로 다뤄 보낼 목록을 유지함  
- **보낼 목록 저장 모양**: 판(스키마 버전) 번호를 붙이고, 모양이 바뀌면 옛 건을 옮긴 뒤 보냄

---

## 7. 물리 아키텍처 (Physical View)

- 이 장은 HighLevel 수준임. 서브넷 크기·보안 그룹 규칙·작업 크기 확정은 물리 아키텍처 설계(파이프·아키)에서 함

### 7.1 클라우드 아키텍처 패턴

#### 7.1.1 선정된 클라우드 패턴

- **패턴명**: MVP 10개 (`pattern-definition.md` 평가표 7.0점 이상)  
  Static Content Hosting · Federated Identity · Retry · Scheduler Agent Supervisor · External Configuration Store ·  
  Compute Resource Consolidation · Health Endpoint Monitoring · Cache-Aside · Gateway Offloading · Gateway Routing  
  - 보조 기법 5개: 기기 먼저 저장, 멱등 키, 상태 + 변경 이력, 데이터 복사로 격리, 같은 서비스 안 사건 전달  
  - Phase 2: Rate Limiting·Circuit Breaker·Publisher-Subscriber·Queue-Based Load Leveling(신호 때)  
- **적용 이유**: 운영 1명·월 15만 원(E3)에서 정확성(C12)과 끊김 대비(A2)를 지킴. 10개 중 7개는 AWS 관리형 설정으로 끝남  
- **예상 효과**: 체크 저장 실패 0건, 판 결과 중복 0건, 알림 중복 0건, 운영비 월 15만 원 안 (정의서 기대 효과 표)

#### 7.1.2 클라우드 제공자

- **주 클라우드**: AWS, 서울 리전 `ap-northeast-2` (CLOUD = AWS, 사용자가 국내)  
- **멀티 클라우드 전략**: 없음. 바깥 의존은 FCM(구글)·카카오 로그인뿐이며 둘 다 체크 경로 밖  
- **하이브리드 구성**: 없음. 사내 시스템·옛 시스템 연동 없음

### 7.2 인프라스트럭처 구성

#### 7.2.1 컴퓨팅 리소스

- 실행 기반은 ADR-003(D4) 권장안 ECS on Fargate 기준. EKS를 고르면 7.3 표로 바꿈. 사양은 모두 가정

| 구성요소 | 사양 (가정) | 스케일링 전략 |
|----------|------|---------------|
| 웹서버 (`mealprep-web`) | S3 버킷(정적 파일) + CloudFront 배포 1개 | 관리형. 서버 없음 |
| 진입점 | API Gateway HTTP API 1개 + Cognito 사용자 풀 1개 | 관리형. 요청 수 비례 과금 |
| 앱서버 `prep-service` | ECS 서비스 1개, 작업 0.25 vCPU · 0.5GB, 평소 1개 | CPU 60% 목표 추적, 1 → 3개 |
| 앱서버 `recipe-service` | ECS 서비스 1개, 작업 0.25 vCPU · 0.5GB, 평소 1개 | CPU 60% 목표 추적, 1 → 2개 |
| 작업 `prep-worker` | EventBridge Scheduler → ECS 작업 실행(RunTask), 0.25 vCPU · 0.5GB, 끝나면 사라짐 | 잠금으로 동시 1개 |
| 데이터베이스 | RDS for PostgreSQL 18, `db.t4g.micro` 단일 AZ, gp3 20GB, 자동 백업 14일, 삭제 방지 켬·지울 때 마지막 스냅숏 필수·인프라 코드 보존(Retain) | 먼저 크기 키우기, 1,000명 접근 때 다중 AZ 검토 |
| 내용 파일 | S3 버킷(버전 관리) `recipes/content.json` | 관리형 |

- 두 서비스를 ECS 서비스 2개로 나눠 띄움 (결정): 레시피안내가 멈춰도 `prep-service` 작업에 번지지 않게(NFR-A3,  
  정의서 충돌 대응 3), 한 클러스터·같은 이미지 틀이라 Compute Resource Consolidation은 클러스터 단위로 지킴  
- 정의서 D4 어림의 "실행 단위 1개(컨테이너 2개)"와 다름: 서비스 2개 × 0.25 vCPU면 자원 합이 같아 비용 차이가 작고(가정)  
  진입점 연결(Cloud Map)이 서비스마다 하나라서임 (7.2.2)  
- 화면 배포 규칙 (데브-프론트 13번, 결정): (1) 없는 주소는 `index.html`로 돌림(한 쪽 화면) (2) `index.html`·`sw.js`는  
  캐시 안 함, 해시 붙은 파일은 오래 캐시 (3) 새 서비스 워커는 보낼 목록이 빈 때만 바꿈(체크 도중 새로 고침 없음)  
  (4) 빌드별 폴더로 올리고 진입 파일만 바꿔 되돌림 (10.1.2)

#### 7.2.2 네트워크 구성

```mermaid
flowchart TB
    U["휴대폰 PWA"]
    subgraph EDGE["AWS 관리형 바깥 영역"]
        CF["CloudFront<br/>화면 파일 · TLS"]
        S3W[("S3 화면 파일")]
        GW["API Gateway HTTP API<br/>TLS · JWT 인증기 · 요청 상한 · 접근 로그"]
        COG["Cognito 사용자 풀"]
        SCH["EventBridge Scheduler<br/>08:00 KST · 30분 간격"]
        SSM["Parameter Store"]
        S3C[("S3 내용 파일 버전 관리")]
    end
    subgraph VPC["VPC ap-northeast-2"]
        LINK["VPC Link"]
        subgraph PUB["공개 서브넷 2개 · 들어오는 길은 VPC Link 보안 그룹만"]
            PS["prep-service 작업"]
            RS["recipe-service 작업"]
            WK["prep-worker 작업"]
        end
        subgraph PRI["비공개 서브넷 2개 · 인터넷 길 없음"]
            DB[("RDS PostgreSQL")]
        end
        MAP["Cloud Map 서비스 찾기"]
        S3E["S3 게이트웨이 엔드포인트"]
    end
    FCM["(E) FCM"]
    KAKAO["(E) 카카오"]

    U --> CF --> S3W
    U --> GW
    U --> COG --> KAKAO
    GW -.->|"토큰 서명 키"| COG
    GW --> LINK --> MAP
    MAP --> PS
    MAP --> RS
    SCH --> WK
    PS --> DB
    WK --> DB
    RS --> S3E --> S3C
    PS --> SSM
    WK -->|"나가는 길 공인 IP"| FCM
```

- 진입점 → 서비스: HTTP API 비공개 연동(VPC Link) + Cloud Map 서비스 찾기 (권장). 대안은 내부 ALB (7.3)  
- 나가는 길: NAT 게이트웨이를 두지 않고 작업에 공인 IP를 붙임 (결정, 비용). 들어오는 길은 보안 그룹으로  
  VPC Link만 허용 → 진입점 우회 막기(SC13). 저장소는 비공개 서브넷, 작업 보안 그룹에서만 5432  
- NAT 없음의 대가: 작업이 인터넷 주소를 가짐(들어오는 길은 막힘). 보안 기준이 더 엄격해지면 NAT 게이트웨이  
  (월 고정비 생김, 금액 확인 안 함) 또는 인터페이스 엔드포인트로 바꿈 → 물리 설계에서 다시 봄  
- AI 도입 때(조건부) LLM 직접 API도 같은 나가는 길을 씀 → Bedrock VPC 엔드포인트 고정비 없음 (ADR-008)  
- AWS 서비스 길 (파이프 13번): S3만 게이트웨이 엔드포인트. ECR(API·이미지)·Parameter Store·CloudWatch Logs·  
  Cognito 관리 API(사용자 지우기)는 공인 IP로 바깥 주소를 씀. 인터페이스 엔드포인트로 바꿀 때 목록: `ecr.api`·`ecr.dkr`·  
  `ssm`·`logs`·`cognito-idp` (엔드포인트 요금 확인 안 함)  
- 예약 작업 네트워크 (파이프 7번): EventBridge Scheduler → RunTask 대상에 서브넷·보안 그룹·공인 IP 켬을 인프라 코드에  
  명시. 빠지면 이미지를 못 받아 알림이 조용히 안 감 → 작업 멈춤 사건 경보 (8.4.2)

#### 7.2.3 보안 구성

- **방화벽**: 보안 그룹 3개(VPC Link · 서비스 작업 · 저장소)로 최소 허용. 네트워크 ACL은 기본값  
- **WAF**: 첫 버전 없음. AWS WAF는 HTTP API에 직접 붙지 않음(REST API·CloudFront·ALB 등만, AWS 문서 이번에 다시  
  확인 안 함). 진입점 요청 상한으로 막고, 남용이 보이면 CloudFront 앞단 또는 REST API 전환과 함께 검토 (Phase 2)  
- **DDoS 방어**: AWS Shield Standard(기본 포함). CloudFront·API Gateway 관리형 보호  
- **VPN/Private Link**: VPN 없음. 운영자 저장소 접속은 bastion 서버 없이 Session Manager 방식 (물리 설계에서 확정)

### 7.3 실행 기반 비교와 월 비용 어림 (ADR-003 보조)

| 안 | 구성 | 월 어림 (가정, AWS 요금 확인 안 함) | 판단 |
|---|----|-------------|-----|
| A. ECS Fargate + Cloud Map (권장) | 7.2 그림 그대로 | 운영 50명 이하 약 50 ~ 65달러 (약 7.2 ~ 9.3만 원), 1,000명 약 64 ~ 79달러 (약 9.2 ~ 11.3만 원) | E3 안, 서버 관리 없음 |
| B. ECS Fargate + 내부 ALB | A에서 Cloud Map 대신 ALB | A + 약 18 ~ 22달러 | 상태 확인·배포 전환이 익숙함. 비용 늘어남 |
| C. EKS | 클러스터 1 + 작은 노드 2 + 부하 분산기 + RDS | 약 130달러 이상 (약 19만 원 이상) | NPD 가이드·도구와 같음. E3 넘음 |

- 환율 1달러 = 1,430원 (정의서와 같은 가정). A 내역(가정): 작업 2개 상시 약 18 ~ 22, RDS 약 20 ~ 25, 공인 IPv4 2개  
  약 7, CloudWatch 약 3 ~ 8, CloudFront·S3·API Gateway·ECR·Parameter Store 합 약 3 ~ 5달러  
- 정의서 D4 어림(45 ~ 60달러)보다 조금 높음: 공인 IPv4·로그 비용을 더 셈  
- 공식 요금 확인 2항목 (파이프, 2026-12-11, https://aws.amazon.com/vpc/pricing/ · https://aws.amazon.com/cognito/pricing/)  
  - 공인 IPv4: 주소 1개 시간당 0.005달러 → 평소 2개 7.20달러(약 1.03만 원), 늘었을 때 5개 18.00달러. 위 가정 맞음  
  - Cognito 연합(OIDC) MAU: 카카오는 기본 소셜이 아니라 OIDC 제공자로 붙어 연합 요금. 무료 50 MAU(계정 단위), 넘으면  
    MAU당 0.015달러 → 100명 0.75 · 300명 3.75 · 1,000명 14.25달러(약 2.0만 원) · 3,650명 54.00달러(약 7.7만 원)  
  - 기본 소셜(구글·애플)·직접 가입은 무료 10,000 MAU라 함께 열면 그 사용자는 0원 → 15.3 2번 결정 자료  
- 개발 환경 (파이프 6번, 가정): RDS·작업을 쓸 때만 켜고 밤·주말에 끄는 예약 작업으로 약 10 ~ 15달러, 늘 켜면 약 25 ~ 30달러.  
  멈춘 RDS가 며칠 뒤 저절로 켜지는지는 확인 필요(물리 설계)  
- 합계 어림 (가정): 1,000명 때 운영 64 ~ 79 + 개발 10 ~ 15 = 약 74 ~ 94달러(약 10.6 ~ 13.4만 원) → E3(15만 원) 안이나 여유가  
  작음. 3,650명(BEP 가정) 때는 Cognito만 54달러라 E3를 넘을 위험 → 15.1 위험, 15.3 2번  
- 나머지 항목(NAT·인터페이스 엔드포인트·Fargate·RDS·CloudWatch 서울 단가)은 확인 안 함. Pricing Calculator 전체 재계산은  
  물리 설계 때 파이프

---

## 8. 기술 스택 아키텍처

### 8.1 API Gateway & Service Mesh

#### 8.1.1 API Gateway

- **제품**: Amazon API Gateway HTTP API (정의서 GR·GO 수단)  
- **주요 기능**: 인증, 라우팅, 레이트 리미팅, 모니터링  
- **설정 전략**

| 항목 | 설정 (결정, 숫자는 가정) | 근거 |
|-----|------------------|-----|
| 경로 | `ANY /api/prep/{proxy+}` → prep-service, `GET /api/recipes` + `GET /api/recipes/{proxy+}` → recipe-service. 탐욕 변수 `{proxy+}`는 하위 경로만 잡아 목록 `GET /api/recipes`를 한 줄 더 둠(데브-백 1번). 경로는 떼지 않고 전체 그대로 넘김(서비스 경로가 `/api/...` 전체). 두 경로 실제 호출은 Sprint 1 PoC | 논리 T2·T3, recipe API 299줄 |
| 인증 | `/api/prep/*` 모든 메서드에 Cognito JWT 인증기(액세스 토큰 기준). `/api/recipes` 두 경로는 GET만, 인증기 없음 | SC1·SC7 |
| 사용자 번호 전달 | 인증기 붙은 경로의 연동 요청 매핑: `overwrite:header.X-Mealprep-User-Sub` = `$context.authorizer.claims.sub`. 그룹 머리글은 첫 버전에 넘기지 않음(관리자 경로 없음, 11.2.1). 배열 클레임 머리글 모양은 그룹을 쓸 때 PoC로 확인 | 넘어온 항목 3, 데브-백 13번 |
| 머리글 위조 막기 | 덮어쓰기(`overwrite`)라 화면이 같은 이름을 보내도 진입점 값으로 바뀜. 모든 경로에서 `remove:header.X-Mealprep-User-Groups`, 공개 경로는 `X-Mealprep-User-Sub`도 지움 | SC1·SC13 |
| 요청 번호 | 모든 경로 `overwrite:header.X-Request-Id` = `$context.requestId` (6.5 7번) | 데브-백 11번 |
| 요청 상한 | 단계 기본 초당 50·순간 100, `/api/recipes` 두 경로 초당 20·순간 40 | SC7, 정의서 GO |
| CORS | 허용 출처 = `mealprep-web` 주소 하나, 허용 머리글 `Authorization`·`Content-Type`·`Idempotency-Key`·`X-Client-Version` | SC11, 6.5 3번 |
| 접근 로그 | JSON, 허용 항목만 (11.2.2 R01 처리) | NFR-S7 |
| 시간 제한 | 연동 10초 (가정). 체크 저장 목표 p95 300ms | 논리 성능 목표 |

- 서비스 쪽: `CurrentUserDependency`가 `auth_sub_header` = `X-Mealprep-User-Sub`, `auth_groups_header` =  
  `X-Mealprep-User-Groups` 설정 값을 읽음 (클래스 근거서 7장 4번 지금 처리 그대로, 값만 정함). sub 머리글이 없으면 401,  
  그룹 머리글이 없으면 빈 그룹 (첫 버전은 늘 빈 그룹)  
- **429 응답 본문 (넘어온 항목 3, 결정)**: HTTP API는 요청 상한·인증기 거절 본문을 바꿀 수 없음(REST API만 진입점 응답  
  꾸미기 됨, AWS 문서 이번에 다시 확인 안 함 → Sprint 1 PoC에서 확인). 그래서 **화면 API 층이 `ErrorResponse`로 맞춤**

| 진입점이 직접 준 응답 (본문에 `code` 없음) | 화면이 맞춘 `ErrorResponse.code` | 화면 동작 |
|--------------------------------|----------------------|--------|
| 429 | `TOO_MANY_REQUESTS` (recipe API 목록에 있음) | 보낼 목록 유지, 잠시 뒤 다시. 레시피 칸은 "지금은 볼 수 없어요" |
| 401 (인증기 거절) | `UNAUTHORIZED` (두 API 목록에 있음) | 토큰 새로 받기(T16) 뒤 다시, 안 되면 다시 로그인 |
| 5xx·시간 초과 (연동 실패) | prep 경로 `INTERNAL_ERROR`, recipe 경로 `CONTENT_UNAVAILABLE` | prep은 같은 멱등 키로 다시, recipe는 그 칸만 대체 문구 |

- 맞춘 모양: `{code, message, details: [], context: null}` (두 API 공통 모양). 서비스가 준 응답은 그대로 씀  
- 기각한 안: REST API로 바꿔 진입점 응답을 꾸밈 → 비공개 연동에 NLB가 필요해 상시 비용이 늘고 JWT 인증기 대신  
  Cognito 인증기 설정을 다시 함. 사람별 상한·WAF가 필요해지는 Phase 2에 다시 봄 (ADR-010)  
- 남는 일: prep API 명세에 429 응답과 `TOO_MANY_REQUESTS` 값이 없음 → 다음 API 명세 개정 때 더함 (15.2 기술 부채)  
- 확인 필요(PoC): 진입점이 직접 만든 429·401에 CORS 머리글이 붙는지를 curl이 아닌 실제 화면 주소(다른 출처) 브라우저에서  
  확인. 안 붙으면 6.6 대비안 (데브-프론트 4번)

#### 8.1.2 Service Mesh

- **제품**: 적용 안 함 (Istio·Linkerd·Consul Connect 모두 안 씀)  
- **적용 범위**: 없음. 서비스 2개가 서로 부르지 않아(P2) 서비스 사이 트래픽 자체가 없음 (정의서 Sidecar·Ambassador 뺌)  
- **트래픽 관리**: 진입점 경로 규칙(GR)이 대신함. Phase 2 챌린지 분리 때도 경로 한 줄 바꿈. 서비스 4개(Phase 3)에서 다시 봄

### 8.2 데이터 아키텍처

#### 8.2.1 데이터베이스 전략

| 용도 | 데이터베이스 | 타입 | 특징 |
|------|-------------|------|------|
| 트랜잭션 | Amazon RDS for PostgreSQL 18 (18.7, endoflife.date 2026-12-11) | RDBMS | `prep` 데이터베이스·`prep` 스키마, 표 21개, 외래 키 23, 고유 제약 8 + 부분 고유 5. `prep-service`·`prep-worker`만 |
| 캐시 | 서비스 프로세스 안 메모리 (cachetools TTLCache, 설정 값 공급자) | In-Memory | Redis 없음. 레시피 내용·설정 값 5분 (가정). 기록 데이터 캐시 안 함 |
| 검색 | 없음 | - | 레시피 20개쯤(가정)이라 메모리에서 거르기. 200개 넘으면 다시 봄 (AI C1과 함께) |
| 분석 | 별도 저장소 없음 | - | 회사 지표·AI 도입 조건 지표는 개인 번호 없는 집계 조회 하나로 셈 (v1.0, 9.4 3번) |
| 레시피 내용 | Amazon S3 버전 관리 버킷 (DB 아님) | 객체 | `recipes/content.json` 한 개, JSON Schema + CI 검사 |

- 데이터 설계 DDL은 "PostgreSQL 16 (가정)"으로 적혀 있음. 쓰는 기능(부분 색인·JSONB·배열·`?&`)은 16 이상에서 같음 →  
  운영·로컬 모두 18로 맞추고 첫 Alembic 적용 때 실제 실행 시험으로 확인 (데이터 설계 10장 7번과 함께)  
- 상세: `database/prep-service.md`·`prep-service-schema.md`, `database/recipe-service.md`, `database/cache-db-design.md`

#### 8.2.2 데이터 파이프라인

```mermaid
flowchart LR
    subgraph REC["기록 흐름"]
        W1["mealprep-web<br/>IndexedDB 보낼 목록"] -->|"멱등 키 · 누른 시각"| P1["prep-service"]
        P1 -->|"한 트랜잭션"| D1[("RDS prep")]
        K1["prep-worker<br/>판 끝 · 알림"] --> D1
    end
    subgraph CON["내용 흐름"]
        R1["내용 저장소<br/>PR 승인"] -->|"CI 검사 통과"| S1[("S3 내용 파일<br/>버전 관리")]
        S1 -->|"TTL 5분 Cache-Aside"| R2["recipe-service"]
        R2 -->|"GET 공개"| W2["mealprep-web"]
        W2 -->|"레시피 번호 · 버전 · 이름 복사"| P1
    end
    subgraph OPS["운영 흐름"]
        D1 -->|"자동 백업 14일"| B1[("RDS 스냅숏")]
        P1 -->|"JSON 로그 · sub 해시"| L1["CloudWatch Logs"]
    end
```

### 8.3 백킹 서비스 (Backing Services)

#### 8.3.1 메시징 & 이벤트 스트리밍

- **메시지 큐**: 첫 버전 없음. Phase 2(챌린지 분리·알림 대상 증가) 때 Amazon SQS (QBLL)  
- **이벤트 스트리밍**: 없음. Phase 2 서비스 사이 사건은 Amazon SNS + SQS 또는 EventBridge + Transactional Outbox 표  
- **이벤트 스토어**: 없음 (Event Sourcing 미적용). 통 상태 이력 표가 필요한 이력을 맡음

#### 8.3.2 스토리지 서비스

- **객체 스토리지**: S3 버킷 2개(화면 파일, 레시피 내용 파일 버전 관리). (조건부) 먹음 사진이 출시되면 사진 버킷 +  
  미리 서명된 주소(Valet Key)와 30일 지우기 수명 규칙 (NFR-S10, 사용자 팀 결정 대기)  
- **블록 스토리지**: RDS gp3만 (관리형). 작업은 상태 없음  
- **파일 스토리지**: 없음

### 8.4 관측 가능성 (Observability)

#### 8.4.1 로깅 전략

- **로그 수집**: 서비스는 표준 출력 JSON 한 줄 로그(`RequestLoggingMiddleware`·`JsonLogFormatter`) → ECS awslogs →  
  CloudWatch Logs. 진입점 접근 로그는 허용 항목만 (11.2.2)  
- **로그 저장**: 서비스 로그 30일, 접근 로그 30일 (가정, 법률 검토 때 확정). 로그에 sub 원문·토큰·본문·질의 문자열 0건.  
  ECS·진입점 접근 로그·예약 작업 로그 그룹 모두 인프라 코드로 30일 명시 (기본값은 "지우지 않음", 파이프 12번)  
- **로그 분석**: CloudWatch Logs Insights. 요청 연결은 진입점 요청 번호(`X-Request-Id`)를 로그에 함께 남겨 이음  
- **작업 결과 로그**: `prep-worker`는 끝날 때 결과 JSON 한 줄(`job`, `failed_steps`, 단계별 건수, 걸린 초)을 남김 → 지표 필터

#### 8.4.2 모니터링 & 알람

- **메트릭 수집**: CloudWatch 기본 지표(API Gateway 지연·4xx·5xx, ECS CPU·메모리, RDS 연결·저장 공간) +  
  로그 지표 필터(체크 저장 실패 수, 알림 재시도 수, 작업 결과, 체크 지연 = 받은 시각 − `pressedAt`)  
- **시각화**: CloudWatch 대시보드 1개 (Grafana 등 따로 안 둠)  
- **알람 정책** (숫자는 가정)

| 경보 | 조건 | 근거 |
|-----|-----|-----|
| 서비스 멈춤 | ECS 실행 작업 수 0 또는 컨테이너 상태 확인(`/health`) 실패로 작업 교체 3번 연속 (1분 간격) | NFR-A6, HEM |
| 저장소 닿지 않음 | `/health/ready` 실패 지표 3분 연속 (서비스가 1분마다 스스로 남김) | NFR-A6, 6.5 5번 |
| 작업 못 돎 | 작업 결과 로그 줄이 26시간 넘게 없음 (NFR-PREP-065의 48시간보다 먼저) | NFR-PREP-065 |
| 작업 단계 실패 | 작업 결과 `failed_steps`가 비어 있지 않음 → 바로 | 가디언 14번 |
| 작업 늦음 | 작업 걸린 시간이 임대 시간의 50% 넘음 (아침 60분) | 가디언 14번 |
| 작업 멈춤 | 예약 작업 STOPPED·종료 코드 0 아님 (ECS 사건 → EventBridge 규칙) | 파이프 7번 |
| 체크 저장 실패 | 체크 경로 5xx 5분에 3건 이상 | NFR-A1 |
| 배포 뒤 오류 | 배포 뒤 5분 진입점 5xx 늘어남 → 되돌리기 워크플로 (10.1.2) | 파이프 8번 |
| 체크 지연 | 받은 시각 − `pressedAt`의 p95가 24시간 넘음 (기기에 오래 쌓임) | 데브-프론트 15번 |
| 비용 | AWS Budgets 실제 월 12만 원 + 예측 월 15만 원 두 단계. `service`·`env` 비용 꼬리표 켬 | NFR-E3, 파이프 15번 |
| 저장소 | RDS 저장 공간 80%, CPU 80% 15분 | 운영 |

#### 8.4.3 분산 추적

- **추적 도구**: 첫 버전 없음. 서비스 사이 호출이 0개라 추적할 경로가 진입점 → 서비스 → 저장소 한 줄뿐임  
- **샘플링 전략**: 해당 없음. Phase 2(서비스 사이 사건 생김) 때 AWS X-Ray 또는 OpenTelemetry(ADOT)로 시작  
- **성능 분석**: 진입점 지연(integrationLatency)과 서비스 로그의 처리 시간으로 봄. 출시 전 locust 부하 시험 1번  
  (사용자 수·합격 기준은 12.1.3)

---

## 9. AI/ML 아키텍처

- **첫 버전(v1.0 ~ v1.1)의 AI 기능은 0개임.** 아래는 `docs/design/ai-service-design.md`(마법사)의 조건부 설계 요약이며  
  첫 버전 개발 범위(스프린트 6개, 164점)에 들어가지 않음  
- 어느 단계에서도 하지 않는 것: C2 보관 문구 생성, C6 알림 시각 맞춤, C7 사진으로 먹음 판정(체크는 사람이 누름)  
- AI 도입은 Phase 신호가 아니라 조건(9.1.1 "도입 조건" 칸, AI 설계 1.2)으로만 판단함 (ADR-006). 조건 지표는 v1.0의  
  개인 번호 없는 집계 조회로 셈 (9.4 3번)  
- 공통 도입 조건: 법률 검토(인공지능 기본법·AI 표시 의무) + 평가 세트(AI 설계 15.5) 통과 + 운영비 한도 안.  
  AI가 낸 제안(C3 `source: AI`)은 화면에 "자동 제안"으로 표시

### 9.1 AI API 통합 전략

#### 9.1.1 AI 서비스/모델 매핑

| 목적 | 서비스 | 모델 (예시, 도입 직전 평가 세트로 다시 고름) | Input 데이터 | Output 데이터 | SLA | 도입 조건 (가정, AI 설계 1.2) |
|------|--------|-------|-------------|-------------|-----|------|
| C4 다음 판 통 수 예측 (P3, 조건부 1순위) | `prep-service` 안 모듈 | 직접 만든 선형 회귀 계수 파일 | 지난 판 숫자 9개 | 통 수 하나 (규칙 값과 3 넘게 다르면 규칙 값) | 1ms 안 (가정) | 끝난 판 300건 + 안내대로 받은 판 완료율 +5%p |
| C3 내 메뉴 이름 잇기 (P3) | `recipe-service` 안 모듈 | 사전 먼저, 못 이은 것만 Claude Haiku 5.5 | 다듬은 메뉴 이름 + 레시피 목록 | 레시피 번호 후보 (글 칸 없음) | p95 2초, 시간 제한 1.5초 (가정) | 사전판: 내 메뉴 이름 중 레시피 다른 이름 20%. AI 보조: 사전판으로 못 이은 30% |
| C5 "같은 재료, 다른 한 끼" 초안 (P3) | 배포 서비스 밖 도구 `tools/flavor-draft/` | Claude Sonnet 5.5 (일괄 요청) | 레시피 내용 | 초안 → CI 금지어 검사 → 사람 검수 | 일괄 (상관없음) | 레시피 40개 넘음 |
| C1 재료로 메뉴 추천 (P3) | `recipe-service` 안 | 모델 없음(규칙 점수), 200개 넘으면 미리 만든 표 | 재료 단추 1 ~ 3개 | 정렬된 레시피 목록 | 사용자 경로 AI 호출 0 | 레시피 200개 + 재료 단추 쓴 판 비율(NFR-C15) |

- 모델·가격 출처와 기준일: AI 설계 2.1 (Anthropic 가격표 2026-11-03 기준을 옮김, 이번에 다시 확인 안 함)  
- 별도 AI 서비스 없음, 서비스 수 그대로 (논리 아키텍처 AI 장). 끼니 체크 경로에 AI 0개

#### 9.1.2 AI 파이프라인

```
docs/design/ai-service-design.md 5.1 AI 파이프라인 전체 흐름도 (Mermaid, 실선 = 지금 있는 길, 점선 = 조건부)
docs/design/ai-service-design.md 5.2 ~ 5.5 기능별 흐름, 5.6 붙을 자리(클래스·API·데이터), 5.7 파일 구조
```

- 프롬프트 관리 (AI 설계 4.4): 코드에 넣지 않고 내용 저장소 `prompts/{프롬프트 ID}.json` → 같은 CI·사람 검토 → S3.  
  `PromptStore`가 메모리 5분 사본. 판 바꾸기는 설정 값 `name_match_prompt_version`만 (배포 없음)  
- 보관 문구 생성 금지 네 겹 문 (AI 설계 5.8): 응답 모양에 글 칸 없음 → 가드 클래스 → CI 거절 → 사람 검수

### 9.2 데이터 과학 플랫폼

- **모델 개발 환경**: 서비스 이미지 밖 `tools/portion-model/`(C4 학습, 한 달 1번 가정). 학습 데이터는 개인 번호 없는  
  분석 조회로만 꺼냄 (9.4 3번). 별도 노트북 플랫폼·GPU 없음  
- **학습 도구가 읽는 길 (미정, 권장안)**: 저장소는 비공개 서브넷·운영자 직접 조회 금지라 바로 못 읽음. 권장: `prep-worker`  
  정기 작업이 집계 조회 결과(개인 번호 없음)를 S3로 내보내고 학습 도구는 그 파일만 읽음. 대안: 같은 보안 그룹의 일회  
  ECS 작업. 확정은 C4 도입 때  
- **모델 배포 전략**: 계수 파일을 S3에 게시 → 설정 값 `portion_model_key`만 바꿈. 켜고 끄기 `portion_model_enabled`,  
  실험 비율 `portion_model_share_percent` (기본 0, 10% 비교 실험부터). 규칙 `PortionGuidePolicy`가 늘 폴백  
- **모델 모니터링**: AI 설계 15장 (안내대로 받은 판 완료율, 규칙과의 차이, 폴백 비율). 판에 안내 규칙 번호·모델 판을 남김  
  (도입 때 `plans.guide_rule_no` CHECK 1 ~ 6 + `guide_model_version`, AI 설계 16장)

### 9.3 AI 비용/성능 최적화

- 비용 (AI 설계 14.1, 가정): C3 월 약 0.25 ~ 0.61달러, C5 회당 약 0.45 ~ 2.40달러, C4·C1 0원 →  
  운영비 한도(NFR-E3)의 1% 아래. 판단 변수는 사용료가 아니라 잘못 잇기·문구 지어내기 위험과 지키는 수고  
- 바탕 가정: 활동 1,000명, 월 AI 호출 약 2,400건 (AI 설계 14.1)  
- 상한 (가정): 사람당 하루 20회, 서비스 하루 300회, 차단기·칸막이, `max_retries=0`, 결과 캐시 24시간(메모리),  
  월 사용료 1만 원(80%에 경보). 제공자 지출 한도 기능은 확인 안 함  
- 성능: C3 사전으로 이을 때 0.2초, AI 갈래 p95 2초. 체크 경로 변화 0 (AI 설계 14.4)

### 9.4 AI 설계 확인 4건 결정 (넘어온 항목 5, AI 설계 18.2)

| 번호 | 어긋남 | 결정 | 시점 |
|:---:|------|-----|-----|
| 1 | 논리 SC7 "레시피 GET만 공개" vs 조건부 `POST /api/recipes/name-match`(토큰 필요) | 첫 버전 SC7 그대로. 이 경로를 열 때 이 경로 하나만 진입점 JWT 인증기 + 사용자 번호 머리글 덮어쓰기(`overwrite`, 다른 레시피 경로는 `remove` 그대로) + 경로별 요청 상한 따로 (HTTP API는 경로별 인증기라 다른 경로 영향 0). SC7 문구는 그때 "GET 공개, name-match만 로그인"으로 고침 | C3 사전판 출시 때 (경로를 열 때, AI 보조보다 먼저) |
| 2 | 정의서 "안내 규칙 한 인터페이스 뒤" vs 클래스의 구체 클래스 `PortionGuidePolicy` | 마법사 안 채택. 첫 버전은 구체 클래스 그대로(구현 하나면 약속 없음 원칙). "한 경계"는 `GetPlanGuideUseCase` 한 입구로 읽음. C4 때 `PortionPredictionGateway` 약속을 옆에 더하고 규칙은 폴백 | 조건부 도입 때 |
| 3 | 개인 번호 없는 분석 조회가 데이터 설계에 없음 (리뷰 반영으로 고침, 마법사 1번) | v1.0에 집계 조회 하나를 둠 (sub·회원 번호 칸 없음, 판 단위). 회사 지표(소비 완료율·이어 하기 비율)와 AI 도입 조건 지표를 함께 셈: 끝난 판 수, 안내대로 받은 판 완료율(`kept_suggestion`, NFR-C13), 내 메뉴 통 비율(`menu_kind`), 재료 단추 쓴 판 비율(NFR-C15, 재료 단추가 v1.2라 그때 "썼음" 표시만 더함). 내 메뉴 이름은 자유 글이라 5명 이상 쓴 이름만 꺼냄(가정). C4 학습 때 판 단위 학습용 조회를 더함. 데이터 설계 추가는 아키 (15.2 8번) | v1.0 출시 전 |
| 4 | 정의서 의견 7 "검수자 필수"가 `AuthoredBy`에 칸 없음 | 첫 버전은 내용 저장소 PR 승인을 검수 기록으로 씀 (결정). 보호 가지 + 내용 담당 승인 1명 필수, `kind: tool`인 보관 문구는 CI 거절. 작성자와 승인자가 달라야 하므로 C5 초안 PR은 도구 계정이 열고 내용 담당이 승인. 검수자 칸 추가는 C5 도입 때 다시 봄 | 첫 버전 확정, C5 때 재검토 |

- 도입 때 바뀌는 계약 (마법사 8번): C4 API(`guideRuleNo` 6, `guideModelVersion`)·데이터(`plans.guide_rule_no` CHECK 1 ~ 6,  
  `guide_model_version`), C3 경로·내용 파일 `aliases`·기록 종류(`GuideKind.NAME_MATCH_ACCEPTED` + `guide_views.kind` CHECK).  
  상세는 AI 설계 5.6 표

---

## 10. 개발 운영 (DevOps)

### 10.1 CI/CD 파이프라인

#### 10.1.1 지속적 통합 (CI)

- **도구**: GitHub Actions (결정. Jenkins는 서버 운영 부담, CodeBuild·CodePipeline은 내용 저장소 PR 검사와 길이 둘로 나뉨).  
  AWS 접근은 OIDC 역할(긴 접근 키 없음). GitHub 저장소는 아직 없음 (AGENTS.md create 단계) → Sprint 1 준비 몫  
- **OIDC 역할 범위 (파이프 11번)**: 역할 2개. 개발 배포(main 가지만), 운영 배포(`environment:prod`만). 신뢰 조건에  
  저장소·가지·환경을 고정. GitHub 비밀 저장소에 AWS 키 0개  
- **빌드 전략**: 모노레포 경로별 작업. `common/`이 바뀌면 두 서비스 시험을 모두 돌림(클래스 근거서 6-3).  
  이미지 2개(prep·recipe)를 빌드해 Amazon ECR에 커밋 해시 꼬리표로 올림. 화면은 Vite 정적 빌드.  
  ECR은 꼬리표 바꾸기 금지, 수명 주기 규칙(최근 20개만), 올릴 때 취약점 검사 켬 (파이프 14번)  
- **테스트 자동화**: pytest(단위 + 로컬 PostgreSQL 컨테이너 저장소 시험), Alembic 바꾸기 적용 시험, swagger-cli로 API 명세  
  검사, 화면 단위 시험 + Playwright E2E(끊김 흉내). 내용 저장소: JSON Schema + 출처·날짜·금지어·`authored_by` 검사

#### 10.1.2 지속적 배포 (CD)

- **배포 도구**: GitHub Actions → ECS 서비스 갱신(작업 정의 새 판), 화면은 S3 올림 + CloudFront 무효화,  
  내용 파일은 CI 통과 때 S3 새 버전. ArgoCD는 쿠버네티스용이라 ECS 권장안에서는 안 씀 (EKS면 10.2 대안)  
- **배포 전략**: Rolling (ECS 기본, 최소 정상 100%·최대 200%). Blue-Green(CodeDeploy)은 작업 수 1개 규모에서  
  얻는 것보다 설정이 많아 안 씀. 새 기능 출시는 판과 판 사이에만 (NFR-C11, 출시 번호는 설정 값, 6.5 9번)  
- **배포 순서 (결정 ADR-022, 데브-백 4번·파이프 1번)**  
  1. 같은 prep 이미지로 일회 ECS 작업(RunTask) `alembic upgrade head` 실행 (바꾸기용 DB 계정, DDL 권한)  
  2. 성공 때만 `prep-service` 서비스 갱신 + `prep-worker` 예약 작업 정의 새 판으로 바꿈. 실패면 갱신 안 함  
  3. `recipe-service` 갱신 → 두 서비스가 끝난 뒤 화면 올림 (새 요청 필드가 옛 서버에 가지 않게, 6.5 3번)  
  - 앱 시작 때 자동 적용 금지(작업 여러 개 경합). 앱 계정은 DML만  
  - 저장소 바꾸기는 넓히기 → 코드 → 줄이기 세 배포로 나눔. Rolling 중 옛 코드가 새 스키마에서도 돌게 함  
- **환경 올리기 (파이프 3번)**: main 병합 → 개발 자동 배포. 운영은 같은 이미지(커밋 해시)를 그대로 올림, GitHub  
  Environments `prod` 승인 1명. 운영용 다시 빌드 금지  
- **롤백 정책**: ECS 배포 회로 차단기 + 자동 되돌림(상태 확인 실패 때). 떠서 오류를 내는 경우는 배포 뒤 5분 5xx 경보 →  
  되돌리기 워크플로 1개(이전 커밋 해시 작업 정의 다시 배포). 화면은 빌드별 폴더의 이전 진입 파일로, 설정 값은 Parameter  
  Store 이전 버전으로. 저장소 바꾸기는 앞으로만 가는 바꾸기(칸 지우기는 다음 배포). 내용 파일은 S3 이전 버전 + 캐시 비우기  
- **배포 중 끊김 (파이프 9번)**: 앱이 SIGTERM을 받으면 새 요청을 받지 않고 진행 중 요청을 마침, ECS 종료 대기 시간 설정.  
  Cloud Map은 연결 빼기 대기가 없어(가정) Sprint 1 PoC에 "배포 중 1분 연속 요청 오류 0" 시험. 실패면 7.3 B안(내부 ALB)  
- **환경** (가정): 로컬(PostgreSQL 18) · 개발(AWS, 작업 0 ~ 1개, 쓸 때만 켬) · 운영. 사람 손 배포 0  
- **계정 (파이프 5번)**: 첫 버전은 AWS 계정 1개 + 이름 앞붙이·`env` 꼬리표로 나눔, 개발 역할은 운영 자원을 못 건드리게  
  권한 분리. Cognito 연합 무료 50 MAU·Budgets가 계정 단위라 개발 로그인도 같이 셈. 사업화(2년차) 때 계정 분리

### 10.2 컨테이너 오케스트레이션

- ADR-003 권장안은 ECS on Fargate라 쿠버네티스 칸은 "EKS를 고를 때"로 함께 적음 (사용자 팀 확인 필요)

#### 10.2.1 Kubernetes 구성

- **클러스터 전략**: (권장) ECS 클러스터 1개(Fargate), 환경마다 1개. (EKS 고를 때) 클러스터 1개에 개발·운영을  
  이름공간으로 함께 둠 (정의서 D4 바꾸는 안, Compute Resource Consolidation)  
- **네임스페이스 설계**: (권장) ECS 서비스 `prep-service`·`recipe-service`, 예약 작업 `prep-worker-morning`·  
  `prep-worker-evening`(v1.1). (EKS) `mealprep-dev`·`mealprep-prod`, 작업은 CronJob 대신 같은 EventBridge 방식 또는 CronJob  
- **리소스 관리**: 작업마다 CPU·메모리 상한(7.2.1). (EKS) requests·limits, HPA CPU 60%

#### 10.2.2 헬름 차트 관리

- **차트 구조**: (권장) 해당 없음. ECS 작업 정의·네트워크·RDS·진입점은 인프라 코드로 관리.  
  (EKS) 서비스별 차트 2개 + 공통 값 파일  
- **인프라 코드 도구 (결정 ADR-019, 파이프 2번)**: AWS CDK(Python) 권장. 팀 언어 하나, 상태 보관을 CloudFormation이  
  맡음. 대안 Terraform(S3 상태 + 잠금). Sprint 1 준비 몫에서 확정  
- **환경별 설정**: 이미지 꼬리표·작업 크기는 환경별 값 파일, 규칙 숫자·출시 번호는 Parameter Store(코드 밖, ECFG)  
- **의존성 관리**: 비밀 값(FCM 서비스 계정 키, 카카오 client secret, 조건부 AI API 키)은 Parameter Store 암호화 값,  
  작업 역할로만 읽음  
  - 사람이 Parameter Store에 한 번 넣고 인프라 코드는 이름만 참조 (카카오 secret을 Cognito 제공자 설정에 넣을 때도 같음)  
  - 작업 정의 `secrets`는 시작 때만 읽으므로 값을 바꾸면 다시 배포해야 함. 교체 주기와 교체 기록을 운영 문서에 남김  
  - AI 도입 때 C3 서비스 키와 C5 도구 키를 따로 둠 (지출·새어 나감을 기능별로 가름)

---

## 11. 보안 아키텍처

### 11.1 보안 전략

#### 11.1.1 보안 원칙

- **Zero Trust**: 서비스는 진입점이 검증해 덮어쓴 사용자 번호 머리글만 믿고, 진입점 밖에서 오는 길은 네트워크로 막음.  
  모든 조회·변경에 회원 번호 조건 (남의 판도 없는 판과 같이 404)  
- **Defense in Depth**: 진입점(TLS·토큰·요청 상한) → 보안 그룹(VPC Link만) → 서비스(형식·범위 검증) → 저장소  
  (고유 키·CHECK·외래 키) → 내용 파일(CI 검사 + 사람 승인)  
- **Least Privilege**: 작업 역할을 서비스별로 나눔(prep: Parameter Store 읽기·Cognito 사용자 지우기, recipe: 내용 버킷  
  읽기만, worker: Parameter Store 읽기). 저장소 계정은 앱용·바꾸기용·운영 열람용을 나눔

#### 11.1.2 위협 모델링

| 위협 | 영향도 | 대응 방안 |
|------|--------|-----------|
| 남의 판 보기·고치기 | High | 진입점 토큰 검증 + 사용자 번호 머리글 덮어쓰기, 모든 쿼리에 회원 번호 조건 (SC1) |
| 머리글 위조로 다른 사람 행세 | High | 진입점 `overwrite`·`remove`, 서비스는 VPC Link 보안 그룹에서만 받음 (SC13) |
| 재료 단추 값이 로그에 남음 (R01 `?ingredients=`) | Medium | 아래 11.2.2 처리 (넘어온 항목 2) |
| 개인정보 과다 수집 | High | `openid` 범위만, sub만 저장, 건강·사진·연락처 칸 0개 (SC2) |
| 탈퇴 뒤 기록 남음 | High | 한 트랜잭션 삭제 + Cognito 지우기 재시도 + 멱등 키 지움 + 복사본 14일 만료 (SC4) |
| 공개 읽기 남용 | Low | `/api/recipes/*` GET만 공개, 경로별 요청 상한 (SC7) |
| 위험한 보관 문구 노출 | High | 출처·날짜 없는 문구·금지어·도구 작성 보관 문구 CI 거절, 사람 승인 (SC9) |
| 비밀 값 노출 | High | Parameter Store 암호화 값, 이미지·코드·로그에 0건 (SC10) |
| 운영자 함부로 열람 | Medium | 운영 열람용 저장소 계정만, 감사 로그 (11.2.2) |
| 알림 동의 없이 발송 | Medium | 동의·기기 토큰 없으면 고르지 않음, 탈퇴 때 예약 0건 (NFR-S8) |

### 11.2 보안 구현

#### 11.2.1 인증 & 인가

- **ID 제공자**: Amazon Cognito 사용자 풀 + 카카오 OIDC 제공자 (정의서 D6). 연결 가능 여부·`openid`만으로 고유 번호만  
  받는지·카카오 연결 끊기는 Sprint 1 준비 몫 PoC (안 되면 Authlib 직접 연결 + 자체 토큰, 같은 패턴)  
- **화면 왕복 PoC (데브-프론트 7번)**: 아이폰 홈 화면 앱·아이폰 사파리·안드로이드 크롬·카카오톡 안 브라우저 4곳에서  
  04 → 로그인 → 판 저장. 홈 화면 앱과 사파리의 저장소가 달라 PKCE 확인 값이 사라지는지 확인 필요(PoC). 안 되면 로그인을  
  홈 화면 추가 전에 끝내도록 순서 안내  
- **토큰 전략**: OAuth2 인가 코드 + PKCE → Cognito JWT(접근·ID·갱신 토큰). 진입점 JWT 인증기가 서명·만료·발급자·  
  대상 검증(액세스 토큰 기준). 끊김 뒤 재전송 전 갱신 토큰으로 새로 받음 (T16). 화면 보관 위치·수명은 6.6  
- **권한 모델**: RBAC 최소형. 일반 사용자(그룹 없음) / 관리자 그룹(Cognito 그룹, `X-Mealprep-User-Groups`).  
  첫 버전 API에 관리자 경로 없음 → 그룹 머리글은 첫 버전에 넘기지 않고, 운영자 열람 API가 생길 때 매핑을 더함 (8.1.1)

#### 11.2.2 데이터 보안

- **암호화 전략**: 전송 TLS 1.2 이상(CloudFront·API Gateway가 끝냄, VPC 안 서비스 → 저장소도 TLS 강제).  
  저장 RDS 저장 암호화, S3 기본 암호화, Parameter Store `SecureString`, 자동 백업도 암호화  
- **키 관리**: AWS 관리형 KMS 키로 시작. 고객 관리형 키는 법률 검토·후원 회사 연동(v2.0) 때 다시 봄  
- **데이터 마스킹**: 로그에 sub 해시 앞 12자만(클래스 근거서 6-1), 본문·토큰 0건  
- **R01 재료 값이 접근 로그에 남는 문제 (넘어온 항목 2, NFR-S7, 결정)**  
  - 경로는 `GET /api/recipes?ingredients=` 그대로 둠 (API 명세·공개 GET·SC7을 바꾸지 않음)  
  - 진입점 접근 로그 형식을 허용 항목만으로 정함: `$context.requestId`, `$context.routeKey`, `$context.status`,  
    `$context.responseLatency`, `$context.integrationLatency`, `$context.requestTime`. 질의 문자열이 들어갈 수 있는  
    경로 원문 변수와 보낸 사람 IP는 넣지 않음 (`routeKey`는 `GET /api/recipes/{proxy+}`처럼 질의 없는 경로 틀)  
  - `recipe-service` 요청 로그는 경로만 남기고 질의 문자열을 남기지 않음 (`RequestLoggingMiddleware` 규칙)  
  - API를 CloudFront 뒤에 두지 않음(CloudFront 표준 로그는 질의 문자열 칸이 있음). 나중에 둘 때는 그 칸을 끔  
  - 화면은 고른 재료를 기기 저장소에도 남기지 않음 (다음에 열었을 때 남아 있지 않음, NFR-S7). 서비스 워커는 질의에  
    `ingredients`가 있는 요청을 캐시하지 않음(네트워크만, 12.1.1)  
  - Uvicorn 접근 로그 끔, 400 오류 `details`·오류 로그에 입력 값 넣지 않음 (6.5 6번)  
  - 확인 (출시 조건, 가디언): `?ingredients=` 요청 뒤 7곳에 재료 값 0건 — 진입점 로그·서비스 요청 로그·Uvicorn 로그·  
    오류 응답·오류 로그·기기 Cache Storage·IndexedDB  
  - 기각한 안: POST 본문으로 바꿈 → 공개 GET 규칙(SC7)과 API 명세를 바꾸고 캐시·뒤로 가기 동작을 잃음  
- **운영자 열람 기록 (NFR-S13)**: 첫 버전은 열람 API 없음. 운영자는 운영 열람용 저장소 계정으로만 보고, RDS의  
  pgaudit로 그 계정의 읽기를 감사 로그(CloudWatch Logs)에 남김 (데이터 설계 10장 9번의 방향). 논리 SC6의  
  "열람 API" 안과 다름 → 15.2 정합 목록

---

## 12. 품질 속성 구현 전략

### 12.1 성능 최적화

#### 12.1.1 캐싱 전략

| 계층 | 캐시 유형 | TTL | 무효화 전략 |
|------|-----------|-----|-------------|
| 기기 (Service Worker, 1개) | 앱 껍데기·그림·글꼴 미리 받기 (상한 1.5MB, 가정) | 새 화면 배포까지 | 배포 때 버전 바꿈, 새 SW는 보낼 목록이 빈 때 바꿈 |
| 기기 (IndexedDB) | 오늘 판 사본 | 화면 열 때마다 맞춤 | 서버 값이 기준, 보낼 목록 먼저 보냄 |
| 기기 (Service Worker) | `recipe-service` 응답, 끊겼을 때만. 질의에 `ingredients`가 있으면 캐시 안 함 | 끊긴 동안 | 연결되면 늘 새로 받음 |
| 진입점 | Cognito 토큰 서명 키 | 관리형 | Cognito 키 교체를 따름 |
| `prep-service`·`prep-worker` | 규칙 설정 값 (메모리) | 300초 (가정) | 만료·다시 띄우기. 판에는 시작 때 값이 남음 (NFR-C11). 작업 사이 최대 5분 차이는 6.5 10번 운영 규칙으로 막음 |
| `recipe-service` | 내용 파일 한 벌 (메모리 Cache-Aside) | 300초 (가정) | 내용 버전 확인 + 되돌림 절차의 캐시 비우기 |
| (없음) | 판·통·결과 기록 | - | 캐시 안 함 (강한 일관성) |

- 근거: `logical-architecture.md` 캐싱 전략, `database/cache-db-design.md`. Redis는 첫 버전에 없음 (ADR-005)

#### 12.1.2 데이터베이스 최적화

- **인덱싱 전략**: 데이터 설계의 고유 제약 8개 + 부분 고유 색인 5개(판 결과 1개, 진행 중 판 1개, 알림 하루 1회 등)가  
  중복을 막으며 조회 색인을 겸함. 멱등 키 정리용 `created_at` 색인  
- **쿼리 최적화**: 판 애그리게이트 단위 조회, 반 진행 숫자·도시락 싼 날 수는 읽을 때 계산. 느려지면 요약 표 (Phase 3)  
- **커넥션 풀링**: SQLAlchemy 풀, 작업마다 5 + 넘침 5, 합계 40 (가정, 6.5 4번). `db.t4g.micro` 최대 연결 수 안인지는 물리  
  설계에서 확인. DB 연결마다 `timezone=UTC` 고정. RDS Proxy는 작업 수가 늘 때 검토 (상시 비용)

#### 12.1.3 성능 목표 재는 법 (가디언 2번, 결정)

| 목표 | 재는 곳 | 합격 기준 (가정 포함) |
|-----|-------|----------------|
| NFR-P1 하루 체크 10초 | 서버: 상태 이력 `elapsed_seconds`(누른 시각 − 화면 연 시각) 집계 | 체크의 90%가 10초 안. 다른 화면을 거치거나 앱을 다시 연 체크는 화면 연 시각을 보내지 않아 빠짐(null) |
| NFR-P2 90% | 같은 집계 | 위와 같음 |
| NFR-P4 누른 뒤 1초·끊겨도 | 화면 E2E(Playwright, 비행기 모드) + 기기 수동 점검 | 시험 100번 중 1초 넘음 0번 |
| NFR-P7 오늘 화면 2초 90% | Lighthouse CI(중간급 안드로이드 흉내 + 느린 4G) + 실제 저가 안드로이드 1대 | 10 오늘 첫 그리기 2초 안, 10번 중 9번 |
| 서버 체크 저장 p95 300ms·레시피 p95 200ms | 진입점 `integrationLatency` | 출시 전 locust: 점심 몰림 초당 3건 × 2배 = 6건, 10분, p95 기준 안·오류 0 |

- 기기 성능 값을 사용자 기기에서 모아 보내는 일은 첫 버전에 하지 않음(최소 수집). 시험 기기 측정으로 갈음

### 12.2 확장성 구현

#### 12.2.1 오토스케일링

- **수평 확장**: ECS 서비스 자동 확장 CPU 60% 목표 추적 (HPA에 해당). prep 1 → 3, recipe 1 → 2 (가정)  
- **수직 확장**: 저장소 인스턴스 급 올리기(짧은 멈춤, 점검 시간에). 작업 크기 바꾸기는 작업 정의 새 판  
- **예측적 스케일링**: 안 씀. 점심 몰림이 초당 1 ~ 3건(가정)이라 기본 1개로 충분. 부하 시험 결과로 다시 봄

#### 12.2.2 부하 분산

- **로드 밸런서**: (권장) 진입점 VPC Link + Cloud Map 서비스 찾기가 작업들에 나눠 보냄. (대안) 내부 ALB  
- **트래픽 분산 정책**: 경로 규칙으로 서비스 나눔(GR), 서비스 안은 작업 사이 고르게  
- **헬스체크**: ECS 컨테이너 상태 확인은 `/health`(프로세스만, 두 서비스), 실패 작업은 Cloud Map에서 빠지고 새로 뜸.  
  저장소·설정 값 확인은 `/health/ready`로 따로 두고 경보 지표에만 씀 (6.5 5번). `recipe-service`는 첫 내용 읽기 실패면  
  `/health/ready` DOWN. 시험: RDS 재부팅(약 1 ~ 2분) 중 작업 교체 수 0·복구 시간 기록

### 12.3 가용성 및 복원력

#### 12.3.1 장애 복구 전략

- **Circuit Breaker**: 첫 버전 없음 (정의서 6.30점, 바깥 호출이 사용자 경로 밖). 바깥 호출은 시간 제한 + Retry.  
  Phase 2(후원·택배 연동)와 조건부 AI(C3) 때 넣음  
- **Retry Pattern**: FCM 분명한 실패만 3번(tenacity, 지수 대기), 응답 없는 끊김은 다시 안 보내고 앱 안내 (중복 0 > 놓침 0).  
  기기 보낼 목록 재전송(6.6), Cognito 계정 지우기 실패는 `prep-worker`가 다음 날 다시  
- **지난 보낼 날 예약 (가디언 11번)**: 작업이 못 돈 날의 "예정일 하루 전" 예약은 다음 실행에서 보내지 않고 예약만  
  "보냄"(차례 씀)으로 바꿈. 앱은 10 오늘 상태 C 예정일 안내로 대신함 (NFR-A4). 내부 시퀀스 아침알림보내기 고침  
- **NFR-A1 판정 기준 (가디언 7번)**: "기기 저장 실패 0건 + 복구 뒤 서버 반영 100%". 장애 주입 시험 3가지: FCM 막음,  
  Cognito 갱신 실패(접근 토큰 끝난 상태), 레시피안내 멈춤 (12.4)  
- **Bulkhead Pattern**: 패턴으로는 미채택. 서비스 2개를 ECS 서비스로 나눔 + 판에 레시피 값 복사로 같은 효과 (NFR-A3)

#### 12.3.2 재해 복구

- **백업 전략**: RDS 자동 백업 14일 + 시점 복구, 삭제 방지·마지막 스냅숏·인프라 코드 보존(7.2.1). 한 달 1번 복구 연습을  
  예약 워크플로로 자동화: 시점 복구 임시 DB → 표 행 수 확인 → 지움 → 결과 기록 (NFR-A5·NFR-PREP-020, 파이프 4번).  
  내용 파일은 S3 버전 관리, 이미지는 ECR. 인프라는 코드로 다시 만듦  
- **복구 연습 합격 기준 (가디언 12번)**: 되살리기 4시간 안, 표 21개 줄 수가 원본과 같음, 판 결과 표본 20건 같음  
- **실제 시점 복구 뒤 절차**: (1) 복구 당일 알림 작업 멈춤 (2) Cognito 사용자 목록과 대조해 복구 시점 뒤 탈퇴한 회원을  
  다시 지움(NFR-S4·S8) (3) 알림 기록·`job_records`를 발송 기록과 대조한 뒤 작업 다시 켬 (같은 날 알림 두 번 막기, NFR-N3)  
- **RTO/RPO**: RTO 4시간, RPO 하루치 이하 (PRD, 가정). 구조상 RPO 약 5분 + 기기 보낼 목록 재전송으로 더 줄임  
- **DR 사이트**: 없음 (단일 리전·단일 AZ 저장소). 3년차 비용 한도(월 30만 원) 안에서 다중 AZ부터 검토

#### 12.3.3 가동률 재는 법 (가디언 6번, 결정)

- 1분 단위로 "나쁜 분"을 셈: 체크 경로(`changeContainerStatus` 등 보낼 목록 7개 경로) 요청 중 5xx·연동 실패가 5% 넘는 분,  
  또는 `prep-service` 실행 작업 수 0인 분, 또는 `/health/ready` 실패 분  
- 월 가동률 = 1 − 나쁜 분 ÷ (한 달 분 − 미리 알린 점검 분). 점검 시간은 운영 기록(시작·끝 시각)에 남김  
- 달마다 CloudWatch Logs Insights 결과를 운영 기록에 남김 (NFR-PREP-010). 바깥 합성 점검은 비용 때문에 첫 버전에 안 둠

### 12.4 품질 시험 연결표 (가디언 5번, 초안: 아키 → 가디언이 다듬음)

| NFR | 시험 종류 | 스프린트 | 합격 기준 |
|-----|--------|--------|--------|
| C1·C2·C10 끊김·늦은 체크·두 기기 | 경계 표 단위 + 통합 (5.2 4조합, 두 기기 순서 뒤바뀜, 31일 뒤 재전송, 기기 시계 과거·미래) | S2·S3 | 5-3 표와 결과 같음 |
| C9·C12 판 끝·KST | 시간대 통합 (6.3), 작업 2번 돌림·하루 거름 | S3 | 판 결과 1개, 날짜 밀림 0 |
| C11 출시 번호 | 배포 중 판 시작·진행 중 판 동작 | S6 | 진행 중 판은 끝까지 옛 출시 번호대로 |
| A1·A3 바깥 멈춰도 체크 | 장애 주입 3가지 (12.3.1) | S5 | 기기 저장 실패 0, 복구 뒤 서버 반영 100% |
| A2 보낼 목록 | E2E (막힌 건 맨 앞, 20건 몰아 보내기, 401·429·409 섞음) | S2 | 중복 0, 멈춤 0 |
| A4 알림 대신 앱 안내 | 예정일 전날 작업 건너뜀 → 다음 날 작업 | S4 | 알림 0, 앱 안내 보임, 예약 "보냄" |
| A5 복구 | 복구 연습 자동화 (12.3.2) | S6 | 합격 기준 3개 |
| A6 가동률 | 지표 정의 시험 (일부러 5xx) | S6 | 나쁜 분 셈이 맞음 |
| S7 재료 값 | 로그·기기 7곳 검사 (11.2.2) | S5 | 7곳 모두 0건 |
| P1·P2·P4·P7 | 12.1.3 | S2·S6 | 12.1.3 기준 |
| PREP-065 작업 경보 | 판 1건 저장소 오류 강제 | S3 | `failed_steps` 경보 바로 |

---

## 13. 아키텍처 의사결정 기록 (ADR)

### 13.1 주요 아키텍처 결정

| ID | 결정 사항 | 결정 일자 | 상태 | 결정 이유 |
|----|-----------|-----------|------|-----------|
| ADR-001 | 백엔드 Python 3.15 + FastAPI (가이드 기본 Spring Boot 대신) | 2026-12-11 | 확정 (사용자 지시) | 사용자 지시, Pydantic 검증·OpenAPI 자동, 작은 컨테이너 |
| ADR-002 | 서비스 2개 + `prep-worker`(같은 코드, 다른 입구) | 2026-12-11 | 확정 | 판 짜기·끼니 기록은 같은 판을 한 트랜잭션으로, 규칙 하나 입구 둘 |
| ADR-003 | 실행 기반 ECS on Fargate (D4) | 2026-12-11 | **권장, 사용자 팀 확인 필요** | E3 안, 서버 관리 없음. EKS는 E3 넘음 |
| ADR-004 | 저장소: prep은 RDS PostgreSQL 하나, recipe는 DB 없음(S3 내용 파일) | 2026-12-11 | 확정 | 규칙을 트랜잭션·고유 제약으로, 읽기 전용 내용은 파일로 |
| ADR-005 | 캐시는 서비스 메모리, 첫 버전 Redis 없음 | 2026-12-11 | 확정 | 100 ~ 1,000명 규모, 기록은 캐시 안 함 |
| ADR-006 | 첫 버전 AI 0개, AI는 조건부 설계 | 2026-12-11 | 확정 | 68개 스토리 모두 규칙으로 해결, 도입은 조건으로만 |
| ADR-007 | 칸 사이 사건은 같은 트랜잭션 안 사건 이름 호출 (브로커 없음) | 2026-12-11 | 확정 (Phase 2에 바꿈) | 사건 흐름 1갈래·같은 서비스, 완주 판정이 판 결과와 함께 되돌려짐 |
| ADR-008 | AI 도입 때 LLM은 직접 API로 시작 (Bedrock 대신) | 2026-12-11 | 조건부 | 사용료보다 VPC 엔드포인트 고정비가 큼, 일괄 할인 |
| ADR-009 | 앱은 PWA (D2) | 2026-12-11 | 확정 | 일정·심사 없음·프로토타입 재사용. 아이폰 알림 한계는 앱 안내로 |
| ADR-010 | 진입점 API Gateway HTTP API + Cognito JWT 인증기, sub는 `X-Mealprep-User-Sub` 머리글 | 2026-12-11 | 확정 | 관리형·저렴·경로별 인증기. 덮어쓰기로 위조 막기 |
| ADR-011 | 진입점 오류(429·401·5xx) 본문은 화면 API 층에서 `ErrorResponse`로 맞춤 | 2026-12-11 | 확정 (PoC 확인) | HTTP API는 진입점 응답 꾸미기 불가 (확인 필요) |
| ADR-012 | R01 재료 값은 GET 그대로, 접근 로그 허용 항목으로 막음 | 2026-12-11 | 확정 | API·SC7을 바꾸지 않고 NFR-S7 지킴 |
| ADR-013 | 알림 발송 FCM (D5) | 2026-12-11 | 확정 | 웹 알림과 나중 앱 장터 앱을 같은 길로 |
| ADR-014 | 로컬 개발 저장소도 PostgreSQL 18 (MariaDB 대신) | 2026-12-11 | 확정 (파일 수정은 파이프) | 설계 DDL이 PostgreSQL 기능을 씀 |
| ADR-015 | prep Clean, recipe Layered | 2026-12-11 | 확정 | 규칙·입구 수 차이 |
| ADR-016 | CI/CD GitHub Actions + ECS Rolling + 배포 회로 차단기 | 2026-12-11 | 확정 (EKS면 바꿈) | 서버 운영 0, 작업 1개 규모 |
| ADR-017 | NAT 게이트웨이 없이 작업에 공인 IP + 보안 그룹, 진입점 연결은 Cloud Map | 2026-12-11 | 권장 (물리 설계 확정) | 고정비 줄임 |
| ADR-018 | 동기 SQLAlchemy `Session` + `def` 경로 함수, 멱등 기록은 `ON CONFLICT DO NOTHING RETURNING` | 2026-12-11 | 확정 (리뷰 반영) | 작업과 같은 코드, 트랜잭션 깨짐 없음 |
| ADR-019 | 인프라 코드 AWS CDK(Python) | 2026-12-11 | 권장 (Sprint 1 확정) | 팀 언어 하나, 상태 보관 관리형 |
| ADR-020 | 판 끝은 앱 열 때·08:00 중 먼저, 확정 값은 판 끝 뒤 첫 08:00 KST까지 받음 (확정 마감) | 2026-12-11 | 확정 (리뷰 반영) | NFR-C10·데이터 설계 5-3과 맞춤, 표 추가 없음 |
| ADR-021 | 서비스 워커 1개 (`injectManifest`, 미리 받기 + 알림 받기) | 2026-12-11 | 확정 (PoC 확인) | 두 SW 범위 다툼 막기 |
| ADR-022 | 저장소 바꾸기는 배포 앞 일회 ECS 작업, 넓히기 → 코드 → 줄이기 | 2026-12-11 | 확정 (리뷰 반영) | Rolling 중 옛·새 코드가 같은 스키마를 씀 |

#### 13.1.1 결정별 후보와 장단점

| ID | 후보 | 고른 안의 좋은 점 | 고른 안의 대가 | 다른 안을 버린 까닭 | 확인 필요 |
|----|-----|-------------|------------|---------------|--------|
| ADR-001 | Java 21 + Spring Boot / Python + FastAPI / Python + Django | 팀 지시와 같음, 선언형 검증, 가벼움, AI 도입 때 같은 언어 | NPD 가이드·도구(Gradle 표준 등)를 Python으로 옮겨 써야 함. 인증·관리 기능을 직접 고름 | Spring Boot: 사용자 지시와 다름. Django: 관리 화면 이점이 NFR-RCP-010("관리 화면 안 만듦")과 맞지 않고 무거움 | 없음 |
| ADR-002 | 서비스 1개 / 2개 / 4개(ES 안 3) | 경계가 업무 칸과 맞고, 레시피 멈춤 격리, 분산 트랜잭션 0 | 챌린지 분리 때 사건 전달을 바꿔야 함 | 1개: 레시피 멈춤이 체크에 번짐. 4개: 3 ~ 6개월·운영 1명에 과함 | 없음 |
| ADR-003 | ECS Fargate / EKS / Lambda | 상시 비용 낮음, 노드 관리 없음, 이미지라 EKS로 옮기기 쉬움 | NPD 물리·배포 가이드(쿠버네티스)와 다름 | EKS: 관리비 상시로 E3 넘을 위험. Lambda: 처음 부를 때 느림·DB 연결 관리 | **사용자 팀: 교육 과정상 쿠버네티스 필수인지** |
| ADR-004 | PostgreSQL / DynamoDB / recipe도 DB | 여러 줄 규칙·지표를 SQL로, 레시피는 개발 없이 고침 | RDS 상시 비용 | DynamoDB: 여러 항목 규칙·지표 어려움. recipe DB: 지킬 쓰기가 없음 | 없음 |
| ADR-005 | 메모리 / ElastiCache Redis | 비용 0, 운영 0 | 작업마다 캐시 따로(최대 5분 차이) | Redis: 상시 비용, 캐시할 기록 없음 | 없음 (Redis 들일 조건은 캐시 설계 4장) |
| ADR-006 | AI 0개 / C3·C4 첫 버전 포함 | 일정·위험·법률 검토 부담 0 | AI 차별점 없음 | 기록이 없으면 C4 학습 불가, C3은 사전으로 충분 | 재검토: 9.1.1 도입 조건 하나라도 참일 때 (v1.0 집계 조회로 셈) |
| ADR-007 | 같은 트랜잭션 호출 / 메시지 브로커 / Outbox 표 | 판 결과와 완주 판정이 함께 성공·실패, 부품 0 | Phase 2 분리 때 Pub-Sub + Outbox로 바꿈 | 브로커: 같은 프로세스 안에 과함, 비용·운영 | 없음 |
| ADR-008 | 직접 API / Amazon Bedrock | 고정비 0, 일괄 50% 할인 | AWS 밖으로 글이 나감, 청구서 둘 | Bedrock: VPC 엔드포인트 고정비, Haiku 5.5 서울 제공 확인 안 함 | 도입 때 (정책상 AWS 밖 금지면 Bedrock), 제공자의 입력 글 보관·학습 정책 확인 |
| ADR-009 | PWA / React Native 등 앱 | 심사 없음, 한 벌 빌드 | 아이폰은 홈 화면 추가 사람만 알림, UFR-PREP-220 13점 | 앱: 두 기기 빌드·심사로 일정 넘음 | 스프린트 점수 다시 셈 (도그냥·피오) |
| ADR-010 | HTTP API / REST API / ALB만 | 요청당 저렴, JWT 인증기 내장, 경로별 인증 | 진입점 응답 꾸미기·WAF 직접 연결 안 됨 | REST: 비공개 연동에 NLB 상시 비용. ALB만: 토큰 검증을 서비스가 해야 함 | 머리글 매핑 PoC (Sprint 1) |
| ADR-011 | 화면 정규화 / REST API 응답 꾸미기 / 서비스 안 상한 | 바꿀 곳이 화면 한곳, 401도 같이 해결 | API 명세 429 예시는 "화면이 맞춘 모양"이 됨 | REST: ADR-010과 같음. 서비스 상한: 진입점 상한이 먼저 걸림 | prep API 명세에 429 더하기 |
| ADR-012 | 로그 허용 항목 / POST로 바꿈 / 질의 암호화 | API·SC7 그대로, 설정만 | 로그에서 요청 경로 원문을 못 봄 | POST: 공개 GET 규칙·명세 바꿈 | 가디언 로그 시험 |
| ADR-013 | FCM / 표준 Web Push | 웹·앱 같은 길, NPD 설정 안내 있음 | 구글 의존 | Web Push: 앱 갈 때 다시 만듦 | 없음 |
| ADR-014 | 로컬 PostgreSQL / MariaDB 유지 | 운영과 같은 SQL, 시험 믿을 수 있음 | compose 파일 바꿈 | MariaDB: 부분 색인·JSONB·배열이 안 돎 | 파이프가 개발 환경 구성 때 |
| ADR-015 | Clean·Layered / 둘 다 Clean / 둘 다 Layered | 서비스 성격에 맞는 두께 | 두 구조를 함께 익힘 | 둘 다 Clean: recipe에 빈 층. 둘 다 Layered: prep 규칙이 프레임워크에 묶임 | 없음 |
| ADR-016 | GitHub Actions / Jenkins / CodePipeline | 서버 0, 내용 저장소 검사와 같은 도구 | GitHub 의존 | Jenkins: 서버 운영. CodePipeline: 검사 길이 둘 | GitHub 저장소 만들기 |
| ADR-017 | 공인 IP + SG / NAT 게이트웨이 / 인터페이스 엔드포인트 | 고정비 최소 | 작업이 공인 주소를 가짐(들어옴은 막힘), 공인 IPv4 시간당 0.005달러 | NAT·엔드포인트: 월 고정비 (금액 확인 안 함) | 물리 설계 (파이프) |
| ADR-018 | 동기 + 스레드풀 / `async` + asyncpg / 섞어 씀 | 작업과 같은 코드, 클래스 설계 그대로, 시험 쉬움 | 요청마다 스레드 하나, 스레드풀 = 연결 풀로 묶임 | async: 클래스·UoW를 다시 씀, 0.25 vCPU 규모에서 얻는 것 적음. 섞어 씀: 이벤트 루프 막힘 | 없음 |
| ADR-019 | CDK(Python) / Terraform / 콘솔 손 설정 | 팀 언어 하나, 상태 파일 관리 없음 | CloudFormation 느림·AWS 묶임 | Terraform: 상태 버킷·잠금 따로 운영. 손 설정: "사람 손 배포 0" 어김 | Sprint 1 준비 몫 (파이프) |
| ADR-020 | 확정 마감 08:00 / 앱 열 때 판정 임시 + 08:00 확정 / 판 결과 생긴 때 확정 | 표·상태 추가 없음, 15 입구 바로 열림, PRD 문구 그대로 | 판 결과가 08:00까지 바뀔 수 있음(회사 지표는 그 뒤 셈) | 임시 판정: 판 상태가 늘고 15가 08:00까지 막힘. 생긴 때 확정: PRD NFR-C10·5-3 표를 고쳐야 함 | 없음 |
| ADR-021 | SW 1개 / Workbox SW + Firebase SW 따로 | 끊김 대비·알림이 한 등록 | SW 코드를 직접 씀 | 따로: 같은 범위 다툼 | Sprint 1 화면 PoC |
| ADR-022 | 일회 작업 / 앱 시작 때 자동 적용 / 사람 손 | 경합 없음, 실패 때 배포 멈춤 | 배포 단계 하나 늘어남 | 자동 적용: 작업 여러 개 경합. 사람 손: 원칙 어김 | 없음 |

### 13.2 트레이드오프 분석

#### 13.2.1 성능 vs 확장성

- **고려사항**: 서버 속도를 올리는 캐시 서버·읽기 복제본은 확장에 좋지만 비용·운영이 늘어남  
- **선택**: 체감 성능은 기기(먼저 저장·사본)로 얻고, 서버는 작게 시작해 수평 확장 가능한 상태로만 둠  
- **근거**: P4·P7은 서버 왕복과 무관한 기기 구조로 지킴. 1,000명까지 같은 틀(E1), 3,000명 신호 때 재검토(E2)

#### 13.2.2 일관성 vs 가용성 (CAP 정리)

- **고려사항**: 끊김에도 체크는 받아야 하고(가용성), 통 수·판 결과는 하나여야 함(일관성)  
- **선택**: 서버 저장소는 CP(한 저장소·한 트랜잭션·고유 제약). 기기 쪽은 AP(끊겨도 기기에 받고 나중에 맞춤)  
- **근거**: 가용성은 기기 보낼 목록이 맡고, 맞출 때 서버 값이 기준(멱등 키·누른 시각·확정/최신 값). 두 층을 나눠  
  양쪽을 다 얻음. 대가는 기기와 서버가 잠시 다를 수 있음 (화면은 서버 응답으로 되돌림, 400·409)

---

## 14. 구현 로드맵

### 14.1 개발 단계

| 단계 | 기간 (가정) | 주요 산출물 | 마일스톤 |
|------|------|-------------|-----------|
| Phase 1-0 준비 몫 | Sprint 1 안 (1 ~ 2주차) | GitHub 저장소·CI·보호 가지, 인프라 코드(CDK), AWS 기본(진입점·Cognito·RDS·ECS·S3), 로컬 PostgreSQL, PoC 5개: (1) 카카오 OIDC + 화면 왕복 4곳 (2) 머리글 매핑·`GET /api/recipes` 두 경로·429/401 다른 출처 브라우저 (3) Cloud Map 연동 + 배포 중 1분 요청 오류 0 (4) SW 하나로 끊김 열기 + 알림 받기 (5) 아이폰 홈 화면 알림·글자 크기 | 로그인 → 판 저장 → 남의 판 거절이 운영과 같은 길로 동작. 보호 가지·승인 1명·`authored_by` CI가 실제로 막는 것 확인 |
| Phase 1 MVP v1.0 | Sprint 1 ~ 6 (약 12주차, 164점) | S1 판 저장·만든 통 / S2 체크·끊김 / S3 판 끝·완료율 / S4 나만의 기준·알림 / S5 다음 판·보관 안내·탈퇴 / S6 복구 연습·출시 점검 | Must가 실제로 동작함을 확인 (PRD 11장) |
| Phase 1 v1.1 ~ v1.2 | 첫 반 사용 기간 (4 ~ 6주) | 저녁 알림 작업(30분 간격), 반 챌린지, 1통 지름길, 판 결과 고치기 등 Should 23개 | 판과 판 사이에만 출시 (NFR-C11) |
| Phase 2 확장 | v2.0 후원 챌린지 (4 ~ 6개월차) | 챌린지 서비스 분리, Pub-Sub + Outbox, CB·RL·ACL, (결정 때) 사진 Valet Key | 활동 500명 + 후원 챌린지 끝까지 체크 60% (PRD 11장) |
| Phase 3 고도화 | 활동 3,000명 또는 지연 반복 | 서비스 4개, 요약 표, 읽기 복제본 검토 | NFR-E2 재검토 |
| AI (단계와 따로) | 조건 충족 때 | C4 → C3 → C5 → C1 차례 (AI 설계 17장) | 평가 세트·폴백 시험·경보 실제 발생 확인 |

- 스프린트별 패턴 배치: `pattern-definition.md` Phase별 구현 로드맵. 스프린트 내용: `userstory.md` 7장

### 14.2 마이그레이션 전략 (레거시 시스템이 있는 경우)

- **데이터 마이그레이션**: 해당 없음 (옛 시스템 없음). 프로토타입의 기기 안 값은 옮기지 않음  
- **기능 마이그레이션**: 해당 없음. 가입 전 둘러본 값은 가입 때 기기 → `prep-service`로 옮김 (설계된 흐름 F1)  
- **병행 운영**: 홍보 랜딩(Netlify)·버튼 기록(Supabase)은 그대로 두고, 랜딩의 "첫 판 둘러보기"가 출시 때  
  프로토타입 주소에서 `mealprep-web` 주소로 바뀜 (랜딩 다시 올리기는 파이프)

---

## 15. 위험 관리

### 15.1 아키텍처 위험

| 위험 | 영향도 | 확률 | 완화 방안 |
|------|--------|------|-----------|
| Cognito가 카카오 OIDC를 기대대로 받지 않음 (고유 번호만·연결 끊기) | High | Medium | Sprint 1 PoC. 안 되면 Authlib 직접 연결 + 자체 토큰 (같은 패턴, 약 1주 더, 가정) |
| 아이폰은 홈 화면 추가해야 알림 → 이어 하기 비율 하락 | Medium | High | 앱 안내(NFR-A4), 홈 화면 추가 안내. 비율이 낮으면 앱 장터 앱 (Phase 3) |
| 실제 운영비가 어림보다 큼 (Cognito 연합 MAU: 1,000명 14달러·3,650명 54달러, 개발 환경) | Medium | Medium | 기본 소셜 로그인 함께 열기(15.3 2번), 개발 환경 밤 끄기, Budgets 12만·예측 15만 원 경보, 로그 30일 |
| HTTP API 머리글 매핑·Cloud Map 연동이 기대와 다름 | Medium | Low | Sprint 1 PoC. 안 되면 내부 ALB(7.3 B안) |
| Python 3.15 새 버전에서 의존 패키지 문제 | Low | Low | 3.14로 내림 규칙 (6.1.1) |
| 단일 AZ 저장소 장애 | Medium | Low | 자동 백업·시점 복구, 4시간 RTO 연습. 1,000명 접근 때 다중 AZ |
| D4가 EKS로 바뀜 | Medium | Medium | 이미지·설정은 같음. 10.2 EKS 칸으로 바꾸고 E3 다시 봄 |
| 판 끝 경계(마지막 날 23:59·KST·확정 마감) 계산 실수 | High | Medium | `FixedClock` + 시간대 통합 시험(6.3), 경계 시험 값 JSON 한 벌, 판 끝 주인은 서버(API·작업 같은 Python 함수) |
| 화면 저장소가 지워짐 (아이폰 사파리, 홈 화면 추가 안 함) | Medium | Medium | `storage.persist()`, 홈 화면 추가 안내 (6.1.3 3번, 확인 필요(PoC)) |

### 15.2 기술 부채 관리

- **식별된 기술 부채** (설계 문서 사이 정합, 다른 문서는 이번에 고치지 않음)

| 번호 | 내용 | 해결 우선순위 | 해결 계획 |
|-----|-----|---------|--------|
| 1 | prep API 명세에 429 응답·`TOO_MANY_REQUESTS` 없음 (ADR-011) | 중 | 다음 API 명세 개정 때 더함 (아키) |
| 2 | 데이터 설계 DDL 대상 "PostgreSQL 16 (가정)" → 18로 맞춤 | 하 | 첫 Alembic 적용 때 문구 고침 (데브-백) |
| 3 | 논리 SC6 "운영자 열람 API" vs 이 문서 "감사 로그 + 열람용 계정" (11.2.2) | 중 | 물리 설계에서 pgaudit 방식 확정 뒤 논리 SC6 문구 고침 (아키) |
| 4 | 정의서 D1 "SQLAlchemy 2.0", 정의서 D4 "실행 단위 1개" → 이 문서 2.1·ECS 서비스 2개 | 하 | 물리 설계 때 정의서 결정 표에 주석 (아키) |
| 5 | `docker-compose.yml` MariaDB (ADR-014) | 상 | 개발 환경 구성 때 PostgreSQL 18로 (파이프) |
| 6 | 클래스 근거서 7장 남은 확인(오류 이름 통일·`/health` 명세·`ROUTE_NOT_FOUND`) | 중 | 개발 1주차 전 API 명세 개정과 함께 (아키) |
| 7 | 챌린지 완주 판정 시각 칸, `containers.recipe_id` 외래 키 (데이터 설계 10장 4·5번). 확정 마감 전 늦은 체크(ADR-020)가 확정 값의 빈칸 수를 바꿀 때 완주 판정을 다시 할지 | 하 | v1.1 첫 묶음 전 (아키·데브-백) |
| 8 | 개인 번호 없는 집계 조회(회사 지표 + AI 도입 조건 지표, 9.4 3번)를 데이터 설계에 더함 | 중 | v1.0 출시 전 (아키) |
| 9 | API 명세에 `/health/ready`, `X-Client-Version` 머리글, `X-Request-Id` 적기 (6.5) | 중 | 15.2 1번과 함께 (아키) |
| 10 | `ContainerStatusPolicy.decide` 새 인자 3개는 `Plan.change_container_status`가 이미 가진 값(받은 시각·`ended_at`·통 `history`)으로 채움. 확정 마감 계산은 `PlanEndPolicy.confirm_deadline`과 같은 함수를 씀 → 구현 때 시험으로 확인 | 중 | 개발 1주차 (데브-백) |

- **해결 우선순위**: 개발을 막는 것(5) → 계약에 닿는 것(1·6·9·10) → 문구 정합(2·3·4) → 출시 전 것(8) → v1.1 것(7)  
- **해결 계획**: Sprint 1 준비 몫 안에서 5·1·6·9·10을 끝내고, 나머지는 해당 단계 시작 때 처리

### 15.3 사용자 팀 확인 필요

| 번호 | 내용 | 권장안 (기본값) | 근거 장 | 언제까지 |
|-----|-----|-----------|-------|--------|
| 1 | 실행 기반 D4: ECS on Fargate vs EKS (교육 과정상 쿠버네티스 배포가 꼭 필요한지) | ECS on Fargate (월 약 7.2 ~ 9.3만 원, 가정) | 7.3, ADR-003 | 물리 아키텍처 설계 전 |
| 2 | 로그인 방법 몇 곳 (카카오만인지). 비용 차이: 카카오(OIDC 연합)는 50 MAU 넘으면 1인당 0.015달러, 구글·애플은 1만 MAU까지 0원 | 카카오 1곳으로 시작, 활동 1,000명 신호 때 구글·애플 더하기 검토 | 11.2.1, 7.3 | Sprint 1 전 |
| 3 | 먹음 사진 출시 여부 (사진 버킷·Valet Key·30일 지우기) | 첫 버전은 기기 안에만, 서버 저장 안 함 | 8.3.2 | Phase 2 전 |
| 4 | 보관 기간 가정 값 (서비스·접근 로그 30일, 멱등 키 30일, 복사본 14일, 감사 로그) | 가정 값으로 시작, 법률 검토 때 확정 | 8.4.1, 11.2.2 | 출시 전 |
| 5 | 운영비 재확인: 공인 IPv4·Cognito 연합 MAU는 공식 요금 확인됨(7.3), 1,000명 때 개발 포함 약 10.6 ~ 13.4만 원(가정) | 나머지 항목은 파이프가 Pricing Calculator로 확인 | 7.3 | 물리 아키텍처 설계 때 |
| 6 | 운영자 열람 방식: 열람 API 대신 감사되는 저장소 계정 | 첫 버전은 감사 로그 방식 | 11.2.2 | Sprint 5 (NFR-PREP-035) 전 |
| 7 | 반 챌린지 묶는 방법(초대 번호 가정)과 여는 사람 | 초대 번호 (가정) | 논리 남은 확인 7 | v1.1 첫 묶음 전 |
| 8 | 회사 지표(소비 완료율·이어 하기 비율) 집계 경로: 운영자 DB 직접 조회 금지와 맞물림 | 개인 번호 없는 집계 조회를 v1.0에 하나 두고 AI 도입 조건 지표도 함께 셈 (9.4 3번, 9.4와 어긋남 고침) | 9.4 | v1.0 출시 전 |
| 9 | 늦은 체크 확정 마감: 앱 열 때 판이 먼저 마쳐져도 08:00 KST 전 도착 체크는 확정 값에 듦 (PRD NFR-C10을 이렇게 읽음) | 이 해석으로 감 (ADR-020) | 5.2 | 개발 1주차 전 |
| 10 | 갱신 토큰 수명 (길면 오래 끊긴 기록도 다시 로그인 없이 보냄, 짧으면 기기 분실 때 안전) | 30일 (가정) | 6.6 | Sprint 2 전 |
| 11 | 첫 버전 앱에 GTM(구글 태그 매니저) 안 넣음 (랜딩·프로토타입은 그대로) | 안 넣음 | 6.1.3 8번 | Sprint 1 전 |
| 12 | 먹음 사진이 서버로 오더라도 AI로 먹음 판정은 하지 않음 (보기만) | 3번과 함께 정함 | 9장 머리말 | Phase 2 전 |

- 넘어온 항목 1 ~ 6 처리 위치: 1 → ADR-003·7.3·15.3 1번 / 2 → 11.2.2·ADR-012 / 3 → 8.1.1·ADR-010·011 /  
  4 → `logical-architecture.md` `prep-worker` 표 한 줄 / 5 → 9.4 / 6 → 6.4·ADR-014

#### 15.3.1 기획 쪽에 넘길 것 (도그냥, 이 문서에서 정하지 않음)

| 번호 | 내용 | 나온 곳 |
|-----|-----|-------|
| 1 | 아이폰 "홈 화면에 추가" 안내 화면·문구 (화면 24개에 없음). 저장소 지워짐 위험 문구도 함께 | 데브-프론트 1·5번, 6.1.3 2·3번 |
| 2 | 19 알림 동의에서 알림이 안 되는 기기일 때 갈래 (허락 창 대신 안내) | 데브-프론트 1번 |
| 3 | 앞 단계 `storageVerified`가 거짓일 때 목록 문구 | 앞 단계 남은 것 |
| 4 | 공식 Pretendard woff2로 바꾸면 본문 굵기가 프로토타입(Medium처럼 보임)과 달라짐 → 보이는 굵기 확인 | 데브-프론트 11번 |
| 5 | 로그아웃 때 "아직 못 보낸 기록 n건" 확인 문구 | 데브-프론트 6번, 6.6 |

---

## 16. 부록

### 16.1 참조 아키텍처

- **업계 표준**: 4+1 뷰 모델, Cloud Design Patterns(`{NPD_PLUGIN_DIR}/resources/references/Cloud Design Patterns(개요).md`),  
  OpenAPI 3.0.3, Clean Architecture, Domain-Driven Design(Context Map)  
- **내부 표준**: NPD 설계 공통 원칙(`resources/guides/design/common-principles.md`), 개발주석표준·테스트코드표준(6.3),  
  FCM 설정 안내(`resources/references/firebase-fcm-setup-guide.md`)  
- **외부 참조**: 버전 확인 원본 `.temp/pypi/*.json`(PyPI·endoflife.date, 2026-12-11). npm 레지스트리 최신 판  
  (react 19.3.1, vite 8.4.2, typescript 7.0.2, vite-plugin-pwa 2.0.0, firebase 13.5.0, 2026-12-11).  
  AWS API Gateway 접근 로그 변수: https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-logging.html  
  (Context7로 2026-12-11 확인). HTTP API와 REST API 기능 비교(응답 꾸미기·WAF):  
  https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-vs-rest.html (이번에 다시 확인 안 함)

### 16.2 용어집

| 용어 | 정의 |
|------|------|
| 소비 완료율 | 먹음 통 수 ÷ 만든 통 수. 회사 지표는 판 끝 확정 값으로 셈 (NFR-C3·C5) |
| 확정 값 / 최신 값 | 판 끝 판정 때 고정한 결과 / 그 뒤 고친 결과 |
| 나만의 기준 | 지난 판 결과로 정해지는 "나한테 맞는 통 수" |
| 보낼 목록 (outbox) | 기기 안에 쌓인 아직 못 보낸 기록. 7개 경로만 |
| 멱등 키 (`Idempotency-Key`) | POST·PATCH 12개 경로에 붙이는 고유 번호. 30일 뒤 정리 |
| 판 끝 판정 | 마지막 통을 정하거나 마지막 먹을 날 다음 날이 되면 판을 끝내는 규칙. 아침 작업과 앱 열 때 같은 서버 함수 |
| 확정 마감 | 판 끝 시각 뒤 처음 오는 아침 8시(KST). 그 전에 도착한 늦은 체크는 확정 값에도 듦 (ADR-020) |
| VPC Link | API Gateway가 비공개 네트워크 안 서비스로 요청을 넘기는 연결 |
| Cloud Map | ECS 작업의 주소를 이름으로 찾게 해 주는 AWS 서비스 |
| pgaudit | PostgreSQL에서 누가 어떤 조회를 했는지 감사 로그로 남기는 확장 |
| Rolling 배포 | 새 작업을 하나씩 띄우고 옛 작업을 하나씩 내리는 배포 |

### 16.3 관련 문서

- 아키텍처 패턴 정의서: `docs/design/pattern-definition.md`  
- AI 패턴 평가서: `docs/design/ai-pattern-evaluation.md`  
- 논리 아키텍처 설계서: `docs/design/logical-architecture.md`, 그림 `docs/design/logical-architecture.mmd`  
- 논리 아키텍처 AI 보충: `docs/design/logical-architecture-ai.md`  
- API 경로 목록: `docs/design/sequence/api-path-list.md`  
- 외부 시퀀스 9개: `docs/design/sequence/outer/01-처음시작하기.puml` ~ `09-다음판이어하기.puml`  
- 내부 시퀀스 29개: `docs/design/sequence/inner/{prep-service|prep-worker|recipe-service}-{시나리오}.puml`  
- API 설계서: `docs/design/api/prep-service-api.yaml`, `docs/design/api/recipe-service-api.yaml`  
- 클래스 설계서: `docs/design/class/common-base.puml`, `prep-service(-simple).puml`, `recipe-service(-simple).puml`  
- 클래스 설계 근거서·패키지 구조도: `docs/design/class/architecture-pattern-rationale.md`, `package-structure.md`  
- 데이터 설계서: `docs/design/database/prep-service.md`(+ `-schema.md`·`-erd.puml`), `recipe-service.md`(+ 같은 짝)  
- 캐시 설계서: `docs/design/database/cache-db-design.md`  
- AI 서비스 설계서: `docs/design/ai-service-design.md`  
- 기획: `docs/plan/design/PRD.md`, `docs/plan/design/userstory.md`, `docs/plan/design/uiux/uiux.md`

---

## 문서 이력

| 버전 | 일자 | 작성자 | 변경 내용 | 승인자 |
|------|------|--------|-----------|-------|
| v1.0 | 2026-12-11 | 아키 | 초기 작성. 넘어온 항목 6개 처리, ADR 17개, 사용자 팀 확인 8건. `logical-architecture.md` `prep-worker` 표에 멱등 키 정리 한 줄 더함 | (리뷰 대기) |
| v1.1 | 2026-12-11 | 아키 | 5명 리뷰 70개 반영(`review/highlevel-반영결과.md`). 6.1.3·6.5·6.6·12.1.3·12.3.3·12.4·15.3.1 새로, ADR-018 ~ 022, 비용 어림 갱신, 사용자 팀 확인 12건. 클래스·내부 시퀀스 12개·데이터 설계·prep API 설명 함께 고침 | (승인 대기) |
