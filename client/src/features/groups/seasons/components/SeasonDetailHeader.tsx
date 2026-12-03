import { IconArrowsUpDown, IconBan, IconLock, IconPencil } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { formatSeasonRange } from '@/shared/lib/seasonDates';
import { Button } from '@/shared/ui/button';
import { canCancelSeason, canEditSeason } from '../seasonRules';
import type { Season } from '../types';
import { SeasonStatusChip } from './SeasonStatusChip';

interface SeasonDetailHeaderProps {
  season: Season;
  /** An owner or admin sees the actions. */
  canManage: boolean;
  /** The clock the Edit button follows (the server refuses an edit once the start has passed, whatever the status says). */
  now: Date;
  onEdit: () => void;
  onCancel: () => void;
  /** CLIENT-SESSION-67: an owner or admin of a `COMPLETED` season sees Finalise now. */
  canFinalise: boolean;
  onFinalise: () => void;
}

/**
 * CLIENT-SESSION-43 (`design-reference-season.html`, "Season detail"): the header of a season opened from the list: its name and status, the dates, the timezone, how
 * its sessions are counted and whether it starts from the group's ranks, then, for an owner or admin, the actions the status allows (Edit while `SCHEDULED` and not
 * started, Cancel season while `SCHEDULED` or `ONGOING`, Finalise now while `COMPLETED`) and a note for a finished season. The sessions of the season are `SeasonDetail`'s section
 * below it; statistics, board and thread are the next tickets.
 */
export function SeasonDetailHeader({
  season,
  canManage,
  now,
  onEdit,
  onCancel,
  canFinalise,
  onFinalise,
}: SeasonDetailHeaderProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const range =
    season.startDate !== null && season.endDate !== null
      ? formatSeasonRange(season.startDate, season.endDate, locale)
      : null;
  const finalisedOn =
    season.finalisedAt === null
      ? ''
      : new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          ...(season.timezone === null ? {} : { timeZone: season.timezone }),
        }).format(new Date(season.finalisedAt));
  const note =
    season.status === 'FINALISED'
      ? {
          icon: <IconLock className="size-3.5" aria-hidden="true" />,
          text: t('group.seasons.detail.finalised', { date: finalisedOn }),
        }
      : season.status === 'CANCELLED'
        ? {
            icon: <IconBan className="size-3.5" aria-hidden="true" />,
            text: t('group.seasons.detail.cancelled'),
          }
        : season.status === 'COMPLETED'
          ? { icon: null, text: t('group.seasons.detail.completed') }
          : null;
  const showEdit = canManage && canEditSeason(season, now);
  const showCancel = canManage && canCancelSeason(season);

  return (
    <div
      className="border-hairline mb-3 grid gap-2 rounded-xl border-border bg-surface-2 p-3.5"
      data-testid="season-detail-header"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-text-primary">{season.name}</h3>
        <SeasonStatusChip status={season.status} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
        {range !== null && <span>{range}</span>}
        {season.timezone !== null && <span>{season.timezone}</span>}
        <span className="border-hairline inline-flex items-center gap-1 rounded-full border-border-strong bg-surface-2 px-2 py-px text-2xs text-text-secondary">
          {t(`group.seasons.mode.${season.collectionMode}`)}
        </span>
        {season.inheritRanks && (
          <span className="border-hairline inline-flex items-center gap-1 rounded-full border-border-strong bg-surface-2 px-2 py-px text-2xs text-text-secondary">
            <IconArrowsUpDown className="size-3" aria-hidden="true" />
            {t('group.seasons.fromRanks')}
          </span>
        )}
        {season.collectionMode === 'MANUAL' && (
          <span>{t('group.seasons.detail.linked', { count: season.linkedSessionCount })}</span>
        )}
      </div>
      {(showEdit || showCancel || canFinalise) && (
        <div className="flex flex-wrap gap-2">
          {showEdit && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              <IconPencil className="size-3.5" aria-hidden="true" />
              {t('group.seasons.detail.edit')}
            </Button>
          )}
          {canFinalise && (
            <Button variant="primary" size="sm" onClick={onFinalise}>
              <IconLock className="size-3.5" aria-hidden="true" />
              {t('group.seasons.finalise.button')}
            </Button>
          )}
          {showCancel && (
            <Button
              variant="outline"
              size="sm"
              className="border-text-danger text-text-danger"
              onClick={onCancel}
            >
              <IconBan className="size-3.5" aria-hidden="true" />
              {t('group.seasons.detail.cancel')}
            </Button>
          )}
        </div>
      )}
      {note !== null && (
        <p
          className="border-hairline flex items-center gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-xs text-text-secondary"
          data-testid="season-note"
        >
          {note.icon}
          {note.text}
        </p>
      )}
    </div>
  );
}
