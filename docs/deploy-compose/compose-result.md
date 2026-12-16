# Compose 배포 결과서

> **2026-12-14 v1.0 배포 기록**. v1.1(2026-12-15)부터 로그인 확인 서비스(auth-verifier)를 켜고 아이디 회원가입을 씀.  
> 아래 "체험 계정의 한계"는 v1.1에서 풀림. v1.1 배포 내용은 [개발 목차](../develop/README.md) "배포", 다시 올리는 법은 "재배포 절차"를 봄

## 지금 서버 (2026-12-16 서울에 새로 만듦)
아래 "구성 환경"부터는 사라진 시드니 서버(16.176.230.108)의 기록임. 구성과 운영 명령은 새 서버도 같음
- 서버: aws (15.164.250.108, 서울), 사양은 옛 서버와 같음. 소스 커밋 `e35d1c7`
- 주소: 앱 https://mealprep.15.164.250.108.nip.io, 랜딩 https://mealroutine.15.164.250.108.nip.io,  
  프로토타입 https://prototype.15.164.250.108.nip.io
- 고정 IP(탄력적 IP) 없음. 서울 지역 한도 5개가 차서 받지 못함. **서버를 중지했다 켜면 IP와 주소가 바뀜**(재부팅은 괜찮음)
- DB·사진은 빈 상태로 시작. DB 비밀번호와 로그인 서명 키는 서버에서 새로 만들었고 서버에만 있음
- 인증서 2장(`mealprep.…`, `sites`) 만료 2027-03-16, 갱신 시험 성공. 갱신 작업은 매주 월요일 03:00 UTC(한국 12:00)
- 확인: 세 주소 200, 임시 계정으로 가입·로그인·판 저장·탈퇴와 체험판(서버 안에서 실행), 재부팅 뒤 자동으로 켜짐
- 확인 안 함: 실제 휴대폰, 사진 올리기, 브라우저에서 로그인한 뒤의 화면

### 서버 IP가 바뀌었을 때
1. `~/.ssh/config`의 HostName을 새 IP로 고침
2. `python tools/change-host.py {옛 IP} {새 IP} --write` → 커밋 → 아래 "재배포 절차"로 소스를 보냄
3. 서버의 `.env` `PUBLIC_URL`과 `runtime/runtime-env.js`를 새 주소로 고침
4. 인증서 2장을 새로 받음 (80번을 문지기가 쓰고 있으면 잠깐 멈추고 임시 nginx로 `certbot/www`를 내보냄)
5. `docker compose up -d --build` → `python tools/deploy-sites.py`
6. GTM에 `docs/develop/gtm/mealroutine-gtm-import.json`을 다시 가져와 게시

## 구성 환경
- 서버(VM): aws (16.176.230.108), 접속 주소: https://mealprep.16.176.230.108.nip.io
- 서버 사양: Ubuntu 26.04, 8코어, 메모리 31GB, Docker 29.10.2, compose v5.8.1
  (compose = 여러 프로그램을 한 번에 켜고 끄는 도구)
- 백엔드 언어: Python (FastAPI)
- 배포 날짜: 2026-12-14
- 이번 배포 방식: 서버 1대에 compose 하나로 전체를 올림. 이미지 보관소(레지스트리)와 쿠버네티스는 쓰지 않음
- 소스 버전: 커밋 `46255bd` (배포 구성 `47e8984` + HTTPS 전환 `46255bd`)

