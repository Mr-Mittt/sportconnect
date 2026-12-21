import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { UserName } from './UserName';

const CHIP_CLASSES =
  'mx-0.5 inline-block rounded-md bg-surface-2 px-1 font-medium text-text-accent';

interface MentionChipProps {
  /** The tagged person's id, from the stored `@[Full Name](userId)` markup. */
  userId: string;
  /** The name stored in the text (a person who left or renamed still reads as tagged). */
  name: string;
}

/**
 * FRIEND-4: a tag drawn inside a post, comment or session thread. Signed in, it is the user info card's trigger (a
 * button named "Mention: <name>"); signed out (a public shared page) it stays the plain labelled chip, because the card
 * needs requests a stranger may not make. The composer's own chips (`MentionInput`) are not this component.
 */
export function MentionChip({ userId, name }: MentionChipProps) {
  const { t } = useTranslation('sharedComponents');
  const isSignedIn = useAuthStore((state) => state.user !== null);
  const label = t('mention.chipLabel', { name });
  if (!isSignedIn) {
    return (
      <span role="img" aria-label={label} className={CHIP_CLASSES}>
        @{name}
      </span>
    );
  }
  return <UserName userId={userId} name={`@${name}`} ariaLabel={label} className={CHIP_CLASSES} />;
}
