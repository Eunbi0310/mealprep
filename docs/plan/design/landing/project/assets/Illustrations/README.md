# Illustrations

프로토타입 그림 5장 (800px JPG, /codex-image로 만듦). 음식은 실제 음식 색, 통·가방·바탕은 4색 톤.

| 파일 | 내용 | 랜딩에서 쓰는 곳 |
|---|---|---|
| g1-first.jpg | 반찬을 나눠 담은 도시락 통 4개 | 첫 화면 |
| g2-rest.jpg | 라임 뚜껑 통과 탁상 달력 | (쉬는 날 화면) |
| g3-empty.jpg | 빈 칸 3개인 도시락 가방 | 마지막 권유 |
| g4-result.jpg | 쌓인 통과 체크 표시 | 판 결과 |
| g5-class.jpg | 서로 다른 도시락 6개 | 함께하기 |

- 흰 바탕 그림이므로 연한 면 위에 놓을 때 `mix-blend-mode: multiply`를 씀

## 바탕을 뺀 그림 (랜딩 2판)

| 파일 | 내용 |
|---|---|
| g1-first.webp | G1 통 4개, 투명 바탕 |
| g3-empty.webp | G3 빈 가방, 투명 바탕 |
| g4-result.webp | G4 쌓인 통 + 체크, 투명 바탕 |
| g5-class-hd.webp | G5 도시락 여섯 개, 원본 크기 1536px (함께하기 구역용) |

- `docs/plan/design/landing/cutout.py`로 가장자리에 이어진 흰색만 지움 (그림 속 흰 밥은 남음)  
- 원본이 800px이라 화면에서 400px 넘게 키우면 흐려짐. 더 크게 쓰려면 그림을 새로 만들어야 함
