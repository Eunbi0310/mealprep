# 기획 문서 한눈에 보기

> 고침: 2026-12-16 / 기획에서 정해진 것과 어느 문서를 열면 되는지 알 수 있게 만든 목차  
> **왜 이렇게 정했나, 버린 후보는** [결정기록](../결정기록/README.md), 개발·배포까지 포함한 전체 안내는 [문서 안내](../README.md)

## 0. 지금 어디까지 왔나
- 기획 완료 (2026-12-09). 그 뒤 설계·개발·첫 배포까지 끝남 (전체 진행은 [../진행기록.md](../진행기록.md), 저장소 맨 위 [README](../../README.md))
- 서비스 이름: MealRoutine (로고 [design/brand/mealroutine/](design/brand/mealroutine/))
- 눌러 볼 수 있는 결과물
  - 서비스(v1.1, 회원가입 또는 체험판): https://mealroutine.onrender.com
  - 랜딩페이지(홍보 첫 화면): https://mealroutine.pages.dev
  - 프로토타입(화면 시제품, 처음 상태부터): https://mealroutine-prototype.pages.dev/?scenario=first
  - 흐름 발표 화면: https://mealroutine-prototype.pages.dev/flow-script.html

## 1. 지금 확정된 것 (한 줄씩 요약)

| 칸 | 확정 내용 |
|---|---------|
| 고객 | 음식에 쓰는 돈과 음식 자체를 아끼려고 **도시락을 싸는 사람**. 밀프렙(여러 끼를 한 번에)은 출발점이 아니라 도착점 |
| 킹핀 문제 | 만들어 둔 도시락 중 먹지 못한 끼니가 생기고, 이 일이 되풀이되면 도시락 싸기를 쉬거나 그만두게 됨 |
| 근본 원인 | (1) 내 재료·입맛·먹을 끼니 수에 맞춰 한 판을 짜고 나눠 담는 나만의 기준이 없음 / (2) 보조: 도시락 싸기를 함께하며 서로 붙잡아 줄 사람이나 장치가 없음 |
| 방향성 | 한 판을 짜고 나눠 담을 때 "이만하면 나한테 딱 맞다"고 믿을 수 있는 든든함 |
| 솔루션 (숫자는 후보 번호) | ① 판 짜기: 24 달력 + 6 판 끝 묻기 / ② 맛 바꾸기: 11 소스 변주, 14 같은 재료 다른 한 끼 / ③ 보관: 2 메뉴별 보관 방법 / (2) 함께하기: 완주 챌린지 |
| 수익 | 사용자는 늘 무료. 브랜드 후원 완주 챌린지(주) + 도시락 용품 회사 프로모션(덤). 숫자는 모두 가정 |
| 지표 | 소비 완료율(먹은 끼니 ÷ 만든 끼니, 매 끼니 체크) + 짝 지표 한 번에 만드는 끼니 수 + 이어 하기(기본 7일) |
| 첫 버전 범위 | 꼭 넣을 기능(Must) 30개(조건부 2개 포함), 유저스토리 56개, 출시 약 12주차. 인공지능 기능 0개. 숫자는 모두 가정 |
| 화면 | 아래 탭 4개(오늘·이번 판·돌아보기·내 정보), 화면 24개(첫 버전 20·조건부 2·다음 버전 2) |

## 2. 먼저 읽을 문서 (확정 문서 8개 + 설계로 넘길 문서 4개)

| 순서 | 문서 | 담긴 것 |
|-----|-----|-------|
| 1 | [define/MVP정의.md](define/MVP정의.md) | 무엇을 만들고 누구에게 먼저 시험하는지 |
| 2 | [define/고객분석.md](define/고객분석.md) | 고객 계단 (한 끼씩 → 가끔 여러 끼 → 한 판), 실제 6명 위치 |
| 3 | [define/문제가설.md](define/문제가설.md) | 현상 문제와 근본 원인, 지난 P1 ~ P4가 간 자리 |
| 4 | [think/킹핀문제.md](think/킹핀문제.md) | 킹핀 논리 나무, 이어짐마다 원문 근거, 논리 검사, 재검토 경위 |
| 5 | [think/문제해결방향성.md](think/문제해결방향성.md) | 방향성 문장과 고른 까닭 |
| 6 | [think/핵심솔루션.md](think/핵심솔루션.md) | 원인과 솔루션 대응표, 판 짜기 솔루션 선정(0-1장), 솔루션별 설명 |
| 7 | [define/비즈니스가치.md](define/비즈니스가치.md) | 고객 가치·회사 가치와 지표, 지표가 거꾸로 움직이는 길 |
| 8 | [think/비즈니스모델.md](think/비즈니스모델.md) | 린 캔버스(한 장짜리 사업 설계도), 수익 구조와 손익 가정 |
| 9 | [think/es/이벤트스토밍정리.md](think/es/이벤트스토밍정리.md) | 서비스 안에서 일어나는 일을 시간 순서로 늘어놓은 것, 사용 흐름 10개 (그림은 `es/*.puml`) |
| 10 | [design/PRD.md](design/PRD.md) | 제품 요구사항 문서(PRD: 무엇을 왜 만드는지 팀이 맞추는 문서). 기능별 우선순위, 품질 기준, 출시 차례 |
| 11 | [design/userstory.md](design/userstory.md) | 사용자 이야기 56개, 품질 기준 12개, 개발 묶음(스프린트) 6개 |
| 12 | [design/uiux/uiux.md](design/uiux/uiux.md) | 화면 24개 명세, 확인 필요 목록. 색·글꼴은 [design/uiux/style-guide.md](design/uiux/style-guide.md) |

## 3. 근거 자료 (필요할 때만)

