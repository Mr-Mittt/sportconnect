import { describe, expect, it } from 'vitest';
import { historyEntry } from './fundTestData';
import { groupByDay } from './historyView';

describe('groupByDay (CLIENT-GROUP-FUND-2)', () => {
  it('cuts the entries into runs of one day in Vietnam, keeping the given order', () => {
    const groups = groupByDay([
      historyEntry({ id: 3, verifiedAt: '2026-12-10T17:30:00Z' }), // 11 Dec 00:30 in Vietnam
      historyEntry({ id: 2, verifiedAt: '2026-12-10T05:00:00Z' }),
      historyEntry({ id: 1, verifiedAt: '2026-12-10T01:00:00Z' }),
    ]);

    expect(groups.map((g) => g.entries.map((e) => e.id))).toEqual([[3], [2, 1]]);
  });

  it('gives no groups for no entries', () => {
    expect(groupByDay([])).toEqual([]);
  });
});
