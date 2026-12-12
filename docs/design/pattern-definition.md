# 아키텍처 패턴 정의서

> 작성: 아키(소프트웨어 아키텍트) / 작성일: 2026-12-11 / 단계: 설계 Phase 1/Step 1 아키텍처 패턴 선정  
> 상태: 초안 (자동 진행 모드). 다음 단계: 논리 아키텍처 설계(Phase 1/Step 3)  
> 가이드: `{NPD_PLUGIN_DIR}/resources/guides/design/architecture-patterns.md`, `common-principles.md`  
> 입력: `docs/plan/design/userstory.md` v1.1(UFR 56·NFR 12), `docs/plan/design/PRD.md` v1.1(8장 비기능 목표치),  
> `docs/plan/think/es/이벤트스토밍정리.md` 3판과 `.puml` 11개, `docs/plan/think/핵심솔루션.md`,  
> `Cloud Design Patterns(개요).md`(42개), `docs/design/ai-pattern-evaluation.md`(마법사, 병렬 작성)  
> 전제: CLOUD=AWS, 백엔드 언어 Python(사용자 지시), 첫 버전 AI 기능 0개(마법사 평가와 같음),  
> 서비스 2개(ES 4-5 안 1, PRD 12.4 결정 4 승인) + 레시피 내용 파일  
> 숫자 표시: 트래픽·비용·시간 숫자 가운데 PRD에 없는 값은 모두 "(가정)". AWS 요금은 아키가 아는 공개 요금 기준  
> 어림이며 AWS Pricing Calculator로 다시 확인 필요

## 읽기 전 용어 풀이

| 말 | 쉬운 설명 |
|---|---------|
| 아키텍처 패턴 | 여러 시스템에서 되풀이되는 문제를 푸는, 검증된 구조의 틀 |
| PWA (Progressive Web App) | 휴대폰 브라우저로 열지만 홈 화면에 추가하면 앱처럼 쓰는 웹 화면. 끊김 대비 저장·알림 가능 |
| Service Worker / IndexedDB | PWA가 휴대폰 안에서 화면 파일을 보관하는 장치 / 휴대폰 안의 작은 저장소 |
| FastAPI | Python으로 서버 API를 만드는 도구(프레임워크) |
| 멱등 (Idempotent) | 같은 요청이 두 번 와도 결과가 한 번 온 것과 같음 |
| 진입점 (Gateway) | 앱의 모든 요청이 먼저 들어오는 단일 문 |
| 정해진 때 도는 작업 | 사람이 누르지 않아도 정한 시각에 저절로 도는 일 (판 끝 확인·알림 확인) |
| MVP / 확장 / 고도화 | Phase 1 첫 버전(v1.0 ~ v1.1) / Phase 2 후원 챌린지 시작 때 / Phase 3 사용자 3,000명 신호 때 |

---

## 요구사항 분석 결과

### 기능적/비기능적 요구사항 상세 분석

**서비스 경계 (이벤트 스토밍 4-5장 안 1, 그대로 따름)**

| 서비스 | 업무 칸 (바운디드 컨텍스트) | 데이터 소유 | UFR | 성격 |
|------|---------------------|---------|-----|-----|
| 밀프렙 서비스 (PREP) | 회원, 밀프렙 기록(판 짜기·끼니 기록·이어 하기), 챌린지 | 사용자, 판(통 포함), 알림 예약 | 48개 | 쓰기 중심, 상태 있음 |
| 레시피안내 서비스 (RCP) | 레시피 안내 | 레시피 내용 파일 (DB 없음) | 8개 | 읽기만, 상태 없음 |

- 서비스를 더 쪼개지 않음. 판 짜기와 끼니 기록은 같은 "판"을 한 번에 처리해야 해서 반드시 함께 둠 (ES 4-2)  
- 챌린지는 v2.0(후원 챌린지) 때 따로 떼는 것을 Phase 2로 둠 (ES 4-5 안 2)

**기능적 요구사항 요약 (유저스토리 기준)**

| 묶음 | 핵심 기능 | 관련 UFR | 아키텍처에 주는 뜻 |
|-----|--------|--------|--------------|
| 가입·탈퇴 | 둘러본 뒤 소셜 로그인 가입, 앱 안 탈퇴 | PREP-010 ~ 040 | 바깥 인증 위임, 받는 정보 최소 |
| 판 짜기 | 먹을 날 달력, 통 수 안내 규칙, 판 시작 | PREP-050 ~ 140 | 서비스 안 규칙. 규칙 숫자는 설정 값 |
| 통 기록·체크 | 만든 통 수, 먹음 한 번 누르기, 되돌리기, 끊김 대비 | PREP-150 ~ 280 | 기기 먼저 저장, 멱등, 변경 이력 |
| 판 끝 | 판 끝 판정, 빈칸 메우기, 판 결과, 나만의 기준 | PREP-290 ~ 350 | 정해진 때 작업 + 앱 열 때 같은 규칙 |
| 챌린지 | 반 챌린지, 반 숫자, 완주 판정 (v1.1) | PREP-360 ~ 390 | 같은 서비스 안 사건 전달 |
| 이어 하기·알림 | 다음 판 일수, 알림 동의, 알림 3종 | PREP-400 ~ 450 | 정해진 때 작업, 바깥 알림 재시도 |
| 레시피 안내 | 보관 방법 표시, 목록, 맛 바꾸기 안내 | RCP-010 ~ 080 | 읽기만, 내용 파일 코드 밖 관리 |

- 서비스 사이 데이터 교환: PREP는 판에 레시피 번호·버전·통 이름 문구를 복사해 둠. RCP 내용은 화면이 직접 읽음  
  → 서비스 사이 동기 호출이 판 저장·체크 경로에 없음 (NFR-A3을 구조로 지킴)  
- 비즈니스 로직 복잡도: 통 상태 4개, 소비 완료율, 확정 값/최신 값, 이어 하기 판정이 핵심. 규칙은 많지만  
  데이터 양·동시 처리는 작음 → 복잡도는 "도메인 규칙"에 있고 "분산 처리"에 있지 않음

**비기능 요구사항 (PRD 8장 목표치를 아키텍처 관점으로 읽음)**

| 구분 | PRD 목표치 | 관련 NFR 스토리 | 아키텍처에 주는 뜻 |
|-----|---------|-------------|--------------|
| 성능 | 체크 10초(P1·P2), 누른 뒤 1초 반영·끊겨도(P4), 오늘 화면 2초 90%(P7) | PREP-170·180·220 | 서버 속도보다 기기 먼저 저장이 관건 |
| 가용성 | 바깥 실패에도 저장 0건 실패(A1), 끊김 재전송 중복 0(A2), RCP 멈춰도 체크(A3) | NFR-PREP-010, NFR-RCP-020 | 바깥 호출을 저장 경로에서 뺌 |
| 가용성 | 알림 3번 재시도 후 앱 안내(A4), 하루 1번 복사 14일(A5), 월 99%(A6) | NFR-PREP-020·050 | 재시도, 관리형 백업, 상태 감시 |
| 보안 | 건강 정보 0(S1), 소셜 최소 수집(S2), 탈퇴 삭제(S4), 본인 판만(S11) | NFR-PREP-030·035 | 진입점에서 토큰 검증, 행 소유 확인 |
| 보안 | 암호화 연결만(S12), 운영자 열람 기록(S13), 만 14세(S14) | NFR-PREP-030·035 | TLS 종료를 진입점에, 운영자 열람은 DB 감사 로그 (2026-12-12 확정) |
| 확장성 | 50 ~ 100명 → 1,000명 같은 틀(E1), 3,000명 때 재검토(E2) | NFR-PREP-040 | 수평 확장 가능하되 지금은 최소 |
| 운영비 | 월 15만 원 이내(E3) | NFR-PREP-040 | 관리형·종량제 위주, 상시 비용 최소 |
| 내용 관리 | 내용 담당이 개발 없이 고침, 출처 빠지면 반영 안 됨(E4) | NFR-RCP-010 | 코드 밖 내용 저장소 + 자동 검사 |
| 정확성 | 상태 하나·이력(C1·C2), 확정/최신(C5), 두 번 돌아도 결과 1개(C12) | NFR-PREP-060·065 | 고유 키 기반 멱등, 상태 변경 이력 |

**규모 어림 (가정)**

| 항목 | 첫 검증 (100명) | 1년차 말 (1,000명) | 재검토 신호 (3,000명) |
|-----|------------|--------------|----------------|
| 하루 요청 수 (1인 8회 가정) | 약 800 | 약 8,000 | 약 24,000 |
| 점심 1시간 몰림 (하루의 40% 가정) | 초당 약 0.1 | 초당 약 1 | 초당 약 3 |
| 쓰기 : 읽기 | 약 1 : 2 | 같음 | 같음 |
| 1년 쌓이는 기록 | 수 MB | 1GB 미만 | 수 GB 이하 |

- 결론: 성능·대용량 패턴(샤딩, CQRS, 큐 부하 평준화)은 첫 버전에 필요 없음. 운영 쉬움과 비용이 결정 기준

### 이벤트 스토밍 분석 (가이드 1.2)

| 분석 항목 | 결과 | 패턴 판단 |
|--------|-----|--------|
| 서비스 경계 | 업무 칸 4개(회원·밀프렙 기록·레시피 안내·챌린지) → 서비스 2개 | 서비스 사이 통신 최소 |
| 이벤트 흐름 | 밀프렙 기록 → 챌린지 사건 1갈래 ("통 상태 바뀜", "판 결과 기록됨"). 같은 서비스 안 | 메시지 브로커 불필요 (Phase 2) |
| 커맨드/쿼리 | 체크(쓰기) 하루 1 ~ 3회, 오늘 화면(읽기) 하루 1 ~ 3회 (가정). 읽기·쓰기 비율 비슷 | CQRS 불필요 |
| 분산 트랜잭션 | 없음. 판·통·이력이 한 DB 한 트랜잭션 | Saga·보상 트랜잭션 불필요 |
| 동기/비동기 | 화면 요청은 동기. 판 끝 판정·알림은 정해진 때 작업(비동기, 배치) | Scheduler 계열 패턴 필요 |
| 바깥 시스템 | (E)소셜 로그인, (E)알림 발송 (첫 버전). (E)후원·택배 회사 (v2.0) | 재시도, 바깥 인증 위임 |

