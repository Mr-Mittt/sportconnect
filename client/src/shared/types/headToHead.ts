import type { StatsPlayer } from './statistics';

// CLIENT-SESSION-56: the head-to-head read API (SESSION-76), typed 1:1 against modules/session/session-api/.../dto/
// {HeadToHeadRecordDto, HeadToHeadOpponentsResponse, HeadToHeadPairsResponse}.java; the rules are section 9.7 of
// documentation/md/STATISTICS_JSONB_REFERENCE.md. The two single reads (a player against a player, a pair against a pair) are not typed here:
// the lists below carry the same numbers and no screen asks for the single ones.

/** A result from the side of the player whose row is read. `draws` is `null` in a sport that keeps no draws. */
export interface HeadToHeadRecord {
  wins: number;
  losses: number;
  draws: number | null;
  /** wins + losses + draws. */
  games: number;
}

/** One opponent and the player's result against them. */
export interface HeadToHeadOpponent {
  opponent: StatsPlayer;
  record: HeadToHeadRecord;
}

/**
 * `GET .../h2h/members/{userId}/opponents?page=&size=`: the player against every opponent they have faced (all games of one or two players a
 * side), most games first. An empty list is an answer, not an error (no games, or the sport's statistics are off).
 */
export interface HeadToHeadOpponentsResponse {
  sportId: number;
  player: StatsPlayer;
  items: HeadToHeadOpponent[];
  /** How many opponents the player has in all (the list is one page of them). */
  total: number;
}

/** One opposing pair (two players) and the result of the player and their partner against it. */
export interface HeadToHeadPair {
  opposing: StatsPlayer[];
  record: HeadToHeadRecord;
}

/**
 * `GET .../h2h/members/{userId}/partners/{partnerId}/pairs?page=&size=`: the player and a partner against every opposing pair (doubles).
 * `capped` is true when the player's row holds its limit of 1,000 pair entries: the least recently played ones may be missing.
 */
export interface HeadToHeadPairsResponse {
  sportId: number;
  player: StatsPlayer;
  partner: StatsPlayer;
  items: HeadToHeadPair[];
  total: number;
  capped: boolean;
}