## 서비스 목록
| 서비스 | 유형 | 이미지 | 상태 | 비고 |
|--------|------|--------|------|------|
| postgres | 백킹(데이터 저장소) | postgres:18 | Up (healthy) | 내부 전용, 데이터는 `postgres-data` 보관 공간에 저장 |
| prep-service-migrate | 마이그레이션(저장소 모양 맞추기) | mealprep/prep-service:local | Exited (0) | 켤 때마다 1회, 이미 한 것은 건너뜀 |
| prep-service | 백엔드(기록·판·끼니 체크) | mealprep/prep-service:local | Up (healthy) | 내부 포트 8001 |
| prep-worker | 백엔드(아침 작업) | mealprep/prep-service:local | Up | 매일 08:00 한국 시간에 실행 |
| recipe-service | 백엔드(레시피·보관 안내) | mealprep/recipe-service:local | Up (healthy) | 내부 포트 8000, 내용 파일만 읽음 |
| mealprep-web | 프론트엔드(화면) | mealprep/mealprep-web:local | Up (healthy) | 내부 포트 8080, 정적 파일 |
| gateway | 웹서버(문지기 역할) | nginx:1.29-alpine | Up | 80·443만 바깥에 공개 |

- 바깥에 열린 포트는 gateway의 80·443뿐이며, 나머지 서비스는 `0.0.0.0` 매핑이 없음
- AI 서비스와 MCP 서버는 이번 범위에 없음
- auth-verifier(로그인 토큰 확인 서비스)는 코드만 저장소에 있고 compose에는 연결하지 않음

## 사용자 팀 결정·가정
1. 구글 로그인 보류
   - AWS 계정 권한 제한으로 Cognito(로그인 관리 서비스)를 만들 수 없어, 이번 배포는 구글 로그인 없이 올림
   - 대신 기기별 체험 계정을 씀. 브라우저마다 `trial-` 로 시작하는 번호를 만들어 그 브라우저에 저장함
2. 체험 계정의 한계
   - 번호를 아는 사람은 그 계정에 접근 가능한 구조임. 본인 확인이 아님
   - 개인정보는 받지 않음. 브라우저를 바꾸거나 기록을 지우면 처음부터 시작함
3. 운영 키 없이 로컬 대체로 구성
   - `ENVIRONMENT=local`, 설정은 파일에서 읽음(`CONFIG_BACKEND=local-file`)
   - 알림은 실제 발송 없이 로그만 남김(`FCM_BACKEND=log`). 휴대폰 알림은 가지 않음
   - 탈퇴는 앱 기록만 지움(`COGNITO_BACKEND=local`). 로그인 계정은 원래 없음
   - 레시피 내용은 이미지 안 파일(`content.local.json`)을 읽음
4. auth-verifier 되돌리는 법 한 줄
   - `docker-compose.yml`의 "Cognito 준비되면 다시 연결" 주석을 풀고, `snippets/gateway-locations.conf`의
     auth_request 주석을 되살리고 `runtime-env.js`를 `AUTH_MODE "cognito"`로 바꾼 뒤 `env/auth-verifier.env` 값을 채움
5. 접속 방식
   - 도메인은 `nip.io`(IP를 이름처럼 쓰게 해 주는 무료 서비스)를 씀. 인증서는 Let's Encrypt(무료 인증서 발급처)이며
     이메일 없이 발급함

## 가이드와 다르게 한 점
- 가이드는 비공개 저장소 소스를 VM에 보낼 때 깃허브 접근 토큰(PAT)을 VM에 전달하나, 이번에는 토큰을 보내지 않는
  git bundle(저장소 내용을 파일 하나로 묶은 것) 방식을 씀
- 영향: VM에서 `git pull`로 바로 받을 수 없음. 비공개 저장소라 VM에 깃허브 인증이 필요하기 때문임.
  다음 재배포도 아래 "재배포 절차"의 bundle 방법이 필요함

## 검증 결과
### 외부 접속 (로컬 PC에서 curl, 2026-12-14)
| 요청 | 결과 |
|------|------|
| `http://mealprep.16.176.230.108.nip.io/` | 301, 이동 주소 `https://mealprep.16.176.230.108.nip.io/` |
| `https://mealprep.16.176.230.108.nip.io/` | 200 |
| `/auth/callback` (화면 주소) | 200 (화면 파일로 되돌림) |
| `/runtime-env.js` | 200, `Cache-Control: no-store`, `AUTH_MODE "dev"`, `PREP_HOST`가 위 주소 |
| `/api/recipes/storage-guides/common` | 200 |
| `/api/prep/today` (토큰 없음) | 401 `{"message":"Unauthorized"}` |
| `/health`, `/actuator/health` | 404 (바깥에서 막힘) |

