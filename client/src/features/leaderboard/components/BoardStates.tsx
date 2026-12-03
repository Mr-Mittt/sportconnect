import { IconTrophy } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';

/** CLIENT-SESSION-42: "No board yet" (the board was never built: an empty answer with a null `rankedAt`, not an error). */
export function BoardNeverBuilt({ title, hint }: { title?: string; hint?: string }) {
  const { t } = useTranslation('statistics');
  return (
    <StatsEmptyState
      icon={<IconTrophy className="size-6" aria-hidden="true" />}
      title={title ?? t('board.emptyTitle')}
      hint={hint ?? (title === undefined ? t('board.emptyHint') : undefined)}
    />
  );
}

/** A board that is loading. */
export function BoardLoading() {
  const { t } = useTranslation('statistics');
  return <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>;
}

/** A board that failed to load: the coded text when the server sent a code, else the generic line, with a retry. */
export function BoardError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation('statistics');
  return (
    <div className="py-6 text-center">
      <p role="alert" className="text-2sm text-text-danger">
        {getCodedErrorMessage(error) ?? t('board.error')}
      </p>
      <button
        type="button"
        className="mt-1 cursor-pointer text-2sm text-text-accent underline"
        onClick={onRetry}
      >
        {t('retry')}
      </button>
    </div>
  );
}
