-- CLIENT-GROUP-FUND-2 (B30 follow-up, owner 2026-12-11):
-- 1. a member's own contribution is a third task kind (the member authors it, the Treasurer is the assignee), so `kind` must hold 'CONTRIBUTION';
-- 2. a declined task the author accepts now ends CANCELLED (no money moved), not VERIFIED with author_action ACCEPTED: every VERIFIED task is
--    then a counted one and the history needs no filter. Existing ACCEPTED rows are converted; their verified_at stays as the closing time.
ALTER TABLE group_fund_tasks DROP CONSTRAINT chk_group_fund_tasks_kind;
ALTER TABLE group_fund_tasks ALTER COLUMN kind TYPE VARCHAR(12);
ALTER TABLE group_fund_tasks ADD CONSTRAINT chk_group_fund_tasks_kind CHECK (kind IN ('IN', 'OUT', 'CONTRIBUTION'));

UPDATE group_fund_tasks SET status = 'CANCELLED' WHERE status = 'VERIFIED' AND author_action = 'ACCEPTED';
