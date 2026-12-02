import {
  IconArrowLeft,
  IconArrowsUpDown,
  IconCalendarStats,
  IconInfoCircle,
  IconPlus,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocaleStore } from '@/app/localeStore';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { StatsEmptyState } from '@/shared/components/stats/StatsEmptyState';
import { useNow } from '@/shared/hooks/useNow';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { formatSeasonRange } from '@/shared/lib/seasonDates';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { ChoiceDialog } from '../../sessionConfig/components/ChoiceDialog';
import { seasonErrorText } from '../seasonErrors';
import {
  useCancelSeason,
  useCreateSeason,
  useSeason,
  useSeasonDefaults,
  useSeasons,
  useUpdateSeason,
} from '../seasonHooks';
import { FINISHED_STATUSES, OPEN_STATUSES } from '../seasonRules';
import { MAX_OPEN_SEASONS, type Season, type SeasonStatus } from '../types';
import { SeasonDetail } from './SeasonDetail';
import { LeaveSeasonDialog } from './LeaveSeasonDialog';
import { SeasonForm } from './SeasonForm';
import { SeasonStatusChip } from './SeasonStatusChip';

type Filter = 'all' | 'open' | 'finished';
type View =
  | { kind: 'list' }
  | { kind: 'detail'; seasonId: number }
  | { kind: 'create' }
  | { kind: 'edit'; seasonId: number };

const STATUSES: Record<Filter, readonly SeasonStatus[]> = {
  all: [],
  open: OPEN_STATUSES,
  finished: FINISHED_STATUSES,
};
const TAG =
  'border-hairline inline-flex items-center gap-1 rounded-full border-border-strong bg-surface-2 px-2 py-px text-2xs text-text-secondary';

interface SeasonsSegmentProps {
  groupId: number;
  /** An owner or admin creates, edits and cancels; a member reads. */
  canManage: boolean;
}

/**
 * CLIENT-SESSION-43 (`design-reference-season.html`): the **Seasons** segment of the group's Statistics tab. The list (status chips, the All, Open and Finished filter, Load
 * more, the "at most 2 open seasons" hint that disables Create), the create and edit form in place, and a season's detail header in place with Back. A season is opened from its
 * row; which view is open is local state, like the member detail of the Members segment. Reads and writes through the seasons hooks (any member reads, an owner or admin writes);
 * the stat list and ranking rule of a season are shown read-only. The segments of a season's detail (links, statistics, board, thread) come with CLIENT-SESSION-67, 68 and 69.
 */
