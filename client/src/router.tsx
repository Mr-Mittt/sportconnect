import { createBrowserRouter, createRoutesFromElements, Route } from 'react-router-dom';
import { AdminImportPage } from './features/admin/import/AdminImportPage';
import { AdminIndex } from './features/admin/AdminIndex';
import { AdminLayout } from './features/admin/AdminLayout';
import { AdminFeedbackPage } from './features/admin/feedback/AdminFeedbackPage';
import { AdminSportsPage } from './features/admin/AdminSportsPage';
import { AuthCallbackPage } from './features/auth/AuthCallbackPage';
import { RedirectToKeycloakPage } from './features/auth/RedirectToKeycloakPage';
import { FriendsPage } from './features/friends/FriendsPage';
import { GroupsPage } from './features/groups/GroupsPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { MatchesPage } from './features/session/MatchesPage';
import { AppLayout, SharedItemBody } from './features/share/SharedItemRoute';
import { RootLayout } from './RootLayout';
import { NotFoundPage, RouteErrorPage } from './shared/components/RouteErrorPages';
import { ProtectedRoute } from './shared/components/ProtectedRoute';
import { PublicOnlyRoute } from './shared/components/PublicOnlyRoute';

/**
 * Route tree (ROUTER-1, filed during GRP-2) — migrated from the old App.tsx's
 * <Routes>/<Route> to createRoutesFromElements so `useBlocker` (GRP-2's
 * unsaved-Settings-changes guard) is available; the JSX itself is unchanged
 * from what App.tsx rendered. Exported as `routes` (not just `router`) so
 * tests can build their own `createMemoryRouter(routes, {...})` instead of
 * duplicating this tree.
 *
 * CLIENT-ERR-1: the root route carries `RouteErrorPage` as its `errorElement` (a throw while
 * rendering any route lands there, not on React Router's raw default screen), and the final `*`
 * route is the catch-all not-found page.
 */
export const routes = createRoutesFromElements(
  <Route element={<RootLayout />} errorElement={<RouteErrorPage />}>
    {/* Pre-auth routes render outside AppShell — no TopBar/NavTabs for a
        logged-out visitor. PublicOnlyRoute sends an already-authenticated
        visitor to Home Feed instead of showing the form again. */}
    {/* AUTH-14: /login and /register redirect to Keycloak's hosted pages; Keycloak returns to
        /auth/callback, which is deliberately not wrapped in PublicOnlyRoute (it finishes the sign-in
        itself and then navigates). The forgot/reset-password pages are gone — Keycloak owns them. */}
    <Route
      path="/login"
      element={
        <PublicOnlyRoute>
          <RedirectToKeycloakPage mode="login" />
        </PublicOnlyRoute>
      }
    />
    <Route
      path="/register"
      element={
        <PublicOnlyRoute>
          <RedirectToKeycloakPage mode="register" />
        </PublicOnlyRoute>
      }
    />
    <Route path="/auth/callback" element={<AuthCallbackPage />} />
    {/* CLIENT-SHARE-1: one layout for the app pages and the shared links (see AppLayout): signed in gives AppShell, a
        stranger gets the public shell on a `public` route and the sign-in redirect anywhere else. */}
    <Route element={<AppLayout />}>
      <Route path="/" element={<SharedItemBody kind="home" />} />
      {/* FEED-12 / CLIENT-SHARE-1: the shared-link shapes are readable signed out (`handle.public`). A signed-in user gets
          Home with the item over it (HomeFeedPage reads :postId, AppShell reads :sessionId). */}
      <Route path="/posts/:postId" element={<SharedItemBody kind="post" />} handle={{ public: true }} />
      <Route path="/sessions/:sessionId" element={<SharedItemBody kind="session" />} handle={{ public: true }} />
      <Route path="/leaderboards/regions/:regionId" element={<SharedItemBody kind="regionBoard" />} handle={{ public: true }} />
      <Route path="/leaderboards/countries/:countryId" element={<SharedItemBody kind="countryBoard" />} handle={{ public: true }} />
      <Route path="/friends" element={<FriendsPage />} />
      <Route path="/groups" element={<GroupsPage />} />
      <Route path="/matches" element={<MatchesPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Route>
    {/* ADMIN-1: /admin sits outside the AppShell group on purpose — admin is not
        part of the member-facing chrome, so no TopBar/NavTabs. Still inside
        RootLayout, so useSessionBootstrap runs and an admin hard-refreshing on
        /admin isn't bounced to /login while the refresh check is in flight.
        Reuses ProtectedRoute's already-built requiredRole prop (this is its first
        use); roles are stored unprefixed, hence "ADMIN" not "ROLE_ADMIN".
        Not linked from anywhere — an admin types the URL. */}
    <Route
      path="/admin"
      element={
        <ProtectedRoute requiredRole="ADMIN">
          <AdminLayout />
        </ProtectedRoute>
      }
    >
      <Route index element={<AdminIndex />} />
      {/* ADMIN-2: two paths, one component — AdminSportsPage reads :sportId via
          useParams and opens the detail panel for it, same shape /posts/:postId
          → HomeFeedPage already uses (FEED-12). Keeps the table mounted while
          giving the panel deep-linking and browser back/forward. */}
      <Route path="sports" element={<AdminSportsPage />} />
      <Route path="sports/:sportId" element={<AdminSportsPage />} />
      {/* CLIENT-ADMIN-IMPORT-1: upload the sheet script's file, preview, match names, import finished sessions. */}
      <Route path="import" element={<AdminImportPage />} />
      {/* CLIENT-FEEDBACK-2: every feedback message, newest first, paged (?page=). */}
      <Route path="feedback" element={<AdminFeedbackPage />} />
    </Route>
    {/* CLIENT-ERR-1: any URL nothing above matched. Outside AppShell, like the pre-auth routes,
        so it renders the same for a signed-in and a signed-out visitor. */}
    <Route path="*" element={<NotFoundPage />} />
  </Route>,
);

export const router = createBrowserRouter(routes);
