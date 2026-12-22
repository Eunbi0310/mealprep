# 개발 문서 목차

> 내 컴퓨터에서 켜기 → 시험 → 자세한 문서 순서로 적음. 서버에 올리는 법은 [배포 결과서](../deploy-compose/compose-result.md)

## 문서 찾기

| 궁금한 것 | 문서 |
|---------|-----|
| 무엇을 어떤 차례로 만들었나, 개발 중 결정 | [dev-plan.md](dev-plan.md) (맨 앞 결정 표, v1.1은 15장) |
| v1.1에서 사용자 팀이 정한 것 | [v1.1-사용자팀결정-20261215.md](v1.1-사용자팀결정-20261215.md) |
| 화면 부품 목록 | [frontend-components.md](frontend-components.md) |
| 개발 환경을 만들며 겪은 문제 | [환경구성기록.md](환경구성기록.md) |
| 로컬 데이터베이스·진입점 구성 | [backing-service-result.md](backing-service-result.md) |
| 보관 안내 문구의 공식 출처 | [storage-guide-review.md](storage-guide-review.md) |
| API 시험 결과 | [api-test-result.md](api-test-result.md) |
| v1.0 시험 최종 판정 | [final-report.md](test/final-report.md) (브라우저 시험 [1회차](test/e2etest-1.md)·[2회차](test/e2etest-2.md)) |
| v1.1 브라우저 시험 | [계획](test/e2etest-v11-plan.md), [결과](test/e2etest-v11-1.md) |
| 사용 숫자 (GA4) | [보는 법](분석-보는법.md), [심은 이벤트](분석-이벤트목록.md), [켜는 법](분석-설정안내.md) |

## 사전 준비
- Python 3.15 + uv 0.13 (`python -m uv`로 실행)
- Node.js 22
- Docker Desktop (docker compose)
- 화면과 브라우저 시험은 처음 한 번 부품을 설치함: `cd frontend && npm install`, `cd e2e && npm install`,  
  `npx playwright install chromium`
- `.env.example`을 `.env`로 복사한 뒤 비밀 값(O 표시)을 채움. `.env`는 git에 올리지 않음
- `AUTH_TOKEN_SECRET`은 32바이트 이상 무작위 값으로 채움 (로그인에 필요, 만드는 명령은 `.env.example`에 있음)

## 실행
```bash
# 1. 백킹 서비스 기동 (PostgreSQL·진입점 8080)
docker compose up -d
docker compose ps

# 2. DB 표 만들기 (처음 한 번, 표가 바뀐 뒤에도)
python tools/run-local.py migrate

# 3. 백엔드 기동 (prep-service 8001 · recipe-service 8000 · auth-verifier 8002, /health 200까지 기다림)
python tools/run-local.py start
python tools/run-local.py status

# 4. 프론트엔드 기동 (http://localhost:3000)
python tools/run-frontend.py start --background
python tools/run-frontend.py status

# (필요할 때) 아침 작업 한 번 돌리기
python tools/run-local.py worker morning
```

- 화면은 `.env`의 `MOCK_MODE`로 연결할 곳을 고름: `false` → 실제 서버(진입점 8080), `true` → Prism 가짜 서버  
  (가짜 서버를 쓰려면 `docker compose --profile mock up -d`)
- 백엔드 실행 도구는 `tools/run-local.py` (개발 계획 D-33). Java·Gradle용 `run-backend.py`는 이 프로젝트에 맞지 않아 쓰지 않음

## 중지
```bash
python tools/run-frontend.py stop
python tools/run-local.py stop
docker compose down
```

## 시험 돌리기
```bash
python -m uv run pytest                 # 백엔드 전체
cd frontend && npm test                 # 화면 단위 시험
# 브라우저 처음부터 끝까지 (서비스를 먼저 띄움)
cd e2e && npx playwright test v11-auth.spec.ts v11-challenge.spec.ts --project=m390 --workers=1
```

- v1.0용 `scenarios.spec.ts`는 로그인 방식이 바뀌어 깨질 것으로 예상됨. 새로 맞추는 일이 남음
- 브라우저 시험이 찍는 화면은 `.temp/e2e-shots/`에 저장되고 git에는 올라가지 않음  
- 판을 일찍 끝내 보려면 판의 `meal_dates`와 `started_at`을 함께 당긴 뒤 `python tools/run-local.py worker morning`을 돌림.  
  `started_at`이 앞 판보다 이르면 오늘 화면이 앞 판을 보여 줌

