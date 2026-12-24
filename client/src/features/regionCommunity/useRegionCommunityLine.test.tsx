import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocaleStore } from '@/app/localeStore';
import { useTopBarSportStore } from '@/app/topBarSportStore';
import { useRegionCommunityLine } from './useRegionCommunityLine';

const mocks = vi.hoisted(() => ({
  profile: { data: { countryId: 1, regionId: 102 } as { countryId: number | null; regionId: number | null } | undefined },
  count: vi.fn(),
}));

vi.mock('@/features/profile/useMyProfile', () => ({ useMyProfile: () => mocks.profile }));
vi.mock('@/shared/hooks/useCountries', () => ({
  useCountries: () => ({ data: [{ id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' }], isLoading: false, isError: false }),
}));
vi.mock('@/shared/hooks/useRegions', () => ({
  useRegions: () => ({
    data: [{ id: 102, countryId: 1, isoCode: 'VN-SG', name: 'Ho Chi Minh City', nativeName: 'Hồ Chí Minh' }],
    isLoading: false,
    isError: false,
    error: null,
  }),
}));
vi.mock('@/shared/hooks/useSportCatalog', () => ({
  useSportCatalog: () => ({ data: [{ id: 7, key: 'badminton', name: 'Badminton', iconUrl: null }], isLoading: false, isError: false }),
}));
vi.mock('./useRegionCommunityCount', () => ({ useRegionCommunityCount: (...args: unknown[]) => mocks.count(...args) }));

describe('useRegionCommunityLine', () => {
  beforeEach(() => {
    mocks.profile.data = { countryId: 1, regionId: 102 };
    mocks.count.mockReturnValue({ data: 128, isLoading: false, isError: false });
    useTopBarSportStore.setState({ activeSportKey: 'badminton' });
    useLocaleStore.setState({ locale: 'en' });
  });
  afterEach(() => {
    useTopBarSportStore.setState({ activeSportKey: null });
    mocks.count.mockReset();
  });

  it('returns the localized names and the count, asking for the page sport in the user region', () => {
    const { result } = renderHook(() => useRegionCommunityLine());
    expect(result.current).toEqual({ countryName: 'Vietnam', regionName: 'Ho Chi Minh City', count: 128, sportKey: 'badminton' });
    expect(mocks.count).toHaveBeenCalledWith(7, 102);
  });

  it('uses the native region name and the localized country name in Vietnamese', () => {
    useLocaleStore.setState({ locale: 'vi' });
    const { result } = renderHook(() => useRegionCommunityLine());
    expect(result.current?.regionName).toBe('Hồ Chí Minh');
    expect(result.current?.countryName).toBe('Việt Nam');
  });

  it('is hidden on a page with no sport selector, and does not ask for a count', () => {
    useTopBarSportStore.setState({ activeSportKey: null });
    const { result } = renderHook(() => useRegionCommunityLine());
    expect(result.current).toBeNull();
    expect(mocks.count).toHaveBeenCalledWith(null, 102);
  });

  it.each([
    ['no region', { countryId: 1, regionId: null }],
    ['no country', { countryId: null, regionId: null }],
  ])('is hidden with %s, and does not ask for a count', (_label, profile) => {
    mocks.profile.data = profile;
    const { result } = renderHook(() => useRegionCommunityLine());
    expect(result.current).toBeNull();
    expect(mocks.count).toHaveBeenCalledWith(null, null);
  });

  it('is hidden while the count is loading or failed', () => {
    mocks.count.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    expect(renderHook(() => useRegionCommunityLine()).result.current).toBeNull();
    mocks.count.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    expect(renderHook(() => useRegionCommunityLine()).result.current).toBeNull();
  });

  it('shows a count of 0', () => {
    mocks.count.mockReturnValue({ data: 0, isLoading: false, isError: false });
    expect(renderHook(() => useRegionCommunityLine()).result.current?.count).toBe(0);
  });
});
