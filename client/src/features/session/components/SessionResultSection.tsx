import { IconPencil } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Switch } from '@/shared/ui/switch';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import type { RecordSchema } from '../recordSchema';
import { withYouMark, type PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { readTeams } from '../recordData';
import { buildScoreboard } from '../scoreboard';
import { showableRecords } from '../showableRecords';
import { ResultScoreboard } from './ResultScoreboard';
import { RecordCard, RecordListHeader } from './RecordCard';
import { RecordGroups } from './RecordGroups';
import { RankedRowActions } from './RankedRowActions';
import { copyRecordIdAction } from './rowActions';
import { RowActionsMenu } from './RowActionsMenu';
import { ProposeRankedAction } from './ProposeRankedAction';
import { isRankedGame } from '../resultTypes';
import { countsForScoreboard, isNeverCounted, isUnscoredRankedGame } from '../rankedGame';
import { SessionFormSection } from './SessionFormSection';
import { EmptyHint } from '@/shared/components/EmptyHint';

interface SessionResultSectionProps {
  /** i18next `"namespace:key.path"` prefix that overrides this component's copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
  schema: RecordSchema;
  /** `undefined` while loading. */
  records: SessionRecord[] | undefined;
  isLoading: boolean;
  isError: boolean;
  names: PlayerNames;
  locale: 'en' | 'vi';
  /** A JOINED participant inside the 24-hour window: the Update button shows. */
  canEdit: boolean;
  /** CLIENT-SESSION-75: may propose a ranked game; defaults to `canEdit`. */
  canRank?: boolean;
  /** CLIENT-SESSION-75: may confirm a game naming them; defaults to `canEdit`. */
  canConfirm?: boolean;
  /** The 24 hours after `scheduledEndAt` have passed: a line explains why nothing can change. */
  windowClosed: boolean;
  /** The caller, for the "my results" switch and the highlighted scoreboard row. */
  currentUserId?: string;
  /** The JOINED participants: every one of them gets a scoreboard row. */
  playerIds: string[];
  /** The session, for the confirm call of a ranked game's row. */
  sessionId: number;
  /** The sport's statistics switch is on: ranked games carry their confirm and details buttons. */
  rankingEnabled?: boolean;
  /** CLIENT-SESSION-79: a SCHEDULED session has no scoreboard anywhere (nothing has been played): none in the section. */
  hideScoreboard?: boolean;
  /** CLIENT-SESSION-79: an ONGOING session's collapsed scoreboard lists only players with a counted game; open lists every player. */
  recordedPlayersOnlyWhenCollapsed?: boolean;
  onUpdate: () => void;
}

/**
 * CLIENT-GL-38: the session detail's collapsible Result section (collapsed by default), under Players.
 * It lists the session's saved records, oldest first (#1, #2, ...), each drawn from the sport's record
 * schema (`RecordCard`); the header's Update button opens the record dialog and only shows for a JOINED
 * participant inside the window. A record that fails the schema is skipped, not shown. CLIENT-GL-49: below the
 * list, the collapsible scoreboard (`ResultScoreboard`, open by default) of the whole session, built from the sport's `record.scoreboard`; the
 * "my results" switch narrows the list only, never the scoreboard.
 */
export function SessionResultSection({
  i18nOverridePrefix,
  schema,
  records,
  isLoading,
  isError,
  names,
  locale,
  canEdit,
  canRank = canEdit,
  canConfirm = canEdit,
  windowClosed,
  currentUserId,
  playerIds,
  sessionId,
  rankingEnabled = false,
  hideScoreboard = false,
  recordedPlayersOnlyWhenCollapsed = false,
  onUpdate,
}: SessionResultSectionProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  // The caller's name is marked "(you)" in the lists and the ranked-game dialogs; the scoreboard keeps the plain names (it highlights the caller itself).
  const youMark = t('detail.qualifier.you');
  const youNames = useMemo(
    () => withYouMark(names, currentUserId, youMark),
    [names, currentUserId, youMark],
  );
  const [open, setOpen] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  /** The scoreboard is open until the user folds it; the state lives here so it survives opening and closing the section. */
  const [scoreboardOpen, setScoreboardOpen] = useState(true);
  const saved = records === undefined ? [] : showableRecords(schema, records);
  // CLIENT-GL-39: the "my results" switch narrows the list (and the 3-latest preview) to the games the caller plays in;
  // the heading reads `Results (mine/all)` while it is on, and the number of all games otherwise.
  const shown =
    mineOnly && currentUserId !== undefined
      ? saved.filter((record) =>
          readTeams(record.data, schema)?.teams.some((team) =>
            team.players.includes(currentUserId),
          ),
        )
      : saved;
  const emptyText = mineOnly && saved.length > 0 ? t('result.myRecordsEmpty') : t('result.empty');
  // The scoreboard counts every game except a PREPARED one (still waiting for confirmations).
  const counted = saved.filter(countsForScoreboard);
  // CLIENT-SESSION-79: who has a counted game; the collapsed ONGOING scoreboard lists only them.
  const recordedIds = new Set<string>();
  for (const record of counted) {
    readTeams(record.data, schema)?.teams.forEach((team) => team.players.forEach((id) => recordedIds.add(id)));
  }
  const buildScoreboardNode = (collapsed: boolean) => {
    if (hideScoreboard || !schema.scoreboard.enabled || counted.length === 0) return null;
    const rows = buildScoreboard({
      schema,
      records: counted,
      joinedIds: playerIds,
      names,
      formerPlayerLabel: t('result.formerPlayer'),
    });
    const shownRows =
      collapsed && recordedPlayersOnlyWhenCollapsed ? rows.filter((row) => recordedIds.has(row.userId)) : rows;
    if (shownRows.length === 0) return null;
    return (
      <ResultScoreboard
        i18nOverridePrefix={i18nOverridePrefix}
        schema={schema}
        locale={locale}
        currentUserId={currentUserId}
        open={scoreboardOpen}
        onOpenChange={setScoreboardOpen}
        rows={shownRows}
      />
    );
  };
  const scoreboard = buildScoreboardNode(false);
  const collapsedScoreboard = buildScoreboardNode(true);
  // CLIENT-SESSION-79: copy-id is an item of the row's three-dot menu.
  const copyButton = (record: SessionRecord) =>
    canEdit ? { recordId: record.id, label: t('result.copyId') } : undefined;
  // A ranked game's row gets the confirm and details buttons (ranking on); every other row only the copy button.
  const rowAction = (record: SessionRecord) =>
    rankingEnabled && !isRankedGame(record) ? (
      <ProposeRankedAction
        i18nOverridePrefix={i18nOverridePrefix}
        sessionId={sessionId}
        record={record}
        schema={schema}
        names={youNames}
        locale={locale}
        currentUserId={currentUserId}
        canEdit={canRank}
        copy={copyButton(record)}
      />
    ) : rankingEnabled && isRankedGame(record) ? (
      <RankedRowActions
        i18nOverridePrefix={i18nOverridePrefix}
        sessionId={sessionId}
        record={record}
        schema={schema}
        names={youNames}
        currentUserId={currentUserId}
        canConfirm={canConfirm}
        copy={copyButton(record)}
      />
    ) : (
      <RowActionsMenu
        i18nOverridePrefix={i18nOverridePrefix}
        actions={canEdit ? [copyRecordIdAction({ recordId: record.id, label: t('result.copyId') })] : []}
      />
    );
  const renderRows = (list: typeof shown) => (
    <ol className="flex flex-col gap-1.5">
      {list.map((record) => (
        <RecordCard
          key={record.id}
          schema={schema}
          data={record.data}
          names={youNames}
          locale={locale}
          text={{ formerPlayer: t('result.formerPlayer') }}
          neutral={isUnscoredRankedGame(record, schema)}
          deleted={isNeverCounted(record, schema, windowClosed)}
          title={t('result.ranking.notCounted')}
          action={rowAction(record)}
        />
      ))}
    </ol>
  );
  // CLIENT-SESSION-54: two groups, Ranked games on top. Collapsed: plain titles with counts and the 3 latest of each;
  // open: every game, each group foldable.
  const renderGroups = (collapsed: boolean) => (
    <div className="flex flex-col gap-1">
      <RecordListHeader
        schema={schema}
        text={{ teamWinner: t('result.teamWinner'), teamLoser: t('result.teamLoser') }}
      />
      <RecordGroups
        records={shown}
        collapsed={collapsed}
        text={{
          ranked: (count) => t('result.groups.ranked', { count }),
          normal: (count) => t('result.groups.normal', { count }),
          collapseGroup: (title) => t('result.groups.collapse', { title }),
          expandGroup: (title) => t('result.groups.expand', { title }),
        }}
        renderList={renderRows}
      />
    </div>
  );

  return (
    <section aria-label={t('result.label')}>
      <SessionFormSection
        i18nOverridePrefix={i18nOverridePrefix}
        title={
          mineOnly && currentUserId !== undefined
            ? t('result.headingMine', { mine: shown.length, count: saved.length })
            : t('result.heading', { count: saved.length })
        }
        open={open}
        onOpenChange={setOpen}
        scrollIntoViewOnOpen
        // Collapsed (owner, 2026-11-13): an empty section says so, a section with records shows the 3 latest and a line
        // saying it is a short list; opening it shows them all.
        summary={
          isLoading || isError ? undefined : shown.length === 0 && collapsedScoreboard === null ? (
            <EmptyHint size="2xs">{emptyText}</EmptyHint>
          ) : (
            <div className="flex flex-col gap-2">
              {shown.length === 0 ? (
                <EmptyHint size="2xs">{emptyText}</EmptyHint>
              ) : (
                renderGroups(true)
              )}
              {collapsedScoreboard}
            </div>
          )
        }
        actions={
          <>
            <span title={t('result.myRecords')} className="mr-1 flex items-center">
              <Switch
                checked={mineOnly}
                onCheckedChange={setMineOnly}
                aria-label={t('result.myRecords')}
              />
            </span>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 rounded-full px-2 sm:px-3"
                aria-label={t('result.update')}
                title={t('result.update')}
                onClick={onUpdate}
              >
                <IconPencil className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('result.update')}</span>
              </Button>
            )}
          </>
        }
      >
        {windowClosed && <p className="text-2xs text-text-secondary">{t('result.windowClosed')}</p>}
        {isLoading && <p className="text-2xs text-text-muted">{t('common.loading')}</p>}
        {isError && <p className="text-2xs text-text-danger">{t('result.loadError')}</p>}
        {!isLoading && !isError && shown.length === 0 && (
          <EmptyHint size="2xs">{emptyText}</EmptyHint>
        )}
        {shown.length > 0 && renderGroups(false)}
        {!isLoading && !isError && scoreboard}
      </SessionFormSection>
    </section>
  );
}
