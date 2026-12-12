import { describe, expect, it } from 'vitest';
import { deadlineIso, endOfMonthVietnam, vietnamToday } from './fundDeadline';

describe('fundDeadline (CLIENT-GROUP-FUND-2)', () => {
  it('reads today in Vietnam, which is already tomorrow late in the evening UTC', () => {
    expect(vietnamToday(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01');
    expect(vietnamToday(new Date('2026-12-10T05:00:00Z'))).toBe('2026-12-10');
  });

  it('defaults to the last day of the month in Vietnam, leap years included', () => {
    expect(endOfMonthVietnam(new Date('2026-12-10T05:00:00Z'))).toBe('2026-12-31');
    expect(endOfMonthVietnam(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-31');
    expect(endOfMonthVietnam(new Date('2028-02-10T05:00:00Z'))).toBe('2028-02-29');
  });

  it('turns a chosen day into the last millisecond of that day in Vietnam', () => {
    expect(deadlineIso('2026-12-31')).toBe('2026-12-31T16:59:59.999Z');
  });
});
