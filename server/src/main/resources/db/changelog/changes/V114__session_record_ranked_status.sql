-- SESSION-88: a record keeps its ranked-game status instead of deriving it on every read (SESSION-72).
--
--   is_ranked       true when the game was logged as a ranked game (prepared before or during play); false for a normal game,
--                   including a normal game that was later proposed. It is where an edit returns the game to
--                   (PREPARED for a game logged ranked, PROPOSED for a proposed normal game).
--   ranking_status  NORMAL    a normal game; counted as a normal game.
--                   PREPARED  a ranked game waiting for its players' confirmation (it may have no score yet); ignored by the
--                             statistics job.
--                   PROPOSED  a normal game proposed to become ranked, waiting for confirmation; counted as a normal game.
--                   VERIFIED  every named player confirmed the current content; counted as a ranked game when its score is
--                             valid, ignored otherwise.
--
-- ranking_requested_by / ranking_requested_at (V103) now mean "who prepared or proposed it, and when"; revision and
-- session_record_verifications keep their meaning (the table only records who confirmed which revision).
--
-- Backfill, from what V103 stored (a proposal is a row with ranking_requested_at):
--   no proposal                                                -> NORMAL, is_ranked false
--   a proposal                                                 -> PROPOSED, is_ranked false
--   ... whose first team has no first-slot score (a planned game of SESSION-72)
--                                                              -> PREPARED, is_ranked true
--   ... confirmed on the current revision by as many players as the record names
--                                                              -> VERIFIED
-- Approximation, on purpose: SQL cannot read the sport's score rules, so "has a score" means "the first slot of the first team
-- is not null". The statistics engine does not rely on it: it counts a VERIFIED game as ranked only when its record reads as
-- rankable.

ALTER TABLE session_records ADD COLUMN is_ranked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE session_records ADD COLUMN ranking_status VARCHAR(16) NOT NULL DEFAULT 'NORMAL';

UPDATE session_records SET ranking_status = 'PROPOSED' WHERE ranking_requested_at IS NOT NULL;

UPDATE session_records
   SET ranking_status = 'PREPARED', is_ranked = TRUE
 WHERE ranking_status = 'PROPOSED'
   AND (data #>> '{teams,0,scores,0}') IS NULL;

UPDATE session_records r
   SET ranking_status = 'VERIFIED'
 WHERE r.ranking_status = 'PROPOSED'
   AND jsonb_array_length(jsonb_path_query_array(r.data, '$.teams[*].players[*]')) > 0
   AND (SELECT count(*) FROM session_record_verifications v WHERE v.record_id = r.id AND v.revision = r.revision)
       >= jsonb_array_length(jsonb_path_query_array(r.data, '$.teams[*].players[*]'));