| 묶음 | 문서 |
|-----|-----|
| 인터뷰 원문 (가장 중요한 근거) | [define/문제검증인터뷰결과-실제.md](define/문제검증인터뷰결과-실제.md), [define/고객경험인터뷰결과-실제.md](define/고객경험인터뷰결과-실제.md) |
| 인터뷰 취합 (실제 + 가상) | [define/문제검증인터뷰결과취합.md](define/문제검증인터뷰결과취합.md), [define/고객경험인터뷰결과취합.md](define/고객경험인터뷰결과취합.md), [define/문제검증인터뷰결과.md](define/문제검증인터뷰결과.md), [define/고객경험인터뷰결과.md](define/고객경험인터뷰결과.md) |
| 인터뷰 질문지 | [define/문제검증인터뷰지.md](define/문제검증인터뷰지.md), [define/고객경험인터뷰지.md](define/고객경험인터뷰지.md), [think/솔루션검증인터뷰_{대상자명}_{수행일}.docx](think/솔루션검증인터뷰_%7B대상자명%7D_%7B수행일%7D.docx)(솔루션 검증, 사용자 팀 샘플 양식) |
| 시장·관찰·체험 | [define/시장조사.md](define/시장조사.md), [define/관찰결과.md](define/관찰결과.md), [define/체험결과.md](define/체험결과.md) |
| 고객 여정 | [define/고객경험단계.md](define/고객경험단계.md), [define/유저저니맵.md](define/유저저니맵.md) (+ .pptx, .svg) |
| 페르소나 | [define/페르소나.pptx](define/페르소나.pptx), [define/페르소나_PPT스크립트.md](define/페르소나_PPT스크립트.md)(페르소나 글 원본), [define/images/](define/images/) |
| 솔루션 고른 과정 (요약은 [결정 기록 05](../결정기록/05-핵심솔루션.md)) | [think/솔루션탐색.md](think/솔루션탐색.md)(아이디어 65개) → [think/솔루션후보.md](think/솔루션후보.md)(후보 26개) → [think/솔루션평가.md](think/솔루션평가.md)(투표) |
| 발표자료 | [think/서비스기획서.pdf](think/서비스기획서.pdf)(사용자 팀 확정본) |
| 그림 원본 | [think/린캔버스.html](think/린캔버스.html) → [think/린캔버스.png](think/린캔버스.png), [think/솔루션우선순위평가.svg](think/솔루션우선순위평가.svg) |
| 이벤트 스토밍 과정 | [think/es/](think/es/)의 리뷰기록, 피그잼보드메모(사용자 팀 보드 쪽지), 보드범위판단 |
| PRD·유저스토리 검토 | [design/PRD-리뷰기록.md](design/PRD-리뷰기록.md), [design/userstory-리뷰기록.md](design/userstory-리뷰기록.md), [design/사용자팀결정-20261212-기획반영.md](design/사용자팀결정-20261212-기획반영.md) |
| 화면 참고 자료 | [design/uiux/references/](design/uiux/references/)(팔레트, 사용자 팀 캔버스 초안, 레퍼런스분석.md. 참고 앱 화면 그림은 지움) |
| 프로토타입 | [design/uiux/prototype/](design/uiux/prototype/)(화면 24개, 흐름 발표 화면, 캡처, 개발기록.md). 다시 올리는 법은 같은 폴더 README.md |
| 홈페이지(랜딩) | [design/landing/](design/landing/)(원본, 빌드·배포 방법 README.md, 배포.md). 버튼 누른 수 기록 표는 저장소 맨 위 `supabase/` |
| 이름·로고 | [design/brand/mealroutine/](design/brand/mealroutine/)(확정 로고 파일, 고른 기준, 쓰는 법) |

## 4. 지난 판으로 남아 있어 다시 손봐야 하는 것
- [think/린캔버스.png](think/린캔버스.png): 문제·고객·지표 칸이 2026-12-07 이전 내용. `린캔버스.html`을 고쳐 다시 그려야 함
- [think/서비스기획서.pdf](think/서비스기획서.pdf): 킹핀 P4(보관) 시절 내용. 숫자도 비즈니스모델.md 4판과 다름
- [define/페르소나.pptx](define/페르소나.pptx)·`유저저니맵.pptx`: 고객 범위를 넓히기 전에 만든 것
- [design/PRD.md](design/PRD.md): 유저스토리 검토에서 나온 고칠 점 9곳(`userstory-리뷰기록.md`의 PRD에서 고칠 것)을 아직 넣지 않음
- 프로토타입: 보관 안내 문구와 레시피·재료는 공식 자료 확인 전 자리표시 글. 글꼴 200%일 때 버튼 위치,  
  17 판 결과 화면 버튼 글자 등 남은 손볼 곳은 [design/uiux/uiux.md](design/uiux/uiux.md) 확인 필요 목록에 있음

## 5. 남은 결정 (기획)

개발·운영까지 포함한 전체 남은 일은 [문서 안내](../README.md) "지금 남은 결정과 일"에 있음.

1. 원문끼리 맞지 않는 4건(F 버림, D 칸, D "분위기", A 쉼 기간)과 약속 날 버림의 종류를 진행자에게 확인할지
2. 이벤트 스토밍 결정 11건, PRD 결정 4건, 유저스토리 결정 2건(알림 광고성 법률 검토,  
   조건부 기능 미룸): 모두 피오 추천 기본값으로 둔 채 승인됨. 다시 볼지
3. 솔루션 검증 인터뷰: 설문지([think/솔루션검증인터뷰_{대상자명}_{수행일}.docx](think/솔루션검증인터뷰_%7B대상자명%7D_%7B수행일%7D.docx))만 준비됨. 자리표시 칸을 채우고 진행할지
