import { IconLock } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import type { SeasonStatus } from '../types';

const COLOUR: Record<SeasonStatus, string> = {
  SCHEDULED: 'text-text-accent',
  ONGOING: 'text-text-success',
  COMPLETED: 'text-text-muted',
  CANCELLED: 'text-text-danger',
  FINALISED: 'text-text-primary',
};

/**
 * CLIENT-SESSION-43 (`design-reference-season.html`): a season's status as the session status looks: a dot (a lock for FINALISED) and the label in capitals, in the
 * status colour. The colour is never the only signal: the word is always shown.
 */
export function SeasonStatusChip({ status }: { status: SeasonStatus }) {
  const { t } = useTranslation('statistics');
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-2xs font-semibold tracking-wide uppercase',
        COLOUR[status],
      )}
      data-testid="season-status"
      data-status={status}
    >
      {status === 'FINALISED' ? (
        <IconLock className="size-3" aria-hidden="true" />
      ) : (
        <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      )}
      {t(`group.seasons.status.${status}`)}
    </span>
  );
}
