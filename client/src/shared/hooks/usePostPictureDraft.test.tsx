import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  MAX_PARALLEL_UPLOADS,
  MAX_POST_PICTURES,
  usePostPictureDraft,
} from './usePostPictureDraft';

const file = (name: string) => new File(['x'], name, { type: 'image/png' });
const files = (count: number) => Array.from({ length: count }, (_, i) => file(`p${i}.png`));

describe('usePostPictureDraft (CLIENT-MEDIA-4)', () => {
  it('starts empty and not busy', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    expect(result.current.items).toEqual([]);
    expect(result.current.mediaIds).toEqual([]);
    expect(result.current.isBusy).toBe(false);
    expect(result.current.hasFailed).toBe(false);
  });

  it('takes at most 10 pictures and says how many were left out', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    let leftOut = -1;
    act(() => {
      leftOut = result.current.add(files(12));
    });
    expect(result.current.items).toHaveLength(MAX_POST_PICTURES);
    expect(leftOut).toBe(2);
    act(() => {
      leftOut = result.current.add(files(1));
    });
    expect(result.current.items).toHaveLength(MAX_POST_PICTURES);
    expect(leftOut).toBe(1);
  });

  it('holds the cap for two picks in the same tick', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(7));
      result.current.add(files(7));
    });
    expect(result.current.items).toHaveLength(MAX_POST_PICTURES);
  });

  it('lists the ready pictures in the order the user arranged them, and only the ready ones', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(3));
    });
    const [a, b, c] = result.current.items.map((item) => item.key);
    act(() => {
      result.current.report(a, { status: 'done', mediaId: 'id-a' });
      result.current.report(b, { status: 'done', mediaId: 'id-b' });
    });
    expect(result.current.mediaIds).toEqual(['id-a', 'id-b']);
    expect(result.current.isBusy).toBe(true); // c is still working
    act(() => {
      result.current.report(c, { status: 'done', mediaId: 'id-c' });
      result.current.move(c, -1);
    });
    expect(result.current.mediaIds).toEqual(['id-a', 'id-c', 'id-b']);
    expect(result.current.isBusy).toBe(false);
  });

  it('does not move a picture past either end', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(2));
    });
    const [first, last] = result.current.items.map((item) => item.key);
    act(() => {
      result.current.move(first, -1);
      result.current.move(last, 1);
    });
    expect(result.current.items.map((item) => item.key)).toEqual([first, last]);
  });

  it('a failed picture blocks sending until it is removed', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(2));
    });
    const [a, b] = result.current.items.map((item) => item.key);
    act(() => {
      result.current.report(a, { status: 'done', mediaId: 'id-a' });
      result.current.report(b, { status: 'failed' });
    });
    expect(result.current.hasFailed).toBe(true);
    expect(result.current.mediaIds).toEqual(['id-a']);
    act(() => result.current.remove(b));
    expect(result.current.hasFailed).toBe(false);
    expect(result.current.items).toHaveLength(1);
  });

  it('clear drops every picture', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(3));
    });
    act(() => result.current.clear());
    expect(result.current.items).toEqual([]);
  });

  it('uploads only MAX_PARALLEL_UPLOADS pictures at once and starts the next one, in order, when one finishes or is removed', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(10));
    });
    const status = () => result.current.items.map((item) => item.report.status);
    expect(MAX_PARALLEL_UPLOADS).toBe(2);
    // the first picture of an empty composer uploads alone (it carries the clean-up of unused uploads, MEDIA-6)
    expect(status()).toEqual(['working', ...Array(9).fill('queued')]);
    expect(result.current.isBusy).toBe(true);

    const keys = result.current.items.map((item) => item.key);
    act(() => result.current.report(keys[0], { status: 'working' })); // a slot reports while it works: nothing else starts yet
    expect(status().slice(0, 3)).toEqual(['working', 'queued', 'queued']);
    act(() => result.current.report(keys[0], { status: 'done', mediaId: 'm0' }));
    expect(status().slice(0, 4)).toEqual(['done', 'working', 'working', 'queued']);

    act(() => result.current.report(keys[1], { status: 'failed' }));
    expect(status().slice(0, 5)).toEqual(['done', 'failed', 'working', 'working', 'queued']);

    act(() => result.current.remove(keys[2]));
    expect(status().filter((x) => x === 'working')).toHaveLength(2);
    expect(status().filter((x) => x === 'queued')).toHaveLength(5);
  });

  it('marks only the first picture put into an empty composer for the unused-upload clean-up, and a later pick is not marked', () => {
    const { result } = renderHook(() => usePostPictureDraft());
    act(() => {
      result.current.add(files(2));
    });
    expect(result.current.items.map((item) => item.releaseUnused === true)).toEqual([true, false]);
    const [first, second] = result.current.items.map((item) => item.key);
    act(() => result.current.report(first, { status: 'done', mediaId: 'm0' }));
    expect(result.current.items[0].releaseUnused).toBe(false);
    act(() => {
      result.current.add(files(1));
    });
    expect(result.current.items.map((item) => item.releaseUnused === true)).toEqual([
      false,
      false,
      false,
    ]);

    act(() => result.current.clear());
    act(() => {
      result.current.add(files(1));
    });
    expect(result.current.items[0].releaseUnused).toBe(true);
    expect(second).toBeDefined();
  });
});
