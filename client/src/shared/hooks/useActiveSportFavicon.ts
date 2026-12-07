import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useGroupsPageStore } from '@/app/groupsPageStore';
import { useHomeFeedStore } from '@/app/homeFeedStore';
import type { SportKey, SportProfile } from '@/shared/types/sport';

const BASE_ICON = '/favicon.svg';
const BASE_ICON_TYPE = 'image/svg+xml';

/**
 * CLIENT-BRAND-1: the browser tab icon follows the active sport. On Home (`/`, `/posts/:id`) the active
 * sport is Home's own pill (`homeFeedStore`), on Groups (`/groups`) it is the Groups page's own
 * (`groupsPageStore`); every other page shows the base YourSport icon. The icon is the sport's own
 * backend-served `iconUrl`. The swap happens only after the image has loaded, and the cleanup puts the
 * base icon back, so a missing or broken icon never leaves a blank tab.
 *
 * Limits: the browser tab only (an installed-app or `apple-touch-icon` is a static file), and Safari
 * caches favicons and may ignore the swap.
 */
export function useActiveSportFavicon(sportsByKey: Record<SportKey, SportProfile>): void {
  const { pathname } = useLocation();
  const homeSport = useHomeFeedStore((state) => state.activeSport);
  const groupsSport = useGroupsPageStore((state) => state.activeSport);

  let sportKey: SportKey | null = null;
  if (pathname === '/' || pathname.startsWith('/posts/')) sportKey = homeSport;
  else if (pathname.startsWith('/groups')) sportKey = groupsSport;
  const iconUrl = sportKey === null ? null : (sportsByKey[sportKey]?.iconUrl ?? null);

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link === null || iconUrl === null) return;
    let isStale = false;
    const probe = new Image();
    probe.onload = () => {
      if (isStale) return;
      link.type = '';
      link.href = iconUrl;
    };
    probe.src = iconUrl;
    return () => {
      isStale = true;
      link.type = BASE_ICON_TYPE;
      link.href = BASE_ICON;
    };
  }, [iconUrl]);
}
