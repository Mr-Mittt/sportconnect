import { Navigate, Outlet, useLocation, useMatches } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { HomeFeedPage } from '@/features/home-feed/HomeFeedPage';
import { AppShell } from '@/shared/components/AppShell';
import { AuthLoadingState } from '@/shared/components/AuthLoadingState';
import { PublicShell } from './PublicShell';
import { PublicBoardPage } from './PublicBoardPage';
import { PublicPostPage } from './PublicPostPage';
import { PublicSessionPage } from './PublicSessionPage';

/** A route that carries `handle={{ public: true }}` is readable signed out (the four shared-link shapes). */
export interface RouteHandle {
  public?: boolean;
}

/**
 * CLIENT-SHARE-1: the one layout of every page behind the app shell, replacing `ProtectedRoute` + `AppShell` for them. It
 * waits for the session bootstrap (deciding early flashes the wrong screen), then: signed in gives `AppShell`; signed out on
 * a shared-link route gives `PublicShell` (read-only); signed out anywhere else goes to `/login` carrying the page, exactly
 * as `ProtectedRoute` did. Home and the shared post link share this layout and `SharedItemBody`, so opening a post from the
 * feed keeps Home mounted (a half-written post survives).
 */
export function AppLayout() {
  const isBootstrapping = useAuthStore((state) => state.isBootstrapping);
  const isSignedIn = useAuthStore((state) => state.user !== null);
  const location = useLocation();
  const isPublicRoute = useMatches().some((match) => (match.handle as RouteHandle | undefined)?.public === true);
  if (isBootstrapping) return <AuthLoadingState />;
  if (isSignedIn) return <AppShell />;
  if (isPublicRoute) {
    return (
      <PublicShell>
        <Outlet />
      </PublicShell>
    );
  }
  return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
}

export type SharedItemKind = 'home' | 'post' | 'session' | 'regionBoard' | 'countryBoard';

/**
 * The page of Home and of the shared-link routes. Signed out: the read-only public window. Signed in: Home, with the item
 * over it (`HomeFeedPage` reads `:postId`, `AppShell` reads `:sessionId`; a board is the wider-board window the app opens
 * from Statistics). Every signed-in kind renders the same element shape, so moving between them never remounts Home.
 */
export function SharedItemBody({ kind }: { kind: SharedItemKind }) {
  const isSignedIn = useAuthStore((state) => state.user !== null);
  if (!isSignedIn) {
    if (kind === 'post') return <PublicPostPage />;
    if (kind === 'session') return <PublicSessionPage />;
    if (kind === 'regionBoard') return <PublicBoardPage scope="regions" />;
    if (kind === 'countryBoard') return <PublicBoardPage scope="countries" />;
    return null;
  }
  return (
    <>
      <HomeFeedPage />
      {kind === 'regionBoard' && <PublicBoardPage scope="regions" />}
      {kind === 'countryBoard' && <PublicBoardPage scope="countries" />}
    </>
  );
}
