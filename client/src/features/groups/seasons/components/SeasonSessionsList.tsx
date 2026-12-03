import { IconCalendarOff, IconInfoCircle } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { formatSessionSpan } from '@/shared/lib/seasonDates';
import { Button } from '@/shared/ui/button';
import type { SeasonCollectionMode, SeasonSession } from '../types';

interface SeasonSessionsListProps {
  mode: SeasonCollectionMode;
  sessions: readonly SeasonSession[];
  isLoading: boolean;
  /** The line for a failed load (coded copy), with its retry. */
  errorText?: string;
  onRetry: () => void;
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  /** An owner or admin of a season that can still change sees Remove on each row. */
  canRemove: boolean;
  /** A finalised or cancelled season: the numbers are frozen, the list is read-only. */
  frozen: boolean;
  /** The session being removed right now: its button waits. */
  removingId: number | null;
  onRemove: (session: SeasonSession) => void;
}

const TAG =
  'border-hairline shrink-0 rounded-full border-border-strong bg-surface-2 px-2 py-px text-2xs text-text-secondary';

/**
 * CLIENT-SESSION-67 (`design-reference-season.html`, the season's Sessions section): the sessions **in** the season, newest start first, 20 per page with
 * Load more: each row is the session's title and "start – end", a small tag for a session that is still ahead or under way or one cancelled after it was
 * linked ("not counted"), and, for an owner or admin, a Remove button. Adding a session is from the session itself (its footer), so there is no picker here.
 * Presentational: `SeasonDetail` owns the data and the confirmation.
 */
export function SeasonSessionsList({
  mode,
  sessions,
  isLoading,
  errorText,
  onRetry,
  hasMore,
  isFetchingMore,
  onLoadMore,
  canRemove,
  frozen,
  removingId,
  onRemove,
}: SeasonSessionsListProps) {
  const { t } = useTranslation('statistics');

  if (isLoading) {
    return <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>;
  }
  if (errorText !== undefined) {
    return (
      <div className="py-6 text-center">
        <p role="alert" className="text-2sm text-text-danger">
          {errorText}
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

  const hint = frozen
    ? null
    : canRemove
      ? `${t(mode === 'AUTO' ? 'group.seasons.sessions.hintAuto' : 'group.seasons.sessions.hintManual')} ${t('group.seasons.sessions.hintRemove')}`
      : null;

  return (
    <div data-testid="season-sessions">
      {frozen && (
        <p className="border-hairline mb-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-xs text-text-secondary">
          {t('group.seasons.sessions.frozen')}
        </p>
      )}
      {hint !== null && (
        <p className="border-hairline mb-2 flex gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-xs text-text-secondary">
          <IconInfoCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {hint}
        </p>
      )}
      {sessions.length === 0 ? (
        <StatsEmptyState
          icon={<IconCalendarOff className="size-6" aria-hidden="true" />}
          title={t(
            mode === 'AUTO'
              ? 'group.seasons.sessions.emptyAuto.title'
              : 'group.seasons.sessions.emptyManual.title',
          )}
          hint={t(
            mode === 'AUTO'
              ? 'group.seasons.sessions.emptyAuto.hint'
              : 'group.seasons.sessions.emptyManual.hint',
          )}
        />
      ) : (
        <ul>
          {sessions.map((session) => {
            const title = session.title ?? t('group.seasons.sessions.untitled');
            return (
              <li
                key={session.sessionId}
                className="border-hairline-t flex items-start gap-2.5 border-border py-2.5 first:border-t-0"
                data-testid={`season-session-${session.sessionId}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-2sm font-medium text-text-primary">{title}</p>
                  <p className="text-xs text-text-muted">
                    {formatSessionSpan(session.scheduledStart, session.scheduledEndAt)}
                  </p>
                </div>
                {session.status === 'CANCELLED' ? (
                  <span className={TAG}>{t('group.seasons.sessions.cancelledNotCounted')}</span>
                ) : session.status === 'SCHEDULED' || session.status === 'ONGOING' ? (
                  <span className={TAG}>
                    {t(`group.seasons.sessions.status.${session.status}`)}
                  </span>
                ) : null}
                {canRemove && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-text-danger text-text-danger hover:bg-bg-accent"
                    disabled={removingId === session.sessionId}
                    aria-label={t('group.seasons.sessions.removeAria', { title })}
                    onClick={() => onRemove(session)}
                  >
                    {t('group.seasons.sessions.remove')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {hasMore && (
        <div className="mt-2 flex justify-center">
          <Button variant="outline" size="sm" disabled={isFetchingMore} onClick={onLoadMore}>
            {t('group.seasons.sessions.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
