import { describe, expect, it } from 'vitest';
import { parseBoardLink } from './boardLink';

const q = (s: string) => new URLSearchParams(s);

describe('parseBoardLink', () => {
  it('reads a country board', () => {
    expect(parseBoardLink('countries', '5', q('sportId=3'))).toEqual({
      sportId: 3,
      place: { countryId: 5, regionId: null },
    });
  });
  it('reads a region board with its country', () => {
    expect(parseBoardLink('regions', '9', q('sportId=3&countryId=5'))?.place).toEqual({ countryId: 5, regionId: 9 });
  });
  it('rejects a missing or non-numeric sport or place', () => {
    expect(parseBoardLink('countries', '5', q(''))).toBeNull();
    expect(parseBoardLink('countries', 'x', q('sportId=3'))).toBeNull();
    expect(parseBoardLink('regions', '9', q('sportId=abc'))).toBeNull();
  });
});
