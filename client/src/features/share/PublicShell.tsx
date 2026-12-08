import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnonymousGate } from '@/shared/auth/AnonymousGate';
import { BrandWordmark } from '@/shared/components/BrandWordmark';
import { Button } from '@/shared/ui/button';

/**
 * CLIENT-SHARE-1: the chrome of a shared item for a signed-out visitor, outside `AppShell` (no tabs, no menus): the
 * YourSport name, a Sign in button and an empty backdrop the item's own window opens over. Everything inside is wrapped
 * in {@link AnonymousGate}, so the window's action controls open "Login required".
 */
export function PublicShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation('share');
  const navigate = useNavigate();
  const location = useLocation();
  const signIn = () => navigate('/login', { state: { from: location.pathname + location.search } });
  return (
    <AnonymousGate>
      <div className="min-h-screen bg-surface-0">
        <header className="border-hairline-b flex h-14 items-center justify-between border-border bg-surface-2 px-4">
          <span className="text-lg font-bold text-text-primary">
            <BrandWordmark />
          </span>
          <Button variant="primary" size="sm" onClick={signIn} aria-label={t('shell.signInAria')}>
            {t('shell.signIn')}
          </Button>
        </header>
        <main aria-label={t('shell.contentLabel')}>{children}</main>
      </div>
    </AnonymousGate>
  );
}
