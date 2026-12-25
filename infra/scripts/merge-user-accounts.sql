-- Merge one SportConnect user (OLD) into another (NEW): every row that belongs to OLD is moved to NEW,
-- then OLD is deactivated.
--
--   psql -v old=<old-user-uuid> -v new=<new-user-uuid>              -f merge-user-accounts.sql   # DRY RUN: does everything, then ROLLBACK
--   psql -v old=<old-user-uuid> -v new=<new-user-uuid> -v apply=on  -f merge-user-accounts.sql   # for real: COMMIT
--
-- The ids are `users.id` (the Keycloak `sub`). One transaction; any error rolls everything back.
-- Always run the DRY RUN first and read the NOTICE lines: they are the plan.
--
-- WHAT IT DOES
--   1. Checks both users exist, are different, and NEW is active.
--   2. Deletes the rows that tie OLD and NEW to each other (friendship, friend request, block), which would
--      otherwise become a user related to themself.
--   2b. In a group where BOTH users are members, NEW takes OLD's member number (NEW's own number row is deleted so OLD's
--      can move). A group where only one of them has a number: that number is simply moved or kept.
--   3. Finds EVERY uuid / uuid[] column in the public schema (so a column added later is covered) and moves the
--      values equal to OLD to NEW, one row at a time. When NEW already has the equivalent row (a unique key or
--      check refuses the move: same sport profile, same friend, same group membership, same like...), the
--      OLD row is DELETED and NEW's row is kept ("keep the new user's row"). Each move/drop is counted in a NOTICE.
--   4. Rewrites OLD's id inside documents: every jsonb / json / text / varchar value that contains it (player lists,
--      head-to-head maps keyed by user id, notification actors, outbox payloads, @mentions in content) gets the
--      text replaced by NEW's id. A value that contains BOTH ids is NOT rewritten (it would list one player twice or
--      collide two map keys): it is listed in a NOTICE so you can fix those rows by hand. A value whose rewrite is
--      refused by a unique key is left as it is and listed too.
--   5. Deactivates OLD (`users.is_active = false`). The `users` row itself stays.
--
-- NOT TOUCHED (by design)
--   * `users` (profile, email, phone, avatar: NEW keeps its own) and `user_sessions` (login state of OLD).
--   * Statistics are DERIVED and are not recomputed: a player who is in both accounts' games keeps the rows of step 4
--     as they are, and a stats row dropped as a duplicate (step 3) loses its history. After the merge ask for a recount
--     of the affected groups / seasons / sport statistics. Values that mention BOTH ids are listed, not rewritten.
--   * Other systems: Keycloak (disable the OLD user there, or it can sign in and reactivate itself through the
--     password-reactivation ticket), the chat service database (its caches are keyed by user id and are not
--     rewritten), the access-state cache (up to 60 s) and any object-store file (files stay where they are; only the
--     `media.owner_user_id` row moves).
--   * Conflict side effects worth a look afterwards: if OLD was a group's OWNER and NEW was already a plain MEMBER
--     of it, NEW's member row is kept (so the group's `created_by` becomes NEW but the member role stays MEMBER).
--
-- BEFORE A REAL RUN: take a backup (pg_dump) and note the two ids; this script cannot be undone once committed.

\set ON_ERROR_STOP on

\if :{?old}
\else
  \echo 'missing -v old=<uuid>'
  \quit
\endif
\if :{?new}
\else
  \echo 'missing -v new=<uuid>'
  \quit
\endif
\if :{?apply}
\else
  \set apply off
\endif

BEGIN;

SELECT set_config('merge.old', :'old', true), set_config('merge.new', :'new', true);

DO $merge$
DECLARE
    o uuid := current_setting('merge.old')::uuid;
    n uuid := current_setting('merge.new')::uuid;
    rec record;
    r record;
    moved bigint;
    dropped bigint;
    cnt bigint;
    total_moved bigint := 0;
    total_dropped bigint := 0;
    both_cnt bigint;
    skip_tables text[] := ARRAY['users', 'user_sessions', 'databasechangelog', 'databasechangeloglock'];
