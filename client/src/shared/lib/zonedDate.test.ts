import { describe, expect, it } from 'vitest';
import { dateInZone, formatCalendarDate } from './zonedDate';

describe('zonedDate (CLIENT-SESSION-82)', () => {
  it('reads an instant as the calendar date of the zone, not the browser', () => {
    // 2026-12-09 20:00 UTC is already the 10th in Ho Chi Minh (UTC+7) and still the 9th in UTC
    expect(dateInZone('2026-12-09T20:00:00Z', 'Asia/Ho_Chi_Minh')).toBe('2026-12-10');
    expect(dateInZone('2026-12-09T20:00:00Z', 'UTC')).toBe('2026-12-09');
    expect(dateInZone(new Date('2026-12-09T20:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-09');
  });

  it('a null or unknown zone reads in UTC', () => {
    expect(dateInZone('2026-12-09T20:00:00Z', null)).toBe('2026-12-09');
    expect(dateInZone('2026-12-09T20:00:00Z', 'Not/AZone')).toBe('2026-12-09');
  });

  it('writes a date for the locale without shifting it', () => {
    expect(formatCalendarDate('2026-12-10', 'en')).toBe('Dec 10, 2026');
    expect(formatCalendarDate('2026-12-10', 'vi')).toContain('2026');
  });
});
