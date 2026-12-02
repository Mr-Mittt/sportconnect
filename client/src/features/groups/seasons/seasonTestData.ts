import type { Season, SeasonDefaults } from './types';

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
    postId: 5001,
    createdBy: 'user-1',
    createdAt: '2026-12-01T00:00:00Z',
    cancelledAt: null,
    finalisedAt: null,
    linkedSessionCount: 0,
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