### 기술적 도전과제 식별

| 번호 | 도전과제 | 근거 (유저스토리·NFR) | 출처 |
|-----|-------|-------------------|-----|
| C1 | 하루 10초 체크와 끊김 대비: 누른 뒤 1초 반영, 다시 연결되면 자동 전송, 중복 0 | PREP-170·180·190·220, P1 ~ P4, A2 | 유저스토리 NFR |
| C2 | 기록 정확성: 상태 하나·변경 이력·같은 상태 무시·확정/최신 값·출시 번호 | PREP-180·210·300·350, NFR-PREP-060 | ES 3장 |
| C3 | 정해진 때 작업: 아침 8시 판 끝·알림, 사용자 시각 저녁 알림, 못 돈 날 몰아 처리, 두 번 돌아도 같음 | PREP-260·290·425·450, NFR-PREP-065 | ES 2-3 |
| C4 | 바깥 서비스 실패 격리: 소셜 로그인·알림 발송이 실패해도 기록 저장 | NFR-PREP-010·050, PREP-030·420 | ES 2-3 |
| C5 | 레시피안내가 멈춰도 오늘 화면·체크 동작, 레시피는 자주 읽고 드물게 바뀜 | NFR-RCP-020, RCP-010 ~ 080 | ES 4-4 |
| C6 | 레시피·보관 문구를 개발 배포 없이 고치기, 출처·날짜 빠짐 검사, 되돌리기 | NFR-RCP-010·030, RCP-030 | 핵심솔루션 2, ES 4-5 |
| C7 | 인증·인가: 소셜 로그인, 최소 수집, 본인 판만, 운영자 열람 기록, 탈퇴 삭제 | PREP-020·040, NFR-PREP-030·035 | PRD 8.3 |
| C8 | 서비스 2개를 하나의 주소로, TLS·토큰 검증 같은 공통 기능을 한 곳에서 | 모든 API UFR, NFR-S12 | ES 4-5 |
| C9 | 운영 1명·운영비 월 15만 원으로 99% 가동 | NFR-PREP-040, A6, E3 | PRD 8.2·8.4 |
| C10 | 운영 감시: 멈춤 감지, 작업 이틀 못 돎 감지, 복사·되살리기 | NFR-PREP-020·065, A5·A6 | PRD 8.2 |
| C11 | 설정 값(점심값 9,500원, 기본 7일, 저녁 8시, 규칙 숫자)을 재배포 없이 고침 | PREP-070·330·400, PRD 8.6 | PRD 8.6 |
| C12 | 앞으로의 확장: 챌린지 분리, 후원·택배 연동, 사진(첫 버전 기기 안에만 확정, 2026-12-12), 3,000명 신호 | NFR-E2·E5, ES 4-5 | 비즈니스모델 |

- AI 관련 도전과제: 없음. 마법사 평가(`ai-pattern-evaluation.md` 0장·4장)대로 유저스토리 68개 모두 규칙으로  
  처리. AI 관련 패턴은 Phase 3 후보로만 둠 (마법사 부탁 1·2 반영, 이 평가표에 AI 가산점 없음)

---

## 패턴 후보 스크리닝

### 카테고리-도전과제 매핑

| 도전과제 | 관련 카테고리 | 후보 패턴 |
|--------|-----------|--------|
| C1 끊김 대비·1초 반영 | 효율적 분산처리, 안정성 | Retry (기기 재전송), Static Content Hosting (앱 껍데기) |
| C2 기록 정확성 | 안정성 | Event Sourcing |
| C3 정해진 때 작업 | 효율적 분산처리 | Scheduler Agent Supervisor, Queue-Based Load Leveling |
| C4 바깥 실패 격리 | 안정성 | Retry, Circuit Breaker |
| C5 레시피 멈춤 격리·읽기 위주 | 읽기 최적화, 안정성 | Cache-Aside, Circuit Breaker |
| C6 내용 파일 관리 | 운영 | External Configuration Store |
| C7 인증·인가 | 보안, 핵심업무 집중 | Federated Identity, Gateway Offloading |
| C8 단일 진입점·공통 기능 | 핵심업무 집중 | Gateway Routing, Gateway Offloading |
| C9 적은 운영비·운영 1명 | 운영 | Compute Resource Consolidation, Static Content Hosting |
| C10 운영 감시 | 운영 | Health Endpoint Monitoring |
| C11 설정 값 | 운영 | External Configuration Store |
| C12 확장 대비 | 효율적 분산처리, 안정성 | Publisher-Subscriber, Queue-Based Load Leveling, Rate Limiting |

### 스크리닝 결과

- 후보 패턴 수: 42개 → **15개**  
  - Gateway Routing, Gateway Offloading, Federated Identity, Static Content Hosting, Retry, Circuit Breaker,  
    Scheduler Agent Supervisor, Health Endpoint Monitoring, External Configuration Store, Cache-Aside,  
    Compute Resource Consolidation, Rate Limiting, Event Sourcing, Publisher-Subscriber, Queue-Based Load Leveling  
- 제외된 카테고리: **DB 성능개선**(Sharding: 1년 1GB 미만, 가정), **안정적 현대화**(Strangler Fig·  
  Anti-Corruption Layer: 옮겨 올 옛 시스템 없음. ACL은 v2.0 후원·택배 연동 때 Phase 2에서 다시 봄)  
- 관련 카테고리 안에서 뺀 패턴과 까닭

| 뺀 패턴 | 까닭 | 다시 볼 때 |
|-------|-----|--------|
| CQRS | 읽기·쓰기 비율 비슷, 판·통은 강한 일관성 필요(통 수 = 통 목록 개수) | Phase 3 지표 조회가 느려질 때 |
| Materialized View | 반 진행 숫자·지표는 100 ~ 1,000명이면 그때 계산으로 충분 (가정) | Phase 3 |
| Index Table | NoSQL 전용. 관계형 DB 사용 | 해당 없음 |
| Gateway Aggregation, BFF | 화면 1종(PWA), 화면이 두 서비스를 따로 부르고 서로 기다리지 않음 | 앱 장터 앱이 따로 생길 때 |
| Sidecar, Ambassador | 서비스 2개에 공통 프로세스를 붙일 만큼 크지 않음 | Phase 3 (서비스 4개) |
| Saga, Compensating Transaction | 여러 서비스에 걸친 저장 없음 | Phase 2 챌린지 분리 뒤 보상이 생기면 |
| Choreography | 사건 흐름 1갈래, 같은 서비스 안 | Phase 3 |
| Async Request-Reply | 오래 걸리는 요청 없음 (AI 0개) | AI 도입 때 (마법사 5-3) |
| Priority Queue 등 6개 (아래) | 메시지 흐름·대용량 처리 없음. 작업 중복은 고유 키로 막음 | 해당 없음 |
| Throttling, Bulkhead | 부하 낮음. 레시피 격리는 서비스 분리 + 데이터 복사로 이미 됨 | Phase 2 (AI·바깥 호출 늘 때) |
| Gatekeeper, Valet Key | Gatekeeper 몫은 Gateway Offloading이 맡음. Valet Key는 올릴 파일(사진) 없음 | 사진 서버 저장을 다시 열 때 (첫 버전 기기 안에만, 2026-12-12 확정) |
| Geodes, Deployment Stamps, Edge Workload Configuration | 국내 단일 지역, 단일 사용자층 | 해당 없음 |

- 6개: Priority Queue, Sequential Convoy, Claim Check, Competing Consumers, Pipes and Filters, Leader Election

---

## 패턴 선정 매트릭스 (평가표)

### 적용 가중치: MVP/스타트업 (기능 35% · 성능 10% · 운영 25% · 확장 5% · 보안 10% · 비용 15%)

- 마법사 의견(6-1)과 같음: 가중치 조정 없음, AI 대비 가산점 없음  
- 칸 읽는 법: `점수 (점수 × 가중치)`. 총점은 괄호 값의 합  
- 채점은 가이드 2.3 rubric(1 ~ 10점)을 따름. 같은 패턴도 "이 프로젝트에 어떤 수단으로 넣는지"를 정한 뒤 채점함  
  (예: Cache-Aside는 별도 캐시 서버가 아니라 프로세스 안 메모리 캐시 기준)  
- 선정 문턱: 7.0 이상 → Phase 1 MVP, 6.0 이상 7.0 미만 → Phase 2 확장, 6.0 미만 → 신호가 올 때 다시 평가

