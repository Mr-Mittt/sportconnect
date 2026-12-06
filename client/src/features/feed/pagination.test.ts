import { describe, expect, it } from 'vitest';
import { compareIds, flattenFeedPages, getNextFeedCursor, getNextPageParam } from './pagination';
import type { CursorPage, PageResponse } from './types';

function page(overrides: Partial<PageResponse<unknown>>): PageResponse<unknown> {
  return {
    content: [],
    totalPages: 2,
    totalElements: 21,
    number: 0,
    size: 20,
    first: true,
    last: false,
    numberOfElements: 20,
    empty: false,
    ...overrides,
  };
}

describe('getNextPageParam', () => {
  it('returns the next page number when the current page is not last', () => {
    expect(getNextPageParam(page({ number: 0, last: false }))).toBe(1);
    expect(getNextPageParam(page({ number: 3, last: false }))).toBe(4);
  });

  it('returns undefined once the last page is reached, stopping further fetches', () => {
    expect(getNextPageParam(page({ number: 1, last: true }))).toBeUndefined();
  });

  it('returns undefined for a single-page (empty or one-page) result', () => {
    expect(getNextPageParam(page({ number: 0, last: true, empty: true, content: [] }))).toBeUndefined();
  });
});

// FEED-15: the home feed is read by id cursor. Ids are Snowflake ids, so they are compared as BigInt.
const cursorPage = (ids: string[], hasMore = true): CursorPage<{ id: string }> => ({
  content: ids.map((id) => ({ id })),
  topId: null,
  bottomId: null,
  hasMore,
});

describe('compareIds', () => {
  it('orders two 18-digit ids that differ only in the last digit (a number would call them equal)', () => {
    expect(compareIds('123000481382400001', '123000481382400000')).toBe(1);
    expect(compareIds('123000481382400000', '123000481382400001')).toBe(-1);
    expect(compareIds('123000481382400001', '123000481382400001')).toBe(0);
  });

  it('orders an old small id below a new Snowflake id', () => {
    expect(compareIds('509', '122971675431010304')).toBe(-1);
  });
});

describe('getNextFeedCursor', () => {
  it('is the largest and smallest id across every loaded page, not just the last one', () => {
    const first = cursorPage(['122977734392545280', '122977721943851008']);
    const second = cursorPage(['509', '122977700112498688']); // the newer-than-top block can sit below
    expect(getNextFeedCursor(second, [first, second])).toEqual({
      topId: '122977734392545280',
      bottomId: '509',
    });
  });

  it('tells apart ids that differ only in the last digit', () => {
    const only = cursorPage(['123000481382400001', '123000481382400000']);
    expect(getNextFeedCursor(only, [only])).toEqual({
      topId: '123000481382400001',
      bottomId: '123000481382400000',
    });
  });

  it('counts a post prepended by the reader (the newest id) in the top marker', () => {
    const loaded = cursorPage(['300', '200']);
    const withNew = { ...loaded, content: [{ id: '400' }, ...loaded.content] };
    expect(getNextFeedCursor(withNew, [withNew])?.topId).toBe('400');
  });

  it('stops when the last page says there is nothing more', () => {
    const last = cursorPage(['5', '4'], false);
    expect(getNextFeedCursor(last, [last])).toBeUndefined();
  });

  it('has no cursor while nothing is loaded', () => {
    const empty = cursorPage([], true);
    expect(getNextFeedCursor(empty, [empty])).toBeUndefined();
  });
});

describe('flattenFeedPages', () => {
  it('keeps page order and drops a post that came back on two pages (a refetch can repeat one)', () => {
    const first = cursorPage(['9', '8', '7']);
    const second = cursorPage(['8', '6']);
    expect(flattenFeedPages([first, second]).map((post) => post.id)).toEqual(['9', '8', '7', '6']);
  });

  it('is empty before the first page arrives', () => {
    expect(flattenFeedPages(undefined)).toEqual([]);
  });
});
