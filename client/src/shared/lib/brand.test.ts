import { describe, expect, it } from 'vitest';
import { BRAND_NAME, isBrandDecorationActive } from './brand';

describe('isBrandDecorationActive (CLIENT-BRAND-1)', () => {
  it('is on from 1 December through 6 January, by local date', () => {
    expect(isBrandDecorationActive(new Date(2026, 11, 1, 0, 0), undefined)).toBe(true);
    expect(isBrandDecorationActive(new Date(2026, 11, 25), undefined)).toBe(true);
    expect(isBrandDecorationActive(new Date(2026, 11, 31, 23, 59), undefined)).toBe(true);
    expect(isBrandDecorationActive(new Date(2027, 0, 1), undefined)).toBe(true);
    expect(isBrandDecorationActive(new Date(2027, 0, 6, 23, 59), undefined)).toBe(true);
  });

  it('is off the day before the window and the day after it', () => {
    expect(isBrandDecorationActive(new Date(2026, 10, 30, 23, 59), undefined)).toBe(false);
    expect(isBrandDecorationActive(new Date(2027, 0, 7, 0, 0), undefined)).toBe(false);
    expect(isBrandDecorationActive(new Date(2026, 5, 15), undefined)).toBe(false);
  });

  it('is forced off by the flag, even inside the window', () => {
    expect(isBrandDecorationActive(new Date(2026, 11, 25), 'off')).toBe(false);
  });

  it('the brand name is YourSport', () => {
    expect(BRAND_NAME).toBe('YourSport');
  });
});
