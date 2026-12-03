import type {
  HeadToHeadOpponent,
  HeadToHeadOpponentsResponse,
  HeadToHeadPair,
  HeadToHeadPairsResponse,
  HeadToHeadRecord,
} from '@/shared/types/headToHead';
import { person } from './groupStatisticsTestData';

/** Test and story data for the head-to-head section (CLIENT-SESSION-56). */

export const record = (
  wins: number,
  losses: number,
  draws: number | null = null,
): HeadToHeadRecord => ({
  wins,
  losses,
  draws,
  games: wins + losses + (draws ?? 0),
});

export const opponent = (
  id: string,
  name: string | null,
  wins: number,
  losses: number,
  draws: number | null = null,
): HeadToHeadOpponent => ({ opponent: person(id, name), record: record(wins, losses, draws) });

export function opponentsPage(
  items: HeadToHeadOpponent[],
  overrides: Partial<HeadToHeadOpponentsResponse> = {},
): HeadToHeadOpponentsResponse {
  return {
    sportId: 1,
    player: person('u1', 'Bao Nguyen'),
    items,
    total: items.length,
    ...overrides,
  };
}

export const pair = (
  firstId: string,
  firstName: string,
  secondId: string,
  secondName: string,
  wins: number,
  losses: number,
  draws: number | null = null,
): HeadToHeadPair => ({
  opposing: [person(firstId, firstName), person(secondId, secondName)],
  record: record(wins, losses, draws),
});

export function pairsPage(
  items: HeadToHeadPair[],
  overrides: Partial<HeadToHeadPairsResponse> = {},
): HeadToHeadPairsResponse {
  return {
    sportId: 1,
    player: person('u1', 'Bao Nguyen'),
    partner: person('p1', 'Linh Tran'),
    items,
    total: items.length,
    capped: false,
    ...overrides,
  };
}

/** Twelve opponents, most games first: the shape of `design-reference-head-to-head.html`. */
export const TWELVE_OPPONENTS: HeadToHeadOpponent[] = [
  opponent('o1', 'Linh Tran', 7, 3),
  opponent('o2', 'Minh Khoa', 5, 4),
  opponent('o3', 'An Pham', 4, 4),
  opponent('o4', 'Hoa Vu', 6, 1),
  opponent('o5', 'Tuan Do', 2, 5),
  opponent('o6', 'Quang Ngo', 3, 3),
  opponent('o7', 'Phuc Le', 3, 2),
  opponent('o8', 'Nam Bui', 1, 4),
  opponent('o9', 'Khanh Ta', 2, 1),
  opponent('o10', 'Dung Ha', 1, 2),
  opponent('o11', 'Viet Tong', 2, 0),
  opponent('o12', 'Thu Huynh', 0, 2),
];
