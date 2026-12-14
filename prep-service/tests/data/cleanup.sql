-- API 시험(Phase 3/Step 3)이 만든 줄 지우기 — 가디언
-- 실행: docker exec -i mealprep-postgres sh -c 'psql -U "$POSTGRES_USER" -d prep -v ON_ERROR_STOP=1' < prep-service/tests/data/cleanup.sql
-- 시험 회원 sub는 모두 `qa-` 접두어. 회원을 지우면 판·통·이력·결과·기준·일정·예약이 CASCADE로 지워짐
-- (알림 기록 → 예약 외래 키가 NO ACTION이라 알림 기록을 먼저 지움, B56-7 7번)
-- job_records(아침 작업 기록)는 여기서 되돌리지 않음: 시험 전 값을 저장해 두었다가 따로 되돌림

BEGIN;

DELETE FROM prep.notification_records
WHERE member_id IN (SELECT member_id FROM prep.members WHERE sub LIKE 'qa-%');
DELETE FROM prep.members WHERE sub LIKE 'qa-%';
DELETE FROM prep.idempotency_records WHERE owner_sub LIKE 'qa-%';
DELETE FROM prep.pending_cleanups WHERE sub LIKE 'qa-%';

COMMIT;

SELECT
    (SELECT count(*) FROM prep.members WHERE sub LIKE 'qa-%') AS qa_members,
    (SELECT count(*) FROM prep.idempotency_records WHERE owner_sub LIKE 'qa-%') AS qa_keys,
    (SELECT count(*) FROM prep.pending_cleanups WHERE sub LIKE 'qa-%') AS qa_cleanups;
