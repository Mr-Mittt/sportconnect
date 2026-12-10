-- B29 (owner design 2026-12-09, modules/social/group-impl/docs/GROUP_FUND_DESIGN.md): the group fund's two tables. Additive, nothing existing changes.
--
-- group_funds        one row per group, created by the first enable. `balance` is a stored number moved only by B30's verified tasks
--                    (an atomic `balance = balance + delta` update in the same transaction as the status change); it starts at
--                    `opening_balance`, may go below zero, and is never recomputed here. `currency` is frozen at 'VND' for now.
--                    `enabled` only switches the actions off; disabling keeps the Treasurer, the balance and every task.
--                    A table, not columns on groups: it is written by its own calls and locked on its own, and the hot groups row stays untouched.
-- group_fund_tasks   the InFlow / OutFlow / direct-expense records (B30 writes them; B29 only moves and counts them). Rows are never deleted,
--                    they are money records, so there is no retention rule. `assignee_id` is NULL only for a direct expense.
--                    The last author action and the last assignee action are kept with their comments, no event log.
-- No foreign keys: group_id is in-domain but the group table is soft-deleted, and the user ids are cross-domain.
CREATE TABLE group_funds (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL,
    treasurer_id UUID NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    opening_balance BIGINT NOT NULL DEFAULT 0,
    balance BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_group_funds_group UNIQUE (group_id),
    CONSTRAINT chk_group_funds_currency CHECK (currency = 'VND'),
    CONSTRAINT chk_group_funds_opening CHECK (opening_balance BETWEEN 0 AND 1000000000000)
);

CREATE TABLE group_fund_tasks (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    kind VARCHAR(3) NOT NULL,
    author_id UUID NOT NULL,
    assignee_id UUID,
    amount BIGINT NOT NULL,
    message VARCHAR(500),
    deadline TIMESTAMPTZ,
    status VARCHAR(10) NOT NULL,
    author_action VARCHAR(10),
    author_comment VARCHAR(500),
    assignee_action VARCHAR(10),
    assignee_comment VARCHAR(500),
    is_direct BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_group_fund_tasks_kind CHECK (kind IN ('IN', 'OUT')),
    CONSTRAINT chk_group_fund_tasks_status CHECK (status IN ('OPEN', 'DONE', 'DECLINED', 'VERIFIED', 'CANCELLED')),
    CONSTRAINT chk_group_fund_tasks_amount CHECK (amount BETWEEN 1 AND 1000000000000),
    CONSTRAINT chk_group_fund_tasks_direct CHECK (NOT is_direct OR (status = 'VERIFIED' AND message IS NOT NULL AND message <> ''))
);

CREATE INDEX idx_group_fund_tasks_assignee_status ON group_fund_tasks (assignee_id, status);
CREATE INDEX idx_group_fund_tasks_author_status ON group_fund_tasks (author_id, status);
CREATE INDEX idx_group_fund_tasks_history ON group_fund_tasks (group_id, verified_at DESC) WHERE status = 'VERIFIED';
