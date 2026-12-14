# Compose 배포 결과서

- 작성일: 2026-12-14 (작성자: 파이프)
- 검증 방법: 이 PC에서 curl·openssl 실행, VM에서 `docker compose ps -a`·`crontab -l` 실행. 아래 숫자는 모두 실제 실행 결과임

## 1. 배포 환경

| 항목 | 값 |
|------|-----|
| 클라우드 / VM | AWS, ubuntu@54.180.24.14 (ssh 별칭 `aws`) |
| 백엔드 언어 | Python (FastAPI) |
| 배포 방식 | VM 1대 docker compose (레지스트리·K8s 미사용, VM에서 직접 이미지 빌드) |
| VM 소스 위치 | `~/workspace/mealprep` (compose는 `deployment/compose`) |
| 배포 커밋 | a66ef23 (결과서 커밋 반영 후 VM HEAD는 6장 아래 기록) |
| 접속 방식 | HTTPS (80 → 443 301 이동), 인증서 Let's Encrypt |

## 2. 접속 정보

- 서비스 주소: https://54-180-24-14.nip.io
- 외부 공개 포트: 80, 443 (게이트웨이만)
- 인증서 만료일: 2027-03-14 (VM에서 확인, 자동 갱신 cron 등록됨)
- 첫 화면은 고정 사용자 `local-tester-01`로 열림 (개발용 로그인 흉내, 7장 참조)

## 3. 서비스 상태 (VM `docker compose ps -a`)

| 서비스 | 유형 | 이미지 | 상태 | 비고 |
|--------|------|--------|------|------|
| postgres | 백킹 | postgres:18 | Up (healthy) | 5432는 내부 전용 |
| prep-service-migrate | 마이그레이션 | mealprep/prep-service:local | Exited (0) | 기동마다 1회, 이미 적용분은 건너뜀 |
| prep-service | 백엔드 | mealprep/prep-service:local | Up (healthy) | 내부 전용 |
| recipe-service | 백엔드 | mealprep/recipe-service:local | Up (healthy) | 내부 전용 |
| frontend | 프론트엔드 | mealprep/frontend:local | Up (healthy) | 내부 전용 |
| gateway | 웹서버 | nginx:stable-alpine | Up (healthy) | 0.0.0.0:80, 0.0.0.0:443 공개 |
| prep-worker | 아침 작업 | mealprep/prep-service:local | 상시 실행 아님 | cron이 하루 1회 실행 후 종료 |

- 게이트웨이 외 서비스에 `0.0.0.0:` 포트 매핑 없음
- AI 서비스·MCP 서버는 이번 배포 대상이 아님

### VM cron (`crontab -l`)

```text
0 23 * * * /home/ubuntu/workspace/mealprep/deployment/compose/scripts/run-morning-job.sh >> /home/ubuntu/morning-job.log 2>&1
0 3 * * 1 cd /home/ubuntu/workspace/mealprep/deployment/compose && docker compose run --rm certbot renew -q && docker compose exec -T gateway nginx -s reload >> /home/ubuntu/certbot-renew.log 2>&1
```

- 아침 작업: 매일 23:00 UTC (한국 시각 08:00)
- 인증서 갱신: 매주 월요일 03:00 UTC

## 4. 검증 결과

기준 주소 `U=https://54-180-24-14.nip.io`. 로컬 PC에서 실행함.

| # | 명령 | 기대 | 실제 | 판정 |
|---|------|------|------|------|
| 1 | `curl -I $U/` | 200 | 200 (nginx) | 통과 |
| 2 | `curl -s $U/runtime-env.js` | HOST가 PUBLIC_URL | `PREP_HOST`·`RECIPE_HOST` 모두 `https://54-180-24-14.nip.io` | 통과 |
| 3 | `$U/api/prep/plans` 토큰 없음 | 401 | 401 | 통과 |
| 4 | `$U/api/prep/today` + `Bearer dev-verify-user-9` | 5xx 아님 | 401 (`MEMBER_NOT_FOUND`, 가입 전 상태) | 통과 |
| 5 | `$U/api/prep/plan-guide` + 같은 토큰 | 5xx 아님 | 200 | 통과 |
| 6 | `$U/api/prep/calendar` + 같은 토큰 | 5xx 아님 | 400 (조회 조건 없음, 서버 오류 아님) | 통과 |
| 7 | `$U/api/recipes/storage-guides/common` | 200 | 200 (보관 안내 3줄 JSON) | 통과 |
| 8 | `$U/api/prep/docs`, `/api/prep/openapi.json` | 404 | 404, 404 | 통과 |
| 9 | `$U/api/recipes/docs`, `/api/recipes/openapi.json` | 404 | 404, 404 | 통과 |
| 10 | `curl -I http://54-180-24-14.nip.io/` | 301 | 301 | 통과 |
| 11 | 인증서 만료일 (VM 안에서 `openssl s_client`) | 미래 날짜 | notAfter 2027-03-14, 발급 Let's Encrypt | 통과 |
| 12 | actuator 외부 차단 | 해당 없음 | Python 스택이라 actuator 없음 | 해당 없음 |

