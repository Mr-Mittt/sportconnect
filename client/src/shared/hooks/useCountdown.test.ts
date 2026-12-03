import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('is 0 with no target or a target already past', () => {
    expect(renderHook(() => useCountdown(null)).result.current).toBe(0);
    expect(renderHook(() => useCountdown(Date.now() - 1000)).result.current).toBe(0);
  });

  it('counts down once a second and stops at 0', () => {
    const until = Date.now() + 3000; // computed once: a new target on every render would restart the timer
    const { result } = renderHook(() => useCountdown(until));
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe(3);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(2);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('follows a new target', () => {
    const { result, rerender } = renderHook(({ at }: { at: number }) => useCountdown(at), {
      initialProps: { at: Date.now() + 60_000 },
    });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe(60);
    rerender({ at: Date.now() + 10_000 });
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(result.current).toBe(10);
  });
});
