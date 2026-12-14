# MealRoutine 프로토타입

## 1. 주소
| 항목 | 주소 |
|------|------|
| 공개 주소 | https://prototype.16.176.230.108.nip.io |
| 처음 상태로 시작 (가입 전) | https://prototype.16.176.230.108.nip.io/?scenario=first |
| 흐름 발표 화면 | https://prototype.16.176.230.108.nip.io/flow-script.html |
| 옛 주소 (새 주소로 넘어감) | https://mealprep-prototype.netlify.app |
| 랜딩페이지 | https://mealroutine.16.176.230.108.nip.io (`../../landing/README.md`) |

- 누구나 링크로 볼 수 있음
- 2026-12-14 Netlify(무료 크레딧 한도)에서 AWS VM으로 옮김. 앱과 같은 진입점 nginx가 정적 파일을 내보냄  
- 옛 Netlify 주소는 새 주소로 넘겨 주기만 함(301). 그 사이트에는 더 올리지 않음
- 맨 앞 주소를 열면 `01-첫화면.html`로 넘어감. 기본 예시 기록은 "가입한 사람이 한 판 중간"이라  
  01에서 바로 10 오늘로 넘어감 → 처음부터 보려면 `?scenario=first`를 붙임
- 랜딩 '첫 판 둘러보기' · '체험해 보기'는 `?scenario=first&from=landing`, '시연 보기'는 `flow-script.html?from=landing`으로 연결됨
- `from=landing`으로 들어오면 맨 위에 '← 소개 페이지로' 띠가 보이고, 그 탭에서 화면을 옮겨도 계속 보임  
  (누르면 랜딩 '미리 써 보기' 구역으로 감). 프로토타입을 바로 연 사람에게는 안 보임
- 기록은 보는 사람의 브라우저 안에만 저장됨 (휴대폰 · 컴퓨터마다 따로). 서버로 보내는 것 없음

## 2. 올리는 파일
| 파일 · 폴더 | 하는 일 |
|-------------|---------|
| `01-*.html` ~ `24-*.html` | 화면 24개 |
| `flow-script.html` | 흐름 발표 화면 (`screenshots/` 캡처를 씀) |
| `common.css`, `common.js`, `fonts/`, `images/`, `screenshots/` | 공통 모양 · 동작, 글꼴, 그림, 캡처 |
| `images/flat/` | 평면 단색 그림 (화면 그림 G1 ~ G5, 메뉴 그림 6개). `flat_art.py`가 만듦. 옛 AI 그림(`images/*.jpg`, `images/menu/`)은 `dist/`에 안 넣음 |
| `flat_art.py` | 평면 그림 만들기: `python flat_art.py` → `images/flat/`과 랜딩 `images/flat/`을 함께 다시 그림 |
| `favicon.svg` | 탭 아이콘 (랜딩 위 메뉴의 임시 로고와 같은 그림) |
| `back-to-landing.js` | '소개 페이지로' 띠. `dist/` 화면에만 들어감 |
| `build.py` | 위 파일만 골라 `dist/`에 담고, 맨 앞 주소용 `index.html`을 만듦.  
  `dist/` 화면의 `<link rel="icon" href="data:,">`를 탭 아이콘 + 띠 코드로 바꿈 (저장소 안 화면 파일은 그대로) |
| `dist/` | 실제로 올리는 폴더. 빌드할 때마다 새로 만들어지며 git에는 안 올라감 |

- 올리지 않는 것: 개발 기록(`_*.md`), `테스트결과.md`, 이 README, 공통 부품 확인 화면(`00-공통부품확인.html`)

## 3. 고친 뒤 다시 올리는 법
저장소 맨 위 폴더(`mealprep`)에서 차례로 실행함.

1. 화면 파일 고치기 (`*.html`, `common.css`, `common.js`). `dist/` 안 파일은 고치지 않음
2. 빌드
```powershell
python docs/plan/design/uiux/prototype/build.py
```
3. 올리기 (빌드도 함께 함, VM ssh 별칭 `aws` 필요)
```powershell
python tools/deploy-sites.py prototype
```
4. 확인: 공개 주소를 새로 고쳐 바뀐 내용이 보이는지 확인

- 빌드는 화면 파일이 24개가 아니거나, 화면이 부르는 그림 · 글꼴 · 캡처가 빠져 있으면 멈춤
- 새 화면을 더하면 `build.py`의 화면 번호 범위(01 ~ 24)도 함께 고침
- 올리기는 요금·크레딧이 들지 않음
