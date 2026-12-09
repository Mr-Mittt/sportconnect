-- B28: a group post's sport is the group's sport, stamped by the server (post-impl reads it through
-- GroupService.getGroupSportId when it writes a GROUP_POST, GROUP_BROADCAST or GROUP_SYSTEM post), no longer
-- whatever the client sent. The system posts (the welcome post, the group-session and season posts) were written with
-- no sport at all, so the group's Posts tab hid them under a sport pill.
--
-- This corrects the rows written before the rule: every group-typed post gets its group's sport, a NULL filled in and a
-- value a client sent that differs from the group's overwritten (owner decision, 2026-12-09). One statement, idempotent
-- (the IS DISTINCT FROM guard makes a second run touch nothing). It reads the groups table in SQL, once, with no foreign
-- key: the two domains stay separable. A group's sport is required on create and nothing changes it, so the stamped
-- value does not go stale today; a future ticket that lets a group change its sport must decide what happens to these.
-- Not undone by a rollback of the release: the old values of a mismatched post are not kept.
UPDATE posts p
SET sport_id = g.sport_id
FROM groups g
WHERE p.group_id = g.id
  AND p.post_type IN ('GROUP_POST', 'GROUP_BROADCAST', 'GROUP_SYSTEM')
  AND p.sport_id IS DISTINCT FROM g.sport_id;
