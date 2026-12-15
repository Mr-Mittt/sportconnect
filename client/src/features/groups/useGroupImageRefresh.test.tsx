import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { feedKeys } from '@/features/feed/queryKeys';
import { useGroupImageRefresh } from './useGroupImageRefresh';

function setup() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { invalidate, ...renderHook(() => useGroupImageRefresh(), { wrapper }) };
}

describe('useGroupImageRefresh', () => {
  it('refetches once on the first failure of a picture and not again on the second', () => {
    const { result, invalidate } = setup();
    result.current.onError(3, 'cover');
    result.current.onError(3, 'cover');
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: feedKeys.all });
  });

  it('keeps one guard per group and picture', () => {
    const { result, invalidate } = setup();
    result.current.onError(3, 'cover');
    result.current.onError(3, 'avatar');
    result.current.onError(4, 'cover');
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  it('a successful load re-arms the guard, via the Radix status callback too', () => {
    const { result, invalidate } = setup();
    result.current.onStatus(3, 'avatar')('error');
    result.current.onStatus(3, 'avatar')('loaded');
    result.current.onStatus(3, 'avatar')('error');
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a QueryClient', () => {
    const { result } = renderHook(() => useGroupImageRefresh());
    expect(() => result.current.onError(1, 'cover')).not.toThrow();
  });
});