| 패턴 | 기능<br/>(35%) | 성능<br/>(10%) | 운영<br/>(25%) | 확장<br/>(5%) | 보안<br/>(10%) | 비용<br/>(15%) | **총점** | 결과 |
|-----|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Static Content Hosting | 8 (2.80) | 9 (0.90) | 9 (2.25) | 9 (0.45) | 7 (0.70) | 9 (1.35) | **8.45** | MVP |
| Federated Identity | 9 (3.15) | 5 (0.50) | 8 (2.00) | 7 (0.35) | 9 (0.90) | 8 (1.20) | **8.10** | MVP |
| Retry | 8 (2.80) | 5 (0.50) | 9 (2.25) | 6 (0.30) | 5 (0.50) | 9 (1.35) | **7.70** | MVP |
| Scheduler Agent Supervisor | 9 (3.15) | 6 (0.60) | 7 (1.75) | 7 (0.35) | 6 (0.60) | 8 (1.20) | **7.65** | MVP |
| External Configuration Store | 8 (2.80) | 5 (0.50) | 8 (2.00) | 7 (0.35) | 7 (0.70) | 8 (1.20) | **7.55** | MVP |
| Compute Resource Consolidation | 7 (2.45) | 5 (0.50) | 9 (2.25) | 6 (0.30) | 5 (0.50) | 10 (1.50) | **7.50** | MVP |
| Health Endpoint Monitoring | 7 (2.45) | 5 (0.50) | 9 (2.25) | 6 (0.30) | 6 (0.60) | 9 (1.35) | **7.45** | MVP |
| Cache-Aside | 7 (2.45) | 8 (0.80) | 8 (2.00) | 6 (0.30) | 5 (0.50) | 9 (1.35) | **7.40** | MVP |
| Gateway Offloading | 7 (2.45) | 6 (0.60) | 8 (2.00) | 7 (0.35) | 9 (0.90) | 7 (1.05) | **7.35** | MVP |
| Gateway Routing | 7 (2.45) | 6 (0.60) | 8 (2.00) | 8 (0.40) | 7 (0.70) | 7 (1.05) | **7.20** | MVP |
| Rate Limiting | 6 (2.10) | 5 (0.50) | 7 (1.75) | 6 (0.30) | 8 (0.80) | 7 (1.05) | **6.50** | 확장 |
| Circuit Breaker | 6 (2.10) | 6 (0.60) | 7 (1.75) | 6 (0.30) | 5 (0.50) | 7 (1.05) | **6.30** | 확장 |
| Publisher-Subscriber | 5 (1.75) | 5 (0.50) | 6 (1.50) | 9 (0.45) | 6 (0.60) | 6 (0.90) | **5.70** | 확장 (신호) |
| Queue-Based Load Leveling | 5 (1.75) | 6 (0.60) | 6 (1.50) | 8 (0.40) | 5 (0.50) | 6 (0.90) | **5.65** | 확장 (신호) |
| Event Sourcing | 6 (2.10) | 4 (0.40) | 4 (1.00) | 6 (0.30) | 6 (0.60) | 5 (0.75) | **5.15** | 미적용 |

- 총점 계산은 Python으로 다시 셈 (2026-12-11, 가중치 × 점수 합, 소수 둘째 자리)  
- Publisher-Subscriber·Queue-Based Load Leveling은 점수로는 문턱 아래지만, v2.0 챌린지 분리(ES 4-5 안 2)가  
  일어나면 서비스 사이 사건 전달이 생겨 기능 적합성이 오름 → "신호가 오면 Phase 2에 넣음"으로 둠

### 선정 근거 및 이유

**Phase 1 MVP 선정 10개**

| 패턴 | 이 프로젝트에서 하는 일 | Python·AWS 구현 수단 | 해결 과제 |
|-----|------------------|-----------------|--------|
| Static Content Hosting | PWA 화면 파일을 서버 없이 나눠 줌. 껍데기가 휴대폰에 남아 끊겨도 열림 | S3 + CloudFront, Service Worker | C1·C9 |
| Federated Identity | 소셜 계정 확인을 바깥에 맡기고 우리는 계정 고유 번호만 둠 | Amazon Cognito 사용자 풀 + 카카오 OIDC(확인 필요) + 구글 기본 소셜, PyJWT | C7 |
| Retry | 알림 발송 실패를 3번까지 다시 보냄(NFR-A4). 기기는 끊긴 체크를 다시 보냄(NFR-A2) | tenacity, PWA 보낼 목록(outbox) | C1·C4 |
| Scheduler Agent Supervisor | 판 끝·알림 작업을 정해진 때 돌림. 몰아 처리, 두 번 돌아도 같게 감독 | EventBridge Scheduler, job_runs 표 | C3·C10 |
| External Configuration Store | 레시피·보관 내용 파일과 설정 값을 코드 밖에 둠. 재배포 없이 바뀜, 되돌림 | 아래 설명 | C6·C11 |
| Compute Resource Consolidation | 두 서비스와 작업 프로세스를 같은 이미지 틀·작은 실행 단위 하나에 모음 | 이미지 1틀, 실행 기반은 D4 | C9 |
| Health Endpoint Monitoring | 서비스마다 상태 확인 주소, 작업 마지막 성공 시각 감시 | FastAPI `/health/*`, CloudWatch 경보 | C10 |
| Cache-Aside | 레시피안내가 내용 파일을 메모리에 두고 만료되면 다시 읽음. 별도 캐시 서버 없음 | cachetools TTLCache, boto3 | C5 |
| Gateway Offloading | TLS 종료, 토큰 검증, 기본 요청 상한, 접근 기록을 진입점에서 처리 | Amazon API Gateway HTTP API (JWT 인증기) | C7·C8 |
| Gateway Routing | `/api/prep/*` → 밀프렙, `/api/recipes/*` → 레시피안내. 화면은 주소 하나만 앎 | API Gateway 경로 규칙 | C8 |

- External Configuration Store 수단: S3 버전 관리 버킷 + CI 검사(내용 파일),  
  AWS Systems Manager Parameter Store(설정 값), pydantic-settings(읽기)  
- Federated Identity 수단의 카카오 OIDC는 확인 필요 (결정 D6). 로그인 방법은 카카오 + 구글 (2026-12-12 사용자 팀 결정).  
  GR·GO 수단은 Amazon API Gateway HTTP API

**채점에서 갈린 판단 (트레이드오프 근거)**

- Federated Identity 기능 9점: 직접 비밀번호를 받지 않아 S1·S2·S4(최소 수집·탈퇴)가 쉬워짐. 성능 5점은 영향 없음  
- Retry 운영 9점: 라이브러리 하나로 끝남. 보안 5점은 보안과 무관해서임  
- Scheduler Agent Supervisor 운영 7점: 작업 기록 표·몰아 처리 규칙을 직접 만들어야 함(감독자 몫). 대신 C12 요구를 정면으로 해결  
- Cache-Aside 보안 5점: 보안과 무관. 단 "고친 내용이 TTL 동안 늦게 반영됨"은 조합 검증에서 대응  
- Circuit Breaker 6.30 (확장): 첫 버전 바깥 호출은 정해진 때 작업 안의 알림 발송과 로그인뿐임.  
  사용자 요청 경로에 바깥 호출이 없어 "차단기"가 막아 줄 연쇄 장애가 없음. 시간 제한(timeout) + Retry로 충분  
- Rate Limiting 6.50 (확장): 진입점의 기본 요청 상한(Gateway Offloading 몫)으로 첫 버전 남용은 막음.  
  사람별 상한은 사용자가 늘거나 AI 호출이 생길 때 (마법사 5-3과 같음)  
- Event Sourcing 5.15 (미적용): "모든 변경을 사건으로 저장하고 다시 재생해 상태를 만듦"은 운영 1명에게 무거움(운영 4점).  
  필요한 것은 "통 상태 변경 이력"과 "같은 사건 두 번 무시"뿐이라 아래 보조 기법으로 충분

**카탈로그 밖 보조 기법 (42개 목록에 없으나 도전과제 해결에 필요, 점수 매기지 않음)**

| 기법 | 내용 | 해결 과제 | 구현 수단 |
|-----|-----|--------|--------|
| 기기 먼저 저장 (Offline-first) | 누르면 휴대폰 저장소에 먼저 쓰고 화면을 바꾼 뒤 서버로 보냄 | C1 (P4 1초) | Service Worker + IndexedDB 보낼 목록 |
| 멱등 키 (Idempotency Key) | 모든 체크·작업 결과에 고유 번호. 이미 받은 번호는 무시 | C1·C2·C3 (A2·C12) | 기기가 만든 UUID + DB 고유 제약 |
| 상태 + 변경 이력 표 | 통의 지금 상태 1줄 + 바뀐 이력 쌓기. 판 결과는 확정 값·최신 값 두 칸 | C2 (C1·C2·C5) | PostgreSQL 한 트랜잭션 |
| 데이터 복사로 격리 | 판에 레시피 번호·버전·통 이름 문구를 복사 → 레시피안내 없이 오늘 화면 동작 | C5 (A3) | 판 시작·메뉴 붙이기 때 복사 |
| 같은 서비스 안 사건 전달 | 밀프렙 기록 → 챌린지를 사건 이름으로 부르는 내부 호출 (ES 4-4 파이프6) | C12 | 내부 사건 함수 목록 (Phase 2에 Pub-Sub로 바꿈) |

---

## 패턴 조합 검증

### 시너지 분석

| 조합 | 시너지 효과 |
|-----|----------|
| GR + GO + FI | 진입점 하나에서 Cognito 토큰을 검증하고 경로를 나눔. 두 서비스는 검증된 사용자 번호만 믿으면 됨 |
| Static Content Hosting + 기기 먼저 저장 + Retry | 앱 껍데기·오늘 판 기록이 휴대폰에 있어 끊겨도 열리고(P7), 체크는 다시 연결되면 저절로 보내짐(A2) |
| Scheduler Agent Supervisor + Retry + 멱등 키 | 작업이 못 돌면 몰아서, 두 번 돌면 고유 키로 무시. 알림 실패는 재시도 후 앱 안내로 대신(A4·C12) |
| SAS + Health Endpoint Monitoring | 작업이 "마지막 성공 시각"을 남기고 경보가 이틀 넘게 못 돎을 알림 (NFR-PREP-065) |
| External Configuration Store + Cache-Aside | 내용 파일은 S3 버전 관리로 고치고 되돌림, 레시피안내는 메모리 캐시로 빠르게 읽음 |
| CRC + SAS | prep-worker가 밀프렙 서비스와 같은 이미지·같은 규칙 함수를 씀 → "앱 열 때와 같은 규칙"(C12) 보장 |

### 충돌 분석

