import type { FittingSeason, Season, SeasonDefaults, SeasonSession } from './types';

/** A season as the server answers it, for tests and stories; `overrides` change what a test cares about. */
export function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 1,
    groupId: 7,
    sportId: 1,
    name: 'Autumn ladder',
    startAt: '2099-01-10T00:00:00.000Z',
    endAt: '2099-01-31T00:00:00.000Z',
    startDate: '2099-01-10',
    endDate: '2099-01-30',
    timezone: 'Asia/Ho_Chi_Minh',
    status: 'SCHEDULED',
    collectionMode: 'AUTO',
    inheritRanks: false,
    statsConfig: { columns: ['games', 'wins', 'winRate'], config: {} },
    rankingRule: {
      SINGLE: {
        sort: [
          { key: 'wins', dir: 'DESC' },
          { key: 'games', dir: 'ASC' },
        ],
        require: [{ key: 'games', op: '>=', value: 3 }],
      },
    },
    postId: '5001',
    createdBy: 'user-1',
    createdAt: '2026-12-01T00:00:00Z',
    cancelledAt: null,
    finalisedAt: null,
    linkedSessionCount: 0,
    unlinkedSessionCount: 0,
    likeCount: null,
    isLikedByCurrentUser: null,
    ...overrides,
  };
}

export const seasonDefaults: SeasonDefaults = {
  statsConfig: { columns: ['games', 'wins', 'losses', 'winRate'], config: {} },
  rankingRule: {
    SINGLE: { sort: [{ key: 'wins', dir: 'DESC' }], require: [] },
    PARTNER: {
      sort: [{ key: 'winRate', dir: 'DESC' }],
      require: [{ key: 'games', op: '>=', value: 5 }],
    },
  },
  timezone: 'Asia/Ho_Chi_Minh',
  today: '2026-12-02',
  maxDays: 31,
};

/** A session in a season as the server answers it. */
export function makeSeasonSession(overrides: Partial<SeasonSession> = {}): SeasonSession {
  return {
    sessionId: 501,
    title: 'Saturday doubles',
    scheduledStart: '2026-11-21T01:00:00Z',
    scheduledEndAt: '2026-11-21T03:00:00Z',
    status: 'COMPLETED',
    counted: true,
    ...overrides,
  };
}

/** A season a session fits, as the fitting read answers it. */
export function makeFittingSeason(overrides: Partial<FittingSeason> = {}): FittingSeason {
  return {
    seasonId: 1,
    name: 'November 2026',
    status: 'ONGOING',
    collectionMode: 'AUTO',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    timezone: 'Asia/Ho_Chi_Minh',
    inSeason: true,
    ...overrides,
  };
}
