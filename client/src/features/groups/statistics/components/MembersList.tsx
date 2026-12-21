import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/app/authStore';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { LoadMoreButton } from '@/shared/components/stats/LoadMoreButton';
import { StatsPlayers } from '@/shared/components/stats/StatsPlayers';
import { StatsTable } from '@/shared/components/stats/StatsTable';
import { foldText } from '@/shared/lib/foldText';
import { Input } from '@/shared/ui/input';
import type { GroupStatisticsMember } from '@/shared/types/groupStatistics';

interface MembersListProps {
  /** The group's own columns, in order. */
  columns: readonly string[];
  rows: GroupStatisticsMember[];
  total: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isPageError: boolean;
  onLoadMore: () => void;
  /** A row opens that member's detail. */
  onOpenMember: (userId: string) => void;
}

/**
 * CLIENT-SESSION-65: the Members segment's list: one row per member with totals in the group's columns, most games first (the server's order),
 * in the shared statistics table (a card per row on a phone, a table from 640px). A row opens the member's detail. "n of total" says how
 * many are shown; Load more fetches the next page.
 *
 * CLIENT-SESSION-42 (owner, 2026-12-01): the signed-in user's own row is **first** (among the loaded rows) and marked "(You)"; a **search box**
 * ("Member name") sits centred on the title's line and filters by name, ignoring case and accents. The server pages by 20 and has no name
 * search, so a typed query also loads the remaining pages (one after another) so a member on a later page is found.
 */
export function MembersList({
  columns,
  rows,
  total,
  hasNextPage,
  isFetchingNextPage,
  isPageError,
  onLoadMore,
  onOpenMember,
}: MembersListProps) {
  const { t } = useTranslation('statistics');
  const meId = useAuthStore((state) => state.user?.id);
  const [query, setQuery] = useState('');
  const folded = foldText(query);

  // A query needs every member: bring in the pages still missing, one at a time (never while a page is failing or loading).
  useEffect(() => {
    if (folded !== '' && hasNextPage && !isFetchingNextPage && !isPageError) onLoadMore();
  }, [folded, hasNextPage, isFetchingNextPage, isPageError, onLoadMore]);

  const shown = useMemo(() => {
    const mine = (row: GroupStatisticsMember) =>
      meId !== undefined && row.member.id.toLowerCase() === meId.toLowerCase();
    const matching =
      folded === ''
        ? rows
        : rows.filter((row) =>
            foldText(row.member.fullName ?? t('groups.formerPlayer')).includes(folded),
          );
    return [...matching.filter(mine), ...matching.filter((row) => !mine(row))];
  }, [rows, folded, meId, t]);

  return (
    <section aria-label={t('group.membersTitle')}>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-text-primary">
          {t('group.membersTitle')}
        </h3>
        <div className="flex min-w-0 flex-1 justify-center">
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('group.searchPlaceholder')}
            aria-label={t('group.searchAria')}
            className="w-full max-w-52"
            data-testid="member-search"
          />
        </div>
        <span className="shrink-0 text-2xs text-text-muted">
          {t('groups.count', { shown: shown.length, total: folded === '' ? total : shown.length })}
        </span>
      </div>
      {shown.length === 0 && folded !== '' && !hasNextPage ? (
        <EmptyHint className="py-6">{t('group.noMatches')}</EmptyHint>
      ) : (
        <StatsTable
          columns={columns}
          subject="player"
          ariaLabel={t('group.membersTitle')}
          firstColumnLabel={t('group.membersTitle')}
          rows={shown.map((row) => ({
            key: row.member.id,
            who: <StatsPlayers players={[row.member]} meId={meId} cardNames={false} />,
            values: row.values,
            onOpen: () => onOpenMember(row.member.id),
            openLabel: t('group.openMember', {
              name: row.member.fullName ?? t('groups.formerPlayer'),
            }),
          }))}
        />
      )}
      <LoadMoreButton
        hasNextPage={hasNextPage}
        isFetching={isFetchingNextPage}
        isError={isPageError}
        onLoadMore={onLoadMore}
      />
    </section>
  );
}
