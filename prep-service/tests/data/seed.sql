-- API 시험(Phase 3/Step 3) 기본 자료 — 가디언
-- 실행: docker exec -i mealprep-postgres sh -c 'psql -U "$POSTGRES_USER" -d prep -v ON_ERROR_STOP=1' < prep-service/tests/data/seed.sql
--
-- 멱등: 개발 DB(prep)에는 다른 사람 자료가 있을 수 있어 TRUNCATE 대신 `qa-seed-` 회원만 지우고 다시 넣음
-- (회원을 지우면 판·통·이력·결과가 CASCADE로 함께 지워짐). 날짜는 모두 실행한 날(한국 날짜 D) 기준 상대값
--
-- 회원 2명 (API로는 만들 수 없는 "지난 날에 시작해 체크까지 한 판"을 만듦)
--   qa-seed-blank    : 진행 중 판, 먹을 날 D-4 ~ D-2, 시작 D-4 09:00 KST, 통 4개
--                      1 먹음(내 메뉴 "닭가슴살 볶음밥") · 2 못 먹음 · 3 안 정함 · 4 안 정함 (체크 누락 2통)
--                      → 처음 부른 P01이 시간 조건(D-1 00:00)으로 판을 마침, 확정 마감 D-1 08:00
--   qa-seed-norecord : 통 기록 전 판, 먹을 날 D-3 ~ D-2, 시작 D-3 09:00 KST (통 기록 없음 판)

BEGIN;

DELETE FROM prep.idempotency_records WHERE owner_sub LIKE 'qa-seed-%';
DELETE FROM prep.pending_cleanups WHERE sub LIKE 'qa-seed-%';
DELETE FROM prep.notification_records
WHERE member_id IN (SELECT member_id FROM prep.members WHERE sub LIKE 'qa-seed-%');
DELETE FROM prep.members WHERE sub LIKE 'qa-seed-%';

DO $$
DECLARE
    d date := (now() AT TIME ZONE 'Asia/Seoul')::date;
    v_member bigint;
    v_plan bigint;
    v_menu bigint;
BEGIN
    -- qa-seed-blank ------------------------------------------------------------
    INSERT INTO prep.members (sub, over14_confirmed, privacy_policy_version, agreed_at)
    VALUES ('qa-seed-blank', true, '2026-12-01', ((d - 4)::timestamp + time '09:00') AT TIME ZONE 'Asia/Seoul')
    RETURNING member_id INTO v_member;

    INSERT INTO prep.plans (member_id, status, meal_dates, confirmed_container_count, last_container_id,
                            suggested_container_count, kept_suggestion, guide_rule_no, release_no, rule_version,
                            continuation, started_at)
    VALUES (v_member, 'IN_PROGRESS', ARRAY[d - 4, d - 3, d - 2], 4, 4, 4, true, 1, 'v1.0', '2026.12-1', 'FIRST',
            ((d - 4)::timestamp + time '09:00') AT TIME ZONE 'Asia/Seoul')
    RETURNING plan_id INTO v_plan;

    INSERT INTO prep.my_menus (plan_id, name) VALUES (v_plan, '닭가슴살 볶음밥') RETURNING my_menu_id INTO v_menu;

    INSERT INTO prep.containers (plan_id, container_id, meal_day_order, status, menu_kind, menu_name, my_menu_id)
    VALUES (v_plan, 1, 1, 'EATEN', 'MY_MENU', '닭가슴살 볶음밥', v_menu),
           (v_plan, 2, 2, 'NOT_EATEN', NULL, NULL, NULL),
           (v_plan, 3, 3, 'UNDECIDED', NULL, NULL, NULL),
           (v_plan, 4, 3, 'UNDECIDED', NULL, NULL, NULL);

    INSERT INTO prep.container_status_histories (plan_id, container_id, before_status, after_status, method,
                                                 pressed_at, received_at)
    VALUES (v_plan, 1, 'UNDECIDED', 'EATEN', 'AT_THE_TIME',
            ((d - 4)::timestamp + time '12:30') AT TIME ZONE 'Asia/Seoul',
            ((d - 4)::timestamp + time '12:30:01') AT TIME ZONE 'Asia/Seoul'),
           (v_plan, 2, 'UNDECIDED', 'NOT_EATEN', 'AT_THE_TIME',
            ((d - 3)::timestamp + time '12:30') AT TIME ZONE 'Asia/Seoul',
            ((d - 3)::timestamp + time '12:30:01') AT TIME ZONE 'Asia/Seoul');

    -- qa-seed-norecord ---------------------------------------------------------
    INSERT INTO prep.members (sub, over14_confirmed, privacy_policy_version, agreed_at)
    VALUES ('qa-seed-norecord', true, '2026-12-01', ((d - 3)::timestamp + time '09:00') AT TIME ZONE 'Asia/Seoul')
    RETURNING member_id INTO v_member;

    INSERT INTO prep.plans (member_id, status, meal_dates, confirmed_container_count, last_container_id,
                            suggested_container_count, kept_suggestion, guide_rule_no, release_no, rule_version,
                            continuation, started_at)
    VALUES (v_member, 'BEFORE_RECORD', ARRAY[d - 3, d - 2], 3, 0, 3, true, 1, 'v1.0', '2026.12-1', 'FIRST',
            ((d - 3)::timestamp + time '09:00') AT TIME ZONE 'Asia/Seoul');
END $$;

COMMIT;