### 검증 중 확인한 사항

- 이 PC의 인증서 확인(`openssl s_client`)은 백신(Avast) 검사 인증서로 보여 발급자가 Avast로 나옴.  
  만료일 숫자는 같으나 발급자는 VM 안에서 직접 확인한 값(Let's Encrypt)을 기준으로 삼음
- `$U/docs`, `$U/openapi.json`은 200이지만 내용이 프론트 첫 화면 HTML임 (앱 쪽 길 안내가 없는 주소의 대체 응답).  
  백엔드 문서 화면은 노출되지 않음
- `$U/health`는 게이트웨이 자체 응답(`healthy`, text/plain)이며 백엔드 상태가 아님

### 레시피 경로 확인 (화면이 쓰는 경로 기준)

- `docs/design/api/recipe-service-api.yaml`에는 6개 경로(목록·상세·보관 안내 2종·소스 안내·맛 바꾸기 안내)가 있음
- 프론트엔드 `frontend/src/services/api/recipeService.ts`가 실제로 부르는 경로는 1개:  
  `GET /api/recipes/storage-guides/common` → 배포 주소에서 200 확인
- 아래 경로는 화면이 아직 부르지 않으며 데이터가 없어 404 응답:

| 경로 | 응답 | 내용 |
|------|------|------|
| `/api/recipes` | 404 | `RECIPE_NOT_FOUND` (앱 응답) |
| `/api/recipes/storage-guides` | 404 | `RECIPE_NOT_FOUND` (앱 응답) |
| `/api/recipes/sauce-guides` | 404 | `RECIPE_NOT_FOUND` (앱 응답) |
| `/api/recipes/flavor-guides` | 404 | `RECIPE_NOT_FOUND` (앱 응답) |

- 위 4개가 404인 원인(레시피 내용 파일 미적재인지, 앱 동작인지)은 이번에 확인하지 못함. 앱 코드는 수정하지 않음

## 5. 운영 명령

VM 접속 후 `~/workspace/mealprep/deployment/compose`에서 실행함.

| 작업 | 명령 |
|------|------|
| 재배포 (소스 변경 반영) | `git pull` → `docker compose up -d --build` |
| 서비스 1개 재배포 | `docker compose up -d --build {서비스명}` |
| 상태 확인 | `docker compose ps -a` |
| 로그 | `docker compose logs -f --tail=100 {서비스명}` |
| 재기동 | `docker compose restart {서비스명}` |
| 중지 (데이터 보존) | `docker compose down` |
| 아침 작업 수동 실행 | `scripts/run-morning-job.sh` (로그 `~/morning-job.log`) |
| 인증서 수동 갱신 | `docker compose run --rm certbot renew -q && docker compose exec -T gateway nginx -s reload` |
| 미사용 이미지 정리 | `docker image prune -f` |

- `docker compose down -v`는 DB 데이터를 지우므로 사용자 확인 없이 실행 금지
- 설정·소스 변경은 로컬에서 수정·커밋·푸시 후 VM `git pull`로 반영 (VM 직접 수정 금지)
- 환경 파일(`deployment/compose/.env`, `env/`)은 git 미추적이며 VM에만 있음

## 6. 알려진 제한과 다음 할 일

### 알려진 제한

1. **로그인은 개발용 흉내임.** `ENVIRONMENT=local`, `AUTH_MODE=dev`로 돌며 `Bearer dev-{임의값}` 헤더면 누구나  
   임의 사용자로 들어올 수 있음. 공개 주소이므로 실제 사용자 정보·민감한 데이터 입력 금지.  
   화면은 고정 사용자 `local-tester-01`로 열림
2. **실제 알림이 나가지 않음.** 푸시 알림(FCM)은 로그만 남기는 방식임
3. **레시피 목록·소스 안내·맛 바꾸기 안내 등 4개 경로는 404** (4장 참조). 화면은 아직 이 경로를 쓰지 않음
4. 인증서는 만료 2027-03-14이며 자동 갱신 cron이 있으나, 갱신 동작은 만료 전에 실제로 일어나는지 확인하지 않음
5. 아침 작업은 cron 등록만 확인했고, 실제 정시 실행 로그는 아직 확인하지 않음
6. 브라우저에서 로그인·주요 화면을 눈으로 확인하는 절차는 이번 범위(curl 검증)에 포함하지 않음

### 다음 할 일

- 실제 로그인(Cognito 카카오·구글) 전환 후 개발용 로그인 끄기 (공개 전 필수)
- 레시피 내용 파일 적재 여부 확인 후 4개 경로 404 원인 정리
- push 시 자동 테스트·재배포 구성: `/npd:cicd-compose`
