import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/app/authStore';
import { Button } from '@/shared/ui/button';

export type UnavailableKind = 'post' | 'session' | 'board';

/**
 * CLIENT-SHARE-1: the one neutral page for a shared link whose item the visitor cannot read (a 403 or a 404 alike, so the
 * page never says whether the item exists). A stranger is offered Sign in (the item may be theirs to see once signed in),
 * a signed-in user Home.
 */
export function SharedItemUnavailable({ kind }: { kind: UnavailableKind }) {
  const { t } = useTranslation('share');
  const navigate = useNavigate();
  const isSignedIn = useAuthStore((state) => state.user !== null);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center" data-testid="shared-unavailable">
      <h1 className="text-xl font-bold text-text-primary">{t(`unavailable.${kind}`)}</h1>
      <p className="text-2sm text-text-muted">{t('unavailable.body')}</p>
      <Button
        variant="primary"
        className="mt-2"
        onClick={() =>
          isSignedIn
            ? navigate('/')
            : navigate('/login', { state: { from: window.location.pathname + window.location.search } })
        }
      >
        {isSignedIn ? t('unavailable.home') : t('unavailable.signIn')}
      </Button>
    </div>
  );
}
