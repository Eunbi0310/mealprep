# MealRoutine 랜딩페이지

## 1. 주소
| 항목 | 주소 |
|------|------|
| 공개 주소 | https://mealroutine.16.176.230.108.nip.io |
| 옛 주소 (새 주소로 넘어감) | https://mealprep-trainer.netlify.app |
| Supabase 관리 화면 (출시 알림 신청) | https://supabase.com/dashboard/project/ayxrlnbeepuwownljgbe |
| 실제 앱 ('미리 써 보기'·'체험해 보기'·'첫 판 둘러보기' 버튼이 가는 곳, 2026-12-15부터) | https://mealprep.16.176.230.108.nip.io |
| 프로토타입 ('시연 보기'만 감) | https://prototype.16.176.230.108.nip.io/flow-script.html |

- 출시 알림 신청 수 보는 곳: Supabase 관리 화면 → Table Editor → `prelaunch_signups_daily` (명단은 `prelaunch_signups`)
- 누구나 링크로 볼 수 있음
- 2026-12-14 Netlify(무료 크레딧 한도)에서 AWS VM으로 옮김. 앱과 같은 진입점 nginx가 정적 파일을 내보냄  
- 옛 Netlify 주소는 새 주소로 넘겨 주기만 함(301). 그 사이트에는 더 올리지 않음

## 2. 폴더 구성
| 파일 · 폴더 | 하는 일 |
|-------------|---------|
| `project/components/LandingPage/preview.html` | 본문 원본. 글 · 구성을 고칠 때는 이 파일을 고침 |
| `pages/` | 홈 밖의 쪽 조각. `service-head.html`(서비스 첫 섹션) · `service-bridge.html`(이렇게 써요 연결 한 줄) · `brand.html`(브랜드 리소스 본문) · 각 쪽 움직임 `.js` |
| `fonts/` | 포인트 글꼴 G마켓 산스(제목 글자만 담은 판). 제목 문구를 고치면 `point_font.py`를 다시 실행 |
| `project/components/bundle.css`, `tokens.local.css` | 모양 (색 · 글꼴 · 움직임) |
| `images/` | 평면 그림(`flat/`, prototype/flat_art.py가 만듦)과 미리 써 보기 카드 그림 |
| `favicon.svg` | 탭 아이콘. 위 메뉴의 임시 로고 그림 (정식 로고가 정해지면 바꿈) |
| `build.py` | 원본으로 `index.html` · `service.html` · `brand.html`(저장소 안에서 여는 판)과 `dist/`(올리는 판)를 만듦. 쪽마다 고를 섹션은 `PAGES` 표 |
| `signup.js` | 출시 알림 신청 코드. `dist/`에만 들어감 |
| `analytics.js` | 행동 기록(본 섹션 · 누른 단추) 코드. `dist/`에만 들어감 (목록: `docs/develop/분석-이벤트목록.md`) |
| `supabase.json` | 기록을 보낼 Supabase 주소와 공개 키 (비밀 키 아님) |
| `dist/` | 실제로 올리는 폴더. 빌드할 때마다 새로 만들어지며 git에는 안 올라감 |
| `배포.md` | 배포 설정 자세한 내용 (기록 표 규칙, 표 고치는 법, 알아 둘 점) |

## 3. 고친 뒤 다시 올리는 법
저장소 맨 위 폴더(`mealprep`)에서 차례로 실행함.

1. 원본 고치기: `project/components/LandingPage/preview.html` 또는 `bundle.css`
2. 빌드
```powershell
python docs/plan/design/landing/build.py
```
3. 올리기 (빌드도 함께 함, VM ssh 별칭 `aws` 필요)
```powershell
python tools/deploy-sites.py landing
```
4. 확인: 공개 주소를 새로 고쳐 바뀐 내용이 보이는지 확인

- `index.html`을 직접 고치면 다음 빌드 때 덮어써짐 → 늘 원본을 고침
- 올리기는 요금·크레딧이 들지 않음. 자세한 것은 `배포.md`

## 4. 프로토타입과 연결
- '첫 판 둘러보기' 버튼 3개는 공유용(`dist/`)에서 프로토타입 주소로 감 (`build.py`의 `PROTOTYPE_URL`)
- `?scenario=first`는 프로토타입을 가입 전 처음 상태로 시작하게 함
- 프로토타입 주소가 바뀌면 `PROTOTYPE_URL`을 고치고 위 3장 순서로 다시 올림  
  (프로토타입 배포 방법은 `../uiux/prototype/README.md`)
- 저장소 안에서 여는 `index.html`도 써 보는 버튼은 실제 앱으로, '시연 보기'는 저장소 안 프로토타입 파일로 감

## 5. 미리 써 보기 (체험 · 시연)
- 체험은 실제 앱, 시연은 프로토타입으로 같은 탭에서 넘어감. 시연 화면은 맨 위 '← 소개 페이지로' 띠로 돌아옴 (뒤로 가기도 됨)
  - 체험해 보기: 실제 앱 첫 화면(가입 없이 '체험판으로 진행')
  - 시연 보기: 흐름 발표 화면(`flow-script.html`)
- 입구 3곳: 첫 화면 '체험해 보기'(흰 단추), 위 메뉴 '미리 써 보기'(구역으로 이동), `#try` 구역 카드 단추 2개
- 단추 주소는 `build.py`의 `LINKS`(저장소 판) · `DIST_LINKS`(올리는 판)에서 `#proto-app` · `#proto-flow`를 바꿔 넣음
- 카드 그림 `images/try-*.webp`는 프로토타입 캡처(09 오늘 · 03 통 수 · 23 판 결과)를 잘라 만듦
- 버튼 기록 자리 이름: `try`(카드 단추), `hero`(첫 화면 '체험해 보기'). 페이지가 넘어가도 기록됨
- 2026-12-14 바뀜: 처음엔 페이지 위 창으로 띄웠으나, 시연 화면이 좁고 Esc로 안 닫히는 문제로 같은 탭 이동으로 바꿈
