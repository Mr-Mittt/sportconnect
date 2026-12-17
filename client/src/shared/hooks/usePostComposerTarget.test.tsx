import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSportCatalogStore } from '@/shared/lib/sportCatalogStore';
import type { SportProfile } from '@/shared/types/sport';
import { usePostComposerTarget } from './usePostComposerTarget';

const profileQuery = vi.hoisted(() => ({ data: undefined as undefined | { countryId: number | null; regionId: number | null } }));
vi.mock('@/features/profile/useMyProfile', () => ({ useMyProfile: () => profileQuery }));

const sports: SportProfile[] = [{ key: 'football', label: 'Football', iconUrl: null, colorRamp: 'teal' }];
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('usePostComposerTarget (FEED-13, FEED-16)', () => {
  beforeEach(() => {
    profileQuery.data = { countryId: 1, regionId: 7 };
    useSportCatalogStore.setState({
      byKey: new Map([['football', { id: 5, key: 'football' }]]) as never,
      byId: new Map([[5, { id: 5, key: 'football' }]]) as never,
    });
  });

  it('follows the Home pill for the sport and the profile for the community', () => {
    const { result } = renderHook(() => usePostComposerTarget('football', sports), { wrapper });
    expect(result.current.sportPicker.value).toBe('football');
    expect(result.current.communityPicker.value).toEqual({ countryId: 1, regionId: 7 });
    expect(result.current.buildTarget()).toEqual({ sportId: 5, targetCountryId: 1, targetRegionId: 7 });
  });

  it('sends no region when the profile has none', () => {
    profileQuery.data = { countryId: 1, regionId: null };
    const { result } = renderHook(() => usePostComposerTarget('football', sports), { wrapper });
    expect(result.current.buildTarget()).toEqual({ sportId: 5, targetCountryId: 1 });
  });

  it('with no sport nothing is sent, not even the community (the server refuses a target without a sport)', () => {
    const { result } = renderHook(() => usePostComposerTarget('football', sports), { wrapper });
    act(() => result.current.sportPicker.onChange(null));
    expect(result.current.sportPicker.value).toBeNull();
    expect(result.current.buildTarget()).toEqual({});
  });

  it('a profile with no country sends the sport only', () => {
    profileQuery.data = { countryId: null, regionId: null };
    const { result } = renderHook(() => usePostComposerTarget('football', sports), { wrapper });
    expect(result.current.buildTarget()).toEqual({ sportId: 5 });
  });

  it('a cleared community stays cleared (it is a choice), and reset goes back to the defaults', () => {
    const { result } = renderHook(() => usePostComposerTarget('football', sports), { wrapper });
    act(() => result.current.communityPicker.onChange({ countryId: null, regionId: null }));
    expect(result.current.buildTarget()).toEqual({ sportId: 5 });

    act(() => result.current.reset());
    expect(result.current.buildTarget()).toEqual({ sportId: 5, targetCountryId: 1, targetRegionId: 7 });
  });

  it('a sport picked in the composer overrides the pill until reset', () => {
    const { result } = renderHook(() => usePostComposerTarget('all', sports), { wrapper });
    expect(result.current.sportPicker.value).toBeNull();
    act(() => result.current.sportPicker.onChange('football'));
    expect(result.current.buildTarget().sportId).toBe(5);
    act(() => result.current.reset());
    expect(result.current.sportPicker.value).toBeNull();
  });

  it('a sport the author no longer holds an active profile for counts as no sport (the pill, an earlier pick)', () => {
    const { result, rerender } = renderHook(({ pill, options }) => usePostComposerTarget(pill, options), {
      wrapper,
      initialProps: { pill: 'football' as const, options: sports },
    });
    act(() => result.current.sportPicker.onChange('football'));
    expect(result.current.sportPicker.value).toBe('football');

    rerender({ pill: 'football', options: [] });
    expect(result.current.sportPicker.value).toBeNull();
    expect(result.current.buildTarget()).toEqual({});
  });

  it('the Home pill on a deactivated sport is no sport either', () => {
    const { result } = renderHook(() => usePostComposerTarget('football', []), { wrapper });
    expect(result.current.sportPicker.value).toBeNull();
    expect(result.current.buildTarget()).toEqual({});
  });
});
