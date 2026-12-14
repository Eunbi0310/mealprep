# 밀프렙 트레이너 (가칭) 랜딩페이지

## 1. 주소
| 항목 | 주소 |
|------|------|
| 공개 주소 | https://mealprep-trainer.netlify.app |
| Netlify 관리 화면 | https://app.netlify.com/projects/mealprep-trainer |
| Supabase 관리 화면 (버튼 누른 수) | https://supabase.com/dashboard/project/ayxrlnbeepuwownljgbe |
| 프로토타입 ('첫 판 둘러보기' 버튼이 가는 곳) | https://mealprep-prototype.netlify.app/?scenario=first |

- 출시 알림 신청 수 보는 곳: Supabase 관리 화면 → Table Editor → `prelaunch_signups_daily` (명단은 `prelaunch_signups`)
- 누구나 링크로 볼 수 있음 (이 사이트만 Netlify 팀 로그인 보호를 끔)

## 2. 폴더 구성
| 파일 · 폴더 | 하는 일 |
|-------------|---------|
| `project/components/LandingPage/preview.html` | 본문 원본. 글 · 구성을 고칠 때는 이 파일을 고침 |
| `project/components/bundle.css`, `tokens.local.css` | 모양 (색 · 글꼴 · 움직임) |
| `images/` | 바탕을 뺀 그림 (`cutout.py`로 만듦) |
| `favicon.svg` | 탭 아이콘. 위 메뉴의 임시 로고 그림 (정식 로고가 정해지면 바꿈) |
| `build.py` | 원본으로 `index.html`(저장소 안에서 여는 판)과 `dist/`(올리는 판)를 만듦 |
| `signup.js` | 출시 알림 신청 코드. `dist/`에만 들어감 |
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
3. 올리기
```powershell
npx -y netlify-cli@latest deploy --dir docs/plan/design/landing/dist --no-build --prod --site mealprep-trainer
```
4. 확인: 공개 주소를 새로 고쳐 바뀐 내용이 보이는지 확인

- `--site mealprep-trainer`는 꼭 붙임. 빌드가 `dist/`를 지웠다 다시 만들어 Netlify 연결 정보가 남지 않기 때문임
- `index.html`을 직접 고치면 다음 빌드 때 덮어써짐 → 늘 원본을 고침
- 처음 쓰는 컴퓨터는 먼저 로그인 필요
```powershell
npx -y netlify-cli@latest login
```

## 4. 프로토타입과 연결
- '첫 판 둘러보기' 버튼 3개는 공유용(`dist/`)에서 프로토타입 주소로 감 (`build.py`의 `PROTOTYPE_URL`)
- `?scenario=first`는 프로토타입을 가입 전 처음 상태로 시작하게 함
- 프로토타입 주소가 바뀌면 `PROTOTYPE_URL`을 고치고 위 3장 순서로 다시 올림  
  (프로토타입 배포 방법은 `../uiux/prototype/README.md`)
- 저장소 안에서 여는 `index.html`은 버튼이 저장소 안 프로토타입 파일(`../uiux/prototype/01-첫화면.html`)로 감

## 5. 미리 써 보기 (체험 · 시연)
- 누르면 같은 탭에서 프로토타입으로 넘어감. 프로토타입 맨 위 '← 소개 페이지로' 띠로 돌아옴 (뒤로 가기도 됨)
  - 체험해 보기: 프로토타입 처음 상태(`?scenario=first`)
  - 시연 보기: 흐름 발표 화면(`flow-script.html`)
- 입구 3곳: 첫 화면 '체험해 보기'(흰 단추), 위 메뉴 '미리 써 보기'(구역으로 이동), `#try` 구역 카드 단추 2개
- 단추 주소는 `build.py`의 `LINKS`(저장소 판) · `DIST_LINKS`(올리는 판)에서 `#proto-app` · `#proto-flow`를 바꿔 넣음
- 카드 그림 `images/try-*.webp`는 프로토타입 캡처(09 오늘 · 03 통 수 · 23 판 결과)를 잘라 만듦
- 버튼 기록 자리 이름: `try`(카드 단추), `hero`(첫 화면 '체험해 보기'). 페이지가 넘어가도 기록됨
- 2026-12-14 바뀜: 처음엔 페이지 위 창으로 띄웠으나, 시연 화면이 좁고 Esc로 안 닫히는 문제로 같은 탭 이동으로 바꿈
