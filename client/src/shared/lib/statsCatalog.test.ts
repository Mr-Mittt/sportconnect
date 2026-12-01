import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRecordSchema } from '@/features/session/recordSchema';
import badmintonRecordSchema from '@/features/session/recordSchema/badminton-record-schema-v1.json';
import catalog from '@/features/session/recordSchema/record-ui-v1.json';
import { columnsFor, isSingleOnlyStat, STAT_IDS, STAT_KEYS, statColumnLabel } from './statsCatalog';

const scoreboard = catalog.COMPETITIVE.scoreboard as {
  columns: string[];
  singleOnly?: string[];
  historyOnly?: string[];
};

describe('statsCatalog (CLIENT-SESSION-61)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('lists the nine catalog stats with unique ids, `sessions` being the ninth (id 9, the number the server uses)', () => {
    expect(STAT_KEYS).toHaveLength(9);
    expect(new Set(STAT_KEYS).size).toBe(9);
    expect(STAT_IDS.sessions).toBe(9);
    // every stat has an id, and every id is distinct
    for (const key of STAT_KEYS) expect(STAT_IDS[key]).toBeGreaterThan(0);
    expect(new Set(STAT_KEYS.map((key) => STAT_IDS[key])).size).toBe(STAT_KEYS.length);
  });

  it('marks `sessions` as single-only, and it is a subset of the catalog columns', () => {
    expect(scoreboard.singleOnly).toEqual(['sessions']);
    for (const key of scoreboard.singleOnly ?? []) expect(STAT_KEYS).toContain(key);
    expect(isSingleOnlyStat('sessions')).toBe(true);
    for (const key of STAT_KEYS.filter((column) => column !== 'sessions'))
      expect(isSingleOnlyStat(key)).toBe(false);
    expect(isSingleOnlyStat('unknownStat')).toBe(false);
  });

  it('keeps every column for a player, in the list’s own order', () => {
    expect(columnsFor(['sessions', 'games', 'wins'], 'player')).toEqual([
      'sessions',
      'games',
      'wins',
    ]);
  });

  it('drops the single-only stats for a combo (a pair, a partner or a team), keeping the order', () => {
    expect(columnsFor(['games', 'sessions', 'wins', 'winRate'], 'combo')).toEqual([
      'games',
      'wins',
      'winRate',
    ]);
    expect(columnsFor(['sessions'], 'combo')).toEqual([]);
    expect(columnsFor([], 'combo')).toEqual([]);
  });

  it('returns a new list and never changes the one it was given', () => {
    const columns = ['games', 'sessions'];
    const result = columnsFor(columns, 'player');
    expect(result).not.toBe(columns);
    columnsFor(columns, 'combo');
    expect(columns).toEqual(['games', 'sessions']);
  });

  it('has an English and a Vietnamese label for every catalog stat, the key itself for an unknown one', async () => {
    for (const key of STAT_KEYS) expect(statColumnLabel(key)).not.toBe(key);
    expect(statColumnLabel('sessions')).toBe('Sessions');
    expect(statColumnLabel('winRate')).toBe('Win rate');
    expect(statColumnLabel('unknownStat')).toBe('unknownStat');

    await i18next.changeLanguage('vi');
    for (const key of STAT_KEYS) expect(statColumnLabel(key)).not.toBe(key);
    expect(statColumnLabel('sessions')).toBe('Số buổi');
  });

  it('a record schema that configures the `sessions` stat still reads (the admin editor accepts the config)', () => {
    const withConfig = JSON.parse(JSON.stringify(badmintonRecordSchema)) as {
      record: { scoreboard: Record<string, unknown> };
    };
    withConfig.record.scoreboard.config = {
      sessions: { when: ['joined', 'atLeast1Game'], combine: 'OR' },
    };

    expect(parseRecordSchema(withConfig)).not.toBeNull();
    expect(parseRecordSchema(withConfig)).toEqual(parseRecordSchema(badmintonRecordSchema));
  });
});
