import { IconAlertTriangle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import type { SeasonSession } from '../types';

interface UnfinishedSessionsWarningProps {
  /** The sessions of the season that have not finished yet (never empty). */
  sessions: readonly SeasonSession[];
  /** Finalise now although they have not finished: they are left out of the numbers for good. */
  onFinaliseAnyway: () => void;
  /** Hide the warning and wait for the automatic finalise. */
  onWait: () => void;
}

const NAMES_SHOWN = 3;

/**
 * CLIENT-SESSION-67 (owner decision, 2026-11-28; `design-reference-season.html`): the early-finalise warning of a `COMPLETED` season. It names the sessions of the
 * season that are neither completed nor cancelled and says finalising now leaves them out for good, with two ways out: Finalise now anyway, or Wait for the
 * automatic finalise. The names come from the sessions loaded so far (newest first), so it is a warning, not a guarantee.
 */
export function UnfinishedSessionsWarning({
  sessions,
  onFinaliseAnyway,
  onWait,
}: UnfinishedSessionsWarningProps) {
  const { t } = useTranslation('statistics');
  const names = sessions
    .slice(0, NAMES_SHOWN)
    .map((session) => session.title ?? t('group.seasons.sessions.untitled'))
    .join(', ');
  const more = sessions.length - NAMES_SHOWN;
  return (
    <div
      role="alert"
      className="border-hairline mb-3 rounded-xl border-amber-800/30 bg-amber-50 p-3.5 text-2sm text-text-primary"
      data-testid="unfinished-sessions-warning"
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <IconAlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {t('group.seasons.finalise.warning.title', { count: sessions.length })}
      </p>
      <p className="mt-1 text-text-secondary">
        {t('group.seasons.finalise.warning.body', {
          names:
            more > 0
              ? `${names} ${t('group.seasons.finalise.warning.more', { count: more })}`
              : names,
        })}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onFinaliseAnyway}>
          {t('group.seasons.finalise.warning.anyway')}
        </Button>
        <Button variant="outline" size="sm" onClick={onWait}>
          {t('group.seasons.finalise.warning.wait')}
        </Button>
      </div>
    </div>
  );
}