## 만든 것
| 항목 | v1.0 (12-14) | v1.1 (12-15, 지금 배포됨) |
|-----|-------------|-----------|
| 화면 | 20개 | 27개 (가입·로그인·챌린지 4개·사용 방법 보기 더함) |
| 서버 API | 17개 | 40개 (prep-service 39개 + recipe-service 1개) |
| 로그인 | 브라우저별 체험 계정 | 아이디·비밀번호 회원가입, 체험판 (가입하면 기록 이어짐) |

- 기본 흐름: 판 짜기 → 통 기록 → 오늘 끼니 체크 → 판 끝 돌아보기 → 다음 판
- 반 챌린지: 가입한 사람은 누구나 만들고 초대 링크나 번호로 참여함. 하고 있던 판도 기간이 겹치면 바로 연결됨
- 반 화면: 참여자끼리 닉네임·프로필·먹은 통 수·완료율·순위·사진을 보고, 달력에서 날짜별로 누가 무엇을 먹었는지 봄
- 메뉴 그림: 그림이 있는 메뉴 6개에서 고르거나, 직접 적고 음식 그림 12개 중 고름
- 사용법 안내: 처음에 실제 화면 위에서 5단계로 따라 하고, 내 정보에서 다시 볼 수 있음
- 돌아보기: 달력, 지난 판 목록, 먹음 사진
- 아침 작업(prep-worker) 1개: 판 끝 판정 → 아침 알림 → 탈퇴 뒷정리 → 오래된 중복 막기 기록 정리
- 로그인 토큰 확인 서비스(auth-verifier): 서버가 서명한 토큰을 진입점에서 확인함

## 기술 스택
| 영역 | 기술 |
|------|------|
| 백엔드 | Python 3.15, FastAPI 0.168, SQLAlchemy 2.1, Alembic 1.20, uv 작업공간 |
| 프론트엔드 | React 19, Vite 8, TypeScript 5.9, TanStack Query, PWA(서비스 워커 1개), 글꼴 Pretendard |
| 데이터베이스 | PostgreSQL 18 (로컬·배포 모두 docker 컨테이너) |
| 로컬 진입점 | nginx로 AWS 진입점(API Gateway) 흉내, 포트 8080. auth-verifier로 로그인 토큰 확인 |
| 가짜 서버 | Prism 2개 (화면만 따로 만들 때, 4010·4011) |
| 로그인 | 비밀번호 argon2id, 접근 토큰 JWT 30분 + 갱신 쿠키 90일 |
| 시험 | pytest(백엔드), vitest(화면), Playwright(브라우저 처음부터 끝까지) |
| 배포 | AWS 서버 1대, docker compose, nginx(80·443), Let's Encrypt 인증서 |
| 운영 설계 | AWS (ECS·RDS·FCM 등) — 설계 문서만 있고 아직 만들지 않음 |

## 주요 API (진입점 8080 기준, 전체는 [docs/design/api/](../design/api/))
| 방법 | 경로 | 하는 일 |
|------|------|--------|
| POST | /api/auth/signup · /login · /trial | 회원가입 · 로그인 · 체험판 시작 |
| GET | /api/prep/today | 오늘 화면 값 (앱 열 때 판 끝 판정 포함) |
| POST | /api/prep/plans | 판 시작 |
| POST | /api/prep/plans/{planId}/containers/{containerId}/status-changes | 끼니 체크 (먹음·못 먹음·상해서 버림·되돌리기) |
| POST | /api/prep/plans/{planId}/blank-fills | 판 끝 빈칸 메우기 |
| GET | /api/prep/plans/{planId}/result | 판 결과 (소비 완료율·나만의 기준) |
| GET | /api/prep/calendar | 돌아보기 달력 |
| POST | /api/prep/challenges | 반 챌린지 만들기 |
| GET | /api/prep/challenges/{challengeId}/progress | 반 화면: 참여자·완료율·순위 |
| GET | /api/prep/challenges/{challengeId}/calendar | 반 달력: 날짜별 먹은 사람·메뉴 |
| GET | /api/recipes/storage-guides/common | 공통 보관 안내 3줄 (로그인 없이) |

## 시험 결과
| 항목 | v1.0 (12-14) | v1.1 (12-15) |
|------|------|------|
| 백엔드 (pytest) | 741개 통과 | 1,165개 통과 |
| 화면 (vitest) | 238개 통과 | 464개 통과 |
| 브라우저 (Playwright) | 62개 통과 | 새 기능 105개 중 104개 통과, 1개 건너뜀 (다시 돌린 결과 합침) |
| API (진입점 경유) | 340줄 통과 | 따로 하지 않음 |
| 제품 검증 | 조건부 PASS, 고친 뒤 재검증 안 함 | 하지 않음 |

