import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { cn } from '@/shared/lib/utils';
import { LoadMoreButton } from '@/shared/components/stats/LoadMoreButton';
import { StatValue } from '@/shared/components/stats/StatValue';
import { statColumnLabel } from '@/shared/lib/statsCatalog';
import type { LeaderboardEntry, LeaderboardResponse } from '@/shared/types/leaderboard';
import { boardColumns, type BoardColumn } from '../boardColumns';
import { BoardPlayers } from './BoardPlayers';
import { CARD_INDENT, RankBadge, RankMedal } from './RankBadge';
import { RankChange } from './RankChange';

interface LeaderboardBoardProps {
  /** The first page of the board: its `sort` (the columns), `kind` and `me`. */
  board: LeaderboardResponse;
  /** Every entry loaded so far. */
  entries: LeaderboardEntry[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
  /**
   * CLIENT-SESSION-68 (a finalised season that started from the group's ranks): the arrow is the move **since the season started** (`initRank` minus the final rank),
   * and each row shows "Started: #N" (a Started column in the table); a subject with no `initRank` shows no move and a dash.
   */
  sinceStart?: boolean;
}

const entryKey = (entry: LeaderboardEntry) => entry.players.map((player) => player.id).join('+');

function columnLabel(column: BoardColumn, scoreLabel: string): string {
  return column.statKey === null ? scoreLabel : statColumnLabel(column.statKey);
}

/**
 * CLIENT-SESSION-42: a leaderboard (`design-reference-leaderboard.html`), built once for the group's, the region's, the country's and (CLIENT-SESSION-68)
 * the season's board. Below 640px of its own width a row is a card (rank and change, the name(s) on **the same line**, then one line of "Label: value" pairs), from
 * 640px a table. The columns are the board's own `sort` list. Equal entries share a rank (1, 1, 3). The signed-in user's own row is
 * marked "(You)" and tinted; when `me` is not among the loaded entries it is pinned under them after a dashed divider, in the **same** list
 * (one header only). Cursor paging: "Load more" sends the previous `nextCursor`.
 */
export function LeaderboardBoard({
  board,
  entries,
  hasNextPage,
  isFetchingNextPage,
  isPageError,
  onLoadMore,
  sinceStart = false,
}: LeaderboardBoardProps) {
  const { t } = useTranslation('statistics');
  const meId = useAuthStore((state) => state.user?.id);
  const columns = boardColumns(board.sort);
  const scoreLabel = t('board.score');
  const isPair = board.kind === 'PARTNER';
  const loadedKeys = new Set(entries.map(entryKey));
  const pinned = board.me !== null && !loadedKeys.has(entryKey(board.me)) ? board.me : null;
  const isMine = (entry: LeaderboardEntry) =>
    meId !== undefined &&
    entry.players.some((player) => player.id.toLowerCase() === meId.toLowerCase());
  const label = t('groups.ariaLabel', { defaultValue: t('wide.title') });

  const moveOf = (entry: LeaderboardEntry) => (sinceStart ? entry.initRank : entry.prevRank);
  const started = (entry: LeaderboardEntry) =>
    entry.initRank === null ? null : `#${entry.initRank}`;

  const rowCells = (entry: LeaderboardEntry) =>
    columns.map((column, index) => (
      <td key={column.id} className="px-2.5 py-2 text-right">
        <StatValue statKey={column.statKey ?? 'score'} value={entry.values[index]} />
      </td>
    ));

  const tableRow = (entry: LeaderboardEntry, key: string) => (
    <tr
      key={key}
      className={cn('border-hairline-t border-border', isMine(entry) && 'bg-bg-accent/40')}
      data-me={isMine(entry) ? 'true' : undefined}
    >
      <td className="py-2 pr-2">
        <RankBadge rank={entry.rank} />
      </td>
      <td className="py-2 pr-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <RankMedal rank={entry.rank} />
          <BoardPlayers players={entry.players} meId={meId} />
          <RankChange
            rank={entry.rank}
            prevRank={moveOf(entry)}
            since={sinceStart ? 'start' : 'build'}
          />
        </div>
      </td>
      {rowCells(entry)}
      {sinceStart && (
        <td className="px-2.5 py-2 text-right" data-testid="board-started">
          {started(entry) ?? <span aria-label={t('noValue')}>–</span>}
        </td>
      )}
    </tr>
  );

  const card = (entry: LeaderboardEntry, key: string) => (
    <li
      key={key}
      className={cn(
        'border-hairline relative rounded-lg border-border bg-surface-2 px-3 py-2.5',
        isMine(entry) && 'border-border-accent bg-bg-accent/40',
      )}
      data-me={isMine(entry) ? 'true' : undefined}
    >
      <div className="mb-1.5 flex min-w-0 items-center gap-2">
        <RankBadge rank={entry.rank} />
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <RankMedal rank={entry.rank} />
          <BoardPlayers players={entry.players} meId={meId} />
          <RankChange
            rank={entry.rank}
            prevRank={moveOf(entry)}
            since={sinceStart ? 'start' : 'build'}
          />
        </div>
      </div>
      <dl className={`flex flex-wrap gap-x-3 gap-y-0.5 text-2xs ${CARD_INDENT}`}>
        {columns.map((column, index) => (
          <div key={column.id} className="flex gap-1" data-stat={column.statKey ?? 'score'}>
            <dt className="text-text-muted">{columnLabel(column, scoreLabel)}:</dt>
            <dd className="font-medium">
              <StatValue statKey={column.statKey ?? 'score'} value={entry.values[index]} />
            </dd>
          </div>
        ))}
        {sinceStart && started(entry) !== null && (
          <div className="flex gap-1" data-stat="started">
            <dt className="text-text-muted">{t('board.started')}:</dt>
            <dd className="font-medium">{started(entry)}</dd>
          </div>
        )}
      </dl>
    </li>
  );

  const separator = (
    <div
      role="separator"
      aria-label={t('board.pinned')}
      className="my-1 border-t border-dashed border-border-strong"
    />
  );

  return (
    <div className="@container" data-testid="leaderboard-board">
      <table
        className="hidden w-full border-collapse text-2sm @min-[40rem]:table"
        aria-label={label}
        data-testid="board-table"
      >
        <thead>
          <tr>
            <th scope="col" className="pb-2 text-left text-2xs font-medium text-text-muted">
              {t('board.rank')}
            </th>
            <th scope="col" className="pb-2 text-left text-2xs font-medium text-text-muted">
              {isPair ? t('board.pair') : t('board.player')}
            </th>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className="px-2.5 pb-2 text-right text-2xs font-medium whitespace-nowrap text-text-muted"
              >
                {columnLabel(column, scoreLabel)}
              </th>
            ))}
            {sinceStart && (
              <th
                scope="col"
                className="px-2.5 pb-2 text-right text-2xs font-medium whitespace-nowrap text-text-muted"
              >
                {t('board.started')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => tableRow(entry, `${entryKey(entry)}-${index}`))}
          {pinned !== null && (
            <>
              <tr>
                <td colSpan={2 + columns.length + (sinceStart ? 1 : 0)} className="p-0">
                  {separator}
                </td>
              </tr>
              {tableRow(pinned, 'pinned')}
            </>
          )}
        </tbody>
      </table>
      <ul
        className="flex flex-col gap-2 @min-[40rem]:hidden"
        aria-label={label}
        data-testid="board-cards"
      >
        {entries.map((entry, index) => card(entry, `${entryKey(entry)}-${index}`))}
        {pinned !== null && (
          <>
            <li role="presentation">{separator}</li>
            {card(pinned, 'pinned')}
          </>
        )}
      </ul>
      <LoadMoreButton
        hasNextPage={hasNextPage}
        isFetching={isFetchingNextPage}
        isError={isPageError}
        onLoadMore={onLoadMore}
      />
    </div>
  );
}
