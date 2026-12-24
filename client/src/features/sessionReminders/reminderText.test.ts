import i18next from 'i18next';
import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { formatSessionHeaderDateTime } from '@/shared/lib/startTime';
import { describeReminderPlace, describeReminderRule } from './reminderText';
import type { SessionReminder } from './types';

const t = i18next.getFixedT('en', 'session');

function reminder(overrides: Partial<SessionReminder> = {}): SessionReminder {
  return {
    id: 1,
    sportId: 5,
    areaType: 'LOCATION',
    locationId: 77,
    timeMode: 'WINDOW',
    zoneId: 'Asia/Ho_Chi_Minh',
    fromAt: '2026-12-25T11:00:00Z',
    toAt: '2026-12-25T13:00:00Z',
    createdAt: '2026-12-24T03:00:00Z',
    ...overrides,
  };
}

describe('describeReminderRule', () => {
  const from = formatSessionHeaderDateTime('2026-12-25T11:00:00Z');
  const to = formatSessionHeaderDateTime('2026-12-25T13:00:00Z');

  it('a window inside one day reads the day once, then the two times', () => {
    const start = new Date('2026-12-25T11:00:00Z');
    const end = new Date('2026-12-25T13:00:00Z');
    expect(describeReminderRule(reminder(), t)).toBe(
      `On ${format(start, 'EEE, MMM d')}, ${format(start, 'HH:mm')} – ${format(end, 'HH:mm')}`,
    );
  });

  it('a window over two days reads both ends in full', () => {
    const next = '2026-12-26T13:00:00Z';
    expect(describeReminderRule(reminder({ toAt: next }), t)).toBe(
      `From ${from} to ${formatSessionHeaderDateTime(next)}`,
    );
  });

  it('before reads only its end, never the start the server filled in', () => {
    expect(
      describeReminderRule(reminder({ timeMode: 'BEFORE', fromAt: '2026-12-24T03:00:00Z' }), t),
    ).toBe(`Before ${to}`);
  });

  it('after reads only its start, never the end the server filled in', () => {
    expect(
      describeReminderRule(reminder({ timeMode: 'AFTER', toAt: '2026-12-26T17:00:00Z' }), t),
    ).toBe(`After ${from}`);
  });
});

describe('describeReminderPlace', () => {
  it('names the venue, with a neutral placeholder until it is read', () => {
    expect(describeReminderPlace(reminder(), new Map([[77, 'Court A']]), null, t)).toBe('Court A');
    expect(describeReminderPlace(reminder(), new Map(), null, t)).toBe('…');
  });

  it('names the region of a region reminder, with its name when the profile has one', () => {
    const region = reminder({ areaType: 'PROFILE_REGION', locationId: null });
    expect(describeReminderPlace(region, new Map(), 'Hanoi', t)).toBe('Your region (Hanoi)');
    expect(describeReminderPlace(region, new Map(), null, t)).toBe('Your region');
  });
});