- v1.1 브라우저 시험은 105개를 돌린 뒤 기능을 더 고쳤고, 그 뒤에는 바뀐 부분의 시험만 다시 돌려 통과함
- 상세: [v1.0 최종 보고서](test/final-report.md), [v1.1 브라우저 시험 1회차](test/e2etest-v11-1.md)
- v1.1 브라우저 시험은 폭 390px만 확인함. 실제 휴대폰, 실제 카카오톡 링크 미리 보기, 글꼴 200%는 확인하지 않음
- 공개 서버에서는 화면이 열리는 것까지만 확인함. 가입·로그인·챌린지·사진 올리기는 로컬에서만 확인함

## 알려진 문제 (v1.0 최종 보고서 기준)
| # | 심각도 | 설명 |
|---|--------|------|
| 1 | Minor | 회원이 아닌 아이디로 탈퇴를 부르면 탈퇴 표시 줄이 생김 (화면·지표 영향 없음) |
| 2 | Minor | 로컬 진입점 흉내(nginx)에서 502가 드물게 남 (59회 중 1회, 로컬 한정) |
| 3 | Minor | 기준 통 수가 같은데 17 제목이 "고쳐졌어요"로 나올 수 있음 |
| 4 | 확인 | 휴대폰 알림과, 접근 토큰 만료 뒤 자동 갱신의 실제 서버 동작은 아직 확인하지 못함 |

## 알려진 개선 거리 (v1.0 최종 보고서 기준)
| # | 관점 | 설명 |
|---|------|------|
| 1 | SP | 13 날짜 줄에 먹을 날 시작 전 체크 칸 보이기 |
| 2 | SP | 08 통 하나만 눌렀을 때 통 6개 모두 미리 골라짐 — 의도 확인 |
| 3 | PO | "되돌리기" 표시 시간이 짧음 |
| 4 | PO | 다 먹은 뒤 "통을 더 만들었어요" 단추가 앱을 다시 열면 사라짐 |

## 배포 (서버 1대, 2026-12-15 v1.1)
| 항목 | 내용 |
|------|------|
| 서버 | AWS 서버 1대 (Ubuntu, docker compose) |
| 올린 것 | 홈페이지, 프로토타입, 앱 화면, prep-service, auth-verifier, prep-worker(매일 08:00 한국 시간), recipe-service, PostgreSQL, 문지기 nginx |
| 바깥에 연 곳 | 문지기 80·443만. 나머지는 서버 안에서만 통함 |
| 인증서 | Let's Encrypt 무료 인증서 (만료 2027-03-14, 매주 월요일 03:00 자동 갱신 시도) |
| 확인 | 모든 서비스 정상, 로그인 없는 요청은 막힘(401), 첫 화면·가입·로그인·초대 화면 열림 |
| 기존 기록 | v1.0 체험 회원 3명·판 3개를 그대로 이어 받음 |

- **2026-12-22: 위 AWS 서버는 삭제됨.** 지금 배포는 [무료 배포 안내](../deploy-free/README.md)
- 홈페이지·프로토타입은 `python tools/deploy-sites.py`로 다시 올림
- 주소의 `nip.io`는 서버 IP를 이름처럼 쓰게 해 주는 무료 서비스임
- 앱은 손으로 올림(git bundle 방식). 다시 올리는 법과 v1.0 결과는 [배포 결과서](../deploy-compose/compose-result.md),  
  v1.1 배포 기록은 [진행기록](../진행기록.md)
- 배포 구성 파일: `deployment/container/`(Dockerfile), `deployment/compose/`(compose·nginx 설정)

## 지운 문서 (2026-12-16)

다 쓴 작업 일지라 지움. 남은 문제는 최종 보고서로 옮겼고, 원문은 아래 링크로 열 수 있음.

| 문서 | 담겼던 것 |
|-----|---------|
| [backend-dev-result](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/backend-dev-result.md), [frontend-dev-result](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/frontend-dev-result.md) | 서버·화면을 만든 날의 작업 일지 |
| [frontend-integration-result](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/frontend-integration-result.md) | 화면을 실제 서버에 이은 기록 |
| [prototype-compare-result](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/prototype-compare-result.md) | 앱 화면과 프로토타입을 견준 기록 |
| [verify-po-2](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/test/verify-po-2.md), [verify-sp-2](https://github.com/Eunbi0310/mealprep/blob/1636c9b0717de6e5c10bbc69296426a474b0857b/docs/develop/test/verify-sp-2.md) | 피오·도그냥의 v1.0 제품 검증 |
