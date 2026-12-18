import { IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';

interface ResetPendingNoticeProps {
  /** Asks the screen's data again; the notice has no timer, the reader decides when to look. */
  onRefresh: () => void;
  isRefreshing?: boolean;
}

/**
 * CLIENT-SESSION-82 (SESSION-105): what a group's statistics and leaderboard show while the leaderboard reset is being recounted: the server returns no
 * data then, so this replaces the list. `PENDING` and `FAILED` read the same (the server retries a failed recount itself). No polling (owner, 2026-12-18):
 * a Refresh button asks again.
 */
export function ResetPendingNotice({ onRefresh, isRefreshing = false }: ResetPendingNoticeProps) {
  const { t } = useTranslation('statistics');
  return (
    <div className="flex flex-col items-center gap-2 py-6 text-center" role="status" data-testid="reset-pending-notice">
      <p className="text-2sm font-medium text-text-primary">{t('reset.pending.title')}</p>
      <p className="max-w-sm text-2xs text-text-muted">{t('reset.pending.hint')}</p>
      <Button type="button" size="sm" variant="outline" onClick={onRefresh} disabled={isRefreshing}>
        <IconRefresh className="size-3.5" aria-hidden="true" />
        {t('reset.pending.refresh')}
      </Button>
    </div>
  );
}
