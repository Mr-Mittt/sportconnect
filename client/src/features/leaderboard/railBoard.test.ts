import { describe, expect, it } from 'vitest';
import { railBoardScope } from './railBoard';

const place = { countryId: 1, regionId: 101 };

describe('railBoardScope', () => {
  it("inside a group the group's board wins, whatever the sport and the place", () => {
    expect(railBoardScope({ groupId: 7, sportId: 1, ...place })).toEqual({
      type: 'group',
      groupId: 7,
    });
    expect(railBoardScope({ groupId: 7, sportId: null, countryId: null, regionId: null })).toEqual({
      type: 'group',
      groupId: 7,
    });
  });

  it("outside a group it is the sport's board for my region", () => {
    expect(railBoardScope({ groupId: null, sportId: 1, ...place })).toEqual({
      type: 'region',
      regionId: 101,
      sportId: 1,
    });
  });

  it('with no region it falls back to my country', () => {
    expect(railBoardScope({ groupId: null, sportId: 1, countryId: 1, regionId: null })).toEqual({
      type: 'country',
      countryId: 1,
      sportId: 1,
    });
  });

  it('has nothing to read without a sport, or without a place', () => {
    expect(railBoardScope({ groupId: null, sportId: null, ...place })).toBeNull();
    expect(
      railBoardScope({ groupId: null, sportId: 1, countryId: null, regionId: null }),
    ).toBeNull();
  });
});
