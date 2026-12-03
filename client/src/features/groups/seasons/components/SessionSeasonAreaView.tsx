import { IconCalendarEvent } from '@tabler/icons-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { formatSeasonRange } from '@/shared/lib/seasonDates';
import { Button } from '@/shared/ui/button';
import type { SeasonAreaState } from '../seasonAreaState';
import type { FittingSeason } from '../types';

interface SessionSeasonAreaViewProps {
  state: SeasonAreaState;
  /** The button of a `manager` state: add, add back or remove the session. */
  onAction: (action: 'ADD' | 'READD' | 'REMOVE', season: FittingSeason) => void;
  /** A change is being saved: the button waits. */
  isPending: boolean;
  /** A failed change, kept under the area so the owner can try again. */
  errorText?: string;
}

const HINT = 'inline-flex min-w-0 items-center gap-1 text-2xs text-text-muted';

/**
 * The season's hint, in two lines (owner, 2026-12-02): its name, then a calendar icon and its first and last day. The dates are left out for a group whose
 * region has no timezone (the server answers none).
 */
function SeasonHint({ season }: { season: FittingSeason }) {
  const locale = useLocaleStore((state) => state.locale);
  const range =
    season.startDate !== null && season.endDate !== null
      ? formatSeasonRange(season.startDate, season.endDate, locale)
      : null;
  return (
    <span className="flex min-w-0 flex-col text-2xs text-text-muted" data-testid="season-hint">
      <span className="truncate font-medium text-text-primary">{season.name}</span>
      {range !== null && (
        <span className="inline-flex items-center gap-1">
          <IconCalendarEvent className="size-3.5 shrink-0" aria-hidden="true" />
          {range}
        </span>
      )}
    </span>
  );
}

/**
 * CLIENT-SESSION-67 (`design-reference-season.html`, "Session footer"): the season area of a group session's detail, the left-aligned row of its bottom bar.
 * An owner or admin gets one button and, on its right, the season's name; a disabled button explains itself in a tip on hover and on keyboard focus (the
 * button itself cannot take focus, so the wrapper does). A member sees the hint only. Presentational: `SessionSeasonArea` reads the data and does the calls.
 */
export function SessionSeasonAreaView({
  state,
  onAction,
  isPending,
  errorText,
}: SessionSeasonAreaViewProps) {
  const { t } = useTranslation('statistics');
  const tipId = useId();

  if (state.kind === 'loading') {
    return <div className="h-7" aria-hidden="true" data-testid="season-area-loading" />;
  }
  if (state.kind === 'error') {
    return (
      <p className={HINT} data-testid="season-area">
        {t('group.seasons.area.hintError')}
      </p>
    );
  }
  if (state.kind === 'member') {
    return state.season === null ? (
      <p className={HINT} data-testid="season-area">
        <IconCalendarEvent className="size-3.5 shrink-0" aria-hidden="true" />
        {t('group.seasons.area.hintNone')}
      </p>
    ) : (
      <div data-testid="season-area">
        <SeasonHint season={state.season} />
      </div>
    );
  }
  if (state.kind === 'managerDisabled') {
    const tip = t(
      state.reason === 'NO_SEASON'
        ? 'group.seasons.area.tipNone'
        : state.reason === 'DRAFT'
          ? 'group.seasons.area.tipDraft'
          : 'group.seasons.area.tipCancelled',
    );
    return (
      <div className="flex flex-wrap items-center gap-2.5" data-testid="season-area">
        <span className="group relative inline-block">
          {/* aria-disabled, not disabled: the button stays focusable, so the tip shows on keyboard focus as well as on hover */}
          <Button
            variant="outline"
            size="sm"
            aria-disabled="true"
            aria-describedby={tipId}
            className="cursor-not-allowed opacity-50"
            onClick={(event) => event.preventDefault()}
          >
            {t('group.seasons.area.add')}
          </Button>
          <span
            id={tipId}
            role="tooltip"
            className="pointer-events-none absolute left-0 top-full z-10 mt-1.5 hidden rounded-md bg-text-primary px-2 py-1.5 text-xs whitespace-nowrap text-surface-0 group-focus-within:block group-hover:block"
          >
            {tip}
          </span>
        </span>
      </div>
    );
  }
  const label =
    state.action === 'REMOVE'
      ? t('group.seasons.area.remove')
      : state.action === 'READD'
        ? t('group.seasons.area.readd')
        : t('group.seasons.area.add');
  return (
    <div className="flex flex-col gap-1" data-testid="season-area">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          variant={state.action === 'REMOVE' ? 'outline' : 'primary'}
          size="sm"
          disabled={isPending}
          onClick={() => onAction(state.action, state.season)}
        >
          {label}
        </Button>
        <SeasonHint season={state.season} />
      </div>
      {errorText !== undefined && (
        <p role="alert" className="text-2sm text-text-danger">
          {errorText}
        </p>
      )}
    </div>
  );
}
