# prepper 로고 (확정)

> 2026-12-14 사용자 팀 확정. 고른 과정과 기준은 ../로고기준.md

## 1. 확정 내용

| 항목 | 내용 |
|------|------|
| 이름 | prepper (영문 소문자) |
| 아이콘 | A2 칸으로 만든 P: 라임 칸 셋이 P를 이루고, 남은 한 칸은 연한 초록 점 (먹은 통 = 칸) |
| 글자 | Pretendard Black 소문자, 모서리 살짝 둥글림. 글꼴 없이도 보이도록 선(path)으로 바꿈 |
| 색 | 숲 초록 #1F4D3A · 라임 #B4E33F · 연한 초록 #8DB09C(점만) · 연한 라임 #F2FADC(바탕) |

## 2. 파일

| 파일 | 쓰는 곳 |
|------|---------|
| prepper-lockup.svg | 밝은 바탕 가로 조합 (랜딩 머리 등) |
| prepper-lockup-white.svg | 숲 초록·어두운 바탕 가로 조합 |
| prepper-icon.svg | 타일 있는 아이콘 (파비콘 svg도 같음) |
| prepper-mark.svg | 타일 없는 기호 (숲 초록 바탕 위) |
| prepper-wordmark.svg · -white.svg | 글자만 |
| png/icon-512.png · icon-192.png | 앱 아이콘 (PWA 목록) |
| png/icon-maskable-512.png | 안드로이드 맞춤형 아이콘 (바탕 꽉 참, 기호는 가운데 70%) |
| png/apple-touch-icon.png | 아이폰 홈 화면 180px |
| png/favicon-32.png · favicon-16.png · favicon.svg | 브라우저 탭 |
| png/og-image.png | 링크 공유 미리보기 1200 × 630 |
| brand-sheet.html · .png | 한눈에 보는 안내판 |

- 다시 만들기: `_word.py`(글자 선 뽑기), 가로 조합은 이 폴더 안 SVG를 묶어 만듦

## 3. 쓰는 법

- 라임은 흰 바탕 위 글자·가는 선으로 쓰지 않음 (대비 1.5)  
- 숲 초록·어두운 바탕에는 white 판을 씀  
- 그라데이션·그림자·광택을 더하지 않음  

## 4. 글꼴 사용 조건 (Pretendard)

- SIL Open Font License 1.1. 글꼴 단독 판매만 빼고 상업적 사용·수정·재배포 가능  
  (출처: https://github.com/orioncactus/pretendard , https://raw.githubusercontent.com/orioncactus/pretendard/main/LICENSE)  
- 로고·상표에 쓰는 경우를 따로 적은 문장은 없음. 상표 등록까지 갈 경우 원저자 문의 권장 (법률 자문 아님)  

## 5. 아직 안 한 것

- 앱(frontend)·랜딩·프로토타입에 이름 prepper·새 로고·숲 초록 색 넣기  
- 그림 G1 ~ G5·메뉴 그림은 라임을 그대로 두어 대부분 유지 가능 (진회색 부분만 확인 필요)  
- 다시 배포 (Netlify 2곳, VM 1곳)  
