import { afterAll, describe, expect, it } from 'vitest';
import { formatRelativeTime } from './relativeTime';

describe('formatRelativeTime', () => {
  const now = new Date('2026-07-06T12:00:00Z');
  const iso = (offsetMs: number) => new Date(now.getTime() - offsetMs).toISOString();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it('formats sub-minute as "just now"', () => {
    expect(formatRelativeTime(iso(30_000), now)).toBe('just now');
  });

  it('formats minutes, hours, and days in short units', () => {
    expect(formatRelativeTime(iso(5 * MINUTE), now)).toBe('5m ago');
    expect(formatRelativeTime(iso(2 * HOUR), now)).toBe('2h ago');
    expect(formatRelativeTime(iso(26 * HOUR), now)).toBe('1d ago');
  });
});

/**
 * C13 contract: the API writes every time as an instant ("...Z"). A string with a `Z` is that moment in every zone; the
 * same string with no zone is read as LOCAL time, so in UTC+7 it lands 7 hours earlier. This is the bug class (posts made
 * just now showing as 7h old) pinned in one place. It needs a non-UTC zone, which the test runner does not have by default,
 * so it sets one and is skipped where the runtime ignores a runtime TZ change.
 */
describe('formatRelativeTime and the time zone of the viewer', () => {
  const previousZone = process.env.TZ;
  // Set while the file is collected, not in beforeAll: `it.skipIf` below reads the zone at collection time.
  process.env.TZ = 'Asia/Ho_Chi_Minh';
  afterAll(() => {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  });

  const zoneApplied = () => new Date('2026-07-06T12:00:00').getTimezoneOffset() === -420;
  const now = new Date('2026-07-06T12:00:00Z');

  it.skipIf(!zoneApplied())('reads a time with Z as that moment, and the same time with no zone 7 hours earlier', () => {
    expect(formatRelativeTime('2026-07-06T11:59:30Z', now)).toBe('just now');
    expect(formatRelativeTime('2026-07-06T11:59:30', now)).toBe('7h ago');
  });
});
