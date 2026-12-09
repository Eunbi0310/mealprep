# 밀프렙 트레이너 (가칭) 랜딩페이지

## 1. 주소
| 항목 | 주소 |
|------|------|
| 공개 주소 | https://mealprep-trainer.netlify.app |
| Netlify 관리 화면 | https://app.netlify.com/projects/mealprep-trainer |
| Supabase 관리 화면 (버튼 누른 수) | https://supabase.com/dashboard/project/ayxrlnbeepuwownljgbe |
| 프로토타입 ('첫 판 둘러보기' 버튼이 가는 곳) | https://mealprep-prototype.netlify.app/?scenario=first |

- 버튼 누른 수 보는 곳: Supabase 관리 화면 → Table Editor → `button_clicks_daily`
- 누구나 링크로 볼 수 있음 (이 사이트만 Netlify 팀 로그인 보호를 끔)

## 2. 폴더 구성
| 파일 · 폴더 | 하는 일 |
|-------------|---------|
| `project/components/LandingPage/preview.html` | 본문 원본. 글 · 구성을 고칠 때는 이 파일을 고침 |
| `project/components/bundle.css`, `tokens.local.css` | 모양 (색 · 글꼴 · 움직임) |
| `images/` | 바탕을 뺀 그림 (`cutout.py`로 만듦) |
| `build.py` | 원본으로 `index.html`(저장소 안에서 여는 판)과 `dist/`(올리는 판)를 만듦 |
| `track.js` | 버튼 누른 수 기록 코드. `dist/`에만 들어감 |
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
