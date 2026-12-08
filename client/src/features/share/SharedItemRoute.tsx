import { Outlet } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { HomeFeedPage } from '@/features/home-feed/HomeFeedPage';
import { AppShell } from '@/shared/components/AppShell';
import { AuthLoadingState } from '@/shared/components/AuthLoadingState';
import { PublicShell } from './PublicShell';
import { PublicBoardPage } from './PublicBoardPage';
import { PublicPostPage } from './PublicPostPage';
import { PublicSessionPage } from './PublicSessionPage';

export type SharedItemKind = 'post' | 'session' | 'regionBoard' | 'countryBoard';

/**
 * CLIENT-SHARE-1: layout of the four shared-link routes. It waits for the session bootstrap (deciding early flashes the
 * wrong screen), then: a signed-in user gets the normal `AppShell` (the item opens over Home, see `SharedItemBody`), a
 * signed-out visitor gets `PublicShell` and the read-only item.
 */
export function SharedItemRoute() {
  const isBootstrapping = useAuthStore((state) => state.isBootstrapping);
  const isSignedIn = useAuthStore((state) => state.user !== null);
  if (isBootstrapping) return <AuthLoadingState />;
  if (isSignedIn) return <AppShell />;
  return (
    <PublicShell>
      <Outlet />
    </PublicShell>
  );
}

/**
 * The route's page. Signed out: the read-only public window. Signed in: Home, with the item over it (a post and a session
 * open through the app's own windows: `HomeFeedPage` reads `:postId`, `AppShell` reads `:sessionId`; a board is the same
 * wider-board window the app opens from Statistics).
 */
export function SharedItemBody({ kind }: { kind: SharedItemKind }) {
  const isSignedIn = useAuthStore((state) => state.user !== null);
  if (!isSignedIn) {
    if (kind === 'post') return <PublicPostPage />;
    if (kind === 'session') return <PublicSessionPage />;
    return <PublicBoardPage scope={kind === 'regionBoard' ? 'regions' : 'countries'} />;
  }
  return (
    <>
      <HomeFeedPage />
      {kind === 'regionBoard' && <PublicBoardPage scope="regions" />}
      {kind === 'countryBoard' && <PublicBoardPage scope="countries" />}
    </>
  );
}