| 조합 | 충돌 원인 | 대응 방안 |
|-----|--------|--------|
| Retry + 알림 중복 0(N3) | 바깥 서비스가 받았는데 응답만 끊기면 재시도가 두 번 보냄 | 아래 1번 |
| Scheduler 몰아 처리 + 저녁 알림 | 못 돈 날 몫을 몰아 돌리면 지난 저녁 알림이 한꺼번에 감 | 몰아 처리는 판 끝 판정만, 지난 저녁 알림은 버림 (N6). 알림은 "오늘 날짜" 것만 보냄 |
| Cache-Aside + 보관 문구 안전(R1) | 잘못된 문구를 되돌려도 TTL 동안 옛 문구가 보임 | TTL 5분 (가정) + 내용 버전 확인 주소로 바로 다시 읽기. 되돌림 절차에 "캐시 비우기" 포함 |
| GO + 기기 먼저 저장 | 오래 끊긴 동안 토큰이 만료되면 보낼 목록 전송이 거절(401)됨 | 아래 2번 |
| Federated Identity + 최소 수집(S2) | 소셜 회사가 기본으로 이름·이메일을 넘길 수 있음 | 요청 범위를 `openid`만, 속성 매핑은 고유 번호만. 설계 때 시험(PoC)으로 확인 |
| CRC + RCP 격리(A3) | 한 실행 단위에 모으면 레시피안내 장애가 밀프렙까지 번질 수 있음 | 아래 3번 |
| Gateway Routing + 레시피 멈춤 | 진입점이 RCP 경로에 오류를 돌려줌 | 화면은 RCP 오류를 "지금은 볼 수 없어요"로 바꿔 보임 (NFR-RCP-020). PREP 경로는 영향 없음 |

- 대응 1 (Retry + N3): "보냈다" 기록을 먼저 남김. **분명한 실패(거절·일시 불가 응답)만 재시도**하고, 응답 없는  
  끊김은 다시 보내지 않고 다음 접속 때 앱 안내로 대신함. 중복보다 놓침을 택하고 A4로 보완  
- 대응 2 (GO + 기기 먼저 저장): 보내기 전 토큰을 새로 받음(refresh). 체크 시각은 기기의 누른 시각으로 셈(C10).  
  거절된 것은 보낼 목록에 남김  
- 대응 3 (CRC + RCP 격리): 같은 실행 묶음 안에서도 서비스마다 컨테이너·자원 상한을 따로 둠.  
  판 데이터 복사로 레시피안내 없이도 체크 동작

- 결론: 충돌 7건 모두 대응 방안으로 해결 가능. 패턴 교체 없음  
- 전체 적합성: 선정 10개 중 7개는 AWS 관리형 기능 설정으로 끝남(운영 쉬움). 직접 만드는 몫은  
  Scheduler Agent Supervisor의 감독 규칙과 Retry 판정 규칙 두 가지임

---

## 트레이드오프 분석

| 패턴 | 얻는 것 | 잃는 것 | 수용 근거 |
|-----|-------|-------|--------|
| Static Content Hosting (PWA) | 서버 없이 화면 배포, 앱 장터 심사 없음, 끊김 대비 | 아이폰은 홈 화면 추가해야 알림 | 일정·운영 1명. 못 받으면 A4 앱 안내 |
| Federated Identity | 비밀번호 보관 안 함, 최소 수집, 탈퇴 쉬움 | 소셜 장애 때 새 로그인 불가, Cognito 종속 | 가입한 사람 체크는 계속 됨 (A1) |
| Retry | 일시 실패 자동 회복 | 응답 끊김 때 놓칠 수 있음(중복 막으려 다시 안 보냄) | N3 "두 번 0건"이 더 엄격한 요구. 놓친 것은 앱 안내 |
| Scheduler Agent Supervisor | 못 돎·두 번 돎에도 결과 1개, 감시 가능 | 작업 기록 표·몰아 처리 규칙을 직접 만듦 | NFR-PREP-065 Must. 스케줄러는 관리형 |
| External Configuration Store | 내용 담당이 배포 없이 고침, 판 되돌림, 출처 검사 | 내용 저장소·CI 검사 길을 따로 둠 | NFR-RCP-010 Must. 관리 화면 안 만듦 |
| Compute Resource Consolidation | 상시 비용 최소, 배포 길 하나 | 한쪽만 크게 늘리기 어려움 | 1,000명까지 같은 틀(E1). 3,000명 신호 때 나눔 (Phase 3) |
| Health Endpoint Monitoring | 멈춤·작업 실패를 사람보다 먼저 앎 | 경보 설정·잘못 울림 손보기 | A6 99%를 재려면 필요. CloudWatch 기본 기능 |
| Cache-Aside | 레시피 읽기 빠름, 내용 저장소 호출 줄임 | 고친 내용이 최대 TTL만큼 늦음, 인스턴스마다 캐시 따로 | 레시피 20개쯤, 하루 몇 번 고침. TTL 5분 (가정) + 바로 비우기 |
| Gateway Offloading | 서비스 코드에서 TLS·토큰 검증 뺌, 기본 요청 상한 | 진입점 설정이 하나의 실패 지점 | 관리형이라 가용성은 AWS 몫. 비용은 요청 수 비례 |
| Gateway Routing | 서비스 나누기·합치기를 화면이 모름 | 경로 규칙 관리 | Phase 2 챌린지 분리 때 경로 하나만 바꾸면 됨 |

### 구현 기반 결정 (아키 결정 기록)

| 번호 | 결정 | 고른 안 | 다른 안 | 근거 |
|-----|-----|------|------|-----|
| D1 | 백엔드 프레임워크 | **FastAPI** + Uvicorn, Pydantic v2, SQLAlchemy 2.0 + Alembic, pytest | Django + DRF, Flask | 아래 설명 |
| D2 | 앱 여는 방식 (PRD 13장 "설계에서 정함") | **PWA** (휴대폰 인터넷 화면 + 홈 화면 추가) | 앱 장터 앱 (React Native 등) | 아래 설명 |
| D3 | 저장소 | **Amazon RDS for PostgreSQL** (밀프렙만). 레시피는 S3 내용 파일 | Amazon DynamoDB | 아래 설명 |
| D4 | 실행 기반 (배포 단계 전에 확정) | **권장: Amazon ECS on Fargate** | Amazon EKS, AWS Lambda | 아래 설명. 결정 미룸 (2026-12-12 사용자 팀: 배포 단계 전) |
| D5 | 알림 발송 (E) | **Firebase Cloud Messaging (FCM)**, Python `firebase-admin` | 표준 Web Push(VAPID) 직접 | 아래 설명 |
| D6 | 소셜 로그인 | **Amazon Cognito** + 카카오 OIDC + 구글 기본 소셜 (2026-12-12 사용자 팀 결정) | Authlib로 직접 + 자체 토큰 | 아래 설명 |

- D1 FastAPI: 입력 범위 검증(PRD 8.6, 통 수 1 ~ 28 등)을 Pydantic 모델로 선언해 시험이 쉬움.  
  API 문서(OpenAPI)가 저절로 나와 API 설계 단계와 바로 이어짐. 가벼워 작은 컨테이너에 맞음.  
  Django는 관리 화면이 강점이나 NFR-RCP-010이 "관리 화면을 만들지 않음"이라 이점이 적고 무거움.  
  Flask는 검증·문서를 따로 붙여야 함. 잃는 것: Django보다 인증·관리 기능을 직접 고름  
- D2 PWA: 프로토타입이 이미 HTML이라 화면 재사용 폭이 큼. 앱 장터 심사·두 기기용 빌드가 없어 일정에 맞음.  
  잃는 것: 아이폰은 홈 화면 추가 사람만 알림을 받음(PRD 12.2 리스크), UFR-PREP-220이 8점 → 13점으로 늘어남  
  (유저스토리 아키5 메모). 앱 장터 앱은 Phase 3 후보  
- D3 PostgreSQL: "통 수 = 통 목록 개수", "체크된 통보다 적게 못 줄임", 판 결과 1개 같은 규칙을 한 트랜잭션과  
  고유 제약으로 지킴. 소비 완료율·이어 하기 비율을 SQL로 바로 셈. DynamoDB는 저용량에서 더 싸지만  
  여러 항목에 걸친 규칙과 지표 계산이 어려움  
- D4 실행 기반 (가정 요금, 환율 1달러 = 1,430원 가정)

| 안 | 구성 | 월 어림 (가정) | 좋은 점 | 대가 |
|---|----|-----------|------|-----|
| ECS on Fargate (권장) | 실행 단위 1개(서비스 컨테이너 2개) + 작업은 그때만 + RDS 작은 급 | 약 45 ~ 60달러 | E3 안, 서버 관리 없음 | NPD 물리 가이드와 다름 |
| EKS | 클러스터 1개(관리비 상시) + 작은 노드 2개 + 부하 분산기 + RDS | 약 130달러 이상 | NPD 가이드·도구와 같음 | E3 넘을 위험, 운영 부담 |
| Lambda | FastAPI를 함수로 + API Gateway + RDS (연결 관리 필요) | 약 30 ~ 50달러 | 쓴 만큼만 냄 | 처음 부를 때 느림, DB 연결 관리 |

- D4 월 어림 (가정): Fargate 약 6.5 ~ 8.6만 원, EKS 약 19만 원 이상, Lambda 약 4.3 ~ 7.2만 원  
- D4 권장 까닭: 운영비(E3)와 운영 1명(A6)에 가장 맞고, 컨테이너 이미지라 나중에 EKS로 옮기기 쉬움  
- D4 **결정 미룸 (2026-12-12 사용자 팀)**: 개발 단계 뒤, 배포 단계(`/npd:deploy`) 전에 정함. 개발 단계는 D4와  
  상관없이 진행 (컨테이너 이미지·코드 같음, 인프라 코드만 달라짐). 교육 과정상 쿠버네티스 배포가 꼭 필요하면  
  EKS 1개에 개발·운영을 이름공간으로 함께 두는 안(Compute Resource Consolidation)으로 바꾸고, 운영비 가정(E3)을  
  다시 봄. 패턴 선정은 바뀌지 않음  
