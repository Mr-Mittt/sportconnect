import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sportProfiles from '@/shared/hooks/useSportProfiles';
import { useResolvedActiveSport } from './useResolvedActiveSport';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

function profiles(keys: string[]) {
  vi.spyOn(sportProfiles, 'useSportProfiles').mockReturnValue({
    data: keys.map((key) => ({ key, label: key, iconUrl: '', colorRamp: 'teal' })),
    isLoading: false,
  } as never);
}

describe('useResolvedActiveSport', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps a stored sport and does not write anything back', () => {
    profiles(['football', 'tennis']);
    const setStored = vi.fn();
    const { result } = renderHook(() => useResolvedActiveSport('tennis', setStored), { wrapper });
    expect(result.current).toBe('tennis');
    expect(setStored).not.toHaveBeenCalled();
  });

  it('with nothing stored it is the first held sport and writes it back once', async () => {
    profiles(['football', 'tennis']);
    const setStored = vi.fn();
    const { result } = renderHook(() => useResolvedActiveSport(null, setStored), { wrapper });
    expect(result.current).toBe('football');
    await waitFor(() => expect(setStored).toHaveBeenCalledWith('football'));
    expect(setStored).toHaveBeenCalledTimes(1);
  });

  it('a caller with no sport profile has none (the page shows its own add-sport gate)', () => {
    profiles([]);
    const setStored = vi.fn();
    const { result } = renderHook(() => useResolvedActiveSport(null, setStored), { wrapper });
    expect(result.current).toBeUndefined();
    expect(setStored).not.toHaveBeenCalled();
  });
});
