-- 로컬 PostgreSQL 첫 기동 때 한 번만 실행됨 (볼륨이 비어 있을 때)
-- 운영 DB `prep`은 POSTGRES_DB 값으로 이미 만들어짐. 여기서는 시험 DB만 더함 (dev-plan 3장, HL 6.3)
-- 스키마 `prep`과 표는 만들지 않음 → Alembic 첫 판(prep-service-schema.md 블록 0 ~ 8)이 만듦
-- 소유자는 접속한 사용자(POSTGRES_USER)
CREATE DATABASE prep_test;