- D5 FCM: PWA(웹) 알림과 나중 앱 장터 앱(안드로이드·아이폰) 알림을 같은 길로 보냄. NPD 플러그인에 설정  
  안내(`firebase-fcm-setup-guide.md`)가 있음. 잃는 것: 구글 서비스 의존. 표준 Web Push는 의존이 없으나  
  앱 장터 앱으로 갈 때 다시 만들어야 함  
- D6 Cognito + 카카오 + 구글: 비밀번호를 받지 않고 토큰 검증을 진입점(API Gateway JWT 인증기)에 맡김.  
  구글은 Cognito 기본 소셜 제공자, 카카오는 OIDC 제공자(연합). 같은 사람이 두 방법으로 가입하면 별도 회원  
  (계정 합치기 없음, 가정). 상세는 HighLevel 11.2.1·ADR-023  
  확인 필요: Cognito가 카카오를 OIDC 제공자로 받아들이는지, `openid` 범위만으로 고유 번호만 받는지 →  
  Sprint 1 준비 몫에서 시험(PoC). 안 되면 Authlib로 직접 연결 + 자체 토큰(같은 Federated Identity 패턴)

---

## 서비스별 패턴 적용 매핑

- 패턴 약어: GR Gateway Routing, GO Gateway Offloading, FI Federated Identity, SCH Static Content Hosting,  
  RT Retry, SAS Scheduler Agent Supervisor, HEM Health Endpoint Monitoring, ECFG External Configuration Store,  
  CA Cache-Aside, CRC Compute Resource Consolidation / (Phase 2) RL Rate Limiting, CB Circuit Breaker,  
  PS Publisher-Subscriber, QBLL Queue-Based Load Leveling  
- 보조 기법 약어: OF 기기 먼저 저장, IK 멱등 키, HIST 상태 + 변경 이력, COPY 데이터 복사로 격리,  
  규칙 = 서비스 안 도메인 규칙(구조 패턴이 필요 없음, 클래스 설계에서 다룸)

| 서비스 | 적용 패턴 | 적용 이유 | 관련 유저스토리 |
|------|--------|--------|------------|
| PWA 클라이언트 | SCH, RT(재전송), OF, IK | 하루 10초·끊김 대비·1초 반영 | PREP-010·170·180·190·220, NFR-RCP-020 |
| 진입 계층 | GR, GO, FI | 주소 하나, TLS·토큰 검증, 소셜 로그인 | PREP-020·030·040, NFR-PREP-030·035 |
| 밀프렙 서비스 (API) | GO·FI, ECFG, HIST, IK, COPY, HEM, CRC | 기록 정확성, 본인 판만 | PREP-050 ~ 450 (작업 몫 빼고), NFR-PREP-030·060 |
| 밀프렙 서비스 (prep-worker) | SAS, RT, IK, HEM, CRC | 판 끝 판정·알림 3종, 몰아 처리 | PREP-260·290·420·425·450, NFR-PREP-010·050·065 |
| 레시피안내 서비스 | CA, ECFG, HEM, CRC | 읽기만, 내용 파일 코드 밖, 멈춤 격리 | RCP-010 ~ 080, NFR-RCP-010·020·030 |
| 공통 운영 | HEM, CRC, ECFG | 99% 가동, 운영비, 복사·되살리기 | NFR-PREP-020·040 |

### 유저스토리별 해결 패턴 (요구사항 추적표, UFR 56개 + NFR 12개)

- 공통 바탕: 로그인 뒤 모든 API 호출 UFR은 GR·GO·FI를 거치고, 모든 화면은 SCH로 나감 (아래 표에서 줄임)  
- v 표시: 출시 차례 (v1.0 Must, v1.1 Should, v1.2 Could, 조건부 = M(조건부), 유저스토리 6장)

**E01 처음 시작하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-010 | 가입 없이 첫 판 둘러보기 | 1.0 | SCH, OF | 로그인 없이 화면만 받음, 둘러본 값은 기기에 둠 |
| UFR-PREP-020 | 판 저장 직전 소셜 로그인 가입 | 1.0 | FI, GO | Cognito로 확인, 고유 번호만 받음, 기기 값을 서버로 옮김 |
| UFR-PREP-030 | 로그인 실패 다시 하기 | 1.1 | FI, OF | 실패해도 둘러본 값은 기기에 남음 |
| UFR-PREP-040 | 앱 안 탈퇴 | 1.0 | FI, GO, SAS | 연결 끊기·기록 삭제·예약 알림 삭제. 복사본은 14일 만료로 저절로 사라짐 |

**E02 판 시작하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-050 | 지난 판 목록 보기 | 1.1 | GO, 규칙 | 토큰의 사용자 번호로만 조회 (S11) |
| UFR-PREP-060 | 먹을 날 달력 | 1.0 | 규칙, ECFG | 1 ~ 14일 범위는 설정 값 |
| UFR-PREP-070 | 통 수 안내 - 첫 판 규칙 | 1.0 | 규칙, ECFG | 규칙 번호·상한 28은 설정 값, 안내 기록 남김(C13) |
| UFR-PREP-075 | 통 수 안내 - 나만의 기준 반영 | 1.0 | 규칙, ECFG | 같음 |
| UFR-PREP-080 | 메뉴 짝 나누기 안내 | 1.1 | 규칙 | 서비스 안 규칙 |
| UFR-PREP-090 | 먼저 먹을 통·얼릴 통 나눔 안내 | 1.2 | 규칙, ECFG | 나누는 일수는 설정 값(가정, 공식 일수 아님) |
| UFR-PREP-100 | 통 수 확정·판 시작 | 1.0 | IK, ECFG | 판 시작 요청 고유 번호, 출시 번호(C11)는 설정 값에서 읽어 판에 남김 |
| UFR-PREP-110 | 저녁 알림 묻기·켜기 | 1.1 | SAS | 알림 예약 대상에 등록, 실제 발송은 작업이 맡음 |
| UFR-PREP-120 | 오늘 1통만 기록 지름길 | 1.1 | 규칙, IK | 기본 흐름과 같은 기록을 한 번에 만듦 |

**E03 레시피 고르기와 보관 방법 확인**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-RCP-010 | 레시피 목록 보기 | 조건부 | CA, ECFG | 메모리 캐시의 내용 파일에서 목록. 멈추면 화면이 내 메뉴 적기로 안내 |
| UFR-RCP-020 | 재료 단추 거르개 | 1.2 | CA | 메모리에서 거르기만, 누른 재료 저장 0건(S7) |
| UFR-RCP-030 | 보관 방법 표시 | 1.0 | ECFG, CA | 출처·발행일·확인 날짜 빠진 문구는 CI 검사에서 막힘 |
| UFR-RCP-040 | 소스 변주 방식 고르기 | 1.1 | CA, ECFG | 내용 파일 |
| UFR-PREP-130 | 내 메뉴 이름 적기 | 1.0 | GO, 규칙 | 본인만 보임(S6), 레시피 내용 파일과 섞지 않음 |
| UFR-PREP-140 | 이번 판 레시피 확정 | 1.1 | COPY | 레시피 번호·버전·이름 문구를 판에 복사 |

**E04 만든 통 기록하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-150 | 만든 통 수 기록 | 1.0 | IK, HIST | 통 목록 생성과 통 수를 한 트랜잭션으로 |
| UFR-PREP-155 | 통마다 메뉴 붙이기·공통 보관 안내 3줄 | 1.0 | COPY, CA, ECFG | 메뉴 이름 복사, 공통 3줄은 레시피안내 내용 파일 |
| UFR-PREP-160 | 만든 통 수 고치기 | 1.0 | HIST, 규칙 | 체크된 통보다 적게 못 줄임(C7), 고친 이력 남김 |
| UFR-RCP-050 | 담은 통 보관 방법 다시 보기 | 조건부 | CA, ECFG | 멈추면 "지금은 볼 수 없어요" |

**E05 매 끼니 체크하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-170 | 오늘 화면 | 1.0 | SCH, OF, COPY | 껍데기·오늘 판 기록이 기기에 있어 2초 안(P7), RCP 없이 동작 |
| UFR-PREP-180 | 먹음 한 번 누르기 | 1.0 | OF, IK, HIST | 기기에 먼저 저장 → 1초 반영(P4), 서버는 고유 번호로 중복 무시 |
| UFR-PREP-190 | 못 먹음·상해서 버림 남기기 | 1.0 | OF, IK, HIST | 같음 |
| UFR-PREP-200 | 통을 넘는 체크 막기 | 1.0 | 규칙 | "안 정함" 통이 없으면 거절 (트랜잭션 안 확인) |
| UFR-PREP-210 | 체크 되돌리기·지난 날 고치기 | 1.0 | HIST, IK | 바뀐 이력 남김, 판 끝 전까지만(C6) |
| UFR-PREP-220 | 끊김 때 체크 보류·맞춤 | 1.0 | OF, RT, IK | 보낼 목록 재전송, 누른 시각으로 셈(C10), 중복 0(A2) |
| UFR-PREP-230 | 도시락 싼 날 수 | 1.1 | 규칙 | 판 기록에서 계산 (Phase 3에 Materialized View 검토) |
| UFR-PREP-240 | 돌아옴 안내·몰아 체크 | 1.1 | 규칙, OF | 서비스 안 규칙 |
| UFR-PREP-250 | 남은 통 살리는 길·보관 링크 | 1.1 | CA, COPY | 레시피안내 내용, 멈추면 링크 자리 안내 |
| UFR-PREP-260 | 저녁 알림 받기 | 1.1 | SAS, RT | 30분 간격 작업이 그 시각 대상만 보냄 (가정), 체크한 날 제외 |

