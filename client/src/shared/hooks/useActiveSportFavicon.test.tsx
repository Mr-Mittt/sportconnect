import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { useHomeFeedStore } from '@/app/homeFeedStore';
import type { SportProfile } from '@/shared/types/sport';
import { useActiveSportFavicon } from './useActiveSportFavicon';

const sports: Record<string, SportProfile> = {
  badminton: { key: 'badminton', label: 'Badminton', iconUrl: '/images/sports/badminton.png', colorRamp: 'teal' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: null, colorRamp: 'purple' },
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
};

let link: HTMLLinkElement;
let imageOutcome: 'load' | 'error' = 'load';

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) {
    queueMicrotask(() => (imageOutcome === 'load' ? this.onload?.() : this.onerror?.()));
  }
}

function at(path: string) {
  return ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
}

beforeEach(() => {
  link = document.createElement('link');
  link.rel = 'icon';
  link.type = 'image/svg+xml';
  link.setAttribute('href', '/favicon.svg');
  document.head.appendChild(link);
  imageOutcome = 'load';
  vi.stubGlobal('Image', FakeImage);
  useHomeFeedStore.setState({ activeSport: 'badminton' });
  useGroupsPageStore.setState({ activeSport: null });
});

afterEach(() => {
  link.remove();
  vi.unstubAllGlobals();
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('useActiveSportFavicon (CLIENT-BRAND-1)', () => {
  it("swaps the tab icon to the active sport's icon on Home once the image has loaded", async () => {
    renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/') });
    await flush();
    expect(link.getAttribute('href')).toBe('/images/sports/badminton.png');
  });

  it('uses the Groups page own sport on /groups, not the Home one', async () => {
    useGroupsPageStore.setState({ activeSport: 'football' });
    renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/groups') });
    await flush();
    expect(link.getAttribute('href')).toBe('/images/sports/football.png');
  });

  it('keeps the base icon on a page with no sport pill', async () => {
    renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/friends') });
    await flush();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
  });

  it('keeps the base icon when the sport has no icon, and for an unknown sport', async () => {
    useHomeFeedStore.setState({ activeSport: 'tennis' });
    const { rerender } = renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/') });
    await flush();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
    useHomeFeedStore.setState({ activeSport: 'curling' });
    rerender();
    await flush();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
  });

  it('keeps the base icon when the image fails to load', async () => {
    imageOutcome = 'error';
    renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/') });
    await flush();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
  });

  it('puts the base icon back when the page goes away', async () => {
    const { unmount } = renderHook(() => useActiveSportFavicon(sports), { wrapper: at('/') });
    await flush();
    expect(link.getAttribute('href')).toBe('/images/sports/badminton.png');
    unmount();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
    expect(link.type).toBe('image/svg+xml');
  });
});