export function SeasonsSegment({ groupId, canManage }: SeasonsSegmentProps) {
  const { t } = useTranslation('statistics');
  const locale = useLocaleStore((state) => state.locale);
  const now = useNow(30_000);
  const [view, setView] = useState<View>({ kind: 'list' });
  const [filter, setFilter] = useState<Filter>('all');
  const [isCancelOpen, setIsCancelOpen] = useState(false);

  const list = useSeasons(groupId, STATUSES[filter], true);
  // the open seasons count against the limit whatever the filter shows
  const open = useSeasons(groupId, OPEN_STATUSES, canManage);
  const limitReached = canManage && open.total >= MAX_OPEN_SEASONS;
  const openedId = view.kind === 'detail' || view.kind === 'edit' ? view.seasonId : null;
  const opened = useSeason(groupId, openedId);
  const formOpen = view.kind === 'create' || view.kind === 'edit';
  const defaults = useSeasonDefaults(groupId, formOpen);
  const create = useCreateSeason(groupId);
  const update = useUpdateSeason(groupId);
  const cancel = useCancelSeason(groupId);
  const known: Season[] = [...list.seasons, ...open.seasons];

  // A form with unsaved changes asks "Leave without saving?" before Back or Discard closes it (the form reports its state to the store).
  const formDirty = useSettingsDirtyStore((state) => state.dirty.seasonForm);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const toList = () => {
    create.reset();
    update.reset();
    setView({ kind: 'list' });
  };

  const backButton = (onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('group.seasons.detail.backAria')}
      className="mb-2.5 inline-flex cursor-pointer items-center gap-1 rounded-md text-2sm text-text-accent focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
    >
      <IconArrowLeft className="size-4" aria-hidden="true" />
      {t('group.seasons.detail.back')}
    </button>
  );
  const message = (text: string, retry?: () => void) => (
    <div className="py-6 text-center">
      <p role="alert" className="text-2sm text-text-danger">
        {text}
      </p>
      {retry !== undefined && (
        <button
          type="button"
          className="mt-1 cursor-pointer text-2sm text-text-accent underline"
          onClick={retry}
        >
          {t('retry')}
        </button>
      )}
    </div>
  );

  // ---- the form (create, or edit of the opened season)
  if (formOpen) {
    const editing = view.kind === 'edit' ? opened.data : null;
    if (view.kind === 'edit' && opened.isLoading)
      return <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>;
    if (view.kind === 'edit' && editing === undefined)
      return message(getCodedErrorMessage(opened.error) ?? t('group.seasons.error'));
    if (defaults.isLoading || defaults.data === undefined) {
      return defaults.isError ? (
        message(
          getCodedErrorMessage(defaults.error) ?? t('group.seasons.form.defaultsError'),
          () => void defaults.refetch(),
        )
      ) : (
        <p className="py-6 text-center text-2sm text-text-muted">
          {t('group.seasons.form.loadingDefaults')}
        </p>
      );
    }
    const saving = create.isPending || update.isPending;
    const failure = view.kind === 'create' ? create.error : update.error;
    const failed = view.kind === 'create' ? create.isError : update.isError;
    // Back and Discard close the form: a create returns to the list, an edit to the season.
    const closeForm = () => {
      if (view.kind === 'edit') {
        update.reset();
        setView({ kind: 'detail', seasonId: view.seasonId });
      } else {
        toList();
      }
    };
    const leaveForm = () => (formDirty ? setPendingLeave(() => closeForm) : closeForm());
    return (
      <div data-testid="seasons-segment">
        {backButton(leaveForm)}
        <SeasonForm
          key={view.kind === 'edit' ? view.seasonId : 'new'}
          season={editing ?? null}
          defaults={defaults.data}
          isSaving={saving}
          errorText={
            failed
              ? (seasonErrorText(t, failure, known, locale) ?? t('group.seasons.form.saveError'))
              : undefined
          }
          onDiscard={leaveForm}
          onCancelSeason={view.kind === 'edit' ? () => setIsCancelOpen(true) : undefined}
          onSubmit={(payload) => {
            if (view.kind === 'create') {
              create.mutate(payload, {
                onSuccess: (season) => setView({ kind: 'detail', seasonId: season.id }),
              });
            } else {
              update.mutate(
                { seasonId: view.seasonId, payload },
                { onSuccess: (season) => setView({ kind: 'detail', seasonId: season.id }) },
              );
            }
          }}
        />
        <LeaveSeasonDialog
          isOpen={pendingLeave !== null}
          onStay={() => setPendingLeave(null)}
          onLeave={() => {
            const leave = pendingLeave;
            setPendingLeave(null);
            leave?.();
          }}
        />
        {renderCancelDialog()}
      </div>
    );
  }

  // ---- a season's detail
  if (view.kind === 'detail') {
    const season = opened.data;
    return (
      <div data-testid="seasons-segment">
        {backButton(toList)}
        {opened.isLoading && (
          <p className="py-6 text-center text-2sm text-text-muted">{t('loading')}</p>
        )}
        {opened.isError &&
          message(
            getCodedErrorMessage(opened.error) ?? t('group.seasons.detail.notFound'),
            () => void opened.refetch(),
          )}
        {season !== undefined && (
          <SeasonDetail
            groupId={groupId}
            season={season}
            canManage={canManage}
            now={now}
            onEdit={() => setView({ kind: 'edit', seasonId: season.id })}
            onCancel={() => setIsCancelOpen(true)}
          />
        )}
        {renderCancelDialog()}
      </div>
    );
  }

  // ---- the list
  function renderCancelDialog() {
    const season = openedId === null ? undefined : opened.data;
    return (
      <>
        {cancel.isError && (
          <p role="alert" className="mt-2 text-2sm text-text-danger">
            {getCodedErrorMessage(cancel.error) ?? t('group.seasons.cancelDialog.error')}
          </p>
        )}
        <ChoiceDialog
          isOpen={isCancelOpen && season !== undefined}
          title={t('group.seasons.cancelDialog.title', { name: season?.name ?? '' })}
          body={t('group.seasons.cancelDialog.body')}
          choices={[
            {
              key: 'back',
              label: t('group.seasons.cancelDialog.back'),
              variant: 'outline',
              onSelect: () => setIsCancelOpen(false),
            },
            {
              key: 'confirm',
              label: t('group.seasons.cancelDialog.confirm'),
              variant: 'danger',
              onSelect: () => {
                if (season === undefined) return;
                setIsCancelOpen(false);
                cancel.mutate(season.id, {
                  onSuccess: () => setView({ kind: 'detail', seasonId: season.id }),
                });
              },
            },
          ]}
          onClose={() => setIsCancelOpen(false)}
        />
      </>
    );
  }

  const createButton = canManage ? (
    <Button
      variant="primary"
      size="sm"
      disabled={limitReached}
      aria-describedby={limitReached ? 'season-limit' : undefined}
      onClick={() => setView({ kind: 'create' })}
    >
      <IconPlus className="size-3.5" aria-hidden="true" />
      {t('group.seasons.create')}
    </Button>
  ) : null;

  let body: React.ReactNode;
  if (list.isLoading) {
    body = (
      <p className="py-6 text-center text-2sm text-text-muted">{t('group.seasons.loading')}</p>
    );
  } else if (list.isError) {
    body = message(
      getCodedErrorMessage(list.error) ?? t('group.seasons.error'),
      () => void list.refetch(),
    );
  } else if (list.seasons.length === 0) {
    const titleKey =
      filter === 'all'
        ? 'empty.title'
        : filter === 'open'
          ? 'empty.openTitle'
          : 'empty.finishedTitle';
    body = (
      <StatsEmptyState
        icon={<IconCalendarStats className="size-6" aria-hidden="true" />}
        title={t(`group.seasons.${titleKey}`)}
        hint={filter === 'all' ? t('group.seasons.empty.hint') : undefined}
        action={filter === 'all' ? (createButton ?? undefined) : undefined}
      />
    );
  } else {
    body = (
      <>
        <ul className="m-0 list-none p-0">
          {list.seasons.map((season) => (
            <li key={season.id} className="border-hairline-t border-border first:border-t-0">
              <button
                type="button"
                onClick={() => setView({ kind: 'detail', seasonId: season.id })}
                aria-label={t('group.seasons.openSeason', { name: season.name })}
                className="grid w-full cursor-pointer gap-1.5 rounded-md py-3 text-left focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-sm font-semibold text-text-primary">{season.name}</span>
                  <SeasonStatusChip status={season.status} />
                </span>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-text-muted">
                  {season.startDate !== null && season.endDate !== null && (
                    <span>{formatSeasonRange(season.startDate, season.endDate, locale)}</span>
                  )}
                  <span className={TAG}>{t(`group.seasons.mode.${season.collectionMode}`)}</span>
                  {season.inheritRanks && (
                    <span className={TAG}>
                      <IconArrowsUpDown className="size-3" aria-hidden="true" />
                      {t('group.seasons.fromRanks')}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {list.hasNextPage && (
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
              className="cursor-pointer text-2sm text-text-accent underline disabled:cursor-default disabled:opacity-60"
            >
              {list.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div data-testid="seasons-segment">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{t('group.seasons.title')}</h3>
        {list.seasons.length > 0 || filter !== 'all' ? createButton : null}
      </div>
      {limitReached && (
        <p
          id="season-limit"
          className="border-hairline mb-3 flex items-start gap-2 rounded-lg border-border bg-surface-1 px-2.5 py-2 text-xs text-text-secondary"
        >
          <IconInfoCircle className="mt-px size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
          {t('group.seasons.limitHint')}
        </p>
      )}
      <div
        role="group"
        aria-label={t('group.seasons.filter.ariaLabel')}
        className="mb-3 flex flex-wrap gap-1.5"
      >
        {(['all', 'open', 'finished'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              'border-hairline cursor-pointer rounded-full border-border-strong px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none',
              filter === key
                ? 'border-border-accent bg-bg-accent font-medium text-text-accent'
                : 'bg-surface-2 text-text-secondary hover:bg-surface-1',
            )}
          >
            {t(`group.seasons.filter.${key}`)}
          </button>
        ))}
      </div>
      {body}
    </div>
  );
}