**E06 맛 바꾸기 안내 받기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-270 | 질리면 맛 바꾸기 링크 | 1.1 | 규칙 | 남은 통 2개 이하면 링크 (설정 값) |
| UFR-PREP-280 | 바꿔 먹은 통 체크 | 1.1 | OF, IK, HIST | "바꿔 먹음" 표시와 연 안내 번호 남김(C15) |
| UFR-RCP-060 | 오늘 소스 고르기 | 1.1 | CA, ECFG | 내용 파일 |
| UFR-RCP-070 | 같은 재료, 다른 한 끼 안내 | 1.1 | CA, ECFG | 첫 줄 R1 문구 없으면 CI 검사에서 막힘 |
| UFR-RCP-080 | 녹이는 법·다시 데우는 법 | 1.1 | CA, ECFG | 확인 안 된 녹이기는 "확인 안 됨" |

**E07 판 끝 돌아보기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-290 | 판 끝 판정 | 1.0 | SAS, IK | 아침 8시 작업 + 앱 열 때 같은 규칙 함수, 판 결과 1개(C12) |
| UFR-PREP-300 | 빈칸 안내·메우기 | 1.0 | HIST | 방법 "판 끝에 메움"으로 이력 남김 |
| UFR-PREP-310 | 통별 까닭·양 한 번 묻기 | 1.0 | 규칙 | "건너뜀"·"안 물음" 나눠 저장(C14) |
| UFR-PREP-320 | 판 결과와 응원 | 1.0 | HIST, 규칙 | 확정 값 저장(C5) |
| UFR-PREP-330 | 사 먹었다면 든 돈 | 1.2 | ECFG | 점심값 9,500원은 설정 값 |
| UFR-PREP-340 | 나만의 기준 정해짐·고쳐짐 | 1.0 | 규칙, HIST | 바뀐 까닭 함께 저장 |
| UFR-PREP-350 | 판 결과 고치기 | 1.1 | HIST | 최신 값만 바뀌고 확정 값은 그대로 |

**E08 기본 완주 챌린지 참여하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-360 | 반 챌린지 안내·참여 | 1.1 | 규칙 | 같은 서비스 안 챌린지 칸 |
| UFR-PREP-370 | 반 진행 숫자 | 1.1 | 규칙 | 그때 계산, 5명 미만 숨김(S5). Phase 3에 Materialized View 검토 |
| UFR-PREP-380 | 완주 판정 | 1.1 | 규칙 (Phase 2 PS) | "판 결과 기록됨" 사건을 내부 호출로 받음. 챌린지 분리 때 PS로 바꿈 |
| UFR-PREP-390 | 기간 끝·그만두기 | 1.1 | SAS | 기간 끝은 아침 작업이 처리 |

**E09 다음 판 이어 하기**

| ID | 이름 | v | 해결 패턴 | 해결 방식 |
|----|-----|---|--------|--------|
| UFR-PREP-400 | 다음 판까지 일수 정하기 | 1.0 | ECFG, 규칙 | 기본 7일·1 ~ 60일은 설정 값, 처음 일수 고정(C8) |
| UFR-PREP-410 | 알림 동의 | 1.0 | 규칙 | 동의·기기 토큰 저장, 없으면 보내지 않음(S8) |
| UFR-PREP-420 | 알림 보내기 바탕 | 1.0 | SAS, RT, IK | 기록 먼저 → 발송 → 분명한 실패만 3번 다시 → 앱 안내 |
| UFR-PREP-425 | 예정일 하루 전 알림 규칙 | 1.0 | SAS | 아침 작업이 대상 고름, 하루 1회·우선순위(N1·N2) |
| UFR-PREP-430 | 다음 판 시작 | 1.0 | IK, 규칙 | 예정 알림 취소, 이어 하기 판정(C8) |
| UFR-PREP-440 | 예정일 미루기 | 1.1 | SAS | 알림 예약 바꿈, 처음 일수 유지 |
| UFR-PREP-450 | 3일 쉼 알림 | 1.1 | SAS, RT | 한 번 쉼에 1번(N4, 고유 키) |

**비기능 (NFR)**

| ID | 이름 | 해결 패턴 | 해결 방식 |
|----|-----|--------|--------|
| NFR-PREP-010 | 바깥 서비스가 실패해도 기록은 됨 | RT, SAS (Phase 2 CB) | 바깥 호출을 저장 경로 밖(작업)으로 뺌 |
| NFR-PREP-020 | 하루 1번 복사와 되살리기 연습 | HEM, (관리형 백업) | RDS 자동 백업 14일 보존, 한 달 1번 복구 연습 |
| NFR-PREP-030 | 본인 판만, 잠긴 연결 | GO, FI | 진입점 TLS·토큰 검증, 모든 조회에 사용자 번호 조건 |
| NFR-PREP-035 | 운영자 열람 기록 | GO, FI | 운영자 열람은 관리자 그룹 토큰 전용 API로만, 호출마다 열람 기록. DB 직접 조회 금지 |
| NFR-PREP-040 | 첫 검증 규모와 운영비 | CRC, SCH | 상시 실행 최소, 월 비용 경보 |
| NFR-PREP-050 | 알림 공통 규칙 | SAS, RT, IK | 하루 1회 고유 키(사용자·날짜), 기록 먼저 |
| NFR-PREP-060 | 기록 정확성 공통 규칙 | HIST, IK, ECFG | 상태 하나·이력, 사건 고유 번호, 출시 번호 |
| NFR-PREP-065 | 정해진 때 도는 작업 공통 규칙 | SAS, HEM | 작업 기록 표로 몰아 처리, 이틀 못 돌면 경보 |
| NFR-PREP-070 | 색만으로 구분하지 않는 화면 | 해당 없음 | 화면 설계(프론트엔드 설계) 몫 |
| NFR-RCP-010 | 레시피·보관 내용 고치기 | ECFG, CA | 내용 저장소 → CI 빈칸 검사(넣은 사람 칸 포함) → S3 버전 올림 → 캐시 비우기 |
| NFR-RCP-020 | 레시피안내가 멈춰도 체크는 됨 | COPY, CRC(컨테이너 분리), GR | 체크 경로에 RCP 호출 없음 |
| NFR-RCP-030 | 문구 지킬 선 점검 | ECFG (CI 검사) | 금지어 목록 자동 검사 + 출시 전 사람 점검 |

- 추적 결과: UFR 56개·NFR 12개 모두 표에 있음. 구조 패턴이 필요 없는 "규칙" 스토리는 클래스 설계로 넘김

---

## 서비스별 패턴 적용 설계 (Mermaid)

### 전체 구조 (Phase 1 MVP)

```mermaid
graph TB
    U["도시락 싸는 사람<br/>휴대폰 브라우저 · 홈 화면 추가"]

    subgraph CLIENT["PWA 클라이언트"]
        SW["Service Worker<br/>앱 껍데기 보관"]
        IDB[("IndexedDB<br/>오늘 판 기록 · 보낼 목록")]
    end

    subgraph EDGE["진입 계층"]
        CF["CloudFront + S3 화면 파일<br/>[Static Content Hosting]"]
        APIGW["API Gateway HTTP API<br/>[Gateway Routing · Gateway Offloading]"]
        COG["Amazon Cognito<br/>[Federated Identity]"]
    end

    SNS["(E) 소셜 로그인<br/>카카오 · 구글"]

    subgraph COMPUTE["컨테이너 실행 묶음 [Compute Resource Consolidation]"]
        PREP["밀프렙 서비스 · FastAPI<br/>회원 · 밀프렙 기록 · 챌린지 칸"]
        EVT["내부 사건 전달<br/>사건 이름 호출"]
        RCP["레시피안내 서비스 · FastAPI<br/>[Cache-Aside 메모리 TTL]"]
        WK["prep-worker · 같은 이미지<br/>[Scheduler Agent Supervisor]"]
    end

    SCHED["EventBridge Scheduler<br/>08:00 KST · 30분 간격"]
    DB[("RDS PostgreSQL<br/>판 · 통 · 상태 이력 · 알림 기록 · 작업 기록")]
    CS[("S3 내용 파일 버킷<br/>버전 관리")]
    CI["내용 저장소 + CI 검사<br/>출처 · 날짜 · 금지어"]
    PS["SSM Parameter Store<br/>[External Configuration Store]"]
    FCM["(E) 알림 발송 · FCM"]
    CW["CloudWatch 경보<br/>[Health Endpoint Monitoring]"]

    U --> SW
    SW --> IDB
    SW -->|"화면 파일"| CF
    SW -->|"API 요청 + 토큰"| APIGW
    SW -->|"로그인"| COG
    COG -->|"OIDC"| SNS
    APIGW -.->|"토큰 검증"| COG
    APIGW -->|"/api/prep"| PREP
    APIGW -->|"/api/recipes"| RCP
    PREP --- EVT
    PREP --> DB
    PREP --> PS
    RCP -->|"캐시 만료 때 읽기"| CS
    RCP --> PS
    CI -->|"검사 통과 때 올림"| CS
    SCHED --> WK
    WK --> DB
    WK -->|"[Retry] 분명한 실패만 3번"| FCM
    FCM -.->|"알림"| SW
    CW -.->|"/health 확인"| PREP
    CW -.->|"/health 확인"| RCP
    WK -.->|"마지막 성공 시각"| CW
```

- 체크·판 저장 경로(SW → APIGW → PREP → DB)에 레시피안내·FCM·소셜 로그인이 없음 → NFR-A1·A3을 구조로 지킴  
- 레시피안내는 DB가 없고 내용 파일만 읽음. 밀프렙과 데이터 공유 없음

### 체크 저장과 끊김 대비 (C1·C2)

