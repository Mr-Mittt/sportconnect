import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/app/apiClient';

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
export const geoCountries = [
  { id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' },
  { id: 2, iso2: 'SG', iso3: 'SGP', name: 'Singapore', defaultLanguageCode: null },
];
const geoRegions: Record<string, unknown[]> = {
  '1': [
    { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' },
    { id: 102, countryId: 1, isoCode: 'VN-SG', name: 'Ho Chi Minh City', nativeName: 'Hồ Chí Minh' },
  ],
  '2': [],
};

/** The reference reads the group's Country / Region selects make, answered from a small fixed list (CLIENT-GROUP-GEO-1 tests). */
export function mockReferenceReads() {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/reference/countries') return ok(geoCountries) as never;
    const match = url.match(/^\/reference\/countries\/(\d+)\/regions$/);
    if (match) return ok(geoRegions[match[1]] ?? []) as never;
    throw new Error('unexpected ' + url);
  });
}

export const withQueryClient = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