### 서버 안쪽 확인
- `prep-service` `/health`: `{"status":"UP","checks":{}}`
- `recipe-service` `/health`: `{"status":"UP","checks":{}}`
- 전체 로그에서 error·traceback·critical 검색 결과 0건

### 브라우저 확인 (Playwright, 실제 공개 주소)
| 단계 | 결과 |
|------|------|
| 첫 화면 열기 | 성공, 제목 "밀프렙 트레이너" |
| "첫 판 둘러보기" → 먹을 날 고르기(7일) → 통 수(7통) → "판 시작" | 성공 |
| 가입 안내 창 | "체험 계정으로 시작하기" 단추 1개만 보임, 만 14세 확인 전에는 눌 수 없음 |
| 만 14세 확인 후 시작 → 판 저장 | 성공 (`POST /api/prep/plans` 201, 통 기록 `POST .../containers` 201) |
| 오늘 화면에서 1번째 통 "먹음" | 성공 (7통 중 1통, 14퍼센트로 바뀜, 상태 변경 요청 200) |
| 내 정보 → 탈퇴하기 | 성공 (`DELETE /api/prep/members/me` 204, 첫 화면으로 돌아감) |

- 콘솔 오류 0건, 경고 0건
- 화면이 부른 주소는 모두 `https://mealprep.16.176.230.108.nip.io/...` 한 곳이고 localhost 호출은 없음
- 인증 머리글: 판 저장 요청이 201로 통과한 것은 `Bearer dev-trial-...` 모양이 게이트웨이 규칙에 맞았다는 뜻임.
  브라우저에 저장된 번호가 `trial-` 로 시작함도 확인함 (번호 전체는 적지 않음)
- 캡처 3장: `docs/deploy-compose/screenshots/`
  - `01-가입시트-체험계정.png`, `02-오늘화면-먹음체크.png`, `03-내정보-체험계정.png`
- 시험 계정 정리: 앱 기능(탈퇴)으로 지웠고 DB는 직접 건드리지 않음. 탈퇴 뒷정리(남은 기록 정리)는 아침 작업이
  이어서 처리하는 구조로 보이나, 08:00 이후 확인은 하지 않음

### HTTPS 인증서
- 도메인: `mealprep.16.176.230.108.nip.io`, 만료일: 2027-03-14
- 갱신 시험(`certbot renew --dry-run`): 성공

## 운영 명령 (VM의 `~/workspace/mealprep/deployment/compose`에서 실행)
| 작업 | 명령 |
|------|------|
| 상태 보기 | `docker compose ps -a` |
| 로그 | `docker compose logs -f --tail=100 {서비스명}` |
| 서비스 1개 다시 올리기 | `docker compose up -d --build {서비스명}` |
| 재기동 | `docker compose restart {서비스명}` |
| 중지 (데이터 보존) | `docker compose down` |
| 설정 바꾼 뒤 문지기 반영 | `docker compose exec gateway nginx -t && docker compose exec gateway nginx -s reload` |
| 아침 작업 지금 한 번 실행 | `docker compose run --rm prep-worker python -m mealprep.prep.worker morning` |

- `docker compose down -v`는 저장소 데이터를 모두 지우므로 쓰지 않음

## 재배포 절차 (bundle 방식)
1. 로컬: 수정 후 커밋·푸시
2. 로컬: `git bundle create mealprep.bundle main` → `scp mealprep.bundle aws:~/mealprep.bundle`
3. VM: `cd ~/workspace/mealprep && git status --short` (작업 트리가 깨끗한지 확인)
4. VM: `git pull ~/mealprep.bundle main && rm ~/mealprep.bundle`
5. 환경파일이 바뀌었으면 로컬에서 `scp`로 다시 보냄 (`deployment/compose/.env`, `env/`, `runtime/runtime-env.js`.
   이 파일들은 git에 올리지 않음)
   - 2026-12-15부터 로그인 서명 키·PUBLIC_URL은 VM 파일에만 있음. 로컬 옛 파일로 덮어쓰면 로그인이 모두 풀리므로, VM에서 바뀐 칸만 고침