```mermaid
sequenceDiagram
    participant U as 사용자
    participant C as PWA
    participant G as API Gateway
    participant P as 밀프렙 서비스
    participant D as PostgreSQL
    U->>C: 먹음 누르기
    C->>C: IndexedDB에 사건 저장 (event_id, 누른 시각)
    C-->>U: 1초 안에 통 상태 바뀜 표시
    C->>G: 체크 보내기 (event_id, 누른 시각, 토큰)
    G->>P: 토큰 검증 뒤 사용자 번호와 함께 전달
    P->>D: 이력 넣기(event_id 고유) + 통 상태 바꾸기, 한 트랜잭션
    alt 이미 받은 event_id
        D-->>P: 고유 제약 충돌
        P-->>C: 이미 반영됨
    else 새 사건
        D-->>P: 저장됨
        P-->>C: 반영됨
    end
    C->>C: 보낼 목록에서 지움
    Note over C,G: 끊김 또는 실패면 목록에 남기고 다시 연결될 때 재전송
```

### 정해진 때 작업 (C3·C4)

```mermaid
sequenceDiagram
    participant S as EventBridge Scheduler
    participant W as prep-worker
    participant D as PostgreSQL
    participant F as FCM
    participant M as CloudWatch
    S->>W: 08:00 KST 실행
    W->>D: 작업 기록에서 마지막 성공 날짜 읽기
    loop 못 돈 날부터 오늘까지
        W->>D: 판 끝 판정 (판마다 결과 1개, 고유 키)
    end
    W->>D: 오늘 보낼 알림 고르기 (하루 1회, 예정일 → 3일 쉼 → 저녁 순)
    loop 알림마다
        W->>D: 알림 기록 먼저 넣기 (사용자 + 날짜 고유)
        W->>F: 보내기
        alt 분명한 실패
            W->>F: 3번까지 다시 보내기
        else 응답 없는 끊김
            W->>D: 다시 보내지 않고 앱 안내로 표시
        end
        W->>D: 결과 기록 (보냄 또는 앱 안내)
    end
    W->>D: 작업 성공 기록
    W->>M: 마지막 성공 시각 보내기
```

### 패턴 단계별 변화

```mermaid
graph LR
    P1["Phase 1 MVP<br/>v1.0 ~ v1.1 · 서비스 2개<br/>MVP 패턴 10개"]
    P2["Phase 2 확장<br/>v2.0 후원 챌린지 · 서비스 3개<br/>+ PS · QBLL · CB · RL · ACL"]
    P3["Phase 3 고도화<br/>활동 3,000명 · 서비스 4개<br/>+ Materialized View · CQRS 검토"]
    AI["AI 도입 조건 충족 때<br/>단계와 따로 · 서비스 안 모듈"]
    P1 -->|"후원 챌린지 시작 (4 ~ 6개월차)"| P2
    P2 -->|"활동 3,000명 또는 응답 지연 반복"| P3
    P1 -.->|"끝난 판 300건 등 조건"| AI
```

- Mermaid 문법 검사: **실행 안 함** (Docker 꺼짐. 클로니가 나중에 브라우저로 검사 예정). 눈으로 점검한 항목:  
  노드 이름 큰따옴표로 감쌈, 화살표 이름 `|"..."|` 형식, 구조도 `subgraph` 3개와 `end` 3개 짝, `alt`/`else`/`end`·`loop`/`end` 짝,  
  세미콜론·`#` 문자 안 씀

### 구현 예시 (Python)

**멱등 체크 저장 (IK + HIST, 한 트랜잭션)**

```python
from sqlalchemy.dialects.postgresql import insert

async def record_box_state(session, user_id, cmd):
    # cmd.event_id: 기기가 만든 UUID, cmd.pressed_at: 기기의 누른 시각 (NFR-C10)
    async with session.begin():
        box = await boxes.get_for_update(session, user_id, cmd.box_id)  # 본인 판만 (S11)
        if box is None:
            raise NotFound()
        stmt = (
            insert(BoxStateChange)
            .values(event_id=cmd.event_id, box_id=box.id, before=box.state,
                    after=cmd.state, method="then", pressed_at=cmd.pressed_at)
            .on_conflict_do_nothing(index_elements=["event_id"])
        )
        result = await session.execute(stmt)
        if result.rowcount == 0:
            return box  # 이미 받은 사건: 무시 (NFR-A2)
        if box.state != cmd.state:  # 같은 상태면 무시 (NFR-C2)
            box.state = cmd.state
        return box
```

**알림 재시도 (RT, 분명한 실패만 다시)**

```python
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

class PushTemporaryError(Exception):
    """FCM 어댑터가 '일시 불가·요청 많음'처럼 분명한 실패만 이 예외로 바꿈"""

@retry(retry=retry_if_exception_type(PushTemporaryError),
       stop=stop_after_attempt(4),            # 처음 1번 + 다시 3번 (NFR-A4)
       wait=wait_exponential(multiplier=1, min=2, max=30),
       reraise=True)
def send_push(adapter, token, message):
    return adapter.send(token, message)       # 응답 없는 끊김은 다른 예외 → 다시 안 보냄 (N3)
```

- 위 코드는 방향을 보이는 예시이며 실제 이름·구조는 클래스 설계에서 정함. tenacity 사용법은 공식 문서 확인  
  (Context7, 2026-12-11)

**구현 시 고려사항**

- 판 끝 판정·알림 고르기는 "규칙 함수" 하나로 두고 API(앱 열 때)와 prep-worker(아침 8시)가 함께 부름 (C12 메모)  
- 시각 계산은 모두 `Asia/Seoul` 기준(C9), DB에는 UTC로 저장하고 날짜 경계만 한국 시간으로 셈  
- 기기 시계가 틀릴 수 있어 누른 시각이 서버 받은 시각보다 미래면 받은 시각으로 바꿔 셈 (가정, 가디언 시험 대상)  
- 설정 값은 시작 때 읽고 5분(가정)마다 다시 읽음. 판 도중 규칙이 바뀌지 않게 판 시작 때 출시 번호·규칙 버전을 판에 남김(C11)

---

## Phase별 구현 로드맵

### Phase 1: MVP

- 범위: v1.0(약 12주차, 가정) + v1.1(첫 반 사용 기간). 서비스 2개, 패턴 10개 + 보조 기법 5개  
- 목표: 체크 저장 실패 0건, 판 결과 중복 0건, 알림 중복 0건, 운영비 월 15만 원 이내

| 스프린트 (유저스토리 7장) | 이때 깔 패턴·기법 | 함께 가는 스토리 | 완료 확인 |
|-------------------|--------------|------------|--------|
| Sprint 1 준비 몫 | SCH, GR, GO, FI(PoC), CRC, HEM, ECFG(설정 값) | PREP-020·060·070·100·150, NFR-PREP-030 | 로그인·저장·남의 판 거절 |
| Sprint 2 | OF, IK, HIST, RT(기기 재전송) | PREP-160·170 ~ 220, NFR-PREP-060 | 끊김 시험 중복 0, 1초 반영 |
| Sprint 3 | SAS(판 끝 판정, 작업 기록 표) | PREP-010·210·290 ~ 320, NFR-PREP-065 | 두 번 돌림·하루 거름 시험 결과 1개 |
| Sprint 4 | SAS(알림), RT(FCM) | PREP-340·075·400 ~ 425, NFR-PREP-010·050 | FCM 끊김 흉내 시험, 기록 저장 영향 0 |
| Sprint 5 | ECFG(내용 파일 + CI 검사), CA | RCP-030, PREP-130·155·430·040, NFR-RCP-010, NFR-PREP-035·040 | 출처 빠짐 거절, 되돌림 |
| Sprint 6 | HEM(경보 마무리), 관리형 백업 복구 연습 | NFR-PREP-020, NFR-RCP-020·030 | RCP 멈춘 채 체크 성공, 복구 4시간 안 |
| v1.1 묶음 | 같은 패턴에 스토리만 더함 (저녁 알림 30분 간격 작업 포함) | Should 23개 | 판과 판 사이에만 출시(C11) |

### Phase 2: 확장

- 시작 신호: v2.0 후원 완주 챌린지 시작(4 ~ 6개월차, 가정) 또는 활동 1,000명(E1) 접근  
- 서비스: 챌린지를 떼어 3개 (ES 4-5 안 2)

| 패턴 | 넣는 까닭 | 구현 수단 |
|-----|--------|--------|
| Publisher-Subscriber | 밀프렙 기록 → 챌린지 사건이 서비스 밖으로 나감 | Amazon SNS + SQS (또는 EventBridge), 발행은 Transactional Outbox 표로 |
| Queue-Based Load Leveling | 챌린지 시작·마감 몰림, 알림 대상 수 증가 | Amazon SQS + 작업자 |
| Circuit Breaker | 후원·택배 회사 연동이 사용자 경로에 들어옴 | pybreaker 등 (도입 때 라이브러리 확인) |
| Rate Limiting | 사람별 상한, 후원 보상 남용 막기 | API Gateway 사용 계획 + slowapi 등 |
| Anti-Corruption Layer | 후원·택배 회사 응답을 우리 말로 바꾸는 얇은 층 | 챌린지 서비스 안 어댑터 모듈 |
| (조건) Valet Key | 먹음 사진 서버 저장을 다시 열면 (첫 버전은 기기 안에만, 2026-12-12 사용자 팀 확정) | S3 미리 서명된 주소 (presigned URL) |

- 표 밖: AI "다른 한 끼" 초안 도구(마법사 C5)는 배포 서비스 밖 일괄 도구이며 내용 파일 CI 길로만 들어옴.  
  배포 서비스 안 AI는 0개 (`logical-architecture-ai.md` 0장)

### Phase 3: 고도화

