# MealRoutine 로고 (확정)

> 2026-12-14 사용자 팀 확정. 고른 과정과 기준은 ../로고기준.md, 비교판은 ../logo-candidates-r8.png

## 1. 확정 내용

| 항목 | 내용 |
|------|------|
| 이름 | MealRoutine (영문, M·R 대문자) |
| 기호 | N1 한 주 칸: 4 × 2 둥근 칸 달력. 지난 끼니 6칸 숲 초록, 방금 먹은 1칸 라임, 남은 1칸 연한 초록 |
| 글자 | Pretendard Bold, 기울임 없이 반듯하게. 글꼴 없이도 보이도록 선(path)으로 바꿈 |
| 색 | 숲 초록 #1F4D3A · 라임 #B4E33F · 연한 초록 #DCE8DF(남은 칸) · 연한 라임 #F2FADC(바탕) |

## 2. 파일

| 파일 | 쓰는 곳 |
|------|---------|
| mealroutine-lockup.svg | 밝은 바탕 가로 조합 (랜딩 머리 등) |
| mealroutine-lockup-white.svg | 숲 초록·어두운 바탕 가로 조합 |
| mealroutine-icon.svg | 숲 초록 타일 아이콘 (파비콘 svg도 같음) |
| mealroutine-mark.svg · -white.svg | 기호만 (밝은 바탕 / 어두운 바탕) |
| mealroutine-wordmark.svg · -white.svg | 글자만 |
| png/icon-512.png · icon-192.png | 앱 아이콘 (PWA 목록) |
| png/icon-maskable-512.png | 안드로이드 맞춤형 아이콘 (바탕 꽉 참, 기호는 가운데 안전 구역 안) |
| png/apple-touch-icon.png | 아이폰 홈 화면 180px |
| png/favicon-32.png · favicon-16.png · favicon.svg | 브라우저 탭. 32·16px은 칸을 픽셀에 맞춘 전용 판(favicon-32.svg · favicon-16.svg) |
| png/og-image.png | 링크 공유 미리보기 1200 × 630 |
| brand-sheet.html · .png | 한눈에 보는 안내판 |

- 다시 만들기: `python _build.py` (글자 선은 ../names/_names.py가 만든 mealroutine-pre.svg를 씀)

## 3. 쓰는 법

- 라임은 흰 바탕 위 글자·가는 선으로 쓰지 않음 (대비 1.5)  
- 숲 초록·어두운 바탕에는 white 판을 씀  
- 그라데이션·그림자·광택을 더하지 않음, 칸 순서(숲 초록 6 → 라임 1 → 빈칸 1)를 바꾸지 않음  

## 4. 글꼴 사용 조건 (Pretendard)

- SIL Open Font License 1.1. 글꼴 단독 판매만 빼고 상업적 사용·수정·재배포 가능  
  (출처: https://github.com/orioncactus/pretendard ,  
  https://raw.githubusercontent.com/orioncactus/pretendard/main/LICENSE)  
- 로고·상표에 쓰는 경우를 따로 적은 문장은 없음. 상표 등록까지 갈 경우 원저자 문의 권장 (법률 자문 아님)  

## 5. 아직 안 한 것

- 'MealRoutine' 상표 등록 여부, 도메인·앱스토어 이름 겹침 확인  
- 앱(frontend)·랜딩·프로토타입에 이름·로고·숲 초록 색 넣기, 다시 배포 (Netlify 2곳, VM 1곳)  
- ../final/ 은 지난 판(prepper)으로 남겨 둠  
