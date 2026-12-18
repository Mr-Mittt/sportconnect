import { IconClock, IconLoader2, IconRefresh } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { getApiError } from '@/shared/lib/apiError';
import { useCountdown } from '@/shared/hooks/useCountdown';
import { Button } from '@/shared/ui/button';
import { useRefreshAvailableAt, useRefreshGroupBoard } from '../useRefreshGroupBoard';

interface BuildNowButtonProps {
  groupId: number;
  /** CLIENT-SESSION-68: builds this season's board (with its own cooldown) instead of the group's. */
  seasonId?: number;
  /** CLIENT-SESSION-82: the group's leaderboard reset is being recounted: the server refuses a build then (409 `SESSION_GROUP_RESET_IN_PROGRESS`), so the button is off. */
  disabled?: boolean;
}

/**
 * CLIENT-SESSION-42: the owner's or admin's **Build now** for the group board. Ready, building (disabled, spinner), or in the cooldown
 * (disabled, "Available again in 38 min"): the time comes from the refresh answer (`nextRefreshAt`) or from a 429's `retryAfterSeconds`, kept in the
 * query cache so it survives a tab switch, and counts down every second. A 409 or 403 shows its coded text; the cooldown 429 shows the countdown instead.
 */
export function BuildNowButton({ groupId, seasonId, disabled = false }: BuildNowButtonProps) {
  const { t } = useTranslation('statistics');
  const refresh = useRefreshGroupBoard(groupId, seasonId);
  const availableAt = useRefreshAvailableAt(groupId, seasonId);
  const remaining = useCountdown(availableAt);
  const error = refresh.error === null ? null : getApiError(refresh.error);
  const showError = error !== null && error.code !== 'SESSION_RANKING_COOLDOWN';
  const cooling = remaining > 0;
  const time =
    remaining >= 60
      ? t('board.minutes', { count: Math.ceil(remaining / 60) })
      : t('board.seconds', { count: remaining });

  if (refresh.isPending) {
    return (
      <Button type="button" size="sm" variant="outline" disabled aria-busy="true">
        <IconLoader2 className="size-3.5 animate-spin" aria-hidden="true" />
        {t('board.building')}
      </Button>
    );
  }
  return (
    <div className="flex flex-col items-end gap-1" data-testid="build-now">
      <Button
        type="button"
        size="sm"
        variant={cooling ? 'outline' : 'default'}
        disabled={cooling || disabled}
        aria-describedby={cooling ? 'build-now-note' : undefined}
        onClick={() => refresh.mutate()}
      >
        {cooling ? (
          <IconClock className="size-3.5" aria-hidden="true" />
        ) : (
          <IconRefresh className="size-3.5" aria-hidden="true" />
        )}
        {t('board.buildNow')}
      </Button>
      {cooling && (
        <span id="build-now-note" className="text-2xs text-text-muted">
          {t('board.availableIn', { time })}
        </span>
      )}
      {showError && (
        <p role="alert" className="text-2xs text-text-danger">
          {getCodedErrorMessage(refresh.error) ?? t('board.buildError')}
        </p>
      )}
    </div>
  );
}