- 시작 신호: 활동 3,000명 또는 응답 지연 되풀이(E2)  
- 서비스: 회원·밀프렙 기록·레시피안내·챌린지 4개 (ES 4-5 안 3). 별도 AI 서비스는 두지 않음  
- AI 도입은 Phase 신호와 떼어 조건(끝난 판 300건 등, `logical-architecture-ai.md` 5장)으로만 판단함.  
  끝난 판 300건은 Phase 1 안에서 먼저 찰 수 있음(가정). 들어오면 기존 서비스 안 모듈 (2026-12-11 논리 설계 때 고침)

| 패턴 | 넣는 까닭 | 구현 수단 |
|-----|--------|--------|
| Materialized View | 도시락 싼 날 수·반 진행 숫자·회사 지표 조회가 무거워짐 | PostgreSQL 구체화 뷰 또는 요약 표 + 정해진 때 갱신 |
| CQRS (검토) | 지표 조회를 기록 DB에서 떼기 | 읽기 복제본(RDS Read Replica) |
| Bulkhead, Choreography | 서비스 4개 사이 장애·흐름 분리 | 서비스별 연결 수 상한, 사건 구독 |
| AI 관련 패턴 (단계와 따로) | AI 도입 조건 충족 때 (마법사 5-3: CB·Bulkhead·RL·CA·ACL·Pipes and Filters) | 기존 서비스 안 모듈, 6-2 가중치로 다시 평가 |
| (조건) 앱 장터 앱 | PWA 알림 한계가 이어 하기 비율을 떨어뜨릴 때 | 같은 API, FCM 그대로 |

---

## 기대 효과 및 검증 계획

| 지표 | 현재 (예상) | 목표 | 검증 방법 |
|-----|----------|-----|--------|
| 응답시간: 누른 뒤 화면 반영 (P4) | 서버 왕복이면 끊길 때 반영 안 됨 | 1초 안, 끊겨도 같음 | 비행기 모드 E2E 시험(Playwright), 반영 시각 기록 |
| 응답시간: 오늘 화면 표시 (P7) | 측정 전 | 2초 안 90% 이상 | 실제 기기 기록(화면 연 시각 → 다 보인 시각) 분포 |
| 응답시간: API (가정 목표) | 측정 전 | 체크 저장 p95 300ms 이하 (가정) | API Gateway·CloudWatch 지연 지표 |
| 처리량 | 점심 피크 초당 약 0.1 (100명, 가정) | 초당 3 (3,000명 신호 수준, 가정)에서 오류 0 | locust 부하 시험 (Python), 출시 전 1회 |
| 가용성 (A6) | 해당 없음 | 월 99% 이상 (체크 저장 기준) | /health 1분 간격 확인 + 체크 저장 실패율 경보 |
| 기록 정확성 (A2·C12) | 해당 없음 | 체크 중복 0건, 판 결과 판마다 1개, 알림 중복 0건 | pytest: 같은 event_id 2번, 작업 2번·하루 거름 시험 |
| 바깥 실패 격리 (A1·A3) | 해당 없음 | FCM·소셜·RCP 멈춤 때 체크 실패 0건 | RCP 컨테이너 멈춤·FCM 주소 막음 시험 |
| 알림 재시도 (A4) | 해당 없음 | 분명한 실패 3번 재시도 후 앱 안내 100% | FCM 어댑터 가짜 실패 주입 시험 |
| 내용 반영 (E4) | 개발자 배포 필요 | 개발 손 없이 5분 안 반영 (가정), 출처 빠짐 0건 | 내용 파일 고쳐 올리기 → 화면 확인, 빈칸 파일 거절 확인 |
| 복구 (A5) | 해당 없음 | 잃는 기록 하루치 이하, 4시간 안 되살림 (가정) | 한 달 1번 복구 연습 기록 |
| 운영비 (E3) | 해당 없음 | 월 15만 원 이내 (D4 권장안 약 6.5 ~ 8.6만 원, 가정) | AWS Budgets 월 10만 원 경보, Cost Explorer 월 확인 |

---

## 마법사 의견 반영 여부 (`ai-pattern-evaluation.md`)

| 번호 | 마법사 의견 (장) | 반영 | 이 문서에서 |
|-----|-------------|-----|---------|
| 1 | 첫 버전 AI 0개 전제로 평가 (0장·4장) | 반영 | 도전과제에 AI 없음, Async Request-Reply 등 뺌 |
| 2 | 가중치 MVP/스타트업 그대로, AI 대비 가산점 없음 (6-1) | 반영 | 평가표 가중치 조정 없음 |
| 3 | AI 패턴은 Phase 3 후보로만 (6-1 부탁 2) | 반영 | Phase 3 표 "AI 관련 패턴" 줄, 다시 평가 때 6-2 가중치 |
| 4 | 보관 문구는 AI로 만들지 않음 (3-2, PRD 8.8 R1·R7) | 반영 | 아래 6번 칸으로 CI 검사가 막음 |
| 5 | 준비 1: 통 수 안내 규칙을 한 경계 뒤에 둠 (6-3) | 반영 | PREP-070·075·340 규칙은 "안내 규칙" 한 인터페이스 뒤에 둠. 클래스 설계로 넘김 |
| 6 | 준비 2: NFR-C13 ~ C15 기록을 분석용으로 꺼낼 수 있게 (6-3) | 반영 | PostgreSQL 일반 표로 저장(HIST), 개인 번호 없이 꺼내는 조회 하나. 데이터 설계로 넘김 |
| 7 | 준비 3: 내용 파일에 "누가 넣은 글" 칸 (6-3) | 반영 | 내용 파일 필수 칸(넣은 사람·도구 구분, 검수자). 도구가 넣은 보관 문구는 CI 검사에서 거절 |
| 8 | 신호: 알림·로그인 실패에 Retry (5-4) | 반영 | Retry MVP 채택 (7.70) |
| 9 | 신호: 알림·로그인 실패에 Circuit Breaker (5-4) | 일부 | 확장(6.30)으로 둠. 바깥 호출이 사용자 경로 밖이라 시간 제한 + Retry로 충분 |
| 10 | 신호: 레시피안내 Bulkhead (5-4) | 일부 | 패턴으로는 미채택. 서비스 분리 + 컨테이너 분리 + 데이터 복사로 같은 효과(NFR-A3) |
| 11 | 신호: 레시피 파일 External Configuration Store (5-4) | 반영 | MVP 채택 (7.55) |
| 12 | 신호: 레시피 내용 CA 또는 SCH (5-4) | 반영 | 레시피는 Cache-Aside(메모리), 화면 파일은 Static Content Hosting |

## 남은 확인할 것과 다음 단계로 넘길 것

| 번호 | 내용 | 누가 | 언제 |
|-----|-----|-----|-----|
| 1 | D4 실행 기반: ECS Fargate 권장 vs EKS(NPD 가이드·교육 과정) → 결정 미룸 (2026-12-12) | 사용자 팀 | 배포 단계(`/npd:deploy`) 전 |
| 2 | D6 Cognito + 카카오 OIDC 연결, `openid`만으로 고유 번호만 받는지 | 아키·데브-백 | Sprint 1 준비 몫 PoC |
| 3 | (닫음) 로그인 방법 → 카카오 + 구글 (2026-12-12 사용자 팀 결정) | 사용자 팀 | 2026-12-12 |
| 4 | D2 PWA로 UFR-PREP-220이 13점이 됨 → 스프린트 점수 다시 셈 | 도그냥·피오 | 논리 아키텍처 뒤 |
| 5 | 저녁 알림 30분 간격 (고를 수 있는 시각을 30분 단위로) 가정, 밤 시간 제한 법률 검토와 함께 | 도그냥·인사이트 | v1.1 전 |
| 6 | (닫음) 먹음 사진(선택) → 기기 안에만, 서버 저장 안 함. Valet Key·사진 보관 기간(S10)은 서버 저장을 다시 열 때 | 사용자 팀 | 2026-12-12 |
| 7 | AWS 요금 어림을 Pricing Calculator로 다시 확인 | 파이프 | 물리 아키텍처 |

- 다음 단계(논리 아키텍처)로 넘길 것: 서비스 2개 + 작업 프로세스 1개 구조, 진입점 경로 규칙, 보조 기법 5개,  
  서비스 사이 동기 호출 0개 원칙(체크 경로)

## 완료 체크리스트 (가이드 품질 기준)

| 항목 | 결과 | 근거 |
|-----|-----|-----|
| 42개 패턴에서 카테고리-도전과제 매핑으로 후보 스크리닝 | 충족 | 42개 → 15개, 제외 카테고리 2개, 뺀 패턴 까닭 표 |
| 채점 rubric에 따라 일관된 점수 | 충족 | 1 ~ 10점 rubric, MVP/스타트업 가중치, 수단을 정한 뒤 채점 |
| 정량적 평가 매트릭스 | 충족 | 15개 × 6기준, Python으로 총점 다시 셈 |
| 조합 검증 (시너지/충돌) | 충족 | 시너지 6건, 충돌 7건과 대응 |
| 패턴별 트레이드오프 | 충족 | 선정 10개 표 + 구현 기반 결정 D1 ~ D6 |
| 서비스별 패턴 적용 매핑 표 | 충족 | 서비스 6행 표 |
| 유저스토리별 해결 패턴 명시 | 충족 | UFR 56개·NFR 12개 추적표 |
| Mermaid 다이어그램 시각화 | 충족 (문법 검사 미실행) | 구조도 1, 순서도 2, 단계도 1. 검사 도구 실행 안 함 |
| 패턴 간 상호작용과 통합 아키텍처 | 충족 | 전체 구조도에 패턴 이름 표시, 순서도 2개 |
| 구현 우선순위와 단계별 목표 | 충족 | Phase 1 스프린트별 표, Phase 2·3 시작 신호 |
| 기대 효과에 검증 방법 | 충족 | 11개 지표 × 검증 방법 |
