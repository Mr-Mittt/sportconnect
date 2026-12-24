import { describe, expect, it } from 'vitest';
import type { Location } from '@/shared/types/location';
import {
  followFromDay,
  buildReminderPayload,
  validateReminderForm,
  type ReminderFormValues,
} from './reminderForm';

const NOW = new Date('2026-12-24T10:00');

const venue: Location = {
  id: 77,
  sportId: 5,
  sportName: 'Football',
  name: 'Court A',
  address: null,
  latitude: null,
  longitude: null,
  sourceMapsUrl: null,
  claimedByVendorId: null,
  createdBy: 'user-1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function values(overrides: Partial<ReminderFormValues> = {}): ReminderFormValues {
  return {
    sportId: 5,
    area: 'LOCATION',
    location: venue,
    timeMode: 'WINDOW',
    from: '2026-12-25T18:00',
    to: '2026-12-25T20:00',
    ...overrides,
  };
}

describe('validateReminderForm', () => {
  it('accepts a complete window', () => {
    expect(validateReminderForm(values(), NOW)).toEqual([]);
  });

  it('needs a sport, and a venue only for a venue reminder', () => {
    expect(validateReminderForm(values({ sportId: null }), NOW)).toEqual(['sport']);
    expect(validateReminderForm(values({ location: null }), NOW)).toEqual(['location']);
    expect(validateReminderForm(values({ area: 'PROFILE_REGION', location: null }), NOW)).toEqual(
      [],
    );
  });

  it('a window needs both ends, the end after the start, and at most 25 hours', () => {
    expect(validateReminderForm(values({ from: '' }), NOW)).toEqual(['from']);
    expect(validateReminderForm(values({ to: '' }), NOW)).toEqual(['to']);
    expect(validateReminderForm(values({ to: '2026-12-25T18:00' }), NOW)).toEqual(['order']);
    expect(validateReminderForm(values({ to: '2026-12-25T17:00' }), NOW)).toEqual(['order']);
    expect(
      validateReminderForm(values({ from: '2026-12-25T18:00', to: '2026-12-26T19:00' }), NOW),
    ).toEqual([]);
    expect(
      validateReminderForm(values({ from: '2026-12-25T18:00', to: '2026-12-26T19:01' }), NOW),
    ).toEqual(['tooLong']);
  });

  it('a window that is already over is refused', () => {
    expect(
      validateReminderForm(values({ from: '2026-12-24T07:00', to: '2026-12-24T09:00' }), NOW),
    ).toEqual(['past']);
    expect(
      validateReminderForm(values({ from: '2026-12-24T09:00', to: '2026-12-24T12:00' }), NOW),
    ).toEqual([]);
  });

  it('before needs its time, in the future and at most 90 days ahead', () => {
    const before = (to: string) => values({ timeMode: 'BEFORE', from: '', to });
    expect(validateReminderForm(before(''), NOW)).toEqual(['to']);
    expect(validateReminderForm(before('2026-12-24T09:59'), NOW)).toEqual(['past']);
    expect(validateReminderForm(before('2026-12-24T11:00'), NOW)).toEqual([]);
    expect(validateReminderForm(before('2027-03-24T10:00'), NOW)).toEqual([]);
    expect(validateReminderForm(before('2027-03-24T10:01'), NOW)).toEqual(['tooFar']);
  });

  it('after needs its time, and its day (it runs to the end of that day) must not be over', () => {
    const after = (from: string) => values({ timeMode: 'AFTER', from, to: '' });
    expect(validateReminderForm(after(''), NOW)).toEqual(['from']);
    expect(validateReminderForm(after('2026-12-23T23:00'), NOW)).toEqual(['past']);
    expect(validateReminderForm(after('2026-12-24T06:00'), NOW)).toEqual([]);
    expect(validateReminderForm(after('2026-12-26T18:00'), NOW)).toEqual([]);
  });
});

describe('buildReminderPayload', () => {
  const instant = (iso: string | undefined) => new Date(iso ?? '').getTime();

  it('a window sends both instants, the venue and the zone it is given', () => {
    const payload = buildReminderPayload(values(), 'Asia/Ho_Chi_Minh');
    expect(payload).toMatchObject({
      sportId: 5,
      areaType: 'LOCATION',
      locationId: 77,
      timeMode: 'WINDOW',
      zoneId: 'Asia/Ho_Chi_Minh',
    });
    expect(instant(payload.fromAt)).toBe(new Date('2026-12-25T18:00').getTime());
    expect(instant(payload.toAt)).toBe(new Date('2026-12-25T20:00').getTime());
  });

  it('before sends only its end and after only its start', () => {
    const before = buildReminderPayload(
      values({ timeMode: 'BEFORE', from: '2026-12-25T18:00', to: '2026-12-25T20:00' }),
      'UTC',
    );
    expect(before.fromAt).toBeUndefined();
    expect(instant(before.toAt)).toBe(new Date('2026-12-25T20:00').getTime());
    const after = buildReminderPayload(
      values({ timeMode: 'AFTER', from: '2026-12-25T18:00', to: '2026-12-25T20:00' }),
      'UTC',
    );
    expect(after.toAt).toBeUndefined();
    expect(instant(after.fromAt)).toBe(new Date('2026-12-25T18:00').getTime());
  });

  it('a region reminder sends no venue, even if one was chosen before switching', () => {
    const payload = buildReminderPayload(values({ area: 'PROFILE_REGION' }), 'UTC');
    expect(payload.areaType).toBe('PROFILE_REGION');
    expect(payload.locationId).toBeUndefined();
  });

  it('refuses a form with no sport', () => {
    expect(() => buildReminderPayload(values({ sportId: null }), 'UTC')).toThrow();
  });
});

describe('followFromDay', () => {
  it('moves a chosen end by the days the start moved, keeping its time', () => {
    expect(followFromDay('2026-12-25T18:00', '2026-12-26T18:00', '2026-12-25T20:30')).toBe(
      '2026-12-26T20:30',
    );
    expect(followFromDay('2026-12-25T18:00', '2026-12-24T09:00', '2026-12-25T20:30')).toBe(
      '2026-12-24T20:30',
    );
  });

  it('leaves the end alone when the day is the same or a side is empty', () => {
    expect(followFromDay('2026-12-25T18:00', '2026-12-25T19:00', '2026-12-25T20:30')).toBe(
      '2026-12-25T20:30',
    );
    expect(followFromDay('2026-12-25T18:00', '2026-12-26T18:00', '')).toBe('');
    expect(followFromDay('', '2026-12-26T18:00', '2026-12-25T20:30')).toBe('2026-12-25T20:30');
  });
});
