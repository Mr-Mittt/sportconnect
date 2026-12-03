import { describe, expect, it } from 'vitest';
import { addDays, daysCovered, formatSeasonDay, formatSeasonRange, formatSessionSpan, seasonEndLimit } from './seasonDates';

describe('seasonDates', () => {
  it('shows a local date as written, whatever the browser zone is', () => {
    expect(formatSeasonDay('2026-11-01', 'en')).toBe('Nov 1');
    expect(formatSeasonDay('2026-11-30', 'en', true)).toBe('Nov 30, 2026');
    expect(formatSeasonDay('2026-12-01', 'en')).toBe('Dec 1');
  });

  it('formats a range with the year once, on the last day, unless the years differ', () => {
    expect(formatSeasonRange('2026-11-01', '2026-11-30', 'en')).toBe('Nov 1 – Nov 30, 2026');
    expect(formatSeasonRange('2026-12-20', '2027-01-10', 'en')).toBe('Dec 20, 2026 – Jan 10, 2027');
  });

  it('counts the days both included, and 0 for a missing date or an end before the start', () => {
    expect(daysCovered('2026-11-01', '2026-11-30')).toBe(30);
    expect(daysCovered('2026-11-01', '2026-11-01')).toBe(1);
    expect(daysCovered('2026-12-01', '2027-01-01')).toBe(32);
    expect(daysCovered('', '2026-11-01')).toBe(0);
    expect(daysCovered('2026-11-05', '2026-11-01')).toBe(0);
  });

  it('adds days across a month and a year, and the end limit counts both ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(seasonEndLimit('2026-12-02', 31)).toBe('2027-01-01'); // 31 days: 2 Dec to 1 Jan
    expect(daysCovered('2026-12-02', seasonEndLimit('2026-12-02', 31))).toBe(31);
    expect(seasonEndLimit('2026-12-02', 1)).toBe('2026-12-02');
  });

  it('shows a session as its start and the time it ends, with the end date only when it ends on another day', () => {
    const start = new Date(2026, 10, 21, 8, 0);
    expect(formatSessionSpan(start.toISOString(), new Date(2026, 10, 21, 10, 0).toISOString())).toBe('Nov 21, 08:00 – 10:00');
    expect(formatSessionSpan(new Date(2026, 10, 30, 23, 0).toISOString(), new Date(2026, 11, 1, 1, 0).toISOString())).toBe('Nov 30, 23:00 – Dec 1, 01:00');
  });
});