6. VM: `cd deployment/compose && docker compose up -d --build`
   - 서버만 골라 만들 때는 `docker compose build prep-service-migrate`. 이미지 만드는 설정이 이 서비스에만 있어
     `build prep-service`는 오류 없이 아무것도 만들지 않음 (2026-12-15에 실제로 겪음). 올린 뒤 새 코드가 들어갔는지 컨테이너 안에서 확인

## 인증서 갱신
- VM 작업 예약(cron)에 등록됨. 매주 월요일 03:00에 갱신을 시도하고 성공하면 문지기를 다시 읽힘
```
0 3 * * 1 cd ~/workspace/mealprep/deployment/compose \
  && docker compose run --rm -T certbot renew -q && docker compose exec -T gateway nginx -s reload
```
(실제 crontab에는 한 줄로 등록됨)
- 갱신 도구가 서버 부담을 나누려고 실행 전 최대 약 5분 무작위로 기다림. 실패가 아니라 정상 동작임

## 아침 작업 (prep-worker)
- 매일 08:00 한국 시간(= 23:00 UTC)에 `python -m mealprep.prep.worker morning`을 실행하는 반복 서비스임
- 판이 끝난 뒤 첫 08:00에 결과를 확정하고, 알림 처리, 탈퇴 뒷정리, 오래된 중복 방지 기록 정리를 함
- 작업이 실패해도 반복은 계속하며, 종료 코드는 로그에 남음

## 매일 백업 (backup 서비스, 2026-12-15 공개 서버 배포, 첫 백업과 되살리기 확인)
- 매일 03:30 한국 시간에 DB 전체와 챌린지·프로필 사진을 VM의 `~/backup/daily/{날짜_시각}/`에 둠. 처음 켤 때 바로 한 번 만듦
- 다 만들고 읽히는지 본 뒤에만 정식 이름을 붙임. 마지막 성공이 26시간을 넘으면 `docker compose ps`에 unhealthy로 보임
- 14일 지난 백업은 새 백업이 성공한 뒤에만 지움(사용자 승인 2026-12-15). `~/backup/daily`의 날짜 이름 폴더만 보고,
  손으로 만든 `~/backup/20261215-*`는 지우지 않음
- 아직 정하지 않은 것: VM이 통째로 고장 날 때를 위한 바깥 저장소
- 되살리기 연습(한 달 1번, 사람이 실행). 네트워크 없는 임시 컨테이너에서만 되살리므로 쓰는 DB는 건드리지 않음
```
cd ~/workspace/mealprep/deployment/compose && docker run --rm --network none \
  -v ~/backup/daily:/backup:ro -v ./backup:/opt/backup:ro --entrypoint sh postgres:18 /opt/backup/restore-check.sh
```
- 로컬 확인: 백업 → 되살림에서 표 25개 줄 수가 모두 같음. DB에 못 붙으면 실패로 남기고 반복은 계속함

## 남은 것
- 카카오·구글 로그인: Cognito 준비 후 위 "되돌리는 법"대로 다시 연결
- 휴대폰 알림: 현재 로그만 남김. Firebase 키를 받으면 `FCM_BACKEND`를 바꿔야 함
- `HEAD /api/recipes/...`가 405: 문지기는 통과시키나 레시피 서비스가 HEAD 요청을 받지 않음 (앱 쪽 사항, 사용 영향 낮음)
- 인증서 갱신의 무작위 지연(약 5분): 정상 동작이며 별도 조치 불필요
- 체험 계정 번호를 알면 접근 가능한 구조라, 실사용 확대 전에 로그인 방식 확정이 필요함
