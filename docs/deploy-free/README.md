# 무료 배포 안내 (Cloudflare Pages + Render + Neon)

2026-12-22에 AWS 서버가 삭제되어 무료 서비스로 옮김. 옛 배포 기록은 [compose-result.md](../deploy-compose/compose-result.md).

| 올린 것 | 곳 | 주소 |
|---------|----|------|
| 랜딩 | Cloudflare Pages `mealroutine` | https://mealroutine.pages.dev |
| 프로토타입 | Cloudflare Pages `mealroutine-prototype` | https://mealroutine-prototype.pages.dev |
| 앱(화면 + 서버) | Render 웹 서비스 `mealroutine` (싱가포르) | https://mealroutine.onrender.com |
| 회원·판 기록, 사진 | Neon PostgreSQL 18 (싱가포르) | 밖에 공개 안 함 |
| 아침 작업·매일 백업 | GitHub 비공개 저장소 `mealprep-ops` | [설명](../../deployment/ops/README.md) |

주소는 이름을 쓸 수 있을 때의 예정 값임. 이미 쓰는 이름이면 뒤에 글자가 붙으므로 실제 주소로 고침.

## 1. 처음 한 번 하는 일 (사용자)
비밀번호와 연결 주소는 채팅에 붙이지 않음.
1. **Neon** https://neon.com 가입 → 프로젝트 만들기: PostgreSQL **18**, 지역 **Singapore**  
   → `Connect`에서 **Connection pooling을 끄고** 연결 주소를 복사 (주소에 `-pooler`가 없어야 함)
2. **Render** https://render.com GitHub으로 가입 → `New` → `Blueprint` → 저장소 `mealprep` 고르기  
   → `DATABASE_URL`에 1번 주소를 붙여 넣고 만들기 (요금제가 **Free**인지 확인)
3. **Cloudflare** https://dash.cloudflare.com 가입 → 내 컴퓨터에서 `npx -y wrangler@4 login` → 브라우저에서 허용
4. **GitHub** 비공개 저장소 `mealprep-ops`를 만들고 `deployment/ops/.github/`를 넣음  
   → `Settings` → `Secrets and variables` → `Actions`에 `DATABASE_URL`(1번 주소) 넣기

## 2. 다시 올리기
- 앱: main에 합친 뒤 Render 화면에서 `Manual Deploy` (자동으로 올라가지 않게 해 둠)
- 랜딩·프로토타입: `python tools/deploy-sites.py`

## 3. 알아 둘 점
- 15분 동안 접속이 없으면 앱이 잠들고, 다음 접속 때 1분 안팎 기다림
- 디스크에 쓴 것은 다시 켜질 때 지워짐 → 사진도 DB 표 `photo_files`에 둠 (`PHOTO_STORAGE_BACKEND=database`)
- 무료 DB는 1GB. 사진이 가장 많이 차지하므로 Neon 화면에서 가끔 용량을 봄
- 토큰 확인·요청 수 제한은 compose 배포와 같은 nginx 규칙 파일(`deployment/compose/snippets/`)을 씀
- 랜딩과 앱의 주소가 서로 달라 방문 기록(GA4)에서 같은 사람으로 이어지지 않음. 도메인을 사면 풀 수 있음
- 분석 설정은 GTM에 다시 가져와 게시해야 새 주소에 맞음 ([하는 법](../develop/분석-설정안내.md) 2장)
