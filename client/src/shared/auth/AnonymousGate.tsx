import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { AuthGateContext, type AuthGateValue } from './useAuthGate';

/**
 * Wraps the windows of a shared item shown to a signed-out visitor. Every action control inside calls `guard` (or
 * `requireLogin`), which opens one "Login required" dialog; **Got it** goes to `/login` carrying the item's link, so after
 * the Keycloak sign-in the visitor returns to the same item (`ProtectedRoute`'s own `state.from` contract).
 */
export function AnonymousGate({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const requireLogin = useCallback(() => setIsOpen(true), []);
  const value = useMemo<AuthGateValue>(
    () => ({
      isAnonymous: true,
      requireLogin,
      guard: () => () => requireLogin(),
    }),
    [requireLogin],
  );
  return (
    <AuthGateContext.Provider value={value}>
      {children}
      <LoginRequiredDialog isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </AuthGateContext.Provider>
  );
}

function LoginRequiredDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation('share');
  const navigate = useNavigate();
  const location = useLocation();
  const goToLogin = () => {
    onClose();
    navigate('/login', { state: { from: location.pathname + location.search } });
  };
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        <DialogTitle>{t('gate.title')}</DialogTitle>
        <p className="mb-3 text-center text-sm text-text-secondary">{t('gate.body')}</p>
        <div className="flex justify-center">
          <Button variant="primary" size="sm" onClick={goToLogin} className="min-w-24">
            {t('gate.gotIt')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
