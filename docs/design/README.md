# 설계 문서 목차

> 서버 구조·API·데이터를 어떻게 만들지 정한 문서. 개발자가 보는 문서라 개발 용어가 나옴  
> 처음이면 [high-level-architecture.md](high-level-architecture.md) 1 ~ 6장만 읽어도 전체 그림이 잡힘

| 궁금한 것 | 문서 |
|---------|-----|
| 전체 구조와 기술을 고른 까닭 (결정 23개는 13장) | [high-level-architecture.md](high-level-architecture.md) |
| 서비스가 무엇을 맡고 어떻게 이어지나 | [logical-architecture.md](logical-architecture.md), 그림 [logical-architecture.mmd](logical-architecture.mmd) |
| 어떤 클라우드 패턴을 왜 골랐나 | [pattern-definition.md](pattern-definition.md) |
| API 목록과 주고받는 값 | [경로 목록](sequence/api-path-list.md), [prep-service](api/prep-service-api.yaml), [recipe-service](api/recipe-service-api.yaml) |
| 요청이 처리되는 순서 | 서비스 사이 [sequence/outer/](sequence/outer/), 서비스 안 [sequence/inner/](sequence/inner/) |
| 데이터 표 | [prep-service](database/prep-service.md)([표 정의](database/prep-service-schema.md)), [recipe-service](database/recipe-service.md)([표 정의](database/recipe-service-schema.md)) |
| 캐시를 어디까지 쓰나 | [cache-db-design.md](database/cache-db-design.md) |
| 코드 구조와 폴더 배치 | [package-structure.md](class/package-structure.md), [구조를 고른 까닭](class/architecture-pattern-rationale.md), 클래스 그림 [class/](class/) |
| AI는 언제 넣나 (첫 버전 0개) | [ai-service-design.md](ai-service-design.md) |
| 사용자 팀이 정한 13가지 | [사용자팀결정-20261212.md](review/사용자팀결정-20261212.md) |
| 설계 검토에서 나온 의견 | [highlevel-리뷰기록.md](review/highlevel-리뷰기록.md) |

- 여기 설계는 v1.0(2026-12-12) 기준임. v1.1에서 바뀐 인증·챌린지·사진 구조는
  [dev-plan.md](../develop/dev-plan.md) 15장을 봄  
- AWS 운영 구성(ECS·RDS 등)은 설계만 있고 만들지 않음. 지금은 서버 1대에 docker compose로 돌림