BEGIN
    IF o = n THEN
        RAISE EXCEPTION 'old and new are the same user';
    END IF;
    PERFORM 1 FROM users WHERE id = o;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'old user % does not exist', o;
    END IF;
    PERFORM 1 FROM users WHERE id = n AND is_active;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'new user % does not exist or is not active', n;
    END IF;
    -- hold both rows for the whole merge so nothing signs in or edits them half way
    PERFORM 1 FROM users WHERE id IN (o, n) FOR UPDATE;

    -- 2. rows between the two users themselves
    DELETE FROM friendships WHERE (user_id = o AND friend_id = n) OR (user_id = n AND friend_id = o);
    GET DIAGNOSTICS cnt = ROW_COUNT;
    RAISE NOTICE 'dropped % friendship row(s) between the two users', cnt;
    DELETE FROM friend_requests WHERE (sender_id = o AND receiver_id = n) OR (sender_id = n AND receiver_id = o);
    GET DIAGNOSTICS cnt = ROW_COUNT;
    RAISE NOTICE 'dropped % friend request(s) between the two users', cnt;
    DELETE FROM user_blocks WHERE (blocker_id = o AND blocked_id = n) OR (blocker_id = n AND blocked_id = o);
    GET DIAGNOSTICS cnt = ROW_COUNT;
    RAISE NOTICE 'dropped % block(s) between the two users', cnt;

    -- 2b. group member numbers: in a group where BOTH users are members, the person keeps the OLD number. NEW's number
    -- row is deleted here so that step 3 can move OLD's row to NEW without the (group, user) key refusing it. The group's
    -- counter is not touched, so the freed number is never handed out again.
    DELETE FROM group_member_numbers gn
    WHERE gn.user_id = n
      AND EXISTS (SELECT 1 FROM group_members go WHERE go.group_id = gn.group_id AND go.user_id = o)
      AND EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = gn.group_id AND gm.user_id = n)
      AND EXISTS (SELECT 1 FROM group_member_numbers oo WHERE oo.group_id = gn.group_id AND oo.user_id = o);
    GET DIAGNOSTICS cnt = ROW_COUNT;
    RAISE NOTICE 'group member numbers: NEW''s own number dropped in % group(s) where both are members (the old number moves to NEW in step 3)', cnt;

    -- 3. every uuid and uuid[] column of every base table
    FOR rec IN
        SELECT c.table_name AS t, c.column_name AS col, c.udt_name AS u
        FROM information_schema.columns c
        JOIN information_schema.tables tb
          ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public'
          AND c.udt_name IN ('uuid', '_uuid')
          AND NOT (c.table_name = ANY (skip_tables))
        ORDER BY c.table_name, c.column_name
    LOOP
        moved := 0;
        dropped := 0;
        IF rec.u = '_uuid' THEN
            EXECUTE format('UPDATE %I SET %I = array_replace(%I, $1, $2) WHERE $1 = ANY (%I)', rec.t, rec.col, rec.col, rec.col)
                USING o, n;
            GET DIAGNOSTICS moved = ROW_COUNT;
        ELSE
            FOR r IN EXECUTE format('SELECT ctid AS row_id FROM %I WHERE %I = $1', rec.t, rec.col) USING o
            LOOP
                BEGIN
                    EXECUTE format('UPDATE %I SET %I = $1 WHERE ctid = $2', rec.t, rec.col) USING n, r.row_id;
                    moved := moved + 1;
                EXCEPTION WHEN unique_violation OR check_violation THEN
                    -- NEW already has the equivalent row: keep it, drop OLD's
                    EXECUTE format('DELETE FROM %I WHERE ctid = $1', rec.t) USING r.row_id;
                    dropped := dropped + 1;
                END;
            END LOOP;
        END IF;
        IF moved > 0 OR dropped > 0 THEN
            RAISE NOTICE '%.%: % moved, % dropped (new user already had it)', rec.t, rec.col, moved, dropped;
        END IF;
        total_moved := total_moved + moved;
        total_dropped := total_dropped + dropped;
    END LOOP;
    RAISE NOTICE 'TOTAL: % row(s) moved, % duplicate row(s) dropped', total_moved, total_dropped;

    -- 4. ids embedded in documents and text
    FOR rec IN
        SELECT c.table_name AS t, c.column_name AS col, c.data_type AS dt
        FROM information_schema.columns c
        JOIN information_schema.tables tb
          ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public'
          AND c.data_type IN ('jsonb', 'json', 'text', 'character varying')
          AND NOT (c.table_name = ANY (skip_tables))
        ORDER BY c.table_name, c.column_name
    LOOP
        moved := 0;
        dropped := 0;  -- here: left unchanged because a unique key refused the rewrite
        both_cnt := 0;     -- here: left unchanged because the value mentions both users
        FOR r IN EXECUTE format('SELECT ctid AS row_id, (%I::text LIKE $2) AS has_new FROM %I WHERE %I::text LIKE $1',
                                rec.col, rec.t, rec.col) USING '%' || o::text || '%', '%' || n::text || '%'
        LOOP
            IF r.has_new THEN
                both_cnt := both_cnt + 1;
                CONTINUE;
            END IF;
            BEGIN
                IF rec.dt = 'jsonb' THEN
                    EXECUTE format('UPDATE %I SET %I = replace(%I::text, $1, $2)::jsonb WHERE ctid = $3', rec.t, rec.col, rec.col)
                        USING o::text, n::text, r.row_id;
                ELSIF rec.dt = 'json' THEN
                    EXECUTE format('UPDATE %I SET %I = replace(%I::text, $1, $2)::json WHERE ctid = $3', rec.t, rec.col, rec.col)
                        USING o::text, n::text, r.row_id;
                ELSE
                    EXECUTE format('UPDATE %I SET %I = replace(%I, $1, $2) WHERE ctid = $3', rec.t, rec.col, rec.col)
                        USING o::text, n::text, r.row_id;
                END IF;
                moved := moved + 1;
            EXCEPTION WHEN unique_violation OR check_violation THEN
                dropped := dropped + 1;
            END;
        END LOOP;
        IF moved > 0 THEN
            RAISE NOTICE 'embedded id rewritten in %.%: % value(s)', rec.t, rec.col, moved;
        END IF;
        IF both_cnt > 0 THEN
            RAISE NOTICE 'NEEDS A LOOK (mentions BOTH users, left as it is): %.% in % row(s)', rec.t, rec.col, both_cnt;
        END IF;
        IF dropped > 0 THEN
            RAISE NOTICE 'NEEDS A LOOK (rewrite refused by a constraint, left as it is): %.% in % row(s)', rec.t, rec.col, dropped;
        END IF;
    END LOOP;

    -- 5. the old account can no longer be used
    UPDATE users SET is_active = false, updated_at = now() WHERE id = o;
    RAISE NOTICE 'old user % deactivated', o;
END
$merge$;

\if :apply
  COMMIT;
  \echo 'COMMITTED: the old user is merged into the new one.'
\else
  ROLLBACK;
  \echo 'DRY RUN: rolled back, nothing changed. Add -v apply=on to commit.'
\endif
